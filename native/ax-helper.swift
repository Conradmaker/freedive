// Freedive native macOS Accessibility helper (`freedive-ax`).
// Resident JSONL stdin/stdout bridge for sub-15ms frontmost-app inspection,
// deep AX element grounding (including Chrome/Electron web DOM via AXManualAccessibility),
// direct AXPress/AXFocus actions without cursor stealing, and fast NSRunningApplication activation.
// Security: never reads or descends into AXSecureTextField elements.
import AppKit
import ApplicationServices
import AudioToolbox
import CoreAudio
import Foundation

struct HelperRequest: Decodable {
  let id: Int
  let cmd: String
  let pid: Int32?
  let excludePid: Int32?
  let app: String?
  let handle: String?
  /** "set": what a slider or stepper is set to, "70" or "70%". */
  let value: String?
  let maxControls: Int?
  let maxNodes: Int?
  /** "reveal": what the control is called. */
  let label: String?
  /** "reveal": words of the row it stands in, where every row has a control of that name. */
  let near: String?
  /** "links": the listed ones asked about by handle, and those out of view by name. */
  let handles: [String]?
  let labels: [String]?
  /** "links": the address of the page they stand in as well. */
  let page: Bool?
  /** "press": only when something else lies over the middle of the control. */
  let onlyCovered: Bool?
  /** "press": not after this (ms since 1970): by then a click was made instead. */
  let before: Double?
  /** "menu-press": the command's titles from the menu bar down, as "menu" gave them. "names": where the apps are. */
  let path: [String]?
  /** "windows-at": the places asked about, [x, y] each, in screen points from the top left of the main display. */
  let points: [[Double]]?
  /**
   * "windows-at": windows that let clicks through (Freedive's own drawing layer), by window number.
   * "playing", "sound": processes whose sound does not count (Freedive's own voice).
   */
  let ignore: [Int]?
  /** "sound": what to do, as `systemKeys` names it. */
  let key: String?
  /** "sound": how many presses, or the volume to set (0-100). */
  let amount: Int?
}

/** The keyboard's own keys for sound, light and what plays, by the number IOKit gives them (ev_keymap.h). */
let systemKeys: [String: Int] = [
  "volume-up": 0, "volume-down": 1, "brightness-up": 2, "brightness-down": 3, "play": 16, "pause": 16, "next-track": 17, "previous-track": 18
]

/** Presses one of them as the keyboard does, so macOS shows it and whatever plays now hears it, whichever app is in front. */
func pressSystemKey(_ key: Int) -> Bool {
  for (state, flags) in [(0xa, 0xa00), (0xb, 0xb00)] {
    let event = NSEvent.otherEvent(
      with: .systemDefined, location: .zero, modifierFlags: NSEvent.ModifierFlags(rawValue: UInt(flags)), timestamp: 0, windowNumber: 0,
      context: nil, subtype: 8, data1: (key << 16) | (state << 8), data2: -1)
    guard let made = event?.cgEvent else { return false }
    made.post(tap: .cghidEventTap)
  }
  return true
}

/** The speakers sound comes out of now: their volume and whether they are muted, read and set. */
struct Speakers {
  let device: AudioObjectID
  private static func at(_ selector: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: scope, mElement: kAudioObjectPropertyElementMain)
  }
  private var volumeAt = Speakers.at(kAudioHardwareServiceDeviceProperty_VirtualMainVolume, kAudioObjectPropertyScopeOutput)
  private var muteAt = Speakers.at(kAudioDevicePropertyMute, kAudioObjectPropertyScopeOutput)

  init?() {
    var which = Speakers.at(kAudioHardwarePropertyDefaultOutputDevice)
    var found = AudioObjectID(0)
    var size = UInt32(MemoryLayout<AudioObjectID>.size)
    guard AudioObjectGetPropertyData(AudioObjectID(kAudioObjectSystemObject), &which, 0, nil, &size, &found) == noErr, found != 0 else { return nil }
    device = found
  }

  var volume: Int? {
    var at = volumeAt
    var value: Float32 = 0
    var size = UInt32(MemoryLayout<Float32>.size)
    return AudioObjectGetPropertyData(device, &at, 0, nil, &size, &value) == noErr ? Int((value * 100).rounded()) : nil
  }

  func setVolume(_ percent: Int) -> Bool {
    var at = volumeAt
    var value = Float32(min(100, max(0, percent))) / 100
    return AudioObjectSetPropertyData(device, &at, 0, nil, UInt32(MemoryLayout<Float32>.size), &value) == noErr
  }

  var muted: Bool? {
    var at = muteAt
    var value: UInt32 = 0
    var size = UInt32(MemoryLayout<UInt32>.size)
    return AudioObjectGetPropertyData(device, &at, 0, nil, &size, &value) == noErr ? value == 1 : nil
  }

  func setMuted(_ on: Bool) -> Bool {
    var at = muteAt
    var value: UInt32 = on ? 1 : 0
    return AudioObjectSetPropertyData(device, &at, 0, nil, UInt32(MemoryLayout<UInt32>.size), &value) == noErr
  }
}

/**
 * Louder, quieter, mute, pause, next song: done here, with no app in front of it. What was so already is left alone
 * ("already"): the key that pauses also starts what is paused.
 */
func sound(req: HelperRequest) -> [String: Any] {
  let speakers = Speakers()
  let ignore = Set((req.ignore ?? []).map(pid_t.init))
  func now(_ more: [String: Any]) -> [String: Any] {
    var out: [String: Any] = ["id": req.id]
    if let volume = speakers?.volume { out["volume"] = volume }
    if let muted = speakers?.muted { out["muted"] = muted }
    return out.merging(more) { $1 }
  }
  switch req.key ?? "" {
  case "state":
    return now(["ok": true].merging(playing(ignore: ignore).filter { $0.key == "playing" }) { $1 })
  case "mute", "unmute":
    let on = req.key == "mute"
    guard let speakers, let muted = speakers.muted else { return now(["ok": false, "error": "no-mute"]) }
    if muted == on { return now(["ok": true, "already": true]) }
    return now(["ok": speakers.setMuted(on)])
  case "volume-to":
    guard let speakers, let percent = req.amount, speakers.volume != nil else { return now(["ok": false, "error": "no-volume"]) }
    if percent > 0, speakers.muted == true { _ = speakers.setMuted(false) }
    return now(["ok": speakers.setVolume(percent)])
  case "play", "pause":
    // Without the list of who plays (macOS before 14.2) the key could do the opposite.
    guard let plays = playing(ignore: ignore)["playing"] as? Bool else { return now(["ok": false, "error": "unknown"]) }
    // macOS says "plays" for some ten seconds after a pause: `amount` 1 is a caller who paused it and knows better.
    if plays == (req.key == "play"), req.amount != 1 { return now(["ok": true, "already": true]) }
    return now(["ok": pressSystemKey(systemKeys["play"]!)])
  default:
    guard let key = systemKeys[req.key ?? ""] else { return now(["ok": false, "error": "unknown-key"]) }
    for press in 0..<min(16, max(1, req.amount ?? 1)) {
      if press > 0 { usleep(12_000) }
      guard pressSystemKey(key) else { return now(["ok": false, "error": "not-sent"]) }
    }
    return now(["ok": true])
  }
}

