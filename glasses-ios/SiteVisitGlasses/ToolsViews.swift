import PhotosUI
import SwiftUI

/// Round profile picture; tap to pick one from Photos. Initials until then.
struct ProfileAvatar: View {
  let model: AppModel
  @State private var pick: PhotosPickerItem?

  var body: some View {
    // Read the model here: the picker's label closure isn't main-actor isolated.
    let image = model.profileImage
    let initial = String(model.userName.prefix(1)).uppercased()
    PhotosPicker(selection: $pick, matching: .images) {
      ZStack {
        if let image {
          Image(uiImage: image).resizable().scaledToFill()
        } else {
          Theme.heroGradient
          Text(initial)
            .font(.system(size: 22, weight: .bold))
            .foregroundStyle(Theme.ink)
        }
      }
      .frame(width: 52, height: 52)
      .clipShape(Circle())
      .shadow(color: .black.opacity(0.08), radius: 8, y: 2)
    }
    .buttonStyle(.plain)
    .accessibilityLabel("Profile picture")
    .onChange(of: pick) { _, item in
      guard let item else { return }
      Task {
        if let data = try? await item.loadTransferable(type: Data.self) {
          model.setProfileImage(data)
        }
        pick = nil
      }
    }
  }
}

/// Tool tile in the card style: icon circle, title, one-line state. `active` turns it black.
struct ToolTile: View {
  let icon: String
  let title: String
  let detail: String
  var active = false
  let action: () -> Void

  var body: some View {
    Button(action: action) {
      VStack(alignment: .leading, spacing: 0) {
        Image(systemName: icon)
          .font(.system(size: 17, weight: .semibold))
          .foregroundStyle(Theme.ink)
          .frame(width: 40, height: 40)
          .background(active ? .white : .white.opacity(0.75), in: Circle())
        Spacer(minLength: 14)
        Text(title)
          .font(.system(size: 17, weight: .bold))
        Text(detail)
          .font(.system(size: 13))
          .foregroundStyle(active ? .white.opacity(0.7) : Theme.secondary)
          .lineLimit(2)
          .multilineTextAlignment(.leading)
          .padding(.top, 2)
      }
      .foregroundStyle(active ? .white : Theme.ink)
      .frame(maxWidth: .infinity, minHeight: 124, alignment: .topLeading)
      .padding(16)
      .background {
        RoundedRectangle(cornerRadius: 28, style: .continuous)
          .fill(active ? AnyShapeStyle(Theme.ink) : AnyShapeStyle(Theme.statGradient))
      }
    }
    .buttonStyle(.plain)
  }
}

// MARK: - Checklist

struct ChecklistSheet: View {
  let model: AppModel
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 22) {
          progressCard
          if !model.checklist.flags.isEmpty {
            section("Flags") {
              ForEach(model.checklist.flags) { flag in
                row(
                  dot: color(for: flag.level), title: flag.text, caption: flag.level.capitalized,
                  last: flag.id == model.checklist.flags.last?.id)
              }
            }
          }
          if !model.checklist.open.isEmpty {
            section("Still to do") {
              ForEach(model.checklist.open) { item in
                row(
                  dot: item.status == "missing" ? Theme.secondary.opacity(0.5) : Theme.accent,
                  title: item.label,
                  caption: item.segment.isEmpty ? item.statusText : "\(item.statusText) · \(item.segment)",
                  last: item.id == model.checklist.open.last?.id)
              }
            }
          }
        }
        .padding(20)
      }
      .background(Theme.background)
      .navigationTitle("Checklist")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }.fontWeight(.semibold)
        }
      }
    }
    .tint(Theme.ink)
    .preferredColorScheme(.light)
  }

  private var progressCard: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text(model.visitName ?? "Visit \(model.visitId)")
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(Theme.secondary)
      if model.checklist.received {
        Text("\(model.checklist.filled) of \(model.checklist.total) done")
          .font(.system(size: 26, weight: .bold))
        GeometryReader { geo in
          ZStack(alignment: .leading) {
            Capsule().fill(.white.opacity(0.7))
            Capsule().fill(Theme.ink).frame(width: max(8, geo.size.width * model.checklist.progress))
          }
        }
        .frame(height: 10)
        Text("\(model.checklist.open.count) open · \(model.checklist.flags.count) flags")
          .font(.system(size: 14))
          .foregroundStyle(Theme.secondary)
      } else {
        Text("No checklist yet")
          .font(.system(size: 22, weight: .bold))
        Text(
          model.supabaseEnabled
            ? "Waiting for this visit's checklist in Supabase (the backend writes it)."
            : model.wantSocket
              ? "Waiting for the backend to send the visit's checklist."
              : "Connect the backend to see what's still missing."
        )
        .font(.system(size: 14))
        .foregroundStyle(Theme.secondary)
      }
    }
    .padding(22)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Theme.heroGradient, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
  }

  private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Text(title).font(.system(size: 20, weight: .bold))
      VStack(spacing: 0) { content() }
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
  }

  private func row(dot: Color, title: String, caption: String, last: Bool) -> some View {
    HStack(alignment: .top, spacing: 12) {
      Circle().fill(dot).frame(width: 9, height: 9).padding(.top, 6)
      VStack(alignment: .leading, spacing: 2) {
        Text(title).font(.system(size: 15, weight: .semibold))
        Text(caption).font(.system(size: 12)).foregroundStyle(Theme.secondary)
      }
      Spacer(minLength: 0)
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 12)
    .overlay(alignment: .bottom) {
      if !last { Divider().padding(.leading, 37) }
    }
  }

  private func color(for level: String) -> Color {
    switch level {
    case "high": return Color(red: 0.90, green: 0.25, blue: 0.20)
    case "medium": return Theme.accent
    default: return Theme.secondary.opacity(0.5)
    }
  }
}

