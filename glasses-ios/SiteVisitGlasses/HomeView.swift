import MWDATCore
import SwiftUI

struct HomeView: View {
  @Bindable var model: AppModel
  @State private var page: HeroCard? = .camera
  @State private var showSettings = false
  @State private var showLog = false
  @State private var showChecklist = false
  @State private var showPhotos = false

  enum HeroCard: Int, CaseIterable, Identifiable {
    case camera, voice, backend
    var id: Int { rawValue }
  }

  var body: some View {
    ZStack(alignment: .bottom) {
      Theme.background.ignoresSafeArea()
      ScrollView {
        VStack(alignment: .leading, spacing: 0) {
          header
            .padding(.horizontal, 20)
            .padding(.top, 8)
          chips
            .padding(.top, 20)
          if model.privacyPaused {
            pausedBanner
              .padding(.horizontal, 20)
              .padding(.top, 20)
          }
          if model.camera.registrationState != .registered && !model.mockEnabled {
            registerBanner
              .padding(.horizontal, 20)
              .padding(.top, 20)
          }
          carousel
            .padding(.top, 20)
          pageIndicator
            .frame(maxWidth: .infinity)
            .padding(.top, 14)
          Text("Tools")
            .font(.system(size: 24, weight: .bold))
            .padding(.horizontal, 20)
            .padding(.top, 26)
          toolsGrid
            .padding(.horizontal, 20)
            .padding(.top, 14)
          statsHeader
            .padding(.horizontal, 20)
            .padding(.top, 26)
          statsGrid
            .padding(.horizontal, 20)
            .padding(.top, 14)
        }
        .padding(.bottom, 110)
      }
      .scrollIndicators(.hidden)
      masterButton
        .padding(.bottom, 8)
    }
    .foregroundStyle(Theme.ink)
    .sheet(isPresented: $showSettings) { SettingsSheet(model: model) }
    .sheet(isPresented: $showLog) { LogSheet(model: model) }
    .sheet(isPresented: $showChecklist) { ChecklistSheet(model: model) }
    .sheet(isPresented: $showPhotos) { PhotosSheet(model: model) }
    .preferredColorScheme(.light)
  }

  // MARK: - Header

  private var header: some View {
    HStack(alignment: .center, spacing: 12) {
      ProfileAvatar(model: model)
      VStack(alignment: .leading, spacing: 1) {
        Text("Hello \(model.userName) 👋")
          .font(.system(size: 26, weight: .bold))
          .lineLimit(1)
          .minimumScaleFactor(0.7)
        subtitle
      }
      Spacer(minLength: 8)
      HStack(spacing: 12) {
        IconButton(systemName: "text.magnifyingglass", label: "Log") { showLog = true }
        IconButton(systemName: "slider.horizontal.3", badge: model.issueCount, label: "Settings") {
          showSettings = true
        }
      }
    }
  }

  /// "Site Visit", plus the visit clock once a visit has started.
  private var subtitle: some View {
    TimelineView(.periodic(from: .now, by: 1)) { context in
      HStack(spacing: 0) {
        Text("Site Visit")
          .foregroundStyle(Theme.ink.opacity(0.7))
        if let start = model.visitStartedAt {
          Text(" · " + Self.clock(context.date.timeIntervalSince(start)))
            .foregroundStyle(Theme.secondary)
            .monospacedDigit()
        }
      }
      .font(.system(size: 15, weight: .medium))
    }
  }

  private static func clock(_ seconds: TimeInterval) -> String {
    let s = max(0, Int(seconds))
    return s >= 3600
      ? String(format: "%d:%02d:%02d", s / 3600, s / 60 % 60, s % 60)
      : String(format: "%02d:%02d", s / 60, s % 60)
  }