/** Whether an app other than these plays sound now: a song goes into the microphone too. Says only yes or no, never which app. */
func playing(ignore: Set<pid_t>) -> [String: Any] {
  func address(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
    AudioObjectPropertyAddress(mSelector: selector, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  }
  func number<T: FixedWidthInteger>(_ object: AudioObjectID, _ selector: AudioObjectPropertySelector, _: T.Type) -> T? {
    var at = address(selector)
    var value: T = 0
    var size = UInt32(MemoryLayout<T>.size)
    return AudioObjectGetPropertyData(object, &at, 0, nil, &size, &value) == noErr ? value : nil
  }
  guard #available(macOS 14.2, *) else { return ["ok": false, "error": "macOS 14.2 needed"] }
  var list = address(kAudioHardwarePropertyProcessObjectList)
  var size: UInt32 = 0
  let system = AudioObjectID(kAudioObjectSystemObject)
  guard AudioObjectGetPropertyDataSize(system, &list, 0, nil, &size) == noErr else { return ["ok": false, "error": "no list of apps with sound"] }
  var objects = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(system, &list, 0, nil, &size, &objects) == noErr else { return ["ok": false, "error": "no list of apps with sound"] }
  let playing = objects.contains { object in
    guard number(object, kAudioProcessPropertyIsRunningOutput, UInt32.self) == 1, let pid = number(object, kAudioProcessPropertyPID, pid_t.self) else { return false }
    return !ignore.contains(pid)
  }
  return ["ok": true, "playing": playing]
}

let interactiveRoles: Set<String> = [
  "AXButton",
  "AXTextField",
  "AXTextArea",
  "AXSearchField",
  "AXComboBox",
  "AXLink",
  "AXMenuItem",
  "AXMenuBarItem",
  "AXMenuButton",
  "AXCheckBox",
  "AXRadioButton",
  "AXTab",
  "AXTabButton",
  "AXPopUpButton",
  "AXSlider",
  "AXSwitch",
  "AXIncrementor",
  "AXDisclosureTriangle"
]

/**
 * What a page makes clickable without saying that it is a control: a `div` or a line of text with a click handler. The main menu
 * of musinsa.com is thirteen of them (2026-12-23), none was listed, and the brain aimed by eye. The browser does give those a
 * press action; asking costs 1.4-4.1 ms a screen.
 */
let plainRoles: Set<String> = ["AXGroup", "AXStaticText", "AXImage", "AXHeading", "AXCell", "AXList"]
let maxPlain = 120

/**
 * A page whose clicks are all handled in one place (React) gives its `div`s no press action. What the page itself calls a
 * button is one all the same: "DropDown__Button-sc-a79266ca-1", "btn_sort", "sortTrigger"; not "btn-group", "ButtonWrapper".
 */
func saysButton(_ classes: [String]) -> Bool {
  let around: Set<String> = ["group", "groups", "wrap", "wrapper", "area", "box", "container", "list", "bar", "row", "set", "inner", "text", "icon", "label", "content"]
  return classes.contains { whole in
    let name = whole.range(of: "-sc-").map { String(whole[..<$0.lowerBound]) } ?? whole
    guard name.count <= 60 else { return false }
    var words: [String] = [""]
    for letter in name {
      if !letter.isLetter { words.append("") } else if letter.isUppercase, let last = words.last?.last, last.isLowercase { words.append(String(letter)) } else { words[words.count - 1].append(letter) }
    }
    let plain = words.filter { !$0.isEmpty }.map { $0.lowercased() }
    let isButton: (String) -> Bool = { $0 == "button" || $0 == "btn" || $0 == "trigger" }
    guard let first = plain.first, let last = plain.last, !around.contains(last) else { return false }
    return isButton(last) || (first != "trigger" && isButton(first) && plain.count <= 3 && !plain.contains(where: around.contains))
  }
}

func mayBePlainControl(_ role: String, _ frame: CGRect) -> Bool {
  plainRoles.contains(role) && frame.width >= 8 && frame.height >= 8 && frame.height <= 140 && frame.width <= 640
}

let textEntryRoles: Set<String> = [
  "AXTextField",
  "AXTextArea",
  "AXSearchField",
  "AXComboBox"
]

/** Controls with an on/off value (AXValue 0 or 1); a mixed checkbox (2) has no single state. */
let toggleRoles: Set<String> = ["AXCheckBox", "AXRadioButton", "AXSwitch"]

/**
 * On or off for a toggle (checkbox, switch, radio), read from its AXValue; nil when it has none. An AppKit
 * NSSwitch is an AXButton with the AXSwitch subrole (SwiftUI's is an AXCheckBox with it): a toggle too.
 */
func toggleState(_ el: AXUIElement, role: String, subrole: String) -> Bool? {
  guard toggleRoles.contains(role) || subrole == "AXSwitch", let ref = copyAttr(el, kAXValueAttribute as String), let n = ref as? NSNumber else {
    return nil
  }
  switch n.intValue {
  case 0: return false
  case 1: return true
  default: return nil
  }
}

var manualAxEnabledPids = Set<pid_t>()
var handleGen: Int = 0
var elementHandles: [String: AXUIElement] = [:]
/// The links of the page last listed whole, in view or not.
var pageLinkHandles: [String: AXUIElement] = [:]
/// The field that was last given the cursor, kept longer than a listing: whether it is still there tells a page that put another in its place.
var writtenIn: (handle: String, el: AXUIElement)?
/// The link or button last scrolled to, whatever has been listed since.
let revealedHandle = "revealed"

func copyAttr(_ el: AXUIElement, _ name: String) -> CFTypeRef? {
  var ref: CFTypeRef?
  let err = AXUIElementCopyAttributeValue(el, name as CFString, &ref)
  return err == .success ? ref : nil
}

func stringAttr(_ el: AXUIElement, _ name: String) -> String? {
  guard let ref = copyAttr(el, name) else { return nil }
  if let s = ref as? String {
    let trimmed = s.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? nil : trimmed
  }
  return nil
}

func pointAttr(_ el: AXUIElement, _ name: String) -> CGPoint? {
  guard let ref = copyAttr(el, name), CFGetTypeID(ref) == AXValueGetTypeID() else { return nil }
  let axVal = ref as! AXValue
  var pt = CGPoint.zero
  return AXValueGetValue(axVal, .cgPoint, &pt) ? pt : nil
}

func sizeAttr(_ el: AXUIElement, _ name: String) -> CGSize? {
  guard let ref = copyAttr(el, name), CFGetTypeID(ref) == AXValueGetTypeID() else { return nil }
  let axVal = ref as! AXValue
  var sz = CGSize.zero
  return AXValueGetValue(axVal, .cgSize, &sz) ? sz : nil
}

func childrenAttr(_ el: AXUIElement) -> [AXUIElement] {
  if let visible = copyAttr(el, "AXVisibleChildren") as? [AXUIElement], !visible.isEmpty {
    return visible
  }
  if let children = copyAttr(el, kAXChildrenAttribute as String) as? [AXUIElement] {
    return children
  }
  return []
}

func hasPressAction(_ el: AXUIElement) -> Bool {
  var namesRef: CFArray?
  guard AXUIElementCopyActionNames(el, &namesRef) == .success,
        let names = namesRef as? [String] else {
    return false
  }
  return names.contains(kAXPressAction as String)
}

func isSecureElement(_ el: AXUIElement) -> Bool {
  let role = stringAttr(el, kAXRoleAttribute as String) ?? ""
  if role == "AXSecureTextField" { return true }
  let subrole = stringAttr(el, kAXSubroleAttribute as String) ?? ""
  return subrole == "AXSecureTextField"
}

/// A field that shows text and takes none: on many shop pages the search box is one, and a click on it opens the real one.
func takesNoText(_ el: AXUIElement, role: String) -> Bool {
  guard role == "AXTextField" || role == "AXSearchField" || role == "AXComboBox" else { return false }
  var settable = DarwinBoolean(true)
  return AXUIElementIsAttributeSettable(el, kAXValueAttribute as CFString, &settable) == .success && !settable.boolValue
}

func focusedElementInfo(appEl: AXUIElement?) -> [String: Any]? {
  let target = appEl ?? AXUIElementCreateSystemWide()
  guard let focusedRef = copyAttr(target, kAXFocusedUIElementAttribute as String),
        CFGetTypeID(focusedRef) == AXUIElementGetTypeID() else {
    return nil
  }
  let el = focusedRef as! AXUIElement
  let rawRole = stringAttr(el, kAXRoleAttribute as String) ?? ""
  let secure = isSecureElement(el)
  let cleanRole = rawRole.hasPrefix("AX") ? String(rawRole.dropFirst(2)) : rawRole
  let editable = !secure && textEntryRoles.contains(rawRole)
  var info: [String: Any] = [
    "role": cleanRole.isEmpty ? "Unknown" : cleanRole,
    "editable": editable,
    "secure": secure
  ]
  if !secure, let label = labelFor(el, role: rawRole) {
    info["label"] = String(label.prefix(64))
  }
  if editable && takesNoText(el, role: rawRole) { info["readOnly"] = true }
  return info
}

func isSecureFocused(appEl: AXUIElement?) -> Bool {
  let target = appEl ?? AXUIElementCreateSystemWide()
  guard let focusedRef = copyAttr(target, kAXFocusedUIElementAttribute as String),
        CFGetTypeID(focusedRef) == AXUIElementGetTypeID() else {
    return false
  }
  return isSecureElement(focusedRef as! AXUIElement)
}

@discardableResult
func enableManualAccessibility(pid: pid_t, appEl: AXUIElement) -> Bool {
  if manualAxEnabledPids.contains(pid) { return false }
  AXUIElementSetAttributeValue(appEl, "AXManualAccessibility" as CFString, kCFBooleanTrue)
  AXUIElementSetAttributeValue(appEl, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
  manualAxEnabledPids.insert(pid)
  if manualAxEnabledPids.count > 64 {
    manualAxEnabledPids.removeAll(keepingCapacity: true)
  }
  return true
}

let ignoredOverlayOwners: Set<String> = [
  "freedive",
  "window server",
  "dock",
  "notification center",
  "control center",
  "systemuiserver"
]

func isExcludedApp(_ app: NSRunningApplication, excludePid: Int32?) -> Bool {
  if let ex = excludePid, ex > 0, app.processIdentifier == ex { return true }
  let lower = (app.localizedName ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  // "Electron" is Freedive's own name while it is developed, and that of every other Electron app then too: with a
  // process number to go by, the name says nothing. Taken for Freedive, the app behind it was read and named instead.
  return lower == "freedive" || (lower == "electron" && (excludePid ?? 0) <= 0)
}

/** Finds the frontmost normal window's application behind Freedive so Ctrl+Space panel focus never hides the target app. */
func frontmostNonExcludedApp(excludePid: Int32?) -> NSRunningApplication? {
  guard let rawList = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    return nil
  }
  for info in rawList {
    let layer = (info[kCGWindowLayer as String] as? NSNumber)?.intValue ?? -1
    if layer != 0 { continue }
    guard let pidNum = info[kCGWindowOwnerPID as String] as? NSNumber else { continue }
    let pid = pid_t(pidNum.int32Value)
    if let ex = excludePid, ex > 0, pid == ex { continue }
    let owner = (info[kCGWindowOwnerName as String] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    if ignoredOverlayOwners.contains(owner) { continue }
    if let bounds = info[kCGWindowBounds as String] as? [String: Any],
       let w = (bounds["Width"] as? NSNumber)?.doubleValue,
       let h = (bounds["Height"] as? NSNumber)?.doubleValue,
       (w < 40 || h < 40) {
      continue
    }
    if let app = NSRunningApplication(processIdentifier: pid), !isExcludedApp(app, excludePid: excludePid) {
      return app
    }
  }
  return nil
}

/**
 * Whose window a click at each point would reach, front to back down to the first ordinary one. Only owners, never
 * titles: Freedive's own window counted as in the way whenever it was open, also from behind the browser, and
 * twenty-eight clicks in one session were skipped for it (2026-12-23).
 */
func windowsAt(req: HelperRequest) -> [String: Any] {
  guard let points = req.points, !points.isEmpty,
        let rawList = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else {
    return ["id": req.id, "ok": false, "error": "no-windows"]
  }
  let ignored = Set(req.ignore ?? [])
  var bundles: [pid_t: String] = [:]
  var files: [pid_t: String] = [:]
  var out: [[[String: Any]]] = []
  for point in points {
    var stack: [[String: Any]] = []
    guard point.count == 2 else {
      out.append(stack)
      continue
    }
    let at = CGPoint(x: point[0], y: point[1])
    for info in rawList {
      let number = (info[kCGWindowNumber as String] as? NSNumber)?.intValue ?? 0
      if ignored.contains(number) { continue }
      if let alpha = (info[kCGWindowAlpha as String] as? NSNumber)?.doubleValue, alpha <= 0.01 { continue }
      guard let pidNum = info[kCGWindowOwnerPID as String] as? NSNumber,
            let dict = info[kCGWindowBounds as String] as? NSDictionary,
            let rect = CGRect(dictionaryRepresentation: dict), rect.contains(at) else { continue }
      let layer = (info[kCGWindowLayer as String] as? NSNumber)?.intValue ?? 0
      let pid = pid_t(pidNum.int32Value)
      if bundles[pid] == nil {
        let app = NSRunningApplication(processIdentifier: pid)
        bundles[pid] = app?.bundleIdentifier ?? ""
        files[pid] = app?.bundleURL?.deletingPathExtension().lastPathComponent ?? ""
      }
      stack.append([
        "pid": Int(pid),
        "owner": info[kCGWindowOwnerName as String] as? String ?? "",
        "bundleId": bundles[pid] ?? "",
        "file": files[pid] ?? "",
        "layer": layer
      ])
      if layer == 0 || stack.count >= 12 { break }
    }
    out.append(stack)
  }
  return ["id": req.id, "ok": true, "stacks": out]
}

func frontWindowOf(_ appEl: AXUIElement) -> AXUIElement? {
  if let focused = copyAttr(appEl, kAXFocusedWindowAttribute as String),
     CFGetTypeID(focused) == AXUIElementGetTypeID() {
    return (focused as! AXUIElement)
  }
  if let windows = copyAttr(appEl, kAXWindowsAttribute as String) as? [AXUIElement],
     let first = windows.first {
    return first
  }
  return nil
}

func appMetadata(targetPid: Int32?, excludePid: Int32?) -> (app: NSRunningApplication?, appEl: AXUIElement?, info: [String: Any]?, secure: Bool, focused: [String: Any]?) {
  var running: NSRunningApplication?
  if let pid = targetPid, pid > 0 {
    running = NSRunningApplication(processIdentifier: pid)
  } else {
    let front = NSWorkspace.shared.frontmostApplication
    if let front = front, isExcludedApp(front, excludePid: excludePid) {
      running = frontmostNonExcludedApp(excludePid: excludePid) ?? front
    } else {
      running = front
    }
  }
  guard let app = running else {
    let focused = focusedElementInfo(appEl: nil)
    return (nil, nil, nil, isSecureFocused(appEl: nil), focused)
  }
  let pid = app.processIdentifier
  let appEl = AXUIElementCreateApplication(pid)
  // Cap per-call AX IPC to 80ms (Freefall/Opensky) so one hung tab/app cannot stall the helper.
  AXUIElementSetMessagingTimeout(appEl, 0.08)
  let focused = focusedElementInfo(appEl: appEl)
  let secure = (focused?["secure"] as? Bool) ?? isSecureFocused(appEl: appEl)
  let name = app.localizedName ?? ""
  var info: [String: Any] = [
    "name": name,
    "pid": Int(pid)
  ]
  if let bundleId = app.bundleIdentifier {
    info["bundleId"] = bundleId
  }
  // On a Korean Mac it is "메모" that is in front; the list of installed apps, and whoever opened it, call it "Notes".
  if let file = app.bundleURL?.deletingPathExtension().lastPathComponent, file != name { info["file"] = file }
  if let win = frontWindowOf(appEl) {
    if let title = stringAttr(win, kAXTitleAttribute as String) {
      info["title"] = title
    }
    if let pos = pointAttr(win, kAXPositionAttribute as String),
       let sz = sizeAttr(win, kAXSizeAttribute as String),
       sz.width > 0, sz.height > 0 {
      info["bounds"] = [
        "x": pos.x,
        "y": pos.y,
        "width": sz.width,
        "height": sz.height
      ]
    }
  }
  return (app, appEl, info, secure, focused)
}

/// Controls whose value is a setting, not something typed: a pop-up's chosen item, a slider's position.
let settingValueRoles: Set<String> = [
  "AXPopUpButton", "AXSlider", "AXValueIndicator", "AXLevelIndicator", "AXProgressIndicator", "AXIncrementor"
]

/** A setting's current value, short (open-skydive lists `= "value"`); never read from text entry fields. */
func settingValue(_ el: AXUIElement) -> String? {
  guard let raw = copyAttr(el, kAXValueAttribute as String) else { return nil }
  if let text = raw as? String {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? nil : String(trimmed.prefix(40))
  }
  if let number = raw as? NSNumber {
    let value = number.doubleValue
    return value == value.rounded() && abs(value) < 1e9 ? String(Int(value)) : String(format: "%.2f", value)
  }
  return nil
}

let childTextRoles: Set<String> = [
  "AXRow",
  "AXButton",
  "AXLink",
  "AXTab",
  "AXTabButton",
  "AXMenuItem",
  "AXPopUpButton"
]

func labelFor(_ el: AXUIElement, role: String) -> String? {
  if let title = stringAttr(el, kAXTitleAttribute as String) { return title }
  if let desc = stringAttr(el, kAXDescriptionAttribute as String) { return desc }
  // SwiftUI controls (System Settings' switches and pop-ups) carry no title of their own: their label is a
  // separate text the control points to, the one VoiceOver reads.
  if let linked = copyAttr(el, kAXTitleUIElementAttribute as String), CFGetTypeID(linked) == AXUIElementGetTypeID() {
    let text = linked as! AXUIElement
    if let value = stringAttr(text, kAXValueAttribute as String) ?? stringAttr(text, kAXTitleAttribute as String) {
      return value
    }
  }
  // List rows and Chromium/Electron buttons/links/tabs often hold their visible text in a child AXStaticText.
  if childTextRoles.contains(role), let nested = firstText(in: el) { return nested }
  if let placeholder = stringAttr(el, "AXPlaceholderValue") { return placeholder }
  if let help = stringAttr(el, kAXHelpAttribute as String) { return help }
  // Never read AXValue of text entry fields (avoid leaking user-typed secrets/drafts).
  if !textEntryRoles.contains(role), let val = stringAttr(el, kAXValueAttribute as String) {
    return val
  }
  return nil
}

/**
 * A name from the identifier a developer gave an unlabelled button ("playPauseButton" → "play pause button"), so an
 * icon with no label at all can still be listed. Generated ones ("_NS:42", "a1b2c3") say nothing.
 */
func identifierName(_ el: AXUIElement) -> String? {
  guard let id = stringAttr(el, kAXIdentifierAttribute as String), id.count <= 40, !id.hasPrefix("_"),
        id.range(of: "^[A-Za-z][A-Za-z_\\- ]*$", options: .regularExpression) != nil else { return nil }
  let spaced = id.replacingOccurrences(of: "([a-z])([A-Z])", with: "$1 $2", options: .regularExpression)
    .replacingOccurrences(of: "[_\\-]+", with: " ", options: .regularExpression)
  let words = spaced.lowercased().split(separator: " ")
  return words.contains { $0.count >= 4 } ? words.joined(separator: " ") : nil
}

/** The first static text under a row, in a short walk that never enters a text field. */
func firstText(in row: AXUIElement) -> String? {
  var stack = childrenAttr(row).reversed() as [AXUIElement]
  var seen = 0
  while let el = stack.popLast(), seen < 16 {
    seen += 1
    let role = stringAttr(el, kAXRoleAttribute as String) ?? ""
    if textEntryRoles.contains(role) || role == "AXSecureTextField" { continue }
    if role == "AXStaticText", let text = stringAttr(el, kAXValueAttribute as String) { return text }
    stack.append(contentsOf: childrenAttr(el).reversed())
  }
  return nil
}

/// What a clickable part of a page is called: the first words in it, else the name of the picture it is.
func plainNameOf(_ el: AXUIElement, role: String) -> String? {
  if role == "AXStaticText", let own = stringAttr(el, kAXValueAttribute as String) { return own }
  var stack = childrenAttr(el).reversed() as [AXUIElement]
  var picture: String?
  var seen = 0
  while let one = stack.popLast(), seen < 16 {
    seen += 1
    let role = stringAttr(one, kAXRoleAttribute as String) ?? ""
    if textEntryRoles.contains(role) || role == "AXSecureTextField" { return nil }
    if role == "AXStaticText", let text = stringAttr(one, kAXValueAttribute as String) { return text }
    if role == "AXImage", picture == nil { picture = stringAttr(one, kAXDescriptionAttribute as String) ?? stringAttr(one, kAXTitleAttribute as String) }
    stack.append(contentsOf: childrenAttr(one).reversed())
  }
  return picture
}

/// Of the clickable parts that are no controls: not a card around real controls, not a piece of one, and of two of one name the inner one.
func withoutWrappers(_ listed: [[String: Any]]) -> [[String: Any]] {
  func box(_ entry: [String: Any]) -> CGRect {
    let (w, h) = (entry["width"] as? CGFloat ?? 0, entry["height"] as? CGFloat ?? 0)
    return CGRect(x: (entry["cx"] as? CGFloat ?? 0) - w / 2, y: (entry["cy"] as? CGFloat ?? 0) - h / 2, width: w, height: h)
  }
  let boxes = listed.map(box)
  let plain = listed.indices.filter { listed[$0]["plain"] != nil }
  guard !plain.isEmpty else { return listed }
  func middle(_ index: Int) -> CGPoint { CGPoint(x: boxes[index].midX, y: boxes[index].midY) }
  func area(_ index: Int) -> CGFloat { boxes[index].width * boxes[index].height }
  var out = Set<Int>()
  for one in plain {
    var inner = 0
    var small = 0
    for other in listed.indices where other != one {
      let isPlain = listed[other]["plain"] != nil
      let holds = boxes[one].contains(middle(other)) && area(one) >= area(other)
      // One line with a small button at its end is a thing of its own: "무신사 추천순" and its arrow "펼치기" (12 px).
      if !isPlain, holds, small == 0, boxes[one].height <= 48, boxes[other].width * 3 <= boxes[one].width,
         plainName(listed[one]["label"] as? String ?? "") != plainName(listed[other]["label"] as? String ?? "") { small += 1; continue }
      if !isPlain, listed[other]["page"] as? Bool == true, holds || boxes[other].contains(middle(one)) { out.insert(one); break }
      guard isPlain, holds, area(one) > area(other) || one < other else { continue }
      inner += 1
      if inner > 1 || plainName(listed[one]["label"] as? String ?? "") == plainName(listed[other]["label"] as? String ?? "") { out.insert(one); break }
    }
  }
  return listed.indices.filter { !out.contains($0) }.map { index in
    var entry = listed[index]
    entry["plain"] = nil
    return entry
  }
}

/// A checkbox or a switch with no name at all (a to-do list on the web): the text on its line, which is what a person calls it.
func textBeside(_ el: AXUIElement) -> String? {
  // Out of view a browser gives no place: then it is the first text of the line it is alone in.
  let own = frameOf(el)
  var holder = el
  for _ in 0..<3 {
    guard let parent = parentOf(holder) else { return nil }
    let children = childrenAttr(parent)
    if children.count > 8 { return CFEqual(holder, el) ? own.flatMap { textAfter(el, $0, children) } : nil }
    var stack = children.reversed() as [AXUIElement]
    var toggles = 0
    var found: String?
    var seen = 0
    while let one = stack.popLast(), seen < 24 {
      seen += 1
      let role = stringAttr(one, kAXRoleAttribute as String) ?? ""
      if textEntryRoles.contains(role) || role == "AXSecureTextField" { continue }
      if toggleRoles.contains(role) { toggles += 1; continue }
      if role == "AXStaticText" {
        if found == nil, own.map({ own in frameOf(one).map { $0.maxY > own.minY && $0.minY < own.maxY } ?? false }) ?? true { found = stringAttr(one, kAXValueAttribute as String) }
        continue
      }
      stack.append(contentsOf: childrenAttr(one).reversed())
    }
    // Two of them share this text: it names neither.
    if toggles > 1 { return nil }
    if let found = found { return found }
    holder = parent
  }
  return nil
}

/// The same in a long run of boxes and words, with no line of the list around them: what comes right after the box, on its line.
func textAfter(_ el: AXUIElement, _ own: CGRect, _ around: [AXUIElement]) -> String? {
  guard let at = around.firstIndex(where: { CFEqual($0, el) }) else { return nil }
  for next in around[(at + 1)...].prefix(2) {
    var stack = [next]
    while let one = stack.popLast() {
      let role = stringAttr(one, kAXRoleAttribute as String) ?? ""
      if role == "AXStaticText" {
        guard let said = stringAttr(one, kAXValueAttribute as String), said.contains(where: { $0.isLetter }), said.count <= 80 else { continue }
        guard let place = frameOf(one), place.maxY > own.minY, place.minY < own.maxY, place.minX >= own.maxX - 1 else { return nil }
        return said
      }
      if interactiveRoles.contains(role) { return nil }
      stack.append(contentsOf: childrenAttr(one).prefix(4).reversed())
    }
  }
  return nil
}

/// The words before a text field that carries no name of its own ("이름 | [    ]" in a table, a line above the box): on its line to
/// the left, or right above it, with no other control between them. Without it the row was pressed in its middle, beside the box.
func fieldBeside(_ el: AXUIElement) -> String? {
  guard let own = frameOf(el) else { return nil }
  var holder = el
  for _ in 0..<4 {
    guard let parent = parentOf(holder) else { return nil }
    let around = childrenAttr(parent)
    guard let at = around.firstIndex(where: { CFEqual($0, holder) }) else { return nil }
    for before in around[..<at].reversed().prefix(3) {
      // From its end: what stands nearest to the field first.
      var stack = [before]
      var seen = 0
      while let one = stack.popLast(), seen < 12 {
        seen += 1
        let role = stringAttr(one, kAXRoleAttribute as String) ?? ""
        if interactiveRoles.contains(role) || role == "AXSecureTextField" { return nil }
        if role == "AXStaticText" {
          guard let said = stringAttr(one, kAXValueAttribute as String), said.contains(where: { $0.isLetter }) else { continue }
          guard said.count <= 40, let place = frameOf(one) else { return nil }
          let left = place.maxX <= own.minX + 4 && place.maxY > own.minY && place.minY < own.maxY
          let above = place.maxY <= own.minY + 4 && own.minY - place.maxY < 30 && place.minX < own.maxX && place.maxX > own.minX
          return left || above ? said : nil
        }
        stack.append(contentsOf: childrenAttr(one))
      }
    }
    holder = parent
  }
  return nil
}

func frameOf(_ el: AXUIElement) -> CGRect? {
  guard let pos = pointAttr(el, kAXPositionAttribute as String), let sz = sizeAttr(el, kAXSizeAttribute as String),
        sz.width > 0, sz.height > 0 else { return nil }
  return CGRect(origin: pos, size: sz)
}

/** An element as a key: the same control reached twice is one control. */
struct AxRef: Hashable {
  let el: AXUIElement
  static func == (a: AxRef, b: AxRef) -> Bool { CFEqual(a.el, b.el) }
  func hash(into hasher: inout Hasher) { hasher.combine(CFHash(el)) }
}

/// Everything the walk needs to know about an element in one round trip; asked one by one it took 5-12.
/// Never the value: only `labelFor` and `settingValue` read that, and not from text fields.
let nodeAttributes = ["AXRole", "AXSubrole", "AXPosition", "AXSize", "AXTitle", "AXDescription", "AXEnabled"]
/// A web page has no rows kept out of its tree, so its children are asked for at once.
let pageNodeAttributes = (nodeAttributes + ["AXChildren"]) as CFArray
let windowNodeAttributes = (nodeAttributes + ["AXVisibleChildren"]) as CFArray
let placeAttributes = ["AXPosition", "AXSize"] as CFArray
let childlessRoles: Set<String> = ["AXStaticText", "AXImage"]

func attributesOf(_ el: AXUIElement, _ names: CFArray) -> [Any]? {
  var ref: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(el, names, AXCopyMultipleAttributeOptions(rawValue: 0), &ref) == .success,
        let got = ref as? [Any], got.count == CFArrayGetCount(names) else { return nil }
  return got
}

/// `flat`: also what a browser has cut down to a line, because it is out of view (see `hasSize`).
func frameFrom(_ position: Any, _ size: Any, flat: Bool = false) -> CGRect? {
  let (p, s) = (position as CFTypeRef, size as CFTypeRef)
  guard CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { return nil }
  var point = CGPoint.zero
  var extent = CGSize.zero
  guard AXValueGetValue(p as! AXValue, .cgPoint, &point), AXValueGetValue(s as! AXValue, .cgSize, &extent),
        flat ? max(extent.width, extent.height) > 0 : extent.width > 0 && extent.height > 0 else { return nil }
  return CGRect(origin: point, size: extent)
}

func text(_ value: Any) -> String? {
  guard let trimmed = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else { return nil }
  return trimmed
}

func readNode(_ ref: AxRef, inPage: Bool, flat: Bool = false) -> WalkNode<AxRef>? {
  guard let got = attributesOf(ref.el, inPage ? pageNodeAttributes : windowNodeAttributes) else { return nil }
  let role = got[0] as? String ?? ""
  let subrole = got[1] as? String ?? ""
  // Hard boundary: never go into password fields.
  if role == "AXSecureTextField" || subrole == "AXSecureTextField" { return nil }
  var children = got[7] as? [AXUIElement] ?? []
  if children.isEmpty, !inPage, !childlessRoles.contains(role) { children = copyAttr(ref.el, kAXChildrenAttribute as String) as? [AXUIElement] ?? [] }
  return WalkNode(
    role: role, subrole: subrole, title: text(got[4]), about: text(got[5]), enabled: got[6] as? Bool ?? true,
    frame: frameFrom(got[2], got[3], flat: flat), children: children.map(AxRef.init), inPage: inPage
  )
}

/// Longer than this and the turn waits for the list; what was found by then is on screen anyway.
let walkSeconds = 0.42

func walkElements(appEl: AXUIElement, maxControls: Int, maxNodes: Int) -> [[String: Any]] {
  handleGen += 1
  // Retain the previous generation of handles so a background AX poll mid-step
  // cannot invalidate an action handle planned milliseconds earlier.
  let minKeepGen = handleGen - 1
  elementHandles = elementHandles.filter { key, _ in
    if key == revealedHandle { return true }
    guard let colon = key.firstIndex(of: ":"),
          let gen = Int(key[..<colon]) else { return false }
    return gen >= minKeepGen
  }
  let window = frontWindowOf(appEl)
  let inWindow = window.flatMap(frameOf)
  var roots: [WalkRoot<AxRef>] = []

  // Priority 1 (Freefall transientRoots): open menus, popovers, sheets, dialogs, and focused ancestor container.
  for child in childrenAttr(appEl) where floatingRoles.contains(stringAttr(child, kAXRoleAttribute as String) ?? "") {
    roots.append(WalkRoot(element: AxRef(el: child), clip: nil))
  }
  // Before the focused control: what is in a sheet has to be found there, not beside it.
  if let win = window {
    for sheet in copyAttr(win, "AXSheets") as? [AXUIElement] ?? [] { roots.append(WalkRoot(element: AxRef(el: sheet), clip: nil)) }
  }
  if let focusedRef = copyAttr(appEl, kAXFocusedUIElementAttribute as String),
     CFGetTypeID(focusedRef) == AXUIElementGetTypeID() {
    let focusedEl = focusedRef as! AXUIElement
    // Not one in a web page: from here it is not known which part of the page is in view. The window leads there too.
    let inPage = copyAttr(focusedEl, "AXDOMClassList") != nil || stringAttr(focusedEl, kAXRoleAttribute as String) == "AXWebArea"
    if !inPage, !isSecureElement(focusedEl) {
      if let parentRef = copyAttr(focusedEl, kAXParentAttribute as String),
         CFGetTypeID(parentRef) == AXUIElementGetTypeID() {
        let parentEl = parentRef as! AXUIElement
        let parentRole = stringAttr(parentEl, kAXRoleAttribute as String) ?? ""
        if parentRole != "AXWindow" && parentRole != "AXApplication" {
          roots.append(WalkRoot(element: AxRef(el: parentEl), clip: inWindow))
        }
      }
      roots.append(WalkRoot(element: AxRef(el: focusedEl), clip: inWindow))
    }
  }
  if let win = window {
    // What floats over the front window without being the front window: a palette, a notice, an inspector. Front to back.
    if let windows = copyAttr(appEl, kAXWindowsAttribute as String) as? [AXUIElement], let own = windows.firstIndex(where: { CFEqual($0, win) }) {
      for over in windows[..<min(own, 3)] { roots.append(WalkRoot(element: AxRef(el: over), clip: nil)) }
    }
    for child in childrenAttr(win) { roots.append(WalkRoot(element: AxRef(el: child), clip: inWindow)) }
  }

  var results: [[String: Any]] = []
  var plain = 0
  results.reserveCapacity(maxControls)
  let end = Date().addingTimeInterval(walkSeconds)
  var limits = WalkLimits()
  limits.controls = maxControls
  limits.reads = maxNodes
  limits.until = { Date() > end }
  walkTree(roots: roots, limits: limits, read: { readNode($0, inPage: $1, flat: true) }, place: { attributesOf($0.el, placeAttributes).flatMap { frameFrom($0[0], $0[1], flat: true) } }) { ref, node in
    guard let frame = node.frame else { return false }
    let el = ref.el
    if node.inPage, plain < maxPlain, mayBePlainControl(node.role, frame), case let pressable = hasPressAction(el),
       pressable || (node.role == "AXGroup" && saysButton(copyAttr(el, "AXDOMClassList") as? [String] ?? [])),
       let name = node.title ?? node.about ?? plainNameOf(el, role: node.role) {
      plain += 1
      let handle = "\(handleGen):\(results.count)"
      elementHandles[handle] = el
      var entry: [String: Any] = [
        "role": "Button", "label": String(name.prefix(64)), "cx": frame.midX, "cy": frame.midY, "width": frame.width, "height": frame.height,
        "handle": handle, "pressable": pressable, "page": true, "plain": true
      ]
      if let dialog = node.dialog { entry["dialog"] = dialog }
      results.append(entry)
      return true
    }
    guard interactiveRoles.contains(node.role) || node.role == "AXRow" else { return false }
    let pressable = hasPressAction(el)
    // The window's own close, minimize and zoom buttons have a subrole and stay out of the list, as before.
    guard let rawLabel = node.title ?? node.about ?? labelFor(el, role: node.role) ?? (toggleRoles.contains(node.role) ? textBeside(el) : textEntryRoles.contains(node.role) ? fieldBeside(el) : nil) ?? (pressable && node.subrole.isEmpty ? identifierName(el) : nil) else { return false }
    let cleanRole = node.subrole == "AXSwitch" ? "Switch" : node.role.hasPrefix("AX") ? String(node.role.dropFirst(2)) : node.role
    let label = String(rawLabel.prefix(64))
    let handle = "\(handleGen):\(results.count)"
    elementHandles[handle] = el
    var entry: [String: Any] = [
      "role": cleanRole,
      "label": label,
      "cx": frame.midX,
      "cy": frame.midY,
      "width": frame.width,
      "height": frame.height,
      "handle": handle,
      "pressable": pressable,
      "page": node.inPage
    ]
    // Controls are told apart by the first 64 characters; what is copied off the screen needs the rest.
    if rawLabel.count > 64 { entry["whole"] = String(rawLabel.prefix(300)) }
    if let dialog = node.dialog { entry["dialog"] = dialog }
    if let on = toggleState(el, role: node.role, subrole: node.subrole) { entry["on"] = on }
    // The row that is chosen already: clicking it shows nothing, and what is shown beside the list is about it.
    if node.role == "AXRow", let chosen = copyAttr(el, kAXSelectedAttribute as String) as? Bool, chosen { entry["selected"] = true }
    // A greyed-out control (open-skydive lists "(disabled)"): clicking it does nothing, so say so up front.
    if !node.enabled { entry["disabled"] = true }
    if settingValueRoles.contains(node.role), let value = settingValue(el), value != label { entry["value"] = value }
    results.append(entry)
    return true
  }
  // A drop-down in a page (Chrome) is there twice while it is open: the menu on screen, and a twin in the page whose
  // options are thin lines in one place. With both, "Option 2" was two controls and neither was clicked.
  var tallest: [String: CGFloat] = [:]
  for entry in results where entry["role"] as? String == "MenuItem" {
    if let label = entry["label"] as? String, let height = entry["height"] as? CGFloat { tallest[label] = max(tallest[label] ?? 0, height) }
  }
  results.removeAll { entry in
    guard entry["role"] as? String == "MenuItem", let label = entry["label"] as? String, let height = entry["height"] as? CGFloat else { return false }
    return height < 10 && (tallest[label] ?? 0) >= 10
  }
  return withoutWrappers(results)
}

func queryElements(req: HelperRequest) -> [String: Any] {
  let maxControls = min(max(req.maxControls ?? 250, 10), 400)
  let maxNodes = min(max(req.maxNodes ?? 1500, 100), 3600)
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  var out: [String: Any] = [
    "id": req.id,
    "ok": true,
    "secure": meta.secure,
    "elements": [[String: Any]]()
  ]
  if let info = meta.info {
    out["app"] = info
  }
  if let focused = meta.focused {
    out["focused"] = focused
  }
  guard !meta.secure, let app = meta.app, let appEl = meta.appEl else {
    return out
  }

  let freshlyEnabled = enableManualAccessibility(pid: app.processIdentifier, appEl: appEl)
  var results = walkElements(appEl: appEl, maxControls: maxControls, maxNodes: maxNodes)
  // Chromium / Electron apps populate their AX DOM tree asynchronously after AXManualAccessibility is set:
  // a single 60ms retry prevents Turn 1 from seeing an empty 3-button window shell.
  if freshlyEnabled && results.count < 6 {
    Thread.sleep(forTimeInterval: 0.06)
    let retried = walkElements(appEl: appEl, maxControls: maxControls, maxNodes: maxNodes)
    if retried.count > results.count { results = retried }
  }

  out["elements"] = results
  return out
}

func parentOf(_ el: AXUIElement) -> AXUIElement? {
  guard let parent = copyAttr(el, kAXParentAttribute as String), CFGetTypeID(parent) == AXUIElementGetTypeID() else { return nil }
  return (parent as! AXUIElement)
}

/** What a click on the middle of a control meets. */
enum OnTop { case control, holder, other, unknown }

/// Something else is drawn over the middle of the control (a cookie banner, a floating bar): a click there would go to that.
func isCovered(_ el: AXUIElement) -> Bool { onTopOf(el) == .other }

/// The middle of it can be seen: nothing lies over it, and no list it is in has scrolled it away.
func isDrawn(_ el: AXUIElement) -> Bool {
  let top = onTopOf(el)
  guard top == .holder, let frame = frameOf(el) else { return top != .other }
  // Only what holds it was met there. Outside the box of something it is in, it is cut off.
  let middle = CGPoint(x: frame.midX, y: frame.midY)
  var at = parentOf(el)
  for _ in 0..<12 {
    guard let one = at, stringAttr(one, kAXRoleAttribute as String) != "AXWebArea" else { return true }
    if let box = frameOf(one), !box.contains(middle) { return false }
    at = parentOf(one)
  }
  return true
}

func onTopOf(_ el: AXUIElement) -> OnTop {
  guard let frame = frameOf(el) else { return .unknown }
  func onTop() -> AXUIElement? {
    var hit: AXUIElement?
    return AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(), Float(frame.midX), Float(frame.midY), &hit) == .success ? hit : nil
  }
  if copyAttr(el, "AXDOMClassList") != nil {
    // Chromium answers at once from what it knows and asks the page meanwhile: the second answer is the page's.
    _ = onTop()
    Thread.sleep(forTimeInterval: 0.012)
  }
  guard let hit = onTop() else { return .unknown }
  var at: AXUIElement? = hit
  for _ in 0..<12 {
    guard let one = at else { break }
    if CFEqual(one, el) { return .control }
    at = parentOf(one)
  }
  // What holds the control: the point falls between its lines, and nothing is over it.
  at = parentOf(el)
  for _ in 0..<40 {
    guard let one = at else { break }
    if CFEqual(one, hit) { return .holder }
    at = parentOf(one)
  }
  return .other
}

/// The links and controls of a web page whose text has these words, as the browser itself finds them (VoiceOver's search).
func searchPage(_ page: AXUIElement, _ words: String?) -> [AXUIElement]? {
  var query: [String: Any] = [
    "AXSearchKey": ["AXLinkSearchKey", "AXButtonSearchKey", "AXControlSearchKey", "AXCheckBoxSearchKey", "AXTextFieldSearchKey"],
    "AXResultsLimit": words == nil ? 1500 : 60, "AXDirection": "AXDirectionNext"
  ]
  if let words = words { query["AXSearchText"] = words }
  var found: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(page, "AXUIElementsForSearchPredicate" as CFString, query as CFDictionary, &found) == .success else { return nil }
  return found as? [AXUIElement]
}

/// Clickable words of a page that are no control ("전남" at the end of a list in its own scroller), as the browser finds them.
func searchWords(_ page: AXUIElement, _ words: String) -> [AXUIElement] {
  let query: [String: Any] = ["AXSearchKey": "AXStaticTextSearchKey", "AXSearchText": words, "AXResultsLimit": 40, "AXDirection": "AXDirectionNext"]
  var found: CFTypeRef?
  guard AXUIElementCopyParameterizedAttributeValue(page, "AXUIElementsForSearchPredicate" as CFString, query as CFDictionary, &found) == .success else { return [] }
  return (found as? [AXUIElement] ?? []).filter { text in
    guard let said = stringAttr(text, kAXValueAttribute as String), hasName(said, words).exact else { return false }
    var at: AXUIElement? = text
    for _ in 0..<4 {
      guard let one = at else { return false }
      if hasPressAction(one) { return true }
      at = parentOf(one)
    }
    return false
  }
}

/// Of several controls of one name, the one that belongs to these words: what holds both of them and no other row, a line of
/// a list or a card. Two in one such place: the one on the line of the words.
func inRow(_ found: [AxRef], _ near: String, _ pages: [AXUIElement], label: String? = nil) -> [AxRef] {
  let above = found.map { ref -> [AxRef] in
    var chain = [ref]
    while chain.count < 16, let up = parentOf(chain[chain.count - 1].el) { chain.append(AxRef(el: up)) }
    return chain
  }
  let query: [String: Any] = ["AXSearchKey": "AXStaticTextSearchKey", "AXSearchText": near, "AXResultsLimit": 12, "AXDirection": "AXDirectionNext"]
  let middle = { (el: AXUIElement) in frameFrom(copyAttr(el, kAXPositionAttribute as String) as Any, copyAttr(el, kAXSizeAttribute as String) as Any, flat: true)?.midY }
  var own: [AxRef] = []
  var runs: [AxRef: [AxRef: [AXUIElement]]] = [:]
  let end = Date().addingTimeInterval(0.4)
  for page in pages {
    var texts: CFTypeRef?
    guard AXUIElementCopyParameterizedAttributeValue(page, "AXUIElementsForSearchPredicate" as CFString, query as CFDictionary, &texts) == .success else { continue }
    let all = texts as? [AXUIElement] ?? []
    // "우유 1L" is not "저지방 우유 1L" when a row is called just that.
    let exact = all.filter { stringAttr($0, kAXValueAttribute as String).map(plainName) == plainName(near) }
    for text in exact.isEmpty ? all : exact {
      var at: AXUIElement? = text
      var below = AxRef(el: text)
      for _ in 0..<16 {
        guard let one = at else { break }
        let inside = above.indices.filter { above[$0].contains(AxRef(el: one)) }
        if inside.count == 1 { own.append(found[inside[0]]) }
        // Cards with nothing around them but the whole list: the one these words belong to, or none of them.
        if inside.count > 1, let label = label, let cards = runs[AxRef(el: one)] ?? cardsIn(one, label, until: end) {
          runs[AxRef(el: one)] = cards
          let holds = cards.first { $0.value.contains { CFEqual($0, below.el) } }?.key
          if let holds = holds, let index = inside.first(where: { above[$0].contains(holds) }) { own.append(found[index]) }
          break
        }
        if inside.count > 1, let line = middle(text) {
          let level = inside.filter { middle(found[$0].el).map { abs($0 - line) < 14 } ?? false }
          if level.count == 1 { own.append(found[level[0]]) }
        }
        if !inside.isEmpty { break }
        below = AxRef(el: one)
        at = parentOf(one)
      }
    }
  }
  return Array(Set(own))
}

/// Scrolls the one control of this name into view, wherever in the front window it is. Presses nothing.
func reveal(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let label = req.label, !plainName(label).isEmpty, let appEl = meta.appEl, let window = frontWindowOf(appEl) else {
    return ["id": req.id, "ok": false, "error": "not-found"]
  }
  let end = Date().addingTimeInterval(0.9)
  var pages: [AXUIElement] = []
  var found = findNamed(
    label, roots: childrenAttr(window).map(AxRef.init), until: { Date() > end },
    read: { readNode($0, inPage: false, flat: true) },
    name: { ref, node in
      interactiveRoles.contains(node.role) || node.role == "AXRow" ? node.title ?? node.about ?? labelFor(ref.el, role: node.role) ?? (toggleRoles.contains(node.role) ? textBeside(ref.el) : nil) : nil
    },
    // An empty answer may only mean the browser does not search this way: then the walk goes in.
    search: { ref, node in
      guard node.role == "AXWebArea" else { return nil }
      pages.append(ref.el)
      return searchPage(ref.el, label).flatMap { $0.isEmpty ? nil : $0.map(AxRef.init) }
    }
  )
  if found.isEmpty { found = pages.flatMap { searchWords($0, label) }.map(AxRef.init) }
  if let near = req.near { found = inRow(found, near, pages, label: label) }
  // The same link twice (in the header and in the footer) is one place to go.
  let places = Set(found.map { ref in copyAttr(ref.el, "AXURL").map { "\($0)" } ?? UUID().uuidString })
  guard let first = found.first, places.count == 1 else { return ["id": req.id, "ok": false, "error": found.isEmpty ? "not-found" : "several"] }
  // A page that lays out its lower parts only when they come near (kr.vuejs.org) is scrolled part of the way: once more
  // from there. Until it is in view its box is a line at the edge.
  var err = AXError.failure
  var at: CGRect?
  for go in 0..<5 {
    if go > 0 { usleep(60_000) }
    if go == 0 || at.map({ min($0.width, $0.height) <= 1 }) == true { err = AXUIElementPerformAction(first.el, "AXScrollToVisible" as CFString) }
    at = frameFrom(copyAttr(first.el, kAXPositionAttribute as String) as Any, copyAttr(first.el, kAXSizeAttribute as String) as Any, flat: true)
    if err != .success || at.map({ min($0.width, $0.height) > 1 }) != false { break }
  }
  var reply: [String: Any] = ["id": req.id, "ok": err == .success, "code": Int(err.rawValue)]
  if let r = at { reply["at"] = [r.minX, r.minY, r.width, r.height] }
  // A page may glide there for a second, and what it says of its places is late meanwhile (github.com): such a link is
  // pressed itself, wherever it is by then. `to`: about where it ends up.
  elementHandles[revealedHandle] = nil
  let role = stringAttr(first.el, kAXRoleAttribute as String) ?? ""
  // By its place a box could be the one of another row.
  if err == .success, role == "AXLink" || role == "AXButton" || (req.near != nil && role != "AXPopUpButton"), let r = at, let page = pages.first.flatMap(frameOf), let within = frameOf(window)?.intersection(page), !within.isEmpty, hasPressAction(first.el) {
    elementHandles[revealedHandle] = first.el
    reply["press"] = ["handle": revealedHandle, "role": String(role.dropFirst(2)), "to": [r.midX, within.midY]]
  }
  return reply
}

/// What the web page in front has, in view or not, by name: `[{label, role, places}]`. Nothing for an app without a page.
func pageControls(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let end = Date().addingTimeInterval(0.8)
  var pages: [AXUIElement] = []
  _ = searchTree(
    childrenAttr(window).map(AxRef.init), reads: 400, until: { Date() > end }, read: { readNode($0, inPage: false) },
    search: { _, node in node.role == "AXWebArea" ? [] : nil }, take: { ref, node in if node.role == "AXWebArea" { pages.append(ref.el) } }
  )
  var order: [String] = []
  var found: [String: (label: String, role: String, elements: [AXUIElement])] = [:]
  _ = searchTree(
    pages.map(AxRef.init), until: { Date() > end || order.count >= 1500 }, read: { readNode($0, inPage: true, flat: true) },
    search: { ref, node in node.role == "AXWebArea" ? searchPage(ref.el, nil).flatMap { $0.isEmpty ? nil : $0.map(AxRef.init) } : nil }
  ) { ref, node in
    guard interactiveRoles.contains(node.role), !textEntryRoles.contains(node.role), node.enabled, let frame = node.frame, hasSize(frame),
          let label = node.title ?? node.about ?? labelFor(ref.el, role: node.role) ?? (toggleRoles.contains(node.role) ? textBeside(ref.el) : nil), label.count <= 80 else { return }
    let name = plainName(label)
    if found[name] == nil { order.append(name) }
    found[name, default: (label, String(node.role.dropFirst(2)), [])].elements.append(ref.el)
  }
  let names = order.compactMap { found[$0] }.map { one -> [String: Any] in
    // The same link twice (in the header and in the footer) is one place to go.
    let places = one.elements.count == 1 ? 1 : Set(one.elements.prefix(8).map { copyAttr($0, "AXURL").map { "\($0)" } ?? UUID().uuidString }).count
    return ["label": one.label, "role": one.role, "places": places]
  }
  return ["id": req.id, "ok": !pages.isEmpty, "names": names]
}

/// The text of the web page in front from top to bottom, in view or not: a line of the page is a line here. Never what a field holds.
func pageText(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let end = Date().addingTimeInterval(1.0)
  var pages: [AXUIElement] = []
  _ = searchTree(
    childrenAttr(window).map(AxRef.init), reads: 400, until: { Date() > end }, read: { readNode($0, inPage: false) },
    search: { _, node in node.role == "AXWebArea" ? [] : nil }, take: { ref, node in if node.role == "AXWebArea" { pages.append(ref.el) } }
  )
  // Both in one search come in the order of the page; out of view a browser says of all of them that they are at its edge.
  let query: [String: Any] = ["AXSearchKey": ["AXStaticTextSearchKey", "AXButtonSearchKey"], "AXResultsLimit": 3000, "AXDirection": "AXDirectionNext"]
  let plain: [String: Any] = query.merging(["AXSearchKey": "AXStaticTextSearchKey"]) { $1 }
  let wanted = [kAXValueAttribute, kAXPositionAttribute, kAXSizeAttribute, kAXRoleAttribute, kAXTitleAttribute, kAXDescriptionAttribute, kAXParentAttribute] as CFArray
  // A price or a date that was struck out reads like one that holds. Asked of those with a number only: each costs a question.
  var asked = 0
  func struckOut(_ said: String, _ parent: Any) -> Bool {
    guard asked < 300, said.count <= 80, said.contains(where: { $0.isNumber }), CFGetTypeID(parent as CFTypeRef) == AXUIElementGetTypeID() else { return false }
    asked += 1
    return stringAttr(parent as! AXUIElement, kAXSubroleAttribute as String) == "AXDeleteStyleGroup"
  }
  var lines: [String] = []
  var last: CGRect?
  var length = 0
  func search(_ page: AXUIElement, _ query: [String: Any]) -> [AXUIElement]? {
    var found: CFTypeRef?
    guard AXUIElementCopyParameterizedAttributeValue(page, "AXUIElementsForSearchPredicate" as CFString, query as CFDictionary, &found) == .success else { return nil }
    return found as? [AXUIElement]
  }
  for page in pages {
    guard let parts = search(page, query).flatMap({ $0.isEmpty ? nil : $0 }) ?? search(page, plain) else { continue }
    for part in parts {
      if Date() > end || length > 20_000 { break }
      guard let got = attributesOf(part, wanted) else { continue }
      // A row without the word on its button ("Follow") does not say what can be done with it.
      let button = text(got[3]) == "AXButton"
      guard let plain = (button ? [got[4], got[5]] : [got[0]]).compactMap({ text($0)?.trimmingCharacters(in: .whitespacesAndNewlines) }).first(where: { !$0.isEmpty }), !button || plain.count <= 40 else { continue }
      let said = !button && struckOut(plain, got[6]) ? "[struck out: \(plain)]" : plain
      let at = frameFrom(got[1], got[2], flat: true)
      if let at = at, let before = last, !lines.isEmpty, abs(at.midY - before.midY) < (button ? 8 : 4), at.minX >= before.maxX - 1 {
        lines[lines.count - 1] += (button || at.minX - before.maxX > 12 ? " | " : " ") + said
      } else if button {
        // One by itself is listed with the controls.
        continue
      } else {
        lines.append(said)
      }
      last = at
      length += said.count
    }
  }
  return ["id": req.id, "ok": !pages.isEmpty, "text": lines.joined(separator: "\n")]
}

/// The short texts drawn in the front window and what floats over it ("Saved", "Email is required"): never what a field holds.
/// `whole` is false when the window has more than can be read in a moment, and then nothing can be said about what is new.
func windowTexts(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let inWindow = frameFrom(copyAttr(window, kAXPositionAttribute as String) as Any, copyAttr(window, kAXSizeAttribute as String) as Any)
  var roots: [WalkRoot<AxRef>] = []
  if let windows = copyAttr(appEl, kAXWindowsAttribute as String) as? [AXUIElement], let own = windows.firstIndex(where: { CFEqual($0, window) }) {
    for over in windows[..<min(own, 3)] { roots.append(WalkRoot(element: AxRef(el: over), clip: nil)) }
  }
  for sheet in copyAttr(window, "AXSheets") as? [AXUIElement] ?? [] { roots.append(WalkRoot(element: AxRef(el: sheet), clip: nil)) }
  for child in childrenAttr(window) { roots.append(WalkRoot(element: AxRef(el: child), clip: inWindow)) }
  let end = Date().addingTimeInterval(0.15)
  var limits = WalkLimits()
  limits.reads = 500
  limits.until = { Date() > end }
  var texts: [String] = []
  var reads = 0
  walkTree(roots: roots, limits: limits, read: { reads += 1; return readNode($0, inPage: $1, flat: true) }, place: { attributesOf($0.el, placeAttributes).flatMap { frameFrom($0[0], $0[1], flat: true) } }) { ref, node in
    guard node.role == "AXStaticText" || node.role == "AXHeading" else { return false }
    if let said = text(copyAttr(ref.el, kAXValueAttribute as String) as Any) ?? node.title ?? node.about, said.count <= 160 { texts.append(said) }
    return false
  }
  return ["id": req.id, "ok": true, "whole": reads < limits.reads && Date() <= end, "names": texts]
}

/// A button and the text in it are one place: the smaller of the two is kept.
func addPlace(_ frame: CGRect, _ el: AXUIElement, _ places: inout [CGRect], _ parts: inout [AXUIElement]) {
  let middle = CGPoint(x: frame.midX, y: frame.midY)
  if let same = places.firstIndex(where: { $0.contains(middle) || frame.contains(CGPoint(x: $0.midX, y: $0.midY)) }) {
    if frame.width * frame.height < places[same].width * places[same].height { places[same] = frame; parts[same] = el }
  } else {
    places.append(frame)
    parts.append(el)
  }
}

/// Where the one thing of this name is in view: a text, a picture or a control ("Actions", which is only a label with
/// something behind it). Nothing when there are several. The name comes from the model; nothing else leaves this process.
func placeNamed(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  let wanted = plainName(req.label ?? "")
  guard !meta.secure, !wanted.isEmpty, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let inWindow = frameFrom(copyAttr(window, kAXPositionAttribute as String) as Any, copyAttr(window, kAXSizeAttribute as String) as Any)
  var roots = (copyAttr(window, "AXSheets") as? [AXUIElement] ?? []).map { WalkRoot(element: AxRef(el: $0), clip: nil) }
  roots += childrenAttr(window).map { WalkRoot(element: AxRef(el: $0), clip: inWindow) }
  let end = Date().addingTimeInterval(0.25)
  var limits = WalkLimits()
  limits.until = { Date() > end }
  var places: [CGRect] = []
  var parts: [AXUIElement] = []
  // "무신사 추천" for "무신사 추천순" (step-5, 2026-12-23): one letter short, when nothing has the very name. No more than one:
  // "장바구니" is not "장바구니 삭제".
  var almost: (places: [CGRect], parts: [AXUIElement]) = ([], [])
  walkTree(roots: roots, limits: limits, read: { readNode($0, inPage: $1, flat: true) }, place: { attributesOf($0.el, placeAttributes).flatMap { frameFrom($0[0], $0[1], flat: true) } }) { ref, node in
    guard let frame = node.frame else { return false }
    let said = node.role == "AXStaticText" ? text(copyAttr(ref.el, kAXValueAttribute as String) as Any) ?? node.title ?? node.about : node.title ?? node.about
    guard let name = said, name.count <= 120 else { return false }
    let plain = plainName(name)
    if plain == wanted {
      addPlace(frame, ref.el, &places, &parts)
    } else if wanted.count >= 4, plain.count == wanted.count + 1, plain.hasPrefix(wanted) {
      addPlace(frame, ref.el, &almost.places, &almost.parts)
    }
    return false
  }
  if places.isEmpty { (places, parts) = almost }
  guard places.count == 1, var at = places.first else { return ["id": req.id, "ok": false, "error": places.isEmpty ? "not-found" : "several"] }
  // WebKit gives a word its place also when the list it is in has it scrolled away: the click went to what lies there instead.
  // It may even say such a word is met there, going by its place alone: so it is always asked, which moves nothing already in view.
  if let part = parts.first {
    let seen = isDrawn(part)
    if AXUIElementPerformAction(part, "AXScrollToVisible" as CFString) == .success {
      usleep(80_000)
      guard let now = frameOf(part), seen || isDrawn(part) else { return ["id": req.id, "ok": false, "error": "covered"] }
      at = now
    }
  }
  return ["id": req.id, "ok": true, "at": [at.minX, at.minY, at.width, at.height]]
}

/// Where a listed control is now: what came in above it since has pushed it down, and the click would go to its old place.
/// WebKit lists what a list of its own has scrolled away as if it were in view: that is brought into view first.
/// `gone`: the page has put another in its place, or taken it away.
func placeNow(req: HelperRequest) -> [String: Any] {
  guard let handle = req.handle, let el = elementHandles[handle] ?? (writtenIn?.handle == handle ? writtenIn?.el : nil) else { return ["id": req.id, "ok": false, "error": "stale-handle"] }
  guard var at = frameOf(el) else { return ["id": req.id, "ok": false, "error": "gone"] }
  if copyAttr(el, "AXDOMClassList") != nil, copyAttr(el, "ChromeAXNodeId") == nil, AXUIElementPerformAction(el, "AXScrollToVisible" as CFString) == .success {
    // Nothing moves when it is in view already. When it does, it is waited for until it stands still.
    var still = 0
    for _ in 0..<10 where still < 2 {
      usleep(16_000)
      guard let next = frameOf(el) else { break }
      still = next == at ? still + 1 : 0
      at = next
    }
  }
  return ["id": req.id, "ok": true, "at": [at.minX, at.minY, at.width, at.height]]
}

/// The link about to be clicked: where it leads and the page it is on. Only "yes, it went there" leaves this process,
/// never an address: one may hold a key or a name.
var notedLink: (handle: String, to: String, from: String)?

func addressOf(_ el: AXUIElement) -> String? {
  guard let value = copyAttr(el, "AXURL"), CFGetTypeID(value) == CFURLGetTypeID() else { return nil }
  return samePageAddress(((value as! CFURL) as URL).absoluteString)
}

/// One spelling for a page: a link to "/guide/introduction" arrives at "/guide/introduction.html" (ko.vuejs.org).
func samePageAddress(_ whole: String) -> String {
  let cut = whole.firstIndex { $0 == "?" || $0 == "#" } ?? whole.endIndex
  var path = String(whole[..<cut])
  if path.hasPrefix("http://") { path = "https://" + path.dropFirst(7) }
  // The host alone has two slashes: nothing is taken off it.
  let deep = { path.filter { $0 == "/" }.count > 2 }
  for end in ["/", ".html", ".htm", "/index", "/"] where deep() && path.hasSuffix(end) { path = String(path.dropLast(end.count)) }
  return path + whole[cut...]
}

func noteLink(req: HelperRequest) -> [String: Any] {
  notedLink = nil
  guard let handle = req.handle, var at = elementHandles[handle] else { return ["id": req.id, "ok": false, "error": "stale-handle"] }
  var to: String?
  for level in 0..<80 {
    let role = stringAttr(at, kAXRoleAttribute as String)
    if role == "AXWebArea" {
      // "#" and "javascript:" open something on the page: arriving there says nothing.
      if let to = to, let from = addressOf(at), to != from, !to.hasSuffix("#"), to.hasPrefix("http") || to.hasPrefix("file:") { notedLink = (handle, to, from) }
      break
    }
    // A tab may be a link under another role (pypi.org); the address of a picture is the picture's own.
    if to == nil, role != "AXImage" { to = addressOf(at) }
    // What is listed may be the text or the picture in a link, never something further in.
    if to == nil, level >= 3 { break }
    guard let up = parentOf(at) else { break }
    at = up
  }
  return ["id": req.id, "ok": notedLink != nil]
}

/// Where a listed control leads, itself or what it stands in; nil for one that opens something on the page.
func linkOf(_ el: AXUIElement) -> String? {
  var at = el
  for _ in 0..<4 {
    let role = stringAttr(at, kAXRoleAttribute as String)
    if role == "AXWebArea" { return nil }
    if role != "AXImage", let value = copyAttr(at, "AXURL"), CFGetTypeID(value) == CFURLGetTypeID() {
      let to = ((value as! CFURL) as URL).absoluteString
      return to.hasPrefix("http") && !to.hasSuffix("#") ? to : nil
    }
    guard let up = parentOf(at) else { return nil }
    at = up
  }
  return nil
}

/// The first words in these parts of a page, from the top: never what a field holds, nor the names of buttons.
func wordsOf(_ parts: [AXUIElement], without label: String) -> [String] {
  var stack = Array(parts.reversed())
  var said: [String] = []
  var seen = 0
  while let one = stack.popLast(), seen < 32, said.count < 6 {
    seen += 1
    let role = stringAttr(one, kAXRoleAttribute as String) ?? ""
    if role == "AXStaticText" {
      if let text = stringAttr(one, kAXValueAttribute as String)?.trimmingCharacters(in: .whitespacesAndNewlines), text != label, text.contains(where: { $0.isLetter || $0.isNumber }) { said.append(String(text.prefix(80))) }
      continue
    }
    if role == "AXSecureTextField" || (interactiveRoles.contains(role) && role != "AXLink") { continue }
    stack.append(contentsOf: childrenAttr(one).reversed())
  }
  return said
}

/// The controls of this name right in `parent`, or alone in a box in it, each with what else its card has (`cardsAround`).
func cardsIn(_ parent: AXUIElement, _ label: String, until end: Date) -> [AxRef: [AXUIElement]]? {
  let children = childrenAttr(parent)
  guard children.count > 3, children.count <= 1500 else { return nil }
  let wanted = plainName(label)
  let names = [kAXRoleAttribute, kAXTitleAttribute, kAXDescriptionAttribute] as CFArray
  var shapes: [String] = []
  var marks: [Int] = []
  for (index, child) in children.enumerated() {
    guard Date() < end, let got = attributesOf(child, names) else { return nil }
    let role = got[0] as? String ?? ""
    var shape = role
    func isNamed(_ title: Any, _ about: Any, _ el: AXUIElement, _ role: String) -> Bool { (text(title) ?? text(about) ?? labelFor(el, role: role)).map { plainName($0) == wanted } ?? false }
    if interactiveRoles.contains(role) {
      if isNamed(got[1], got[2], child, role) { marks.append(index) }
    } else if !childlessRoles.contains(role) {
      let inside = childrenAttr(child).prefix(4)
      let own = inside.map { one in (one, stringAttr(one, kAXRoleAttribute as String) ?? "") }
      shape += "(" + own.map(\.1).joined(separator: ",") + ")"
      if inside.count == 1, let (one, inner) = own.first, interactiveRoles.contains(inner), isNamed(copyAttr(one, kAXTitleAttribute as String) as Any, copyAttr(one, kAXDescriptionAttribute as String) as Any, one, inner) { marks.append(index) }
    }
    shapes.append(shape)
  }
  return cardsAround(marks, shapes: shapes, places: { frameOf(children[$0]) }).map { cards in
    Dictionary(cards.map { (AxRef(el: children[$0.key]), Array(children[$0.value])) }, uniquingKeysWith: { one, _ in one })
  }
}

/// Where these links of the page in front lead: `to`, one for each handle and then for each label, null for what is no link
/// or leads to several places. For reading the pages behind them (`page-read.ts`); the addresses stay on this Mac.
/// The first words of the row each of these controls stands in, where several have one name ("거절" beside every meeting): the row
/// is the largest thing around the control that holds none of the others.
func rowTexts(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let handles = req.handles, let labels = req.labels, handles.count == labels.count else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let end = Date().addingTimeInterval(0.35)
  var rows = [Any](repeating: NSNull(), count: handles.count)
  for (label, all) in Dictionary(grouping: handles.indices, by: { labels[$0] }) where all.count > 1 {
    var chains: [Int: [AxRef]] = [:]
    var owner: [AxRef: Int] = [:]
    var shared: Set<AxRef> = []
    for index in all where Date() < end {
      guard var at = elementHandles[handles[index]] else { continue }
      var chain: [AxRef] = []
      for _ in 0..<14 {
        let one = AxRef(el: at)
        if owner[one] != nil { shared.insert(one); break }
        owner[one] = index
        chain.append(one)
        guard let up = parentOf(at) else { break }
        at = up
      }
      chains[index] = chain
    }
    for (index, chain) in chains where Date() < end {
      // One that ran into another's way up ends right below it; the first one goes on past it.
      let cut = chain.firstIndex(where: shared.contains) ?? chain.count
      guard cut > 1, !shared.isEmpty else { continue }
      let said = wordsOf([chain[cut - 1].el], without: label)
      if !said.isEmpty { rows[index] = said }
    }
    // Nothing of their own around them: cards in one long run.
    var runs: [AxRef: [AxRef: [AXUIElement]]] = [:]
    for (index, chain) in chains where rows[index] is NSNull && Date() < end {
      let cut = chain.firstIndex(where: shared.contains) ?? chain.count
      guard cut > 0, let parent = cut < chain.count ? chain[cut].el : parentOf(chain[cut - 1].el) else { continue }
      let cards = runs[AxRef(el: parent)] ?? cardsIn(parent, label, until: end) ?? [:]
      runs[AxRef(el: parent)] = cards
      let own = cards[chain[cut - 1]].map { wordsOf($0, without: label) } ?? []
      if !own.isEmpty { rows[index] = own }
    }
  }
  return ["id": req.id, "ok": true, "rows": rows]
}

/// The page a thing in it stands in, by its own address: not that of a frame inside the page.
func pageAround(_ el: AXUIElement) -> String? {
  var page: String?
  var at = parentOf(el)
  for _ in 0..<80 {
    guard let next = at else { break }
    if stringAttr(next, kAXRoleAttribute as String) == "AXWebArea", let address = addressOf(next) { page = address }
    at = parentOf(next)
  }
  return page
}

/// Every link of the page this one stands in, in the page's own order, in view or not: `[[handle, address, name]]`.
func allLinks(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let handle = req.handle, let from = elementHandles[handle] else { return ["id": req.id, "ok": false, "error": "stale-handle"] }
  var at: AXUIElement? = from
  for _ in 0..<80 {
    guard let one = at, stringAttr(one, kAXRoleAttribute as String) != "AXWebArea" else { break }
    at = parentOf(one)
  }
  let query: [String: Any] = ["AXSearchKey": "AXLinkSearchKey", "AXResultsLimit": 1500, "AXDirection": "AXDirectionNext"]
  var found: CFTypeRef?
  guard let page = at, AXUIElementCopyParameterizedAttributeValue(page, "AXUIElementsForSearchPredicate" as CFString, query as CFDictionary, &found) == .success,
        let links = found as? [AXUIElement], !links.isEmpty else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let end = Date().addingTimeInterval(0.5)
  pageLinkHandles = [:]
  var all: [[String]] = []
  for (index, link) in links.enumerated() {
    // Half a list tells nothing of which one is the tenth.
    if Date() > end { return ["id": req.id, "ok": false, "error": "too-many"] }
    guard let value = copyAttr(link, "AXURL"), CFGetTypeID(value) == CFURLGetTypeID() else { continue }
    let key = "page:\(index)"
    pageLinkHandles[key] = link
    all.append([key, ((value as! CFURL) as URL).absoluteString, String((stringAttr(link, kAXTitleAttribute as String) ?? stringAttr(link, kAXDescriptionAttribute as String) ?? "").prefix(200))])
  }
  return ["id": req.id, "ok": true, "links": all]
}

/// Scrolls one of those links into view. Presses nothing.
func bringUp(req: HelperRequest) -> [String: Any] {
  guard let handle = req.handle, let link = pageLinkHandles[handle] else { return ["id": req.id, "ok": false, "error": "stale-handle"] }
  let err = AXUIElementPerformAction(link, "AXScrollToVisible" as CFString)
  return ["id": req.id, "ok": err == .success, "code": Int(err.rawValue)]
}

func linkTargets(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard !meta.secure, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false, "error": "not-found"] }
  let listed = (req.handles ?? []).map { handle -> Any in elementHandles[handle].flatMap(linkOf) ?? NSNull() }
  let wanted = Set((req.labels ?? []).map(plainName))
  var found: [String: [String]] = [:]
  // Links that all have one name ("강의 계획서" under every course) are called by the row they stand in.
  var alike: [String: [AxRef]] = [:]
  var pages: [AXUIElement] = []
  if !wanted.isEmpty {
    let end = Date().addingTimeInterval(0.9)
    _ = searchTree(
      childrenAttr(window).map(AxRef.init), reads: 400, until: { Date() > end }, read: { readNode($0, inPage: false) },
      search: { _, node in node.role == "AXWebArea" ? [] : nil }, take: { ref, node in if node.role == "AXWebArea" { pages.append(ref.el) } }
    )
    _ = searchTree(
      pages.map(AxRef.init), until: { Date() > end }, read: { readNode($0, inPage: true, flat: true) },
      search: { ref, node in node.role == "AXWebArea" ? searchPage(ref.el, nil).flatMap { $0.isEmpty ? nil : $0.map(AxRef.init) } : nil }
    ) { ref, node in
      guard interactiveRoles.contains(node.role), !textEntryRoles.contains(node.role), let label = node.title ?? node.about ?? labelFor(ref.el, role: node.role) else { return }
      let name = plainName(label)
      if wanted.contains(name), let to = linkOf(ref.el), found[name]?.contains(to) != true { found[name, default: []].append(to) }
      if node.role == "AXLink" { alike[name, default: []].append(ref) }
    }
    let many = alike.values.filter { (3...60).contains($0.count) }.sorted { $0.count > $1.count }.prefix(3)
    for label in req.labels ?? [] where found[plainName(label)] == nil && Date() < end {
      for links in many {
        let own = Set(inRow(links, label, pages).compactMap { linkOf($0.el) })
        if own.count == 1 { found[plainName(label)] = Array(own); break }
      }
    }
  }
  // Several links of one name: all of them, in the order of the page.
  let named = (req.labels ?? []).map { label -> Any in found[plainName(label)].map { $0.count == 1 ? $0[0] as Any : Array($0.prefix(40)) as Any } ?? NSNull() }
  var reply: [String: Any] = ["id": req.id, "ok": true, "to": listed + named]
  if req.page == true, let page = (req.handles ?? []).lazy.compactMap({ elementHandles[$0].flatMap(pageAround) }).first { reply["page"] = page }
  return reply
}

