# Manual test checklist: Windows (alpha) and Linux (beta)

Windows remains **alpha** and Linux remains **beta**. CI builds and unit tests cover both platforms. A [Windows contributor run](validation.md#windows-11-x64) covers a single display and an app-owned test window. Use this checklist on your system and include redacted `doctor` and `self-test` output in an issue or pull request.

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

1. **Onboarding wizard + readiness** — first launch shows the 4-step wizard (Permissions → Provider → Safety/Mode → Ready); denied permissions show “open system settings” / re-check actions; the readiness bar stays visible in the main window after finishing.
2. **5-language UI** — Settings → Language switches en/zh/ja/ko/hi instantly (no restart), `<html lang>` follows, tray menu and Doctor labels translate, CJK/Devanagari text renders without boxes on your system fonts.
3. **Providers detail** — three-layer status (configured/connected/authenticated), CLI path/browse/resolved path+version+sign-in, write-only key save result, Check/Check all with timestamps; a configured-but-not-signed-in CLI must not show “Ready”.
4. **Quick panel** — `⌃Space` toggles the floating panel (voice/text input, mini approval, open-main-window). The maintainer could not press the global hotkey end-to-end in E2E, so this needs a real desktop check.
5. **Voice/TTS** — partial transcripts appear while speaking; platform TTS speaks `say` text and barge-in stops it (<200 ms target) on speech/input/`Esc`; cloud TTS only bills when explicitly selected.
6. **Overlay HUD v2** — when idle the overlay window is hidden and unfocusable (clicks pass straight through); during an approval it appears unfocusable with a single approval card (no duplicates), becomes interactive only over the capsule/card, sits above the taskbar/Dock work area, and arrow annotations fade out.
7. **Narrow window** — at ~960px the Inspector is reachable (drawer/tab) and the session hero is not clipped; in the 981–1100px band the session header wraps inside the main column (header actions must not cover the Inspector tab).
8. **Provider “not checked yet”** — a provider you have not run Check on shows “Not checked yet”, not “Not set up”.

## Windows 11 (alpha)

1. **Doctor** — `pnpm cli -- doctor`. Expected: input driver `windows-sendinput` (Koffi loads `user32.dll`), settings directory `%USERPROFILE%\.freedive` mode is reported as best-effort on NTFS, secure storage (DPAPI) OK, TTS/STT info present, demo/CLI providers as installed.
2. **Dry-run demo** — `pnpm dev`, finish onboarding, keep **Dry run** selected, send "Send the email" with provider Demo. Expected: action cards appear with "Dry run" badges, approvals appear for type and `cmd+enter`, summary appears. No pointer or keyboard input is injected. (Drive switch with missing permissions must show the preflight modal instead of failing silently.)
3. **Live self-test** — `pnpm cli -- self-test --live`. Expected: the Freedive-owned test window opens; `input-driver-available` passes; screen capture and real click/typing pass when the OS allows injection and capture (Windows has no TCC equivalent; capture goes through `desktopCapturer`).
4. **Real input, dry-run off** — switch the header to **Drive** with provider Demo. Click "Allow once" on approvals. Expected: the test window or focused app actually clicks/types/closes; press **Esc twice** during an action and confirm the action stops mid-flight and no keys remain held.
5. **Takeover** — while an action sequence is running, move the physical mouse more than 3 px. Expected: the session pauses, phase shows paused, and resuming re-observes the screen.
6. **Approval safety** — send "Delete the selected text". Expected: destructive approval card shows only **Deny** and **Allow once** (no session/always), and the countdown auto-denies.
7. **Overlay HUD** — during an approval, the transparent overlay window should stay above other windows; clicking buttons works while the card is visible; clicking elsewhere passes through to the app underneath.
8. **Tray and hotkey** — tray icon shows the Freedive orb; `Control+Space` toggles listening; the tray menu Stop works.
9. **Packaging** — Run `pnpm package:win` on Windows to produce an x64 NSIS installer in `dist/`. Run `pnpm smoke:win` on the unpacked app. Install it and run `pnpm smoke:win "C:\path\to\Freedive.exe"` before repeating steps 2–7. The smoke test uses an isolated profile. The live self-test injects real input. Keep its window focused and report any skipped checks.
   - **Codex** — Follow the [MCP guide](codex-mcp.md). Confirm the connection, review a suggestion in Demo mode and verify that an existing draft survives. Clear the draft, insert a suggestion, and confirm that no action runs until you select Send.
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
