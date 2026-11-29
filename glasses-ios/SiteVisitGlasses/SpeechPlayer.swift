import AVFoundation

/// Plays "say" messages one after another through the shared audio session, i.e. out of the
/// glasses speakers when they are the HFP route. Uses `audio_b64` when present, otherwise
/// falls back to on-device TTS of `text`.
@MainActor
final class SpeechPlayer: NSObject, AVAudioPlayerDelegate, AVSpeechSynthesizerDelegate {
  var onSpeaking: ((Bool) -> Void)?
  var onLog: ((String) -> Void)?

  private struct Item {
    let id: String
    let text: String
    let audio: Data?
  }

  private var queue: [Item] = []
  private var player: AVAudioPlayer?
  private let synth = AVSpeechSynthesizer()
  private var busy = false

  override init() {
    super.init()
    synth.delegate = self
  }

  func enqueue(id: String, text: String, audio: Data?) {
    queue.append(Item(id: id, text: text, audio: audio))
    if !busy { playNext() }
  }

  private func playNext() {
    guard !queue.isEmpty else {
      busy = false
      player = nil
      onSpeaking?(false)
      return
    }
    busy = true
    onSpeaking?(true)
    let item = queue.removeFirst()
    AudioRoute.activate()
    let outputs = AVAudioSession.sharedInstance().currentRoute.outputs
      .map { "\($0.portName) [\($0.portType.rawValue)]" }.joined(separator: ", ")
    onLog?("say \(item.id): output route = \(outputs.isEmpty ? "none" : outputs), volume \(String(format: "%.2f", AVAudioSession.sharedInstance().outputVolume))")

    if let audio = item.audio {
      do {
        let p = try AVAudioPlayer(data: audio)
        p.delegate = self
        p.volume = 1
        p.prepareToPlay()
        if p.play() {
          player = p
          onLog?("say \(item.id): playing \(audio.count) bytes, \(String(format: "%.1f", p.duration)) s")
          return
        }
        onLog?("say \(item.id): player refused to start")
      } catch {
        onLog?("say \(item.id): can't decode audio (\(error.localizedDescription)), using TTS")
      }
    }
    if !item.text.isEmpty {
      onLog?("say \(item.id): on-device TTS")
      synth.speak(AVSpeechUtterance(string: item.text))
      return
    }
    playNext()
  }

  nonisolated func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
    Task { @MainActor in self.playNext() }
  }

  nonisolated func audioPlayerDecodeErrorDidOccur(_ player: AVAudioPlayer, error: Error?) {
    Task { @MainActor in self.playNext() }
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
    Task { @MainActor in self.playNext() }
  }

  nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
    Task { @MainActor in self.playNext() }
  }
}