/// Whether a page in front is now at the address of the noted link. `within`: it was only another place on the same page.
func followedLink(req: HelperRequest) -> [String: Any] {
  let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
  guard let link = notedLink, link.handle == req.handle, let appEl = meta.appEl, let window = frontWindowOf(appEl) else { return ["id": req.id, "ok": false] }
  let end = Date().addingTimeInterval(0.15)
  var here = false
  _ = searchTree(
    childrenAttr(window).map(AxRef.init), reads: 400, until: { here || Date() > end }, read: { readNode($0, inPage: false) },
    search: { _, node in node.role == "AXWebArea" ? [] : nil }, take: { ref, node in if node.role == "AXWebArea", addressOf(ref.el) == link.to { here = true } }
  )
  let page = { (address: String) in String(address.prefix { $0 != "#" }) }
  return ["id": req.id, "ok": here, "within": page(link.to) == page(link.from)]
}

/** What the apps at these paths are called in the person's language ("연락처" for Contacts.app); "" where only their file says it. */
func localNames(req: HelperRequest) -> [String: Any] {
  let own = { (table: Any?) -> String? in
    let names = table as? [String: Any]
    return (names?["CFBundleDisplayName"] ?? names?["CFBundleName"]) as? String
  }
  let names = (req.path ?? []).map { path -> String in
    guard let bundle = Bundle(path: path),
          let language = Bundle.preferredLocalizations(from: bundle.localizations, forPreferences: Locale.preferredLanguages).first else { return "" }
    // Apple's own apps keep all languages in one table, others a file for each.
    if let all = bundle.path(forResource: "InfoPlist", ofType: "loctable"), let name = own(NSDictionary(contentsOfFile: all)?[language]) { return name }
    guard let one = bundle.path(forResource: "InfoPlist", ofType: "strings", inDirectory: nil, forLocalization: language) else { return "" }
    return own(NSDictionary(contentsOfFile: one)) ?? ""
  }
  return ["id": req.id, "ok": true, "called": names]
}

