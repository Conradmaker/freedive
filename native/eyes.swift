// What is on the screen, at once: a ScreenCaptureKit stream that is open while Freedive works. macOS hands over up to 30 pictures a
// second and each is compared with the one before, so a look costs no capture (5 ms where a fresh one takes 100), and "has anything
// moved since?" is an answer, not two captures. Freedive's own windows are left out, but for those it names. Nothing is written
// anywhere: one picture, in memory.
//
// One JSON object a line comes in, one goes out; a picture follows its line as `bytes` raw BGRA bytes.
//   {"id":1,"cmd":"open","display":1,"width":1280,"height":800,"without":[pid],"but":[window]}
//   {"id":2,"cmd":"look","have":12}                 the picture, or "same" when it is still number 12
//   {"id":3,"cmd":"wait","since":12,"ms":400}       as soon as there is a later one; "still":120 as soon as nothing moved for that long.
//                                                   Something small that keeps moving in one place (a spinner, a caret) does not count for "still",
//                                                   nor does what lies outside "area":[x,y,w,h] (the window in front).
//   {"id":4,"cmd":"close"}
import CoreGraphics
import CoreMedia
import CoreVideo
import Foundation
@preconcurrency import ScreenCaptureKit

struct Ask: Decodable {
  let id: Int
  let cmd: String
  var display: UInt32?
  /// The largest window of this app, for tests that must see nothing but their own.
  var pid: Int32?
  var width: Int?
  var height: Int?
  var without: [Int32]?
  var but: [UInt32]?
  var have: Int?
  var since: Int?
  var still: Int?
  var ms: Int?
  var area: [Double]?
}

func nowMs() -> Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e6 }

let out = NSLock()
func reply(_ line: [String: Any], _ picture: Data? = nil) {
  guard var text = try? JSONSerialization.data(withJSONObject: line) else { return }
  text.append(0x0A)
  if let picture { text.append(picture) }
  out.lock()
  defer { out.unlock() }
  text.withUnsafeBytes { raw in
    var at = 0
    while at < raw.count {
      let wrote = write(1, raw.baseAddress! + at, raw.count - at)
      if wrote > 0 { at += wrote } else if errno != EINTR && errno != EAGAIN { exit(0) }
    }
  }
}