  private var pausedBanner: some View {
    HStack(spacing: 12) {
      Image(systemName: "eye.slash.fill").font(.system(size: 18, weight: .semibold))
      VStack(alignment: .leading, spacing: 2) {
        Text("Privacy pause").font(.system(size: 16, weight: .bold))
        Text("Nothing is sent to the backend.").font(.system(size: 13)).foregroundStyle(.white.opacity(0.7))
      }
      Spacer()
      Button("Resume") { model.setPrivacyPause(false) }
        .font(.system(size: 14, weight: .semibold))
        .foregroundStyle(Theme.ink)
        .padding(.horizontal, 16)
        .frame(height: 36)
        .background(.white, in: Capsule())
        .buttonStyle(.plain)
    }
    .foregroundStyle(.white)
    .padding(18)
    .background(Theme.accent, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
  }

  private var toolsGrid: some View {
    LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 14) {
      ToolTile(icon: "checklist", title: "Checklist", detail: checklistDetail) { showChecklist = true }
      ToolTile(
        icon: "photo.stack", title: "Photos",
        detail: photosDetail
      ) { showPhotos = true }
      ToolTile(icon: "arrow.counterclockwise.circle", title: "Repeat last", detail: "Replay the last instruction") {
        model.repeatLastSay()
      }
      ToolTile(
        icon: model.privacyPaused ? "eye.slash.fill" : "eye.slash",
        title: "Privacy pause",
        detail: model.privacyPaused ? "On · tap to resume" : "Stop sending camera + mic",
        active: model.privacyPaused
      ) { model.setPrivacyPause(!model.privacyPaused) }
    }
  }

  private var checklistDetail: String {
    let c = model.checklist
    guard c.received else {
      if model.supabaseEnabled { return "Waiting for the checklist" }
      return model.wantSocket ? "Waiting for backend" : "Connect backend"
    }
    return "\(c.filled) of \(c.total) done" + (c.flags.isEmpty ? "" : " · \(c.flags.count) flags")
  }

  private var photosDetail: String {
    let total = model.photos.count + model.checklist.photos.count
    return total == 0 ? "None yet" : "\(total) this visit"
  }

  private var chips: some View {
    ScrollView(.horizontal) {
      HStack(spacing: 10) {
        ToggleChip(title: "Camera", status: model.cameraStatus, isOn: model.camera.wantStreaming) {
          model.setStreaming(!model.camera.wantStreaming)
        }
        ToggleChip(title: "Backend", status: model.socketStatus, isOn: model.wantSocket) {
          model.setSocket(!model.wantSocket)
        }
        ToggleChip(title: "Mic", status: model.micStatus, isOn: model.wantMic) {
          model.setMic(!model.wantMic)
        }
      }
      .padding(.horizontal, 20)
      .padding(.vertical, 6)
    }
    .scrollIndicators(.hidden)
  }

