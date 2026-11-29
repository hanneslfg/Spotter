import MWDATCore
import SwiftUI

@main
struct SiteVisitGlassesApp: App {
  @State private var model: AppModel

  init() {
    do {
      try Wearables.configure()
    } catch {
      NSLog("[SVC] Wearables.configure failed: \(error)")
    }
    _model = State(initialValue: AppModel(wearables: Wearables.shared))
  }

  var body: some Scene {
    WindowGroup {
      HomeView(model: model)
        .onOpenURL { model.handleURL($0) }
    }
  }
}
