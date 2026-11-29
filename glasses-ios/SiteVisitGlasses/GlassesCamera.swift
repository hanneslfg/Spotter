import MWDATCamera
import MWDATCore
import Observation
import UIKit

/// Owns the DAT lifecycle: registration, DeviceSession, the low-res camera Stream, and
/// in-stream photo capture. Follows the CameraAccess sample's state handling.
@Observable
@MainActor
final class GlassesCamera {
  var registrationState: RegistrationState
  /// Last registration failure, shown on the Connect banner.
  var registrationError: String?
  var hasActiveDevice = false
  var sessionState: DeviceSessionState = .idle
  var streamState: StreamState = .stopped
  var wantStreaming = false
  var preview: UIImage?

  @ObservationIgnored var onLog: ((String) -> Void)?
  /// Called right before an in-stream capture (Mock Device Kit uses it to seed the photo).
  @ObservationIgnored var beforeCapture: (() -> Void)?
  /// Latest frame, readable from any thread.
  @ObservationIgnored nonisolated let frames = FrameBox()

  @ObservationIgnored private let wearables: WearablesInterface
  @ObservationIgnored private let selector: AutoDeviceSelector
  @ObservationIgnored private var session: DeviceSession?
  @ObservationIgnored private var camera: MWDATCamera.Camera?
  @ObservationIgnored private var startingCamera = false
  @ObservationIgnored private var cameraRetries = 0
  @ObservationIgnored private let sessionTokens = ListenerTokenBag()
  @ObservationIgnored private let streamTokens = ListenerTokenBag()

  private struct CaptureRequest {
    let id: String
    let done: (Data?) -> Void
  }
  @ObservationIgnored private var captureQueue: [CaptureRequest] = []
  @ObservationIgnored private var captureInFlight: (serial: Int, request: CaptureRequest)?
  @ObservationIgnored private var captureSerial = 0

  init(wearables: WearablesInterface) {
    self.wearables = wearables
    self.selector = AutoDeviceSelector(wearables: wearables)
    self.registrationState = wearables.registrationState
    Task { [weak self] in
      for await state in wearables.registrationStateStream() {
        self?.registrationState = state
        self?.log("registration → \(state.description)")
      }
    }
    Task { [weak self] in
      guard let selector = self?.selector else { return }
      for await deviceId in selector.activeDeviceStream() {
        guard let self else { return }
        self.hasActiveDevice = deviceId != nil
        self.log(deviceId == nil ? "no active glasses" : "glasses available: \(deviceId!)")
        if deviceId != nil { self.ensureRunning() }
      }
    }
  }

  var streamStateText: String {
    switch streamState {
    case .stopping: return "stopping"
    case .stopped: return "stopped"
    case .waitingForDevice: return "waiting for device"
    case .starting: return "starting"
    case .streaming: return "streaming"
    case .paused: return "paused (tap glasses to resume)"
    }
  }

  // MARK: - Registration

  func register() {
    registrationError = nil
    log("registration: state=\(registrationState.description), opening Meta AI…")
    Task {
      do {
        try await wearables.startRegistration()
        log("registration: Meta AI opened, waiting for its callback")
      } catch {
        registrationError = "\(error.localizedDescription) (\(String(describing: error)))"
        log("registration failed: \(registrationError!)")
      }
    }
  }

  /// Meta AI calls back via svcglasses://…; forward every callback URL unchanged (the SDK returns
  /// false for URLs that aren't its own). Only scheme/host/query names are logged, never values.
  func handleURL(_ url: URL) {
    let names = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.map(\.name) ?? []
    log("callback URL: \(url.scheme ?? "?")://\(url.host ?? "") params=\(names)")
    Task {
      do {
        let handled = try await wearables.handleUrl(url)
        log("callback handled=\(handled), registration=\(registrationState.description)")
      } catch {
        registrationError = "\(error.localizedDescription) (\(String(describing: error)))"
        log("callback failed: \(registrationError!)")
      }
    }
  }

  // MARK: - Session + stream

  func setStreaming(_ on: Bool) {
    wantStreaming = on
    cameraRetries = 0
    if on {
      ensureRunning()
    } else if let session {
      session.stop()  // cascades to the camera; observers clean up on .stopped
    }
  }

  private func ensureRunning() {
    guard wantStreaming else { return }
    if let session {
      if session.state == .started, camera == nil { Task { await startCamera(on: session) } }
      return
    }
    do {
      let s = try wearables.createSession(deviceSelector: selector)
      session = s
      observe(s)
      sessionState = .starting
      try s.start()
      log("session starting")
    } catch {
      log("session start failed: \(error.localizedDescription)")
      sessionTokens.clear()
      session = nil
      sessionState = .idle
    }
  }

  private func observe(_ s: DeviceSession) {
    s.statePublisher.listen { [weak self] state in
      Task { @MainActor in self?.sessionChanged(state, s) }
    }.store(in: sessionTokens)
    s.errorPublisher.listen { [weak self] error in
      Task { @MainActor in self?.log("session error: \(error.localizedDescription)") }
    }.store(in: sessionTokens)
  }