  private var registerBanner: some View {
    VStack(alignment: .leading, spacing: 14) {
      VStack(alignment: .leading, spacing: 4) {
        Text("Connect your glasses")
          .font(.system(size: 20, weight: .bold))
        Text("Approve this app in Meta AI once. Developer Mode must be on.")
          .font(.system(size: 14))
          .foregroundStyle(.white.opacity(0.65))
        Text("Status: \(model.camera.registrationState.description)")
          .font(.system(size: 12, weight: .medium))
          .foregroundStyle(.white.opacity(0.5))
          .padding(.top, 2)
        if let error = model.camera.registrationError {
          Text(error)
            .font(.system(size: 13, weight: .medium))
            .foregroundStyle(Theme.accent)
            .padding(.top, 4)
            .textSelection(.enabled)
        }
      }
      Button {
        model.camera.register()
      } label: {
        Text("Register with Meta AI")
          .font(.system(size: 15, weight: .semibold))
          .foregroundStyle(Theme.ink)
          .padding(.horizontal, 20)
          .frame(height: 44)
          .background(.white, in: Capsule())
      }
      .buttonStyle(.plain)
    }
    .foregroundStyle(.white)
    .padding(22)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(Theme.ink, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
  }

  // MARK: - Hero carousel

  private var carousel: some View {
    ScrollView(.horizontal) {
      LazyHStack(spacing: 14) {
        ForEach(HeroCard.allCases) { card in
          Group {
            switch card {
            case .camera: cameraCard
            case .voice: voiceCard
            case .backend: backendCard
            }
          }
          .containerRelativeFrame(.horizontal) { width, _ in width - 60 }
          .id(card)
        }
      }
      .scrollTargetLayout()
    }
    .contentMargins(.horizontal, 20, for: .scrollContent)
    .scrollTargetBehavior(.viewAligned)
    .scrollPosition(id: $page)
    .scrollIndicators(.hidden)
    .frame(height: 340)
  }

  private var pageIndicator: some View {
    HStack(spacing: 6) {
      ForEach(HeroCard.allCases) { card in
        Capsule()
          .fill(card == page ? Theme.ink : Theme.secondary.opacity(0.3))
          .frame(width: card == page ? 26 : 12, height: 4)
      }
    }
    .animation(.easeOut(duration: 0.2), value: page)
  }

  private func heroShell<Visual: View, Footer: View>(
    title: String, subtitle: String, tags: [String],
    @ViewBuilder visual: () -> Visual, @ViewBuilder footer: () -> Footer
  ) -> some View {
    // Like the reference: title on top, the visual on the right, text + tags to its left,
    // and the primary button free to overlap the visual.
    let besideVisual: CGFloat = 124
    return ZStack(alignment: .topLeading) {
      RoundedRectangle(cornerRadius: 34, style: .continuous)
        .fill(Theme.heroGradient)
      visual()
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
        .padding(22)
      VStack(alignment: .leading, spacing: 0) {
        Text(title)
          .font(.system(size: 26, weight: .bold))
          .lineLimit(1)
          .minimumScaleFactor(0.8)
        Text(subtitle)
          .font(.system(size: 14))
          .foregroundStyle(Theme.secondary)
          .lineLimit(3)
          .padding(.top, 6)
          .padding(.trailing, besideVisual)
        Spacer(minLength: 12)
        TagFlow { ForEach(tags, id: \.self) { Tag($0) } }
          .padding(.trailing, besideVisual)
        footer()
          .padding(.top, 14)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(22)
    }
    .frame(height: 340)
  }

  private var cameraCard: some View {
    heroShell(
      title: "Glasses view",
      subtitle: cameraSubtitle,
      tags: ["360×640", "7 fps", "1 frame/s out"],
      visual: {
        LivePreview(camera: model.camera)
          .frame(width: 112, height: 200)
          .padding(.top, 42)
      },
      footer: {
        PillButton(title: model.camera.wantStreaming ? "Stop camera" : "Start camera") {
          model.setStreaming(!model.camera.wantStreaming)
        }
      })
  }

  private var cameraSubtitle: String {
    if !model.camera.wantStreaming {
      return model.camera.hasActiveDevice ? "Glasses ready. Camera is off." : "No glasses connected yet."
    }
    return model.camera.streamState == .streaming
      ? "Streaming live from your glasses." : "Camera \(model.camera.streamStateText)…"
  }

  private var voiceCard: some View {
    heroShell(
      title: "Copilot voice",
      subtitle: model.lastSay == "—" ? "Nothing said yet." : "“\(model.lastSay)”",
      tags: [
        model.speaking ? "Speaking…" : "Idle",
        model.saysReceived == 1 ? "1 say" : "\(model.saysReceived) says",
        model.micIsGlasses ? "Glasses speaker" : "Phone speaker",
      ],
      visual: {
        Image(systemName: model.speaking ? "speaker.wave.3.fill" : "speaker.wave.2.fill")
          .font(.system(size: 46, weight: .semibold))
          .foregroundStyle(Theme.ink.opacity(0.85))
          .frame(width: 96, height: 96)
          .background(.white.opacity(0.6), in: Circle())
          .padding(.top, 60)
          .symbolEffect(.variableColor.iterative, isActive: model.speaking)
      },
      footer: {
        PillButton(title: "Test speaker", systemImage: "play.fill") { model.testSpeaker() }
      })
  }

  private var backendCard: some View {
    heroShell(
      title: "Backend",
      subtitle: model.deviceSocketURL()?.absoluteString ?? "Set the backend URL in settings.",
      tags: [model.socketState.rawValue.capitalized, model.micIsGlasses ? "Glasses mic" : "Phone mic"],
      visual: {
        Image(systemName: model.socketState == .connected ? "antenna.radiowaves.left.and.right" : "wifi.slash")
          .font(.system(size: 40, weight: .semibold))
          .foregroundStyle(Theme.ink.opacity(0.85))
          .frame(width: 96, height: 96)
          .background(.white.opacity(0.6), in: Circle())
          .padding(.top, 60)
      },
      footer: {
        PillButton(title: model.wantSocket ? "Disconnect" : "Connect") { model.setSocket(!model.wantSocket) }
      })
  }

  // MARK: - Stats

  private var statsHeader: some View {
    HStack {
      Text("Live stats")
        .font(.system(size: 24, weight: .bold))
      Spacer()
      IconButton(systemName: "arrow.counterclockwise", label: "Reset counters") { model.resetCounters() }
    }
  }

  private var statsGrid: some View {
    LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible(), spacing: 14)], spacing: 14) {
      StatCard(
        icon: "photo.on.rectangle", value: model.framesSent, title: "Frames",
        detail: model.lastFrameSize == "—" ? "1 per second" : model.lastFrameSize)
      StatCard(
        icon: "waveform", value: model.audioChunksSent, title: "Audio chunks",
        detail: "200 ms · 16 kHz mono")
      StatCard(
        icon: "camera.viewfinder", value: model.photosSent, title: "Photos",
        detail: "\(model.capturesRequested) requested")
      StatCard(
        icon: "text.bubble", value: model.saysReceived, title: "Says",
        detail: "Played in the glasses")
    }
  }

  // MARK: - Master button

  private var masterButton: some View {
    Button {
      model.isLive ? model.stopAll() : model.startAll()
    } label: {
      Image(systemName: model.isLive ? "stop.fill" : "play.fill")
        .font(.system(size: 22, weight: .bold))
        .foregroundStyle(.white)
        .frame(width: 64, height: 64)
        .background(Theme.ink, in: Circle())
        .shadow(color: .black.opacity(0.25), radius: 14, y: 6)
    }
    .buttonStyle(.plain)
    .accessibilityLabel(model.isLive ? "Stop everything" : "Start camera, backend and mic")
  }
}