// MARK: - Photos

struct PhotosSheet: View {
  let model: AppModel
  @Environment(\.dismiss) private var dismiss
  @State private var viewing: Viewing?

  /// What the full-screen viewer shows: a photo taken here, or one from the visit's state.
  enum Viewing: Identifiable {
    case local(UIImage, String)
    case remote(URL, String)
    var id: String {
      switch self {
      case .local(_, let label): return "local:" + label
      case .remote(let url, _): return url.absoluteString
      }
    }
  }

  private let columns = [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)]

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 22) {
          if model.photos.isEmpty && model.checklist.photos.isEmpty {
            emptyState
          }
          if !model.checklist.photos.isEmpty {
            section("In the visit") {
              ForEach(model.checklist.photos) { photo in
                if let url = model.mediaURL(photo.url) {
                  tile(caption: caption(photo.category, photo.source), detail: photo.description) {
                    AsyncImage(url: url) { phase in
                      if let image = phase.image {
                        image.resizable().scaledToFill()
                      } else if phase.error != nil {
                        // e.g. the demo visit's dashboard-relative /fixtures/… paths
                        Theme.cardLight.overlay(
                          Image(systemName: "photo").font(.system(size: 30)).foregroundStyle(Theme.secondary))
                      } else {
                        Theme.cardLight.overlay(ProgressView())
                      }
                    }
                  } open: {
                    viewing = .remote(url, caption(photo.category, photo.source))
                  }
                }
              }
            }
          }
          if !model.photos.isEmpty {
            section("Taken by these glasses") {
              ForEach(model.photos) { photo in
                tile(
                  caption: caption(photo.reason, photo.isFallback ? "frame" : ""),
                  detail: photo.date.formatted(date: .omitted, time: .shortened)
                ) {
                  Image(uiImage: photo.image).resizable().scaledToFill()
                } open: {
                  viewing = .local(photo.image, caption(photo.reason, ""))
                }
              }
            }
          }
        }
        .padding(16)
      }
      .background(Theme.background)
      .navigationTitle("Photos")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .confirmationAction) {
          Button("Done") { dismiss() }.fontWeight(.semibold)
        }
      }
      .fullScreenCover(item: $viewing) { item in
        ZStack(alignment: .topTrailing) {
          Color.black.ignoresSafeArea()
          Group {
            switch item {
            case .local(let image, _):
              Image(uiImage: image).resizable().scaledToFit()
            case .remote(let url, _):
              AsyncImage(url: url) { $0.resizable().scaledToFit() } placeholder: { ProgressView().tint(.white) }
            }
          }
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          Button { viewing = nil } label: {
            Image(systemName: "xmark")
              .font(.system(size: 15, weight: .bold))
              .foregroundStyle(.white)
              .frame(width: 44, height: 44)
              .background(.white.opacity(0.18), in: Circle())
          }
          .padding(20)
          .accessibilityLabel("Close")
        }
      }
    }
    .tint(Theme.ink)
    .preferredColorScheme(.light)
  }

  private var emptyState: some View {
    VStack(spacing: 8) {
      Image(systemName: "camera.viewfinder").font(.system(size: 34)).foregroundStyle(Theme.secondary)
      Text("No photos yet").font(.system(size: 18, weight: .bold))
      Text("Photos of this visit, from the glasses or uploads, show up here.")
        .font(.system(size: 14)).foregroundStyle(Theme.secondary).multilineTextAlignment(.center)
    }
    .frame(maxWidth: .infinity)
    .padding(40)
  }

  private func section<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
    VStack(alignment: .leading, spacing: 10) {
      Text(title).font(.system(size: 20, weight: .bold))
      LazyVGrid(columns: columns, spacing: 10) { content() }
    }
  }

  private func tile<Picture: View>(
    caption: String, detail: String, @ViewBuilder picture: () -> Picture, open: @escaping () -> Void
  ) -> some View {
    Button(action: open) {
      VStack(alignment: .leading, spacing: 6) {
        picture()
          .frame(height: 190)
          .frame(maxWidth: .infinity)
          .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        Text(caption).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        Text(detail).font(.system(size: 12)).foregroundStyle(Theme.secondary).lineLimit(1)
      }
      .padding(8)
      .background(Theme.statGradient, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
    .buttonStyle(.plain)
  }

  private func caption(_ what: String, _ source: String) -> String {
    let name = what.replacingOccurrences(of: "_", with: " ").capitalized
    let base = name.isEmpty ? "Photo" : name
    return source.isEmpty ? base : "\(base) · \(source)"
  }
}