/// Everything here runs on one queue.
final class Eyes: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
  let queue = DispatchQueue(label: "eyes", qos: .userInteractive)
  private var stream: SCStream?
  private var latest: CVPixelBuffer?
  private var number = 0
  private var cameAt = 0.0
  /// When something moved that is more than a spinner, and where the last small thing did.
  private var movedAt = 0.0
  private var small: CGRect?
  private var area: CGRect?
  /// Where the last pictures differed from the ones before them, and when they came.
  private var moves: [(number: Int, at: Double, box: CGRect)] = []
  private var first: (() -> Void)?
  private struct Waiting { let id: Int; let since: Int; let still: Double?; let until: Double }
  private var waiting: [Waiting] = []

  func open(_ ask: Ask) async {
    // Asked, never prompted: without the permission the app takes its pictures the old way, and asks there.
    guard CGPreflightScreenCaptureAccess() else { return reply(["id": ask.id, "ok": false, "error": "not-allowed"]) }
    do {
      let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: ask.but?.isEmpty != false)
      let filter: SCContentFilter
      if let pid = ask.pid {
        let own = content.windows.filter { $0.owningApplication?.processID == pid && $0.windowLayer == 0 && $0.isOnScreen }
        guard let window = own.max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else { return reply(["id": ask.id, "ok": false, "error": "no-window"]) }
        filter = SCContentFilter(desktopIndependentWindow: window)
      } else {
        guard let display = content.displays.first(where: { $0.displayID == ask.display ?? CGMainDisplayID() }) else { return reply(["id": ask.id, "ok": false, "error": "no-display"]) }
        let (own, shown) = (Set(ask.without ?? []), Set(ask.but ?? []))
        filter = SCContentFilter(display: display, excludingApplications: content.applications.filter { own.contains($0.processID) }, exceptingWindows: content.windows.filter { shown.contains($0.windowID) })
      }
      let how = SCStreamConfiguration()
      how.width = max(16, ask.width ?? 1280)
      how.height = max(16, ask.height ?? 800)
      how.minimumFrameInterval = CMTime(value: 1, timescale: 30)
      how.pixelFormat = kCVPixelFormatType_32BGRA
      how.colorSpaceName = CGColorSpace.sRGB
      how.showsCursor = false
      if #available(macOS 14.0, *) { how.preservesAspectRatio = false }
      how.queueDepth = 4
      let next = SCStream(filter: filter, configuration: how, delegate: self)
      try next.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
      let old: SCStream? = queue.sync {
        let old = stream
        stream = next
        (latest, area) = (nil, nil)
        first = { reply(["id": ask.id, "ok": true]) }
        return old
      }
      try? await old?.stopCapture()
      try await next.startCapture()
      queue.asyncAfter(deadline: .now() + 2) { [self] in
        guard first != nil, stream === next else { return }
        first = nil
        reply(["id": ask.id, "ok": false, "error": "no-picture"])
      }
    } catch {
      queue.sync { stream = nil; latest = nil; first = nil }
      reply(["id": ask.id, "ok": false, "error": "\((error as NSError).code)"])
    }
  }

  func close(_ ask: Ask) async {
    let old: SCStream? = queue.sync {
      let old = stream
      (stream, latest, first) = (nil, nil, nil)
      return old
    }
    try? await old?.stopCapture()
    reply(["id": ask.id, "ok": true])
  }

  func look(_ ask: Ask) {
    guard let picture = latest else { return reply(["id": ask.id, "ok": false, "error": "closed"]) }
    var line: [String: Any] = ["id": ask.id, "ok": true, "seq": number, "age": Int(nowMs() - cameAt)]
    if ask.have == number { line["same"] = true; return reply(line) }
    CVPixelBufferLockBaseAddress(picture, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(picture, .readOnly) }
    let (width, height, stride) = (CVPixelBufferGetWidth(picture), CVPixelBufferGetHeight(picture), CVPixelBufferGetBytesPerRow(picture))
    guard let from = CVPixelBufferGetBaseAddress(picture) else { return reply(["id": ask.id, "ok": false, "error": "empty"]) }
    var bytes = Data(count: width * height * 4)
    bytes.withUnsafeMutableBytes { to in
      if stride == width * 4 { memcpy(to.baseAddress!, from, width * height * 4) }
      else { for row in 0..<height { memcpy(to.baseAddress! + row * width * 4, from + row * stride, width * 4) } }
    }
    (line["width"], line["height"], line["bytes"]) = (width, height, bytes.count)
    reply(line, bytes)
  }

  func wait(_ ask: Ask) {
    guard latest != nil else { return reply(["id": ask.id, "ok": false, "error": "closed"]) }
    if ask.still != nil {
      let inside = ask.area.flatMap { $0.count == 4 ? CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) : nil }
      // Another window is in front than the last time: what counts is when something moved in that one.
      if inside != area {
        (area, small) = (inside, nil)
        movedAt = (moves.last { inside?.intersects($0.box) != false } ?? moves.first)?.at ?? movedAt
      }
    }
    waiting.append(Waiting(id: ask.id, since: ask.since ?? number, still: ask.still.map(Double.init), until: nowMs() + Double(min(10_000, max(0, ask.ms ?? 500)))))
    answer()
  }

  /// Tells those who wait and are done; looks again when the next one can be.
  private func answer() {
    let now = nowMs()
    var next = Double.infinity
    waiting.removeAll { one in
      let calmAt = one.still.map { movedAt + $0 }
      let done = one.still == nil ? number > one.since : now >= calmAt!
      if done || now >= one.until {
        var line: [String: Any] = ["id": one.id, "ok": true, "seq": number, "moved": number > one.since, "done": done, "age": Int(now - cameAt)]
        let boxes = moves.filter { $0.number > one.since }.map(\.box)
        if let first = boxes.first {
          let all = boxes.dropFirst().reduce(first) { $0.union($1) }
          line["box"] = [Int(all.minX), Int(all.minY), Int(all.width), Int(all.height)]
        }
        reply(line)
        return true
      }
      next = min(next, one.until, calmAt ?? .infinity)
      return false
    }
    if next.isFinite { queue.asyncAfter(deadline: .now() + max(0.001, (next - now) / 1000)) { [self] in answer() } }
  }

  func stream(_ from: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
    guard type == .screen, from === stream, let picture = CMSampleBufferGetImageBuffer(sample),
      let info = (CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first,
      (info[.status] as? Int).flatMap(SCFrameStatus.init(rawValue:)) == .complete else { return }
    // A single window is reported as changed thirty times a second, whatever it shows (macOS 27).
    var box: CGRect?
    var near: CGRect?
    if let before = latest {
      guard let changed = Eyes.changed(before, picture) else { return }
      box = changed
      // The music video in the other window plays on: only what moves in the window in front says that it is not done.
      near = area.map { $0.contains(changed) ? changed : Eyes.changed(before, picture, within: $0) } ?? changed
    }
    latest = picture
    number += 1
    cameAt = nowMs()
    moves.append((number, cameAt, box ?? CGRect(x: 0, y: 0, width: CVPixelBufferGetWidth(picture), height: CVPixelBufferGetHeight(picture))))
    if moves.count > 120 { moves.removeFirst(60) }
    if box == nil { (movedAt, small) = (cameAt, nil) }
    if let near {
      let whole = area.map { $0.width * $0.height } ?? Double(CVPixelBufferGetWidth(picture) * CVPixelBufferGetHeight(picture))
      if near.width * near.height >= whole / 50 { (movedAt, small) = (cameAt, nil) } else {
        if small?.insetBy(dx: -16, dy: -16).contains(near) != true { movedAt = cameAt }
        small = near
      }
    }
    first?()
    first = nil
    answer()
  }

  /// Scaled down, the edge of a window trembles by a shade or two from picture to picture.
  @inline(__always) private static func alike(_ a: UInt32, _ b: UInt32) -> Bool {
    if a == b { return true }
    for shift in [UInt32(0), 8, 16] where abs(Int32((a >> shift) & 255) - Int32((b >> shift) & 255)) > 8 { return false }
    return true
  }

  /// The rectangle in which the two differ, nil when they are the same: 0.3 ms for a still screen of 1280 x 800.
  private static func changed(_ a: CVPixelBuffer, _ b: CVPixelBuffer, within: CGRect? = nil) -> CGRect? {
    let (width, height) = (CVPixelBufferGetWidth(a), CVPixelBufferGetHeight(a))
    guard width == CVPixelBufferGetWidth(b), height == CVPixelBufferGetHeight(b) else { return CGRect(x: 0, y: 0, width: width, height: height) }
    CVPixelBufferLockBaseAddress(a, .readOnly)
    CVPixelBufferLockBaseAddress(b, .readOnly)
    defer {
      CVPixelBufferUnlockBaseAddress(a, .readOnly)
      CVPixelBufferUnlockBaseAddress(b, .readOnly)
    }
    guard let one = CVPixelBufferGetBaseAddress(a), let two = CVPixelBufferGetBaseAddress(b) else { return nil }
    let (strideA, strideB) = (CVPixelBufferGetBytesPerRow(a), CVPixelBufferGetBytesPerRow(b))
    let part = CGRect(x: 0, y: 0, width: width, height: height).intersection(within ?? .infinite).integral
    guard !part.isEmpty else { return nil }
    let (from, to) = (Int(part.minX), Int(part.maxX))
    var (top, bottom, left, right) = (-1, -1, to, from)
    for y in Int(part.minY)..<Int(part.maxY) {
      let (p, q) = (one + y * strideA, two + y * strideB)
      if memcmp(p + from * 4, q + from * 4, (to - from) * 4) == 0 { continue }
      let (m, n) = (p.assumingMemoryBound(to: UInt32.self), q.assumingMemoryBound(to: UInt32.self))
      var x = from
      while x < to && alike(m[x], n[x]) { x += 1 }
      if x == to { continue }
      if top < 0 { top = y }
      bottom = y
      left = min(left, x)
      x = to
      while x > right && alike(m[x - 1], n[x - 1]) { x -= 1 }
      right = max(right, x)
    }
    return top < 0 ? nil : CGRect(x: left, y: top, width: max(1, right - left), height: bottom - top + 1)
  }

  func stream(_ from: SCStream, didStopWithError error: Error) {
    queue.async { [self] in
      guard from === stream else { return }
      (stream, latest, first) = (nil, nil, nil)
      for one in waiting { reply(["id": one.id, "ok": false, "error": "closed"]) }
      waiting = []
    }
  }
}

@main
struct Main {
  static func main() {
    signal(SIGPIPE, SIG_IGN)
    // Without it CoreGraphics is not set up in a plain command line program, and the filter asserts.
    _ = CGMainDisplayID()
    let eyes = Eyes()
    let read = JSONDecoder()
    Thread.detachNewThread {
      while let line = readLine() {
        guard let ask = try? read.decode(Ask.self, from: Data(line.utf8)) else { continue }
        switch ask.cmd {
        case "open": Task { await eyes.open(ask) }
        case "close": Task { await eyes.close(ask) }
        case "look": eyes.queue.async { eyes.look(ask) }
        case "wait": eyes.queue.async { eyes.wait(ask) }
        default: reply(["id": ask.id, "ok": false, "error": "unknown-cmd"])
        }
      }
      // The app is gone.
      exit(0)
    }
    RunLoop.main.run()
  }
}
