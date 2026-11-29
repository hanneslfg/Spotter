import AVFoundation

/// Records the mic on the Bluetooth HFP route (the glasses), converts to 16 kHz mono PCM16 and
/// emits 200 ms chunks (6400 bytes). Control methods run on the main thread; `onChunk` fires on
/// the audio thread.
final class MicStreamer: @unchecked Sendable {
  enum MicError: LocalizedError {
    case noInput
    var errorDescription: String? { "No usable audio input" }
  }

  /// (pcm16 little-endian bytes, ts of the chunk's first sample in ms)
  var onChunk: ((Data, Int64) -> Void)?
  var onRouteChange: (() -> Void)?
  var onLog: ((String) -> Void)?

  private(set) var running = false
  private let engine = AVAudioEngine()
  private let outFormat = AVAudioFormat(
    commonFormat: .pcmFormatInt16, sampleRate: 16_000, channels: 1, interleaved: true)!
  private let chunkBytes = 6_400  // 200 ms × 16 000 Hz × 2 bytes

  private let lock = NSLock()
  private var converter: AVAudioConverter?
  private var pending = Data()
  private var muted = false
  private var observers: [NSObjectProtocol] = []

  /// While muted, chunks still flow but carry silence, so the backend's timeline stays continuous
  /// and it does not transcribe its own "say" playback.
  func setMuted(_ m: Bool) { lock.withLock { muted = m } }

  func start() throws {
    guard !running else { return }
    AudioRoute.activate()
    try startEngine()
    running = true
    let center = NotificationCenter.default
    observers = [
      center.addObserver(
        forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main
      ) { [weak self] note in
        self?.routeChanged(note)
      },
      center.addObserver(
        forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main
      ) { [weak self] _ in
        self?.onLog?("mic: engine config changed, restarting")
        self?.restart()
      },
      center.addObserver(
        forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
      ) { [weak self] note in
        guard
          let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
          AVAudioSession.InterruptionType(rawValue: raw) == .ended
        else { return }
        self?.restart()
      },
    ]
    onLog?("mic: started — \(AudioRoute.isGlassesInput ? "glasses HFP" : "PHONE mic (no HFP input)")")
  }

  func stop() {
    guard running else { return }
    running = false
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    stopEngine()
    onLog?("mic: stopped")
  }

  // MARK: - Engine

  private func startEngine() throws {
    let input = engine.inputNode
    let format = input.outputFormat(forBus: 0)
    // A zero format (no mic, permission denied) makes installTap throw an uncatchable exception.
    guard format.sampleRate > 0, format.channelCount > 0 else { throw MicError.noInput }
    guard let conv = AVAudioConverter(from: format, to: outFormat) else { throw MicError.noInput }
    lock.withLock {
      converter = conv
      pending.removeAll(keepingCapacity: true)
    }
    input.installTap(onBus: 0, bufferSize: 2048, format: format) { [weak self] buffer, _ in
      self?.process(buffer)
    }
    engine.prepare()
    do {
      try engine.start()
    } catch {
      input.removeTap(onBus: 0)
      throw error
    }
    onLog?("mic: input \(Int(format.sampleRate)) Hz × \(format.channelCount) ch → 16 kHz mono")
  }

  private func stopEngine() {
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    lock.withLock { converter = nil }
  }

  private func restart() {
    guard running else { return }
    stopEngine()
    AudioRoute.activate()
    do {
      try startEngine()
    } catch {
      onLog?("mic: restart failed: \(error.localizedDescription)")
    }
  }

  private func routeChanged(_ note: Notification) {
    guard
      let raw = note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
      let reason = AVAudioSession.RouteChangeReason(rawValue: raw)
    else { return }
    onRouteChange?()
    switch reason {
    case .newDeviceAvailable, .oldDeviceUnavailable:
      // Glasses connected or dropped: re-pick the HFP mic and rebuild the converter.
      onLog?("mic: route changed (\(reason == .newDeviceAvailable ? "new device" : "device gone"))")
      restart()
    default:
      break
    }
  }

  // MARK: - Audio thread

  private func process(_ buffer: AVAudioPCMBuffer) {
    var chunks: [Data] = []
    lock.withLock {
      guard let converter else { return }
      let ratio = outFormat.sampleRate / buffer.format.sampleRate
      let capacity = AVAudioFrameCount(Double(buffer.frameLength) * ratio + 64)
      guard let out = AVAudioPCMBuffer(pcmFormat: outFormat, frameCapacity: capacity) else { return }
      var fed = false
      var error: NSError?
      let status = converter.convert(to: out, error: &error) { _, inputStatus in
        if fed {
          inputStatus.pointee = .noDataNow
          return nil
        }
        fed = true
        inputStatus.pointee = .haveData
        return buffer
      }
      guard status != .error, out.frameLength > 0, let samples = out.int16ChannelData else { return }
      let byteCount = Int(out.frameLength) * 2
      if muted {
        pending.append(Data(count: byteCount))
      } else {
        pending.append(UnsafeBufferPointer(start: samples[0], count: Int(out.frameLength)))
      }
      while pending.count >= chunkBytes {
        chunks.append(Data(pending.prefix(chunkBytes)))
        pending.removeFirst(chunkBytes)
      }
    }
    for chunk in chunks {
      onChunk?(chunk, nowMs() - 200)
    }
  }
}
