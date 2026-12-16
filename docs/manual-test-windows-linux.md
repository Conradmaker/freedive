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

1. **Onboarding and readiness.** Verify two steps, Permissions and Ready. Check the permission retry actions and the readiness bar. Choose Drive, then go back or skip before confirming. The app should stay in Dry run if you skipped, and must report a failed mode save.
2. **5-language UI** — Settings → Language switches en/zh/ja/ko/hi instantly (no restart), `<html lang>` follows, tray menu and Doctor labels translate, CJK/Devanagari text renders without boxes on your system fonts.
3. **Providers detail** — three-layer status (configured/connected/authenticated), CLI path/browse/resolved path+version+sign-in, write-only key save result, Check/Check all with timestamps; a configured-but-not-signed-in CLI must not show “Ready”.
4. **Listening shortcut.** With microphone access enabled, press the configured shortcut (default `Control+Space`) once to start listening and once to stop. Check for conflicts with the OS or input method. Test the quick panel separately if available.
5. **Voice/TTS** — partial transcripts appear while speaking; platform TTS speaks `say` text and barge-in stops it (<200 ms target) on speech/input/`Esc`; cloud TTS only bills when explicitly selected.
6. **Overlay HUD v2** — when idle the overlay window is hidden and unfocusable (clicks pass straight through); during an approval it appears unfocusable with a single approval card (no duplicates), becomes interactive only over the capsule/card, sits above the taskbar/Dock work area, and arrow annotations fade out.
7. **Narrow window** — at ~960px the Inspector is reachable (drawer/tab) and the session hero is not clipped; in the 981–1100px band the session header wraps inside the main column (header actions must not cover the Inspector tab).
8. **Provider “not checked yet”** — a provider you have not run Check on shows “Not checked yet”, not “Not set up”.

## Windows 11 (alpha)

Use a spare, non-elevated editor window with disposable text and no private content. Put it on the primary display. Keep the mouse and keyboard free during live tests. Record the results separately for the unpacked and installed apps. Skip live checks if you cannot isolate the target.

1. **Driver.** Run `pnpm cli -- doctor`. Look for `windows-sendinput`, secure storage availability and the configured speech providers. Check the offline self-test for failures and skips.
2. **Dry run.** Finish onboarding with **Demo** and **Dry run**. Try “Send the email” in Demo. Check the simulated action cards, approval prompts and summary. Confirm that no input reaches the editor. Keep this example in Dry run.
3. **Live self-test.** Run `pnpm cli -- self-test --live` only when ready for real clicks and typing. Keep the Freedive test window focused. Record capture, click and typing results separately. A skipped check gives no evidence of input delivery.
4. **Drive.** Enable **Local fast commands**. In **Drive**, try `scroll down 1` with a long document. When prompted, focus the editor, place the pointer over the document, release modifiers and mouse buttons, then press **F8** within 30 seconds. Verify the document moves. Start `wait 5 s` and press **Esc once**. Repeat with the round stop control. Check that the wait ends early both times. A wait alone needs no F8.
5. **Interruption.** Use the [Codex MCP guide](codex-mcp.md) to propose `["scroll down 1","wait 5 s","scroll up 1"]` as the value of `command`. Review the list and run it once in the editor. During the wait, switch to a second disposable window. Check that neither window receives the final scroll. In separate runs, move the pointer before the second scroll, cancel with Esc, or let the initial F8 prompt expire. Record each result. Completed input remains in place.
6. **Approvals.** Propose `type sample` in Dry run. Use Tab to focus **Deny**, press Enter and check that it skips the action exactly once. In a second attempt, hover over the prompt and let the timer run out. Check that it counts down and denies the request. Repeat and check that **Allow once** never becomes a remembered grant. Edit a proposed draft into an unsupported sentence. Check that sending fails locally and leaves the draft intact. Clear it before ordinary chat.
7. **Overlay.** Check the F8 prompt and target marker before confirming a click on a harmless blank area. Cancel if the marker misses. Verify **Freedive is using your computer**, **Esc to cancel**, the round stop control and step details during live input. Check direction and amount for scrolls, duration for waits and progress for lists. The operation title must omit typed text. Verify that the overlay leaves focus in the editor and that clicks outside its controls pass through. Record display scaling and taskbar position. Test another display layout only if available.
8. **Voice and tray.** With microphone permission and a speech provider, press and release the listening shortcut (default **Control+Space**). Check that listening stays on until you press it again. With push-to-talk on, hold the microphone button and check that release stops listening. Check the tray controls separately. Keep **F8** and **Esc** free. Verify that partial transcripts alone trigger no desktop input. Record the final transcript, action, speech playback and interruption as separate checks. Use synthetic phrases and avoid paid providers unless you intend to use them.
9. **Packaging.** Build the x64 NSIS installer with `pnpm package:win`. Run `pnpm smoke:win` on the unpacked app. Install the package and run `pnpm smoke:win "C:\path\to\Freedive.exe"` with the installed path. The smoke test uses an isolated profile and simulated input. Repeat the desktop checks in the installed app. For the installed live self-test, use the installed executable with `--cli self-test --live`. Report the build and installation separately.
10. **Unicode.** Propose `type 안녕하세요` in Drive. Review the text and select **Allow once**. Focus the empty editor field and confirm with F8. Check the exact text, including any repeated or missing characters. Repeat with longer disposable text. Move the pointer while characters are being typed and check that input stops after a prefix. Return to Dry run when finished.

## Linux (X11, beta)

Prerequisites: X11 session, `xdotool` (preferred) or `ydotool` installed (`sudo apt install xdotool`).

1. **Doctor** — `pnpm cli -- doctor`. Expected: input driver reports `xdotool`-based or `ydotool`-based driver; if neither is installed, the driver is unavailable and Freedive falls back to dry-run with a clear message. Capture: `desktopCapturer` may need PipeWire/portal on newer desktops; note the result.
2. **Dry-run demo** — same as Windows step 2.
3. **Live self-test** — `pnpm cli -- self-test --live`. Expected: input driver check passes when `xdotool`/`ydotool` is present; capture and click/typing checks pass if the X session allows them.
4. **Real input.** In a disposable test window, check clicks and typing with Dry run off. Return focus to Freedive and verify that two presses of `Esc` within 0.9 s stop a running sequence. Windows F8 confirmation is not part of the Linux flow.
5. **Takeover.** Move the pointer during a local action. Record whether the driver detects movement, pauses the sequence and releases held keys. Test the Stop button separately.
6. **Overlay HUD** — on X11 with a compositing window manager, the transparent overlay should show annotations and approval card; if the desktop does not support transparency or always-on-top, note the behavior.
7. **Packaging** — `pnpm package` creates an AppImage in `dist/` (FUSE may be required to run it). Repeat steps 2–6 with the AppImage.
8. **Unicode** — `xdotool type --clearmodifiers` should type Korean and other non-ASCII text; verify with an input field.

## Linux (Wayland, beta)

1. **Doctor** — expected: input driver reports unavailable (Wayland does not allow synthetic input through xdotool); Freedive stays in dry-run.
2. **Dry-run demo, overlay, onboarding, providers, settings, doctor screens** — all UI flows should work exactly as on X11.
3. Note your compositor and version; Wayland input support is a known gap.

## What to report

- OS and version, desktop environment/compositor, display scaling and multi-monitor setup.
- Redacted results from `pnpm cli -- doctor --json` and `pnpm cli -- self-test --live --json`. Omit private paths, application titles and display names.
- Which checklist steps passed/failed and what you observed.
