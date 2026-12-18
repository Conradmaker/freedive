# Manual test checklist: Windows (alpha) and Linux (beta)

Freedive's Windows (**alpha**) and Linux (**beta**) support is implemented and covered by CI builds and unit tests, but live desktop behavior has not yet been verified by the maintainer on real Windows/Linux hardware. On Windows especially, expect rough edges: the input driver, CLI `.cmd` shim handling, overlay HUD, tray/hotkey and TTS paths have never run on a real Windows desktop. Use this checklist on your machine and report results (include `doctor` and `self-test` output) in an issue or pull request.

Prerequisites: Node.js 24+, pnpm 8+.

```bash
pnpm install
pnpm build
pnpm cli -- doctor
pnpm cli -- self-test
pnpm e2e:electron     # real Electron app in demo mode; does not require OS permissions
```

## v0.2 additions to check

Beyond the platform steps below, on Windows (alpha) and Linux (beta) please also verify:

1. **First run + readiness** — first launch shows one setup card (screen permission → brain → try ⌃Space); denied permissions show “Open System Settings”; the readiness card stays visible at the bottom of the sidebar after Start.
2. **5-language UI** — Settings → Language switches en/zh/ja/ko/hi instantly (no restart), `<html lang>` follows, tray menu and Doctor labels translate, CJK/Devanagari text renders without boxes on your system fonts.
3. **Providers detail** — three-layer status (configured/connected/authenticated), CLI path/browse/resolved path+version+sign-in, write-only key save result, Check/Check all with timestamps; a configured-but-not-signed-in CLI must not show “Ready”.
4. **Panel** — `⌃Space` opens the top-center panel and pressing it again stops a running task; drag it elsewhere, close and reopen — it returns to the dragged spot. The maintainer could not press the global hotkey end-to-end in E2E, so this needs a real desktop check.
5. **Voice/TTS** — partial transcripts appear while speaking; platform TTS speaks `say` text and barge-in stops it (<200 ms target) on speech/input/`Esc`; cloud TTS only bills when explicitly selected.
6. **Overlay** — stays click-through; while acting it draws the agent cursor and annotations only (approvals appear in the panel), and arrow annotations fade out.
7. **Narrow window** — at ~960px the Inspector is reachable (drawer/tab) and the session hero is not clipped; in the 981–1100px band the session header wraps inside the main column (header actions must not cover the Inspector tab).
8. **Provider “not checked yet”** — a provider you have not run Check on shows “Not checked yet”, not “Not set up”.

## Since v0.3 (unit-tested, never run on a real desktop)

1. **Tray menu** — idle: Open, Start listening, Quit. While a task runs: Stop first, and no Start listening.
2. **Closed window** — close the main window, then use tray › Open, and also launch Freedive again. Both bring the window back.
3. **Open at login** — Settings › General. Windows: the entry appears in Task Manager › Startup, and turning it off there shows off in Freedive. Linux: `~/.config/autostart/freedive.desktop` appears and goes away; an AppImage starts from the file you keep. After signing in again: no window and no microphone, only the tray.
4. **Shortcut taken** — let another app hold `Control+Space`, then start Freedive. The sidebar card says the shortcut is taken; clicking it opens Settings › Shortcuts.
5. **Held keys** — hold `Ctrl` (or a mouse button) when a step is about to type or click. Freedive waits up to 3 s, then pauses instead of sending Ctrl+Return. Linux can't read held keys, so it doesn't wait there.
6. **Screen change** — plug in or unplug a monitor, or change scaling, mid-task. The task stops with “screen changed”; the taskbar moving does not stop it. Locking the screen or sleeping mid-task, or while listening, stops with “screen locked” and the microphone turns off.
7. **Muted microphone** — mute the mic in hardware or with a privacy switch while listening. After 5 s listening stops and says to check the mute; a quiet room keeps listening.
8. **Links and updates** — a provider's docs link opens in your browser, not inside Freedive. Settings › Advanced › Check for updates answers in a second or two.

## Windows 11 (alpha)

