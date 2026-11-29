import Foundation

/// JSON-over-WebSocket client for `/ws/device/{visit_id}` (see CONTRACTS.md §1–2).
/// Thread-safe: `send` may be called from any thread. Reconnects every 2 s while wanted.
final class BackendSocket: NSObject, URLSessionWebSocketDelegate, @unchecked Sendable {
  enum State: String { case disconnected, connecting, connected }

  /// All callbacks are delivered on the main queue.
  var onState: ((State) -> Void)?
  var onMessage: (([String: Any]) -> Void)?
  var onLog: ((String) -> Void)?

  private let lock = NSLock()
  private var task: URLSessionWebSocketTask?
  private var open = false
  private var wanted = false
  private var url: URL?
  private var hello: [String: Any]?
  private let name: String
  private var inFlight = 0
  private var pingTimer: DispatchSourceTimer?
  private let maxInFlight = 40

  private lazy var session: URLSession = {
    let config = URLSessionConfiguration.default
    config.waitsForConnectivity = false
    config.timeoutIntervalForRequest = 10
    return URLSession(configuration: config, delegate: self, delegateQueue: nil)
  }()

  init(name: String) {
    self.name = name
    super.init()
  }

  var isOpen: Bool { lock.withLock { open } }

  /// `hello` is sent on every (re)connect; nil sends nothing.
  func connect(url: URL, hello: [String: Any]?) {
    lock.withLock {
      self.url = url
      self.hello = hello
      self.wanted = true
    }
    openTask()
  }

  func disconnect() {
    let old: URLSessionWebSocketTask? = lock.withLock {
      wanted = false
      open = false
      let t = task
      task = nil
      return t
    }
    old?.cancel(with: .normalClosure, reason: nil)
    stopPing()
    emitState(.disconnected)
  }

  /// Sends a JSON object. `droppable` messages (frames, audio) are dropped while the socket
  /// is closed or too many sends are queued, so stale media never piles up in memory.
  @discardableResult
  func send(_ object: [String: Any], droppable: Bool = true) -> Bool {
    guard let data = try? JSONSerialization.data(withJSONObject: object, options: [.withoutEscapingSlashes]),
      let text = String(data: data, encoding: .utf8)
    else { return false }

    let t: URLSessionWebSocketTask? = lock.withLock {
      guard open, let task else { return nil }
      if droppable && inFlight >= maxInFlight { return nil }
      inFlight += 1
      return task
    }
    guard let t else { return false }
    t.send(.string(text)) { [weak self] error in
      guard let self else { return }
      self.lock.withLock { self.inFlight = max(0, self.inFlight - 1) }
      if let error { self.log("send failed: \(error.localizedDescription)") }
    }
    return true
  }

  // MARK: - Connection

  private func openTask() {
    let (url, wanted) = lock.withLock { (self.url, self.wanted) }
    guard wanted, let url else { return }
    let t = session.webSocketTask(with: url)
    t.maximumMessageSize = 32 * 1024 * 1024  // "say" carries base64 audio
    lock.withLock {
      task = t
      open = false
      inFlight = 0
    }
    emitState(.connecting)
    // Never log the query: the Supabase Realtime URL carries the API key there.
    var shown = URLComponents(url: url, resolvingAgainstBaseURL: false)
    shown?.query = nil
    log("connecting \(shown?.string ?? url.host ?? "?")")
    t.resume()
    receive(on: t)
  }

  private func receive(on t: URLSessionWebSocketTask) {
    t.receive { [weak self] result in
      guard let self, self.isCurrent(t) else { return }
      switch result {
      case .success(let message):
        var data: Data?
        switch message {
        case .string(let s): data = s.data(using: .utf8)
        case .data(let d): data = d
        @unknown default: break
        }
        if let data, let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
          DispatchQueue.main.async { self.onMessage?(obj) }
        } else {
          self.log("ignored non-JSON message")
        }
        self.receive(on: t)
      case .failure(let error):
        self.handleDrop(t, reason: error.localizedDescription)
      }
    }
  }

  private func isCurrent(_ t: URLSessionWebSocketTask) -> Bool {
    lock.withLock { task === t }
  }

  private func handleDrop(_ t: URLSessionWebSocketTask, reason: String) {
    let shouldRetry: Bool = lock.withLock {
      guard task === t else { return false }
      task = nil
      open = false
      return wanted
    }
    stopPing()
    guard shouldRetry else { return }
    log("socket closed: \(reason) — retrying in 2 s")
    emitState(.connecting)
    DispatchQueue.global().asyncAfter(deadline: .now() + 2) { [weak self] in
      guard let self else { return }
      let stillWanted = self.lock.withLock { self.wanted && self.task == nil }
      if stillWanted { self.openTask() }
    }
  }

  // MARK: - URLSessionWebSocketDelegate

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?
  ) {
    guard isCurrent(webSocketTask) else { return }
    let hello = lock.withLock { () -> [String: Any]? in
      open = true
      return self.hello
    }
    log("connected")
    emitState(.connected)
    if let hello { send(hello, droppable: false) }
    startPing()
  }

  func urlSession(
    _ session: URLSession, webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?
  ) {
    handleDrop(webSocketTask, reason: "close code \(closeCode.rawValue)")
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard let ws = task as? URLSessionWebSocketTask else { return }
    handleDrop(ws, reason: error?.localizedDescription ?? "completed")
  }

  // MARK: - Keepalive

  private func startPing() {
    stopPing()
    let timer = DispatchSource.makeTimerSource(queue: .global())
    timer.schedule(deadline: .now() + 15, repeating: 15)
    timer.setEventHandler { [weak self] in
      guard let self else { return }
      let t = self.lock.withLock { self.open ? self.task : nil }
      t?.sendPing { _ in }
    }
    lock.withLock { pingTimer = timer }
    timer.resume()
  }

  private func stopPing() {
    let t: DispatchSourceTimer? = lock.withLock {
      let t = pingTimer
      pingTimer = nil
      return t
    }
    t?.cancel()
  }

  private func emitState(_ s: State) {
    DispatchQueue.main.async { self.onState?(s) }
  }

  private func log(_ s: String) {
    DispatchQueue.main.async { self.onLog?("\(self.name): \(s)") }
  }
}
