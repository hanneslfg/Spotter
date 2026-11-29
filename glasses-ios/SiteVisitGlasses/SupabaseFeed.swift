import Foundation

/// Read-only view of the Supabase `visits` table (dashboard/supabase/README.md): the backend writes
/// each visit's CONTRACTS.md §3 state there; we read it with the publishable key (RLS: select only).
/// REST gives the visit list and the followed visit's state. Realtime only says "this row changed",
/// because the event leaves the big `state` column out, so every change triggers a REST re-fetch,
/// like the dashboard does.
@MainActor
final class SupabaseFeed {
  struct Visit: Identifiable, Equatable {
    let id: String
    let name: String?
    let address: String?
    let status: String
  }

  enum Status: String { case off, connecting, live }

  var onVisits: (([Visit]) -> Void)?
  /// (visit id, visit name, state object)
  var onState: ((String, String?, [String: Any]) -> Void)?
  var onStatus: ((Status) -> Void)?
  var onLog: ((String) -> Void)?

  private let host: String
  private let key: String
  private let realtime = BackendSocket(name: "supabase")
  private var visitId: String?
  private var heartbeat: Task<Void, Never>?
  private var safetyPoll: Task<Void, Never>?
  private var fetching = false
  private var fetchAgain = false

  /// Nil when Config/Supabase.xcconfig is missing (the Info.plist values are then empty).
  static func fromBundle() -> SupabaseFeed? {
    let host = Bundle.main.object(forInfoDictionaryKey: "SupabaseHost") as? String ?? ""
    let key = Bundle.main.object(forInfoDictionaryKey: "SupabaseKey") as? String ?? ""
    guard !host.isEmpty, !key.isEmpty else { return nil }
    return SupabaseFeed(host: host, key: key)
  }

  private init(host: String, key: String) {
    self.host = host
    self.key = key
    realtime.onLog = { [weak self] in self?.onLog?($0) }
    realtime.onState = { [weak self] state in
      guard let self else { return }
      switch state {
      case .connected:
        self.onStatus?(.live)
        Task { await self.fetchState() }  // catch up on anything missed while disconnected
      case .connecting: self.onStatus?(.connecting)
      case .disconnected: self.onStatus?(.off)
      }
    }
    realtime.onMessage = { [weak self] in self?.handle($0) }
  }

  // MARK: - Visits list

  func refreshVisits() async {
    var c = URLComponents(string: "https://\(host)/rest/v1/visits")!
    c.queryItems = [
      URLQueryItem(name: "select", value: "id,name,address,status"),
      URLQueryItem(name: "status", value: "neq.archived"),
      URLQueryItem(name: "order", value: "updated_at.desc"),
      URLQueryItem(name: "limit", value: "30"),
    ]
    guard let url = c.url, let rows = await get(url) as? [[String: Any]] else { return }
    onVisits?(
      rows.compactMap { row in
        guard let id = row["id"] as? String else { return nil }
        return Visit(
          id: id, name: row["name"] as? String, address: row["address"] as? String,
          status: row["status"] as? String ?? "active")
      })
  }

  // MARK: - Followed visit

  /// Follow one visit: fetch its state now, then again on every Realtime change.
  func follow(_ id: String?) {
    guard id != visitId else { return }
    visitId = id
    heartbeat?.cancel()
    safetyPoll?.cancel()
    realtime.disconnect()
    guard let id, !id.isEmpty, let url = URL(string: "wss://\(host)/realtime/v1/websocket?apikey=\(key)&vsn=1.0.0")
    else { return }

    let join: [String: Any] = [
      "topic": "realtime:svc-visit-\(id)", "event": "phx_join", "ref": "1", "join_ref": "1",
      "payload": [
        "config": [
          "broadcast": ["ack": false, "self": false],
          "presence": ["key": "", "enabled": false],
          "postgres_changes": [["event": "*", "schema": "public", "table": "visits", "filter": "id=eq.\(id)"]],
          "private": false,
        ]
      ],
    ]
    realtime.connect(url: url, hello: join)  // re-joins on every reconnect

    let socket = realtime
    heartbeat = Task {
      while !Task.isCancelled {
        try? await Task.sleep(for: .seconds(25))
        socket.send(["topic": "phoenix", "event": "heartbeat", "payload": [String: Any](), "ref": "hb"], droppable: false)
      }
    }
    // Safety net if Realtime is blocked on the venue network.
    safetyPoll = Task { [weak self] in
      while !Task.isCancelled {
        await self?.fetchState()
        try? await Task.sleep(for: .seconds(30))
      }
    }
  }

  private func handle(_ msg: [String: Any]) {
    let payload = msg["payload"] as? [String: Any] ?? [:]
    switch msg["event"] as? String {
    case "postgres_changes":
      onLog?("supabase: visit changed, re-fetching")
      Task { await fetchState() }
    case "phx_reply" where (payload["status"] as? String) == "error":
      onLog?("supabase: realtime join refused: \(payload["response"] ?? "")")
    case "system" where (payload["status"] as? String) == "error":
      onLog?("supabase: realtime: \(payload["message"] ?? "error")")
    default:
      break
    }
  }

  /// Fetches the followed visit's row. Coalesces bursts of change events into one extra fetch.
  func fetchState() async {
    guard let id = visitId else { return }
    if fetching {
      fetchAgain = true
      return
    }
    fetching = true
    defer { fetching = false }
    repeat {
      fetchAgain = false
      var c = URLComponents(string: "https://\(host)/rest/v1/visits")!
      c.queryItems = [
        URLQueryItem(name: "id", value: "eq.\(id)"),
        URLQueryItem(name: "select", value: "name,state"),
      ]
      guard let url = c.url, let rows = await get(url) as? [[String: Any]] else { return }
      guard id == visitId else { return }  // switched visits meanwhile
      guard let row = rows.first else {
        onLog?("supabase: no visit \"\(id)\" in Supabase")
        return
      }
      onState?(id, row["name"] as? String, row["state"] as? [String: Any] ?? [:])
    } while fetchAgain
  }

  private func get(_ url: URL) async -> Any? {
    var request = URLRequest(url: url, timeoutInterval: 10)
    request.setValue(key, forHTTPHeaderField: "apikey")
    do {
      let (data, response) = try await URLSession.shared.data(for: request)
      let code = (response as? HTTPURLResponse)?.statusCode ?? 0
      guard code == 200 else {
        onLog?("supabase: HTTP \(code) for \(url.path)")
        return nil
      }
      return try JSONSerialization.jsonObject(with: data)
    } catch {
      onLog?("supabase: \(error.localizedDescription)")
      return nil
    }
  }
}
