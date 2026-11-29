import MWDATCore
import SwiftUI

struct SettingsSheet: View {
  @Bindable var model: AppModel
  @Environment(\.dismiss) private var dismiss
  @State private var visitDraft = ""

  var body: some View {
    NavigationStack {
      Form {
        Section("Profile") {
          TextField("Your name", text: $model.userName)
            .textInputAutocapitalization(.words)
        }

        Section {
          TextField("http://192.168.x.x:8000", text: $model.backendURL)
            .keyboardType(.URL)
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .disabled(model.wantSocket)
        } header: {
          Text("Backend")
        } footer: {
          Text(
            model.wantSocket
              ? "Disconnect to edit." : "LAN IP of the laptop, or a tunnel URL (https://…) if the venue Wi-Fi blocks it.")
        }

        visitSection

        Section("Glasses") {
          row("Registration", model.camera.registrationState.description)
          row("Device", model.camera.hasActiveDevice ? "available" : "none")
          row("Session", model.camera.sessionState.description)
          row("Stream", model.camera.streamStateText)
          if model.camera.registrationState != .registered {
            Button("Register with Meta AI") { model.camera.register() }
          }
          #if DEBUG
          Toggle(
            "Mock device (phone camera)",
            isOn: Binding(get: { model.mockEnabled }, set: { model.setMock($0) }))
          #endif
        }

        Section("Audio route") {
          Text(model.route)
            .font(.system(size: 13, design: .monospaced))
            .foregroundStyle(Theme.secondary)
        }
      }
      .scrollContentBackground(.hidden)
      .background(Theme.background)
      .navigationTitle("Settings")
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

  private var visitSection: some View {
    Section {
      if model.supabaseEnabled {
        ForEach(model.visits) { visit in
          Button {
            visitDraft = visit.id
            model.selectVisit(visit.id)
          } label: {
            HStack {
              VStack(alignment: .leading, spacing: 2) {
                Text(visit.name ?? visit.id).foregroundStyle(Theme.ink)
                Text([visit.id, visit.address].compactMap { $0 }.joined(separator: " · "))
                  .font(.system(size: 12))
                  .foregroundStyle(Theme.secondary)
              }
              Spacer()
              if visit.id == model.visitId {
                Image(systemName: "checkmark").fontWeight(.semibold).foregroundStyle(Theme.ink)
              }
            }
          }
        }
        if model.visits.isEmpty {
          Text("No visits in Supabase yet.").foregroundStyle(Theme.secondary)
        }
      }
      HStack {
        TextField("visit id", text: $visitDraft)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
          .onSubmit { model.selectVisit(visitDraft) }
        if visitDraft != model.visitId && !visitDraft.isEmpty {
          Button("Use") { model.selectVisit(visitDraft) }.fontWeight(.semibold)
        }
      }
    } header: {
      HStack {
        Text("Visit")
        Spacer()
        if model.supabaseEnabled {
          Button("Refresh") { model.refreshVisits() }.font(.system(size: 13, weight: .semibold))
        }
      }
    } footer: {
      Text(
        model.supabaseEnabled
          ? "From Supabase (\(model.supabaseStatus.rawValue)). The checklist updates live, even without the backend."
          : "Supabase is off: add Config/Supabase.xcconfig to list visits and follow the checklist from the cloud.")
    }
    .onAppear {
      visitDraft = model.visitId
      model.refreshVisits()
    }
  }

  private func row(_ label: String, _ value: String) -> some View {
    LabeledContent(label) {
      Text(value).foregroundStyle(Theme.secondary)
    }
  }
}

struct LogSheet: View {
  let model: AppModel
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 6) {
          ForEach(Array(model.logLines.reversed().enumerated()), id: \.offset) { _, line in
            Text(line)
              .font(.system(size: 12, design: .monospaced))
              .frame(maxWidth: .infinity, alignment: .leading)
              .textSelection(.enabled)
          }
        }
        .padding(16)
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .padding(16)
      }
      .background(Theme.background)
      .navigationTitle("Log")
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
}
