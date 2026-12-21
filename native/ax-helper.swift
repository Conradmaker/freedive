// Freedive native macOS Accessibility helper (`freedive-ax`).
// Resident JSONL stdin/stdout bridge for sub-15ms frontmost-app inspection,
// deep AX element grounding (including Chrome/Electron web DOM via AXManualAccessibility),
// direct AXPress/AXFocus actions without cursor stealing, and fast NSRunningApplication activation.
// Security: never reads or descends into AXSecureTextField elements.
import AppKit
import ApplicationServices
import Foundation

struct HelperRequest: Decodable {
  let id: Int
  let cmd: String
  let pid: Int32?
  let excludePid: Int32?
  let app: String?
  let handle: String?
  let maxControls: Int?
  let maxNodes: Int?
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
  "electron",
  "window server",
  "dock",
  "notification center",
  "control center",
  "systemuiserver"
]

func isExcludedApp(_ app: NSRunningApplication, excludePid: Int32?) -> Bool {
  if let ex = excludePid, ex > 0, app.processIdentifier == ex { return true }
  let lower = (app.localizedName ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
  return lower == "freedive" || lower == "electron"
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

func frameOf(_ el: AXUIElement) -> CGRect? {
  guard let pos = pointAttr(el, kAXPositionAttribute as String), let sz = sizeAttr(el, kAXSizeAttribute as String),
        sz.width > 0, sz.height > 0 else { return nil }
  return CGRect(origin: pos, size: sz)
}

func walkElements(appEl: AXUIElement, maxControls: Int, maxNodes: Int) -> [[String: Any]] {
  handleGen += 1
  // Retain the previous generation of handles so a background AX poll mid-step
  // cannot invalidate an action handle planned milliseconds earlier.
  let minKeepGen = handleGen - 1
  elementHandles = elementHandles.filter { key, _ in
    guard let colon = key.firstIndex(of: ":"),
          let gen = Int(key[..<colon]) else { return false }
    return gen >= minKeepGen
  }
  var queue: [AXUIElement] = []
  queue.reserveCapacity(512)
  // The part of the enclosing scroll areas that is on screen, per queued element: a row scrolled out of a
  // list still has a place, and a click there would land on whatever is drawn over it.
  var clips: [CGRect?] = []

  // Priority 1 (Freefall transientRoots): open menus, popovers, sheets, dialogs, and focused ancestor container.
  for child in childrenAttr(appEl) {
    let role = stringAttr(child, kAXRoleAttribute as String) ?? ""
    if role == "AXMenu" || role == "AXPopover" || role == "AXSheet" || role == "AXDialog" {
      queue.append(child)
    }
  }
  if let focusedRef = copyAttr(appEl, kAXFocusedUIElementAttribute as String),
     CFGetTypeID(focusedRef) == AXUIElementGetTypeID() {
    let focusedEl = focusedRef as! AXUIElement
    if !isSecureElement(focusedEl) {
      if let parentRef = copyAttr(focusedEl, kAXParentAttribute as String),
         CFGetTypeID(parentRef) == AXUIElementGetTypeID() {
        let parentEl = parentRef as! AXUIElement
        let parentRole = stringAttr(parentEl, kAXRoleAttribute as String) ?? ""
        if parentRole != "AXWindow" && parentRole != "AXApplication" {
          queue.append(parentEl)
        }
      }
      queue.append(focusedEl)
    }
  }
  if let win = frontWindowOf(appEl) {
    if let sheets = copyAttr(win, "AXSheets") as? [AXUIElement] {
      queue.append(contentsOf: sheets)
    }
    queue.append(contentsOf: childrenAttr(win))
  }

  var visited = 0
  var cursor = 0
  var results: [[String: Any]] = []
  results.reserveCapacity(min(maxControls, 150))

  while clips.count < queue.count { clips.append(nil) }
  while cursor < queue.count && results.count < maxControls && visited < maxNodes {
    let el = queue[cursor]
    var clip = clips[cursor]
    cursor += 1
    visited += 1

    let role = stringAttr(el, kAXRoleAttribute as String) ?? ""
    let subrole = stringAttr(el, kAXSubroleAttribute as String) ?? ""
    // Hard boundary: never inspect or traverse into password / secure fields.
    if role == "AXSecureTextField" || subrole == "AXSecureTextField" {
      continue
    }

    if role == "AXScrollArea", let frame = frameOf(el) {
      clip = clip.map { $0.intersection(frame) } ?? frame
    }

    let isInteractive = interactiveRoles.contains(role) || role == "AXRow"
    let pressable = isInteractive && hasPressAction(el)
    if isInteractive, let rawLabel = labelFor(el, role: role),
       let pos = pointAttr(el, kAXPositionAttribute as String),
       let sz = sizeAttr(el, kAXSizeAttribute as String),
       sz.width > 4, sz.height > 4,
       clip.map({ $0.contains(CGPoint(x: pos.x + sz.width / 2.0, y: pos.y + sz.height / 2.0)) }) ?? true {
      let cleanRole = subrole == "AXSwitch" ? "Switch" : role.hasPrefix("AX") ? String(role.dropFirst(2)) : role
      let label = String(rawLabel.prefix(64))
      let handle = "\(handleGen):\(results.count)"
      elementHandles[handle] = el
      var entry: [String: Any] = [
        "role": cleanRole,
        "label": label,
        "cx": pos.x + sz.width / 2.0,
        "cy": pos.y + sz.height / 2.0,
        "width": sz.width,
        "height": sz.height,
        "handle": handle,
        "pressable": pressable
      ]
      if let on = toggleState(el, role: role, subrole: subrole) { entry["on"] = on }
      // A greyed-out control (open-skydive lists "(disabled)"): clicking it does nothing, so say so up front.
      if let enabled = copyAttr(el, kAXEnabledAttribute as String) as? Bool, !enabled { entry["disabled"] = true }
      if settingValueRoles.contains(role), let value = settingValue(el), value != label { entry["value"] = value }
      results.append(entry)
    }

    if queue.count < maxNodes {
      let kids = childrenAttr(el)
      if !kids.isEmpty {
        let cap = min(kids.count, 80)
        for i in 0..<cap {
          queue.append(kids[i])
          clips.append(clip)
          if queue.count >= maxNodes { break }
        }
      }
    }
  }
  return results
}

func queryElements(req: HelperRequest) -> [String: Any] {
  let maxControls = min(max(req.maxControls ?? 150, 10), 250)
  let maxNodes = min(max(req.maxNodes ?? 1800, 100), 3600)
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
        var out: [String: Any] = ["id": req.id, "ok": true, "secure": meta.secure]
        if let info = meta.info { out["app"] = info }
        if let focused = meta.focused { out["focused"] = focused }
        writeJson(out)
      case "query":
        writeJson(queryElements(req: req))
      case "press":
        if let handle = req.handle, let el = elementHandles[handle] {
          let err = AXUIElementPerformAction(el, kAXPressAction as CFString)
          writeJson(["id": req.id, "ok": err == .success, "code": Int(err.rawValue)])
        } else {
          writeJson(["id": req.id, "ok": false, "error": "stale-handle"])
        }
      case "focus":
        if let handle = req.handle, let el = elementHandles[handle] {
          let err = AXUIElementSetAttributeValue(el, kAXFocusedAttribute as CFString, kCFBooleanTrue)
          writeJson(["id": req.id, "ok": err == .success, "code": Int(err.rawValue)])
        } else {
          writeJson(["id": req.id, "ok": false, "error": "stale-handle"])
        }
      case "activate":
        writeJson(activateApp(req: req))
      default:
        writeJson(["id": req.id, "ok": false, "error": "unknown-cmd"])
      }
    }
  }
}
