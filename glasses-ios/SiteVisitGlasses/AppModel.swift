import AVFoundation
import MWDATCore
import Observation
import UIKit

/// Wires the glasses (camera, mic, speaker) to the backend socket per CONTRACTS.md §1–2.
@Observable
@MainActor
final class AppModel {
  // Settings. Kept in UserDefaults only so they survive relaunches at the venue; launch
  // arguments (`-backendURL …`, `-visitId …`) override them.
  var backendURL: String { didSet { UserDefaults.standard.set(backendURL, forKey: "backendURL") } }
  var visitId: String { didSet { UserDefaults.standard.set(visitId, forKey: "visitId") } }
  var userName: String { didSet { UserDefaults.standard.set(userName, forKey: "userName") } }
  var profileImage: UIImage?

  var socketState: BackendSocket.State = .disconnected
  var wantSocket = false
  var wantMic = false
  var micRunning = false
  var mockEnabled = false
  var speaking = false

  var framesSent = 0
  var lastFrameSize = "—"
  var audioChunksSent = 0
  var capturesRequested = 0
  var photosSent = 0
  var saysReceived = 0
  var lastSay = "—"
  var route = AudioRoute.summary
  var logLines: [String] = []

  // Tools
  var checklist = ChecklistSummary()
  var dashboardState: BackendSocket.State = .disconnected
  // Supabase (read-only): visit list + live checklist without the laptop backend.
  var supabaseEnabled = false
  var supabaseStatus: SupabaseFeed.Status = .off
  var visits: [SupabaseFeed.Visit] = []
  var visitName: String?
  var photos: [CapturedPhoto] = []
  var privacyPaused = false
  var visitStartedAt: Date?

  let camera: GlassesCamera
  @ObservationIgnored private let socket = BackendSocket(name: "ws")
  @ObservationIgnored private let dashboard = BackendSocket(name: "dash")
  @ObservationIgnored private let supabase = SupabaseFeed.fromBundle()
  @ObservationIgnored private let pauseFlag = AtomicFlag()
  @ObservationIgnored private var lastSayItem: (text: String, audio: Data?)?
  @ObservationIgnored private let mic = MicStreamer()
  @ObservationIgnored private let speech = SpeechPlayer()
  @ObservationIgnored private let frameQueue = DispatchQueue(label: "svc.frames")
  @ObservationIgnored private var frameTimer: DispatchSourceTimer?

  init(wearables: WearablesInterface) {
    let defaults = UserDefaults.standard
    backendURL = defaults.string(forKey: "backendURL") ?? "http://192.168.1.10:8000"
    visitId = defaults.string(forKey: "visitId") ?? "v1"
    userName = defaults.string(forKey: "userName") ?? "Hannes"
    // A photo picked in the app wins; otherwise the bundled Higgsfield-generated avatar.
    profileImage =
      (try? Data(contentsOf: Self.profileURL)).flatMap(UIImage.init(data:))
      ?? Bundle.main.url(forResource: "default_avatar", withExtension: "jpg")
      .flatMap { try? Data(contentsOf: $0) }.flatMap(UIImage.init(data:))
    camera = GlassesCamera(wearables: wearables)
    // Values passed as launch arguments only live for that launch; save them so they stick.
    defaults.set(backendURL, forKey: "backendURL")
    defaults.set(visitId, forKey: "visitId")

    camera.onLog = { [weak self] in self?.log($0) }
    socket.onLog = { [weak self] in self?.log($0) }
    socket.onState = { [weak self] in self?.socketState = $0 }
    socket.onMessage = { [weak self] in self?.handle($0) }
    dashboard.onLog = { [weak self] in self?.log($0) }
    dashboard.onState = { [weak self] in self?.dashboardState = $0 }
    dashboard.onMessage = { [weak self] in self?.handleDashboard($0) }
    if let supabase {
      supabaseEnabled = true
      supabase.onLog = { [weak self] in self?.log($0) }
      supabase.onStatus = { [weak self] in self?.supabaseStatus = $0 }
      supabase.onVisits = { [weak self] in self?.visits = $0 }
      supabase.onState = { [weak self] id, name, state in
        guard let self, id == self.visitId else { return }
        if let name { self.visitName = name }
        if let summary = ChecklistSummary(state: state) { self.apply(summary, from: "supabase") }
      }
      supabase.follow(visitId)
      Task { await supabase.refreshVisits() }
    }
    mic.onLog = { [weak self] s in DispatchQueue.main.async { self?.log(s) } }
    mic.onRouteChange = { [weak self] in self?.route = AudioRoute.summary }
    mic.onChunk = { [weak self] pcm, ts in self?.sendAudio(pcm, ts: ts) }
    speech.onLog = { [weak self] in self?.log($0) }
    speech.onSpeaking = { [weak self] speaking in
      self?.speaking = speaking
      self?.updateMicMute()
    }
    startFrameTimer()

    if defaults.bool(forKey: "autostart") {
      Task {
        try? await Task.sleep(for: .milliseconds(500))
        if defaults.bool(forKey: "mock") { self.setMock(true) }
        self.setSocket(true)
        self.setMic(true)
        self.camera.setStreaming(true)
      }
    }
  }

