import UIKit

/// What the consultant needs on the phone from the backend's checklist `state`
/// (CONTRACTS.md §3, received on `/ws/dashboard/{visit_id}`): progress, open items, flags.
struct ChecklistSummary {
  struct Item: Identifiable {
    let id: String
    let label: String
    let segment: String
    let status: String  // missing | needs_human | conflict

    var statusText: String {
      switch status {
      case "conflict": return "Conflict"
      case "needs_human": return "Check"
      default: return "Missing"
      }
    }

    fileprivate var rank: Int {
      switch status {
      case "conflict": return 0
      case "needs_human": return 1
      default: return 2
      }
    }
  }

  struct Flag: Identifiable {
    let id: String
    let level: String  // high | medium | low
    let text: String

    fileprivate var rank: Int { ["high": 0, "medium": 1, "low": 2][level] ?? 3 }
  }

  /// A photo in the visit's state (any source: glasses, phone, upload, homeowner).
  struct Photo: Identifiable {
    let id: String
    let url: String
    let category: String
    let description: String
    let source: String
    let ts: Double
  }

  var total = 0
  var filled = 0
  var open: [Item] = []
  var flags: [Flag] = []
  var photos: [Photo] = []
  var received = false
  /// state.updated_at (ms). The socket and Supabase both deliver state; the newer one wins.
  var updatedAt: Double = 0
  var visitId: String?

  init() {}

  init?(state: [String: Any]) {
    guard let items = state["items"] as? [String: [String: Any]] else { return nil }
    received = true
    updatedAt = (state["updated_at"] as? NSNumber)?.doubleValue ?? 0
    visitId = state["visit_id"] as? String
    for (id, item) in items {
      let type = item["type"] as? String ?? ""
      let status = item["status"] as? String ?? "missing"
      // Titles/descriptions and hidden or not-applicable items aren't work to do.
      if type == "Title" || type == "Description" || status == "not_applicable" { continue }
      if (item["visible"] as? Bool) == false { continue }
      total += 1
      if status == "filled" {
        filled += 1
      } else {
        open.append(
          Item(
            id: id,
            label: item["label"] as? String ?? id,
            segment: item["segment"] as? String ?? item["block"] as? String ?? "",
            status: status))
      }
    }
    open.sort { ($0.rank, $0.segment, $0.label) < ($1.rank, $1.segment, $1.label) }
    flags = (state["flags"] as? [[String: Any]] ?? []).enumerated().map { index, flag in
      Flag(
        id: flag["id"] as? String ?? "f\(index)",
        level: flag["level"] as? String ?? "low",
        text: flag["text"] as? String ?? "")
    }
    flags.sort { $0.rank < $1.rank }
    photos = (state["photos"] as? [String: [String: Any]] ?? [:]).compactMap { id, photo in
      guard let url = photo["url"] as? String, !url.isEmpty else { return nil }
      return Photo(
        id: id, url: url,
        category: photo["category"] as? String ?? "",
        description: photo["description"] as? String ?? "",
        source: photo["source"] as? String ?? "",
        ts: (photo["ts"] as? NSNumber)?.doubleValue ?? 0)
    }
    photos.sort { $0.ts > $1.ts }
  }

  var progress: Double { total == 0 ? 0 : Double(filled) / Double(total) }
}

/// A photo sent to the backend during this visit (kept in memory only).
struct CapturedPhoto: Identifiable {
  let id: String  // request_id
  let reason: String
  let date: Date
  let image: UIImage
  let isFallback: Bool
}

/// Thread-safe Bool, read from the frame timer and audio thread.
final class AtomicFlag: @unchecked Sendable {
  private let lock = NSLock()
  private var stored = false

  var value: Bool {
    get { lock.withLock { stored } }
    set { lock.withLock { stored = newValue } }
  }
}