func activateApp(req: HelperRequest) -> [String: Any] {
  var target: NSRunningApplication?
  if let pid = req.pid, pid > 0 {
    target = NSRunningApplication(processIdentifier: pid)
  } else if let query = req.app?.trimmingCharacters(in: .whitespacesAndNewlines), !query.isEmpty {
    let lower = query.lowercased()
    target = NSWorkspace.shared.runningApplications.first { app in
      if let name = app.localizedName?.lowercased(), name == lower { return true }
      if let bundle = app.bundleIdentifier?.lowercased(), bundle == lower { return true }
      // The name on disk ("Calculator.app"): the localized name differs on a Korean system ("계산기"), and
      // missing it sent every switch to a running app through /usr/bin/open (~100 ms instead of ~5 ms).
      if let file = app.bundleURL?.deletingPathExtension().lastPathComponent.lowercased(), file == lower { return true }
      return false
    } ?? NSWorkspace.shared.runningApplications.first { app in
      if let name = app.localizedName?.lowercased(), name.contains(lower) { return true }
      return false
    }
  }
  guard let app = target else {
    return ["id": req.id, "ok": false, "error": "app-not-running"]
  }
  let ok = app.activate(options: [])
  return ["id": req.id, "ok": ok, "pid": Int(app.processIdentifier)]
}