  // MARK: - Controls

  func setSocket(_ on: Bool) {
    wantSocket = on
    if on {
      guard let url = deviceSocketURL() else {
        log("bad backend URL: \(backendURL)")
        wantSocket = false
        return
      }
      socket.connect(url: url, hello: ["type": "hello", "device": "glasses", "visit_id": visitId])
      // Read-only: the same checklist state the dashboard gets, for the Checklist tool.
      if let dashURL = socketURL("dashboard") { dashboard.connect(url: dashURL, hello: nil) }
      if visitStartedAt == nil { visitStartedAt = Date() }
    } else {
      socket.disconnect()
      dashboard.disconnect()
    }
    updateIdleTimer()
  }

  func setMic(_ on: Bool) {
    wantMic = on
    guard on else {
      mic.stop()
      micRunning = false
      route = AudioRoute.summary
      updateIdleTimer()
      return
    }
    Task {
      guard await AVAudioApplication.requestRecordPermission() else {
        log("mic permission denied — enable it in Settings")
        wantMic = false
        return
      }
      do {
        try mic.start()
        micRunning = true
      } catch {
        log("mic start failed: \(error.localizedDescription)")
        wantMic = false
      }
      route = AudioRoute.summary
      updateIdleTimer()
    }
  }

  func setStreaming(_ on: Bool) {
    camera.setStreaming(on)
    updateIdleTimer()
  }

  func setMock(_ on: Bool) {
    #if DEBUG
    if on {
      MockGlassesSetup.enable(log: { [weak self] in self?.log($0) })
      let frames = camera.frames
      camera.beforeCapture = { MockGlassesSetup.seedCapture(from: frames) }
    } else {
      camera.setStreaming(false)
      camera.beforeCapture = nil
      MockGlassesSetup.disable(log: { [weak self] in self?.log($0) })
    }
    mockEnabled = MockGlassesSetup.isEnabled
    #endif
  }

  /// One tap: camera stream + backend socket + mic.
  func startAll() {
    if !wantSocket { setSocket(true) }
    if !wantMic { setMic(true) }
    if !camera.wantStreaming { setStreaming(true) }
  }

  func stopAll() {
    setStreaming(false)
    setSocket(false)
    setMic(false)
  }

  var isLive: Bool { wantSocket || wantMic || camera.wantStreaming }

  var cameraStatus: LinkStatus {
    guard camera.wantStreaming else { return .off }
    return camera.streamState == .streaming ? .on : .pending
  }

  var socketStatus: LinkStatus {
    guard wantSocket else { return .off }
    return socketState == .connected ? .on : .pending
  }

  var micStatus: LinkStatus {
    guard wantMic else { return .off }
    return micRunning ? .on : .pending
  }

  /// Things that are switched on but not working yet, plus missing registration.
  var issueCount: Int {
    [cameraStatus, socketStatus, micStatus].filter { $0 == .pending }.count
      + (camera.registrationState != .registered ? 1 : 0)
  }

  var micIsGlasses: Bool { route.contains("BluetoothHFP") }

  func resetCounters() {
    framesSent = 0
    audioChunksSent = 0
    capturesRequested = 0
    photosSent = 0
    saysReceived = 0
  }

  func repeatLastSay() {
    guard let item = lastSayItem else {
      log("nothing to repeat yet")
      return
    }
    speech.enqueue(id: "repeat", text: item.text, audio: item.audio)
  }

  /// Privacy pause: nothing leaves the phone — no frames, the mic sends silence, captures are skipped.
  func setPrivacyPause(_ on: Bool) {
    privacyPaused = on
    pauseFlag.value = on
    updateMicMute()
    log(on ? "privacy pause ON — nothing is sent" : "privacy pause off")
  }

