// A real AppKit window with a switch, a checkbox and radios in known states, for tests/live/ax-real-window.test.ts.
// Closes itself after 25 s.
import AppKit
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let win = NSWindow(contentRect: NSRect(x: 200, y: 200, width: 420, height: 260), styleMask: [.titled], backing: .buffered, defer: false)
win.title = "Toggle Fixture"
let v = win.contentView!
let sw = NSSwitch(frame: NSRect(x: 20, y: 200, width: 40, height: 24)); sw.state = .on; sw.setAccessibilityLabel("Wi-Fi"); v.addSubview(sw)
let cb = NSButton(checkboxWithTitle: "Show in menu bar", target: nil, action: nil); cb.frame = NSRect(x: 20, y: 160, width: 200, height: 24); cb.state = .off; v.addSubview(cb)
let r1 = NSButton(radioButtonWithTitle: "Light", target: nil, action: nil); r1.frame = NSRect(x: 20, y: 120, width: 100, height: 24); r1.state = .off; v.addSubview(r1)
let r2 = NSButton(radioButtonWithTitle: "Dark", target: nil, action: nil); r2.frame = NSRect(x: 130, y: 120, width: 100, height: 24); r2.state = .on; v.addSubview(r2)
let b = NSButton(title: "Details…", target: nil, action: nil); b.frame = NSRect(x: 20, y: 70, width: 120, height: 30); v.addSubview(b)
win.makeKeyAndOrderFront(nil)
app.activate(ignoringOtherApps: true)
DispatchQueue.main.asyncAfter(deadline: .now() + 25) { exit(0) }
app.run()