func numberAttr(_ el: AXUIElement, _ name: String) -> Double? {
  (copyAttr(el, name) as? NSNumber)?.doubleValue
}

/**
 * Sets a slider or stepper to a value in one step instead of dragging by eye, then reads it back. "70%" is a share of
 * its range; so is a plain "70" on a slider that runs from 0 to 1 (volume, brightness).
 */
func setValue(req: HelperRequest) -> [String: Any] {
  guard let handle = req.handle, let el = elementHandles[handle] else { return ["id": req.id, "ok": false, "error": "stale-handle"] }
  let role = stringAttr(el, kAXRoleAttribute as String) ?? ""
  let text = (req.value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
  let percent = text.hasSuffix("%")
  guard role == "AXSlider" || role == "AXIncrementor", let asked = Double(percent ? String(text.dropLast()).trimmingCharacters(in: .whitespaces) : text) else {
    return ["id": req.id, "ok": false, "error": "not-a-number-control"]
  }
  var settable: DarwinBoolean = false
  guard AXUIElementIsAttributeSettable(el, kAXValueAttribute as CFString, &settable) == .success, settable.boolValue else {
    return ["id": req.id, "ok": false, "error": "not-settable"]
  }
  let low = numberAttr(el, kAXMinValueAttribute as String)
  let high = numberAttr(el, kAXMaxValueAttribute as String)
  var wanted = asked
  if let low = low, let high = high, high > low {
    if percent || (high - low <= 1 && asked > high && asked <= 100) { wanted = low + (high - low) * asked / 100 }
    if wanted < low || wanted > high { return ["id": req.id, "ok": false, "error": "out-of-range"] }
  } else if percent {
    return ["id": req.id, "ok": false, "error": "no-range"]
  }
  let err = AXUIElementSetAttributeValue(el, kAXValueAttribute as CFString, NSNumber(value: wanted))
  guard err == .success else { return ["id": req.id, "ok": false, "error": "not-settable"] }
  // Some report success and keep the old value; a slider with ticks lands on the nearest one.
  let got = numberAttr(el, kAXValueAttribute as String)
  // A stepper lands on the number or it does not: the year of a date field runs to 275760, and 0 passed for 2027.
  let near = role == "AXIncrementor" ? 0.5 : max(abs((high ?? 0) - (low ?? 0)) * 0.06, 0.5)
  let moved = got.map { abs($0 - wanted) <= ((high ?? 100) - (low ?? 0) <= 1 ? 0.06 : near) } ?? false
  return ["id": req.id, "ok": moved, "value": settingValue(el) ?? ""]
}

let menuAttributes = ["AXRole", "AXTitle", "AXEnabled", "AXIdentifier", "AXMenuItemMarkChar", "AXChildren"] as CFArray

struct MenuNode {
  let el: AXUIElement
  let title: String
  let enabled: Bool
  let identifier: String
  let marked: Bool
  let children: [AXUIElement]
}

/** One round trip for everything about an item: asked one by one, an app's menus took 5 times as long. */
func menuNode(_ el: AXUIElement) -> MenuNode? {
  var ref: CFArray?
  guard AXUIElementCopyMultipleAttributeValues(el, menuAttributes, AXCopyMultipleAttributeOptions(rawValue: 0), &ref) == .success,
        let got = ref as? [Any], got.count == 6 else { return nil }
  return MenuNode(
    el: el,
    title: (got[1] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
    enabled: got[2] as? Bool ?? true,
    identifier: got[3] as? String ?? "",
    marked: !(got[4] as? String ?? "").isEmpty,
    children: got[5] as? [AXUIElement] ?? []
  )
}

/** The items under a menu bar item or a submenu item: their AXMenu child holds them. */
func menuItems(under node: MenuNode) -> [MenuNode] {
  node.children.flatMap { child -> [MenuNode] in
    guard let menu = menuNode(child) else { return [] }
    return menu.title.isEmpty && !menu.children.isEmpty ? menu.children.compactMap(menuNode) : [menu]
  }
}

func menuBarItems(_ app: NSRunningApplication) -> [MenuNode] {
  let appEl = AXUIElementCreateApplication(app.processIdentifier)
  AXUIElementSetMessagingTimeout(appEl, 1.0)
  guard let bar = copyAttr(appEl, kAXMenuBarAttribute as String), CFGetTypeID(bar) == AXUIElementGetTypeID() else { return [] }
  // The first is the Apple menu: recent files, the account's name, restart and log out.
  return childrenAttr(bar as! AXUIElement).dropFirst().compactMap(menuNode)
}

func menuApp(req: HelperRequest) -> NSRunningApplication? {
  if let pid = req.pid, pid > 0 { return NSRunningApplication(processIdentifier: pid) }
  return frontmostNonExcludedApp(excludePid: req.excludePid)
}

/**
 * Every command in the front app's menu bar, read without opening a menu (50-150 ms for a whole app). A submenu of more
 * than 40 items is data (bookmarks, fonts, encodings), not commands. Which of the rest hold private names is decided by
 * Freedive (`core/menu-commands.ts`).
 */
func listMenu(req: HelperRequest) -> [String: Any] {
  guard let app = menuApp(req: req) else { return ["id": req.id, "ok": false, "error": "no-app"] }
  let deadline = Date().addingTimeInterval(1.2)
  var items: [[String: Any]] = []
  func walk(_ node: MenuNode, _ path: [String], _ depth: Int) {
    let under = menuItems(under: node)
    if under.count > 40 && depth > 0 { return }
    let lastRule = under.lastIndex { $0.title.isEmpty }
    for (index, item) in under.enumerated() {
      if items.count >= 700 || Date() > deadline { return }
      if item.title.isEmpty { continue }
      let here = path + [item.title]
      if !item.children.isEmpty {
        if depth < 3 { walk(item, here, depth + 1) }
        continue
      }
      var out: [String: Any] = ["path": here]
      if !item.enabled { out["disabled"] = true }
      if item.marked { out["on"] = true }
      if !item.identifier.isEmpty && !item.identifier.hasPrefix("_NS:") { out["is"] = item.identifier }
      if let rule = lastRule, index > rule { out["last"] = true }
      items.append(out)
    }
  }
  for top in menuBarItems(app) where !top.title.isEmpty { walk(top, [top.title], 0) }
  var info: [String: Any] = ["pid": Int(app.processIdentifier)]
  if let name = app.localizedName { info["name"] = name }
  return ["id": req.id, "ok": true, "app": info, "menu": items]
}

/** Runs one command by its titles. Looked up again now: a menu changes with the selection, and greyed out it does nothing. */
func pressMenu(req: HelperRequest) -> [String: Any] {
  guard let app = menuApp(req: req), let path = req.path, path.count >= 2 else { return ["id": req.id, "ok": false, "error": "no-app"] }
  var level = menuBarItems(app)
  var found: MenuNode?
  for (index, title) in path.enumerated() {
    let named = level.filter { $0.title == title }
    guard let next = named.first(where: { $0.enabled }) ?? named.first else { return ["id": req.id, "ok": false, "error": "not-found"] }
    found = next
    if index < path.count - 1 { level = menuItems(under: next) }
  }
  guard let item = found, item.children.isEmpty else { return ["id": req.id, "ok": false, "error": "not-found"] }
  guard item.enabled else { return ["id": req.id, "ok": false, "error": "disabled"] }
  AXUIElementSetMessagingTimeout(item.el, 1.0)
  let err = AXUIElementPerformAction(item.el, kAXPressAction as CFString)
  // A command that opens a modal dialog does not answer until it closes: it was sent all the same.
  return ["id": req.id, "ok": err == .success || err == .cannotComplete, "code": Int(err.rawValue)]
}

func writeJson(_ obj: [String: Any]) {
  if let data = try? JSONSerialization.data(withJSONObject: obj),
     let text = String(data: data, encoding: .utf8) {
    print(text)
    fflush(stdout)
  }
}

@main
struct FreediveAxHelper {
  static func main() {
    let trusted = AXIsProcessTrusted()
    writeJson(["ready": true, "trusted": trusted])
    while let line = readLine() {
      // `readLine` blocks the main thread, so the run loop never turned and NSWorkspace kept the front app and
      // the running apps as they were at the first request (TASK-54: after "open Calculator" it still said
      // "Claude", and a query with no pid read the old app's controls). Let pending updates land first.
      RunLoop.current.run(mode: .default, before: Date())
      guard let data = line.data(using: .utf8),
            let req = try? JSONDecoder().decode(HelperRequest.self, from: data) else {
        continue
      }
      switch req.cmd {
      case "active":
        let meta = appMetadata(targetPid: req.pid, excludePid: req.excludePid)
        // Chrome lists its pages 2.2-2.7 s after the first ask, so ask as soon as it is in front, not with the first request.
        if let appEl = meta.appEl {
          var pid: pid_t = 0
          if AXUIElementGetPid(appEl, &pid) == .success { enableManualAccessibility(pid: pid, appEl: appEl) }
        }
        var out: [String: Any] = ["id": req.id, "ok": true, "secure": meta.secure]
        if let info = meta.info { out["app"] = info }
        if let focused = meta.focused { out["focused"] = focused }
        writeJson(out)
      case "query":
        writeJson(queryElements(req: req))
      case "press":
        if let handle = req.handle, let el = elementHandles[handle] {
          if req.onlyCovered == true, !isCovered(el) {
            writeJson(["id": req.id, "ok": false, "error": "in-the-open"])
            continue
          }
          if let before = req.before, Date().timeIntervalSince1970 * 1000 > before {
            writeJson(["id": req.id, "ok": false, "error": "too-late"])
            continue
          }
          // A button that opens a sheet answers only when the sheet has come down (0.3 s and more): it was pressed all the same.
          AXUIElementSetMessagingTimeout(el, 0.15)
          let err = AXUIElementPerformAction(el, kAXPressAction as CFString)
          AXUIElementSetMessagingTimeout(el, 0)
          writeJson(["id": req.id, "ok": err == .success || err == .cannotComplete, "late": err == .cannotComplete, "code": Int(err.rawValue)])
        } else {
          writeJson(["id": req.id, "ok": false, "error": "stale-handle"])
        }
      case "reached":
        // Whether a click on it would get to it: asked when a dialog has come up on the page.
        let el = req.handle.flatMap { elementHandles[$0] }
        writeJson(["id": req.id, "ok": el.map { onTopOf($0) == .control } ?? false])
      case "place":
        writeJson(placeNamed(req: req))
      case "now":
        writeJson(placeNow(req: req))
      case "focus":
        if let handle = req.handle, let el = elementHandles[handle], !takesNoText(el, role: stringAttr(el, kAXRoleAttribute as String) ?? "") {
          let err = AXUIElementSetAttributeValue(el, kAXFocusedAttribute as CFString, kCFBooleanTrue)
          writtenIn = (handle, el)
          writeJson(["id": req.id, "ok": err == .success, "code": Int(err.rawValue)])
        } else {
          writeJson(["id": req.id, "ok": false, "error": "stale-handle"])
        }
      case "set":
        writeJson(setValue(req: req))
      case "activate":
        writeJson(activateApp(req: req))
      case "names":
        writeJson(localNames(req: req))
      case "page":
        writeJson(pageControls(req: req))
      case "page-text":
        writeJson(pageText(req: req))
      case "texts":
        writeJson(windowTexts(req: req))
      case "reveal":
        writeJson(reveal(req: req))
      case "link":
        writeJson(noteLink(req: req))
      case "rows":
        writeJson(rowTexts(req: req))
      case "links":
        writeJson(linkTargets(req: req))
      case "all-links":
        writeJson(allLinks(req: req))
      case "bring-up":
        writeJson(bringUp(req: req))
      case "followed":
        writeJson(followedLink(req: req))
      case "windows-at":
        writeJson(windowsAt(req: req))
      case "playing":
        // Its answer had no number, so nobody ever got it: the app took "unknown" after 250 ms, every time (TASK-92).
        writeJson(playing(ignore: Set((req.ignore ?? []).map(pid_t.init))).merging(["id": req.id]) { $1 })
      case "sound":
        writeJson(sound(req: req))
      case "menu":
        writeJson(listMenu(req: req))
      case "menu-press":
        writeJson(pressMenu(req: req))
      default:
        writeJson(["id": req.id, "ok": false, "error": "unknown-cmd"])
      }
    }
  }
}