1. **Doctor** — `pnpm cli -- doctor`. Expected: input driver `windows-sendinput` (Koffi loads `user32.dll`), settings directory `%USERPROFILE%\.freedive` mode is reported as best-effort on NTFS, secure storage (DPAPI) OK, TTS/STT info present, demo/CLI providers as installed.
2. **Rehearsal demo** — `pnpm dev`, finish first run with the Demo brain, send "Send the email". Expected: steps show "Rehearsal", approvals appear for typing and `cmd+enter`, a summary appears, a pointer labeled "Rehearsal" marks each click target on the overlay, and no real pointer or keyboard input is sent.
3. **Live self-test** — `pnpm cli -- self-test --live`. Expected: the Freedive-owned test window opens; `input-driver-available` passes; screen capture and real click/typing pass when the OS allows injection and capture (Windows has no TCC equivalent; capture goes through `desktopCapturer`).
4. **Real input** — connect a real brain and turn off **Settings › Safety › Rehearse only**. Click "Allow once" on approvals. Expected: the test window or focused app actually clicks/types/closes; press **Esc twice** during an action and confirm the action stops mid-flight and no keys remain held.
5. **Takeover** — while an action sequence is running, move the physical mouse more than 3 px. Expected: the session pauses, phase shows paused, and resuming re-observes the screen.
6. **Approval safety** — send "Delete the selected text". Expected: destructive approval card shows only **Deny** and **Allow once** (no "Allow for session"), and the countdown auto-denies.
7. **Overlay HUD** — during an approval, the transparent overlay window should stay above other windows; clicking buttons works while the card is visible; clicking elsewhere passes through to the app underneath.
8. **Tray and hotkey** — tray icon shows the Freedive orb; `Control+Space` toggles listening; the tray menu Stop works.
9. **Packaging** — `pnpm package` produces an NSIS installer in `dist/`; install it and repeat steps 2–7 with the installed app.
10. **Clipboard/Unicode** — with provider Demo or a real provider configured, type Korean text (e.g. `type 안녕하세요`) and confirm Unicode typing through `SendInput` produces the exact string.

## Linux (X11, beta)

Prerequisites: X11 session, `xdotool` (preferred) or `ydotool` installed (`sudo apt install xdotool`).

1. **Doctor** — `pnpm cli -- doctor`. Expected: input driver reports `xdotool`-based or `ydotool`-based driver; if neither is installed, the driver is unavailable and Freedive falls back to dry-run with a clear message. Capture: `desktopCapturer` may need PipeWire/portal on newer desktops; note the result.
2. **Dry-run demo** — same as Windows step 2.
3. **Live self-test** — `pnpm cli -- self-test --live`. Expected: input driver check passes when `xdotool`/`ydotool` is present; capture and click/typing checks pass if the X session allows them.
4. **Real input, dry-run off** — same as Windows step 4; confirm clicks/typing reach the Freedive-owned window and `Esc` twice stops a running sequence.
5. **Takeover** — same as Windows step 5 (pointer polling uses the driver when available).
6. **Overlay HUD** — on X11 with a compositing window manager, the transparent overlay should show annotations and approval card; if the desktop does not support transparency or always-on-top, note the behavior.
7. **Packaging** — `pnpm package` creates an AppImage in `dist/` (FUSE may be required to run it). Repeat steps 2–6 with the AppImage.
8. **Unicode** — `xdotool type --clearmodifiers` should type Korean and other non-ASCII text; verify with an input field.

## Linux (Wayland, beta)

1. **Doctor** — expected: input driver reports unavailable (Wayland does not allow synthetic input through xdotool); Freedive stays in dry-run.
2. **Dry-run demo, overlay, onboarding, providers, settings, doctor screens** — all UI flows should work exactly as on X11.
3. Note your compositor and version; Wayland input support is a known gap.

## What to report

- OS and version, desktop environment/compositor, display scaling and multi-monitor setup.
- `pnpm cli -- doctor --json` and `pnpm cli -- self-test --live --json` output.
- Which checklist steps passed/failed and what you observed.
