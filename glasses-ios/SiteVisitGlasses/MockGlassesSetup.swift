#if DEBUG
import AVFoundation
import Foundation
import MWDATMockDevice

/// Mock Device Kit: a simulated pair of Ray-Ban Meta glasses whose camera feed is the phone's
/// back camera (or, on the simulator, a video file passed with `-mockFeedPath /path/to.mp4`).
@MainActor
enum MockGlassesSetup {
  private static var glasses: (any MockGlasses)?

  static var isEnabled: Bool { glasses != nil }

  static func enable(log: @escaping (String) -> Void) {
    guard glasses == nil else { return }
    let kit = MockDeviceKit.shared
    kit.enable()  // starts registered, permissions granted
    do {
      let g = try kit.pairGlasses(model: .rayBanMeta)
      g.powerOn()
      g.unfold()
      g.don()
      glasses = g
      log("mock: paired simulated Ray-Ban Meta")
    } catch {
      log("mock: pair failed: \(error.localizedDescription)")
      return
    }
    setFeed(log: log)
  }

  static func disable(log: (String) -> Void) {
    guard glasses != nil else { return }
    glasses = nil
    MockDeviceKit.shared.disable()
    log("mock: disabled")
  }

  /// In-stream capture on a mock device returns whatever image was seeded; seed it with the
  /// current frame so a "capture" round-trip returns something real.
  static func seedCapture(from frames: FrameBox) {
    guard let glasses, let image = frames.latest().image,
      let jpeg = JPEG.encode(image, maxSide: 4_032, quality: 0.9)
    else { return }
    let url = FileManager.default.temporaryDirectory.appendingPathComponent("mock_capture.jpg")
    do {
      try jpeg.data.write(to: url, options: .atomic)
      glasses.services.camera.setCapturedImage(fileURL: url)
    } catch {
      NSLog("[SVC] mock: couldn't seed capture: \(error.localizedDescription)")
    }
  }

  private static func setFeed(log: @escaping (String) -> Void) {
    guard let glasses else { return }
    if let path = UserDefaults.standard.string(forKey: "mockFeedPath"), !path.isEmpty {
      glasses.services.camera.setCameraFeed(fileURL: URL(fileURLWithPath: path))
      log("mock: camera feed = file \(URL(fileURLWithPath: path).lastPathComponent)")
      return
    }
    #if targetEnvironment(simulator)
    log("mock: simulator has no camera — launch with -mockFeedPath /path/to/video.mp4")
    #else
    AVCaptureDevice.requestAccess(for: .video) { granted in
      Task { @MainActor in
        guard granted, let glasses = MockGlassesSetup.glasses else {
          log("mock: phone camera permission denied")
          return
        }
        glasses.services.camera.setCameraFeed(cameraFacing: .back)
        log("mock: camera feed = phone back camera")
      }
    }
    #endif
  }
}
#endif