/// Isolated so 5 fps preview updates only re-render this view.
private struct LivePreview: View {
  let camera: GlassesCamera

  var body: some View {
    ZStack {
      if let image = camera.preview {
        Image(uiImage: image)
          .resizable()
          .scaledToFill()
      } else {
        Theme.cardLight
        Image(systemName: "eyeglasses")
          .font(.system(size: 34, weight: .regular))
          .foregroundStyle(Theme.secondary)
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
    .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(.white.opacity(0.8), lineWidth: 2))
    .shadow(color: .black.opacity(0.18), radius: 16, y: 8)
  }
}

private struct StatCard: View {
  let icon: String
  let value: Int
  let title: String
  let detail: String

  var body: some View {
    VStack(spacing: 0) {
      ZStack(alignment: .topLeading) {
        Text("\(value)")
          .font(.system(size: 40, weight: .bold))
          .monospacedDigit()
          .contentTransition(.numericText())
          .animation(.snappy, value: value)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .padding(.top, 14)
        Image(systemName: icon)
          .font(.system(size: 14, weight: .semibold))
          .frame(width: 32, height: 32)
          .background(.white.opacity(0.7), in: Circle())
      }
      .frame(height: 104)
      VStack(spacing: 2) {
        Text(title)
          .font(.system(size: 15, weight: .bold))
        Text(detail)
          .font(.system(size: 12))
          .foregroundStyle(Theme.secondary)
          .lineLimit(1)
          .minimumScaleFactor(0.8)
      }
      .frame(maxWidth: .infinity)
      .padding(.vertical, 12)
      .background(.white.opacity(0.75), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
    .padding(10)
    .background(Theme.statGradient, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
  }
}