  private func sessionChanged(_ state: DeviceSessionState, _ s: DeviceSession) {
    guard let session, session === s else { return }
    sessionState = state
    log("session → \(state.description)")
    switch state {
    case .started:
      if wantStreaming, camera == nil { Task { await startCamera(on: s) } }
    case .stopped:
      clearStream()
      sessionTokens.clear()
      self.session = nil
      // If the glasses are still around (e.g. a transient drop), try again once.
      if wantStreaming, hasActiveDevice, cameraRetries < 3 {
        cameraRetries += 1
        Task {
          try? await Task.sleep(for: .seconds(2))
          self.ensureRunning()
        }
      }
    default:
      break
    }
  }

  private func startCamera(on s: DeviceSession) async {
    guard !startingCamera, camera == nil else { return }
    startingCamera = true
    defer { startingCamera = false }
    do {
      var status = try await wearables.checkPermissionStatus(.camera)
      if status != .granted {
        log("requesting camera permission (opens Meta AI)")
        status = try await wearables.requestPermission(.camera)
      }
      guard status == .granted else {
        log("camera permission denied")
        return
      }
    } catch {
      log("camera permission error: \(error.localizedDescription)")
      return
    }
    guard wantStreaming, camera == nil, session === s, s.state == .started else { return }

    // 7 fps: on the Bluetooth Classic link the glasses also carry the HFP mic/speaker audio,
    // and 15 fps + HFP made the stream end with critical errors. We only send 1 frame/s anyway.
    let config = StreamConfiguration(videoCodec: .raw, resolution: .low, frameRate: 7)
    do {
      guard let cam = try s.addCamera(config: config) else {
        log("addCamera returned nil")
        return
      }
      camera = cam
      listen(to: cam.stream)
      streamState = .starting
      cam.stream.start()
      log("camera stream starting (low, 7 fps)")
    } catch {
      log("addCamera failed: \(error.localizedDescription)")
    }
  }

  private func listen(to stream: MWDATCamera.Stream) {
    let frames = self.frames
    stream.statePublisher.listen { [weak self] state in
      Task { @MainActor in self?.streamChanged(state) }
    }.store(in: streamTokens)
    stream.videoFramePublisher.listen { [weak self] frame in
      guard let image = frame.makeUIImage() else { return }
      frames.set(image)
      if frames.shouldUpdatePreview() {
        Task { @MainActor in
          guard UIApplication.shared.applicationState != .background else { return }
          self?.preview = image
        }
      }
    }.store(in: streamTokens)
    stream.photoDataPublisher.listen { [weak self] photo in
      Task { @MainActor in self?.photoArrived(photo) }
    }.store(in: streamTokens)
    stream.errorPublisher.listen { [weak self] error in
      Task { @MainActor in self?.log("stream error: \(error.localizedDescription)") }
    }.store(in: streamTokens)
  }

  private func streamChanged(_ state: StreamState) {
    streamState = state
    log("stream → \(streamStateText)")
    if state == .streaming { cameraRetries = 0 }
    if state == .stopped {
      clearStream()
      // The stream died on its own while the session lives on: re-add the camera.
      if wantStreaming, let session, session.state == .started, cameraRetries < 3 {
        cameraRetries += 1
        Task {
          try? await Task.sleep(for: .seconds(2))
          await self.startCamera(on: session)
        }
      }
    }
  }

  private func clearStream() {
    streamTokens.clear()
    camera?.stop()
    camera = nil
    streamState = .stopped
    frames.clear()
    preview = nil
    failCaptures()
  }

  // MARK: - Photo capture

  /// Captures one photo from the running stream. `done(nil)` when it can't (caller falls back).
  /// Captures run one at a time, in request order.
  func capture(id: String, done: @escaping (Data?) -> Void) {
    captureQueue.append(CaptureRequest(id: id, done: done))
    pumpCaptures()
  }

  private func pumpCaptures() {
    guard captureInFlight == nil, !captureQueue.isEmpty else { return }
    let request = captureQueue.removeFirst()
    guard let camera, streamState == .streaming else {
      log("capture \(request.id): stream not running")
      request.done(nil)
      pumpCaptures()
      return
    }
    beforeCapture?()
    guard camera.stream.capturePhoto(format: .jpeg) else {
      log("capture \(request.id): SDK refused capture")
      request.done(nil)
      pumpCaptures()
      return
    }
    captureSerial += 1
    let serial = captureSerial
    captureInFlight = (serial, request)
    Task {
      try? await Task.sleep(for: .seconds(15))
      guard let inFlight = self.captureInFlight, inFlight.serial == serial else { return }
      self.log("capture \(inFlight.request.id): timed out")
      self.captureInFlight = nil
      inFlight.request.done(nil)
      self.pumpCaptures()
    }
  }

  private func photoArrived(_ photo: PhotoData) {
    guard let inFlight = captureInFlight else {
      log("photo arrived with no pending capture (\(photo.data.count) bytes)")
      return
    }
    captureInFlight = nil
    var jpeg: Data? = photo.data
    if photo.format != .jpeg {
      jpeg = UIImage(data: photo.data).flatMap { JPEG.encode($0, maxSide: 10_000, quality: 0.9)?.data }
    }
    inFlight.request.done(jpeg)
    pumpCaptures()
  }

  private func failCaptures() {
    if let inFlight = captureInFlight {
      captureInFlight = nil
      inFlight.request.done(nil)
    }
    let pending = captureQueue
    captureQueue = []
    pending.forEach { $0.done(nil) }
  }

  private func log(_ s: String) { onLog?("glasses: \(s)") }
}