  private func updateMicMute() {
    mic.setMuted(speaking || privacyPaused)
  }

  private func handleDashboard(_ msg: [String: Any]) {
    guard msg["type"] as? String == "state", let state = msg["state"] as? [String: Any],
      let summary = ChecklistSummary(state: state)
    else { return }
    apply(summary, from: "socket")
  }

  /// Both the backend socket and Supabase deliver the state; keep the newest for the current visit.
  private func apply(_ summary: ChecklistSummary, from source: String) {
    if let id = summary.visitId, id != visitId { return }
    if checklist.received, summary.updatedAt > 0, summary.updatedAt < checklist.updatedAt { return }
    checklist = summary
  }

  // MARK: - Visit selection

  func refreshVisits() {
    guard let supabase else { return }
    Task { await supabase.refreshVisits() }
  }

  /// Switch to another visit: reset its checklist, follow it on Supabase, and reconnect the
  /// backend sockets so frames, audio and photos go to the new visit.
  func selectVisit(_ id: String) {
    let id = id.trimmingCharacters(in: .whitespaces)
    guard !id.isEmpty else { return }
    let changed = id != visitId
    visitId = id
    visitName = visits.first(where: { $0.id == id })?.name
    if changed {
      checklist = ChecklistSummary()
      photos = []
      visitStartedAt = nil
      if wantSocket {
        setSocket(false)
        setSocket(true)
      }
      log("visit → \(id)")
    }
    supabase?.follow(id)
  }

  private static var profileURL: URL {
    URL.applicationSupportDirectory.appending(path: "profile.jpg")
  }

  func setProfileImage(_ data: Data) {
    guard let image = UIImage(data: data), let jpeg = JPEG.encode(image, maxSide: 512, quality: 0.85) else { return }
    try? FileManager.default.createDirectory(at: .applicationSupportDirectory, withIntermediateDirectories: true)
    try? jpeg.data.write(to: Self.profileURL, options: .atomic)
    profileImage = UIImage(data: jpeg.data)
  }

  /// Plays a bundled WAV through the same player as the backend's "say" audio.
  func testSpeaker() {
    lastSay = "Speaker test."
    let wav = Bundle.main.url(forResource: "speaker_test", withExtension: "wav").flatMap { try? Data(contentsOf: $0) }
    speech.enqueue(id: "local_test", text: "Speaker test. Can you hear me in the glasses?", audio: wav)
  }

  // MARK: - Outgoing

  private func startFrameTimer() {
    let frames = camera.frames
    let socket = self.socket
    let paused = self.pauseFlag
    var lastCounter = -1
    var seq = 0
    let timer = DispatchSource.makeTimerSource(queue: frameQueue)
    timer.schedule(deadline: .now() + 1, repeating: 1)
    timer.setEventHandler { [weak self] in
      guard socket.isOpen, !paused.value else { return }
      let (image, counter) = frames.latest()
      guard let image, counter != lastCounter else { return }
      guard let jpeg = JPEG.encode(image, maxSide: 640, quality: 0.6) else { return }
      lastCounter = counter
      seq += 1
      let sent = socket.send([
        "type": "frame", "ts": nowMs(), "seq": seq,
        "jpeg_b64": jpeg.data.base64EncodedString(), "w": jpeg.width, "h": jpeg.height,
      ])
      guard sent else { return }
      let size = "\(jpeg.width)×\(jpeg.height), \(jpeg.data.count / 1024) KB"
      DispatchQueue.main.async {
        self?.framesSent += 1
        self?.lastFrameSize = size
      }
    }
    timer.resume()
    frameTimer = timer
  }

  /// Called on the audio thread.
  nonisolated private func sendAudio(_ pcm: Data, ts: Int64) {
    let sent = socket.send([
      "type": "audio", "ts": ts, "pcm16_b64": pcm.base64EncodedString(),
      "sample_rate": 16_000, "channels": 1,
    ])
    if sent {
      DispatchQueue.main.async { [weak self] in self?.audioChunksSent += 1 }
    }
  }

  // MARK: - Incoming

