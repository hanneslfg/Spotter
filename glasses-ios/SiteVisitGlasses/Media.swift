import AVFoundation
import UIKit

func nowMs() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

/// Latest decoded camera frame, shared between the SDK callback thread and the 1 s frame sender.
final class FrameBox: @unchecked Sendable {
  private let lock = NSLock()
  private var image: UIImage?
  private var counter = 0
  private var lastPreview: CFAbsoluteTime = 0

  func set(_ img: UIImage) {
    lock.withLock {
      image = img
      counter += 1
    }
  }

  func latest() -> (image: UIImage?, counter: Int) {
    lock.withLock { (image, counter) }
  }

  func clear() {
    lock.withLock { image = nil }
  }

  /// True at most every `interval` seconds — throttles preview updates on the main thread.
  func shouldUpdatePreview(interval: CFTimeInterval = 0.2) -> Bool {
    lock.withLock {
      let now = CFAbsoluteTimeGetCurrent()
      guard now - lastPreview >= interval else { return false }
      lastPreview = now
      return true
    }
  }
}

enum JPEG {
  struct Encoded {
    let data: Data
    let width: Int
    let height: Int
  }

  /// Redraws `image` with its longer side capped at `maxSide` px and encodes it as JPEG.
  /// Always redraws, because SDK frames can be CVPixelBuffer/CIImage-backed and
  /// `UIImage.jpegData` returns nil for those.
  static func encode(_ image: UIImage, maxSide: CGFloat, quality: CGFloat) -> Encoded? {
    let size = image.size
    guard size.width > 0, size.height > 0 else { return nil }
    let scale = min(1, maxSide / max(size.width, size.height))
    let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1
    format.opaque = true
    let rendered = UIGraphicsImageRenderer(size: target, format: format).image { _ in
      image.draw(in: CGRect(origin: .zero, size: target))
    }
    guard let data = rendered.jpegData(compressionQuality: quality) else { return nil }
    return Encoded(data: data, width: Int(target.width), height: Int(target.height))
  }
}

/// Shared audio session: play-and-record over the Bluetooth HFP route, so the glasses mic is the
/// input and "say" audio comes out of the glasses speakers. Falls back to the phone mic/speaker
/// when no headset is connected (useful with Mock Device Kit).
enum AudioRoute {
  static func activate() {
    let s = AVAudioSession.sharedInstance()
    do {
      if s.category != .playAndRecord || !s.categoryOptions.contains(.allowBluetoothHFP) {
        try s.setCategory(.playAndRecord, mode: .default, options: [.allowBluetoothHFP, .defaultToSpeaker])
      }
      try s.setActive(true)
    } catch {
      NSLog("[SVC] audio session error: \(error.localizedDescription)")
    }
    preferGlassesMic()
  }

  static func preferGlassesMic() {
    let s = AVAudioSession.sharedInstance()
    guard let bt = s.availableInputs?.first(where: { $0.portType == .bluetoothHFP }) else { return }
    if s.preferredInput?.uid != bt.uid {
      try? s.setPreferredInput(bt)
    }
  }

  static var isGlassesInput: Bool {
    AVAudioSession.sharedInstance().currentRoute.inputs.contains { $0.portType == .bluetoothHFP }
  }

  static var summary: String {
    let r = AVAudioSession.sharedInstance().currentRoute
    let ins = r.inputs.map { "\($0.portName) [\($0.portType.rawValue)]" }.joined(separator: ", ")
    let outs = r.outputs.map { "\($0.portName) [\($0.portType.rawValue)]" }.joined(separator: ", ")
    return "in: \(ins.isEmpty ? "—" : ins)\nout: \(outs.isEmpty ? "—" : outs)"
  }
}
