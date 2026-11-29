import SwiftUI

/// Visual language: soft cool-gray surfaces, white pills, black primary actions, one orange accent.
enum Theme {
  static let background = Color(red: 0.965, green: 0.965, blue: 0.972)
  static let card = Color(red: 0.902, green: 0.910, blue: 0.925)
  static let cardLight = Color(red: 0.937, green: 0.941, blue: 0.953)
  static let ink = Color(red: 0.07, green: 0.07, blue: 0.08)
  static let secondary = Color(red: 0.53, green: 0.55, blue: 0.58)
  static let accent = Color(red: 1.0, green: 0.55, blue: 0.13)
  static let live = Color(red: 0.20, green: 0.74, blue: 0.42)

  static let heroGradient = LinearGradient(
    colors: [Color(red: 0.86, green: 0.875, blue: 0.894), Color(red: 0.925, green: 0.933, blue: 0.945)],
    startPoint: .topLeading, endPoint: .bottomTrailing)

  static let statGradient = LinearGradient(
    colors: [Color(red: 0.925, green: 0.933, blue: 0.945), Color(red: 0.882, green: 0.894, blue: 0.910)],
    startPoint: .top, endPoint: .bottom)
}

enum LinkStatus {
  case off, pending, on

  var color: Color {
    switch self {
    case .off: return Theme.secondary.opacity(0.5)
    case .pending: return Theme.accent
    case .on: return Theme.live
    }
  }
}

/// Round white icon button, optional orange count badge.
struct IconButton: View {
  let systemName: String
  var badge: Int = 0
  let label: String
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      Image(systemName: systemName)
        .font(.system(size: 17, weight: .semibold))
        .foregroundStyle(Theme.ink)
        .frame(width: 48, height: 48)
        .background(.white, in: Circle())
        .shadow(color: .black.opacity(0.05), radius: 8, y: 2)
        .overlay(alignment: .topTrailing) {
          if badge > 0 {
            Text("\(badge)")
              .font(.system(size: 11, weight: .bold))
              .foregroundStyle(.white)
              .frame(width: 20, height: 20)
              .background(Theme.accent, in: Circle())
              .overlay(Circle().stroke(Theme.background, lineWidth: 2))
              .offset(x: 3, y: -3)
          }
        }
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
  }
}

/// White capsule toggle: status dot, label, ✕ when on / + when off (like a removable filter).
struct ToggleChip: View {
  let title: String
  let status: LinkStatus
  let isOn: Bool
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 8) {
        Circle().fill(status.color).frame(width: 8, height: 8)
        Text(title).font(.system(size: 16, weight: .medium))
        Image(systemName: isOn ? "xmark" : "plus")
          .font(.system(size: 13, weight: .semibold))
      }
      .foregroundStyle(isOn ? Theme.ink : Theme.secondary)
      .padding(.horizontal, 16)
      .frame(height: 44)
      .background(.white, in: Capsule())
      .shadow(color: .black.opacity(0.05), radius: 8, y: 2)
    }
    .buttonStyle(.plain)
    .accessibilityLabel("\(title), \(isOn ? "on" : "off")")
  }
}

/// Small translucent tag inside a card.
struct Tag: View {
  let text: String

  init(_ text: String) { self.text = text }

  var body: some View {
    Text(text)
      .font(.system(size: 12, weight: .medium))
      .foregroundStyle(Theme.ink.opacity(0.75))
      .lineLimit(1)
      .padding(.horizontal, 10)
      .frame(height: 26)
      .background(.white.opacity(0.55), in: Capsule())
      .overlay(Capsule().stroke(.white.opacity(0.9), lineWidth: 1))
  }
}

/// Black capsule primary action with a trailing round chevron.
struct PillButton: View {
  let title: String
  var systemImage: String = "chevron.right"
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      HStack(spacing: 12) {
        Text(title)
          .font(.system(size: 15, weight: .semibold))
          .lineLimit(1)
        Image(systemName: systemImage)
          .font(.system(size: 13, weight: .bold))
          .frame(width: 36, height: 36)
          .background(.white.opacity(0.16), in: Circle())
      }
      .foregroundStyle(.white)
      .padding(.leading, 20)
      .padding(.trailing, 6)
      .frame(height: 48)
      .background(Theme.ink, in: Capsule())
    }
    .buttonStyle(.plain)
  }
}

/// Flowing row of tags that wraps onto the next line.
struct TagFlow: Layout {
  var spacing: CGFloat = 6

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let width = proposal.width ?? .infinity
    var x: CGFloat = 0, y: CGFloat = 0, rowHeight: CGFloat = 0, maxX: CGFloat = 0
    for view in subviews {
      let size = view.sizeThatFits(.unspecified)
      if x > 0, x + size.width > width {
        x = 0
        y += rowHeight + spacing
        rowHeight = 0
      }
      x += size.width + spacing
      maxX = max(maxX, x - spacing)
      rowHeight = max(rowHeight, size.height)
    }
    return CGSize(width: maxX, height: y + rowHeight)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    var x = bounds.minX, y = bounds.minY, rowHeight: CGFloat = 0
    // Wrap at the proposed width (same as sizeThatFits), with slack for float rounding.
    let limit = bounds.minX + (proposal.width ?? bounds.width) + 0.5
    for view in subviews {
      let size = view.sizeThatFits(.unspecified)
      if x > bounds.minX, x + size.width > limit {
        x = bounds.minX
        y += rowHeight + spacing
        rowHeight = 0
      }
      view.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
      x += size.width + spacing
      rowHeight = max(rowHeight, size.height)
    }
  }
}