  private func handle(_ msg: [String: Any]) {
    switch msg["type"] as? String {
    case "capture":
      let requestId = msg["request_id"] as? String ?? "cap_unknown"
      let reason = msg["reason"] as? String ?? ""
      capturesRequested += 1
      guard !privacyPaused else {
        log("capture \(requestId) skipped: privacy pause")
        return
      }
      log("capture \(requestId) (\(reason))")
      camera.capture(id: requestId) { [weak self] jpeg in
        self?.sendPhoto(requestId: requestId, reason: reason, jpeg: jpeg)
      }
    case "say":
      let id = msg["id"] as? String ?? "say"
      let text = msg["text"] as? String ?? ""
      let audio = (msg["audio_b64"] as? String).flatMap { Data(base64Encoded: $0) }
      saysReceived += 1
      lastSay = text.isEmpty ? "(audio only)" : text
      log("say \(id): \"\(text)\" (\(audio?.count ?? 0) bytes \(msg["format"] as? String ?? "?"))")
      lastSayItem = (text, audio)
      speech.enqueue(id: id, text: text, audio: audio)
    case let other:
      log("ignored message type \(other ?? "nil")")
    }
  }

  private func sendPhoto(requestId: String, reason: String, jpeg: Data?) {
    var data = jpeg
    let isFallback = jpeg == nil
    let source = isFallback ? "stream frame (fallback)" : "glasses photo"
    if data == nil, let frame = camera.frames.latest().image {
      // No photo from the SDK: answer with the best stream frame so the request isn't dropped.
      data = JPEG.encode(frame, maxSide: 4_032, quality: 0.9)?.data
    }
    guard let data else {
      log("capture \(requestId): nothing to send (no stream)")
      return
    }
    let socket = self.socket
    Task.detached {
      let sent = socket.send(
        [
          "type": "photo", "ts": nowMs(), "request_id": requestId,
          "jpeg_b64": data.base64EncodedString(),
        ], droppable: false)
      await MainActor.run { [weak self] in
        guard let self else { return }
        if sent {
          self.photosSent += 1
          if let image = UIImage(data: data).flatMap({ JPEG.encode($0, maxSide: 1_200, quality: 0.8) })
            .flatMap({ UIImage(data: $0.data) })
          {
            self.photos.insert(
              CapturedPhoto(
                id: requestId, reason: reason, date: Date(), image: image,
                isFallback: isFallback), at: 0)
          }
        }
        let dims = UIImage(data: data).map { "\(Int($0.size.width))×\(Int($0.size.height))" } ?? "?"
        self.log("photo \(requestId): \(sent ? "sent" : "NOT sent (socket closed)") — \(source), \(dims), \(data.count / 1024) KB")
      }
    }
  }

  // MARK: - Helpers

  func deviceSocketURL() -> URL? { socketURL("device") }

  /// `/ws/<kind>/<visit_id>` on the backend host; http → ws, https → wss.
  func socketURL(_ kind: String) -> URL? {
    var s = backendURL.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !s.isEmpty else { return nil }
    if !s.contains("://") { s = "http://" + s }
    guard var c = URLComponents(string: s) else { return nil }
    switch c.scheme?.lowercased() {
    case "https", "wss": c.scheme = "wss"
    default: c.scheme = "ws"
    }
    if let range = c.path.range(of: "/ws/") {
      c.path = String(c.path[..<range.lowerBound])  // a pasted full socket URL: keep only the base
    }
    var base = c.path
    while base.hasSuffix("/") { base.removeLast() }
    let id = visitId.trimmingCharacters(in: .whitespaces)
    c.path = base + "/ws/\(kind)/" + (id.isEmpty ? "v1" : id)
    return c.url
  }

  func handleURL(_ url: URL) { camera.handleURL(url) }

  /// Photo URLs in the state are absolute (Supabase Storage) or backend-relative ("/media/v1/p.jpg").
  func mediaURL(_ s: String) -> URL? {
    if s.hasPrefix("http://") || s.hasPrefix("https://") { return URL(string: s) }
    var base = backendURL.trimmingCharacters(in: .whitespacesAndNewlines)
    if !base.contains("://") { base = "http://" + base }
    guard var c = URLComponents(string: base) else { return nil }
    c.path = s.hasPrefix("/") ? s : "/" + s
    c.query = nil
    return c.url
  }

  private func updateIdleTimer() {
    // Keep the phone awake while anything is streaming, so the screen lock never cuts us off.
    UIApplication.shared.isIdleTimerDisabled = wantSocket || wantMic || camera.wantStreaming
  }

  func log(_ s: String) {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss"
    let line = "\(f.string(from: Date())) \(s)"
    NSLog("[SVC] \(s)")
    logLines.append(line)
    if logLines.count > 200 { logLines.removeFirst(logLines.count - 200) }
  }
}
