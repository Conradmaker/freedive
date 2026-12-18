# Architecture

> Current architecture (`v0.3.0+`). Historical v0.1/v0.2 numbers remain marked as such in [validation.md](validation.md).

Freedive is one Electron application with three processes and a small, strictly layered main process. The main process owns everything that can observe or control the machine; the renderer is a pure view over a typed IPC bridge.

```
┌──────────────────────── Renderer (React 19 + zustand) ────────────────────────┐
│  App.tsx (Session / Providers / Settings / Doctor / Onboarding / QuickPanel)   │
│  QuickPanel.tsx (panel.html: the ⌃Space panel, the only control surface)       │
│  OverlayHud.tsx (#overlay route: agent cursor + annotations, click-through)    │
│  store/app-store.ts ── reducer.ts (pure applyBridgeEvent)                      │
│  bridge/index.ts: window.freedive (Electron) or StudioBridge (mock)            │
└───────────────▲───────────────────────────────────────────────┬────────────────┘
                │ freedive:event (BridgeEvent, one-way)         │ freedive:<cmd> (invoke)
┌───────────────┴───────────────────────────────────────────────▼────────────────┐
│                              Preload (contextBridge)                            │
│  window.freedive = { kind: 'electron', invoke, onEvent }                        │
└───────────────▲───────────────────────────────────────────────┬────────────────┘
                │ webContents.send('freedive:event')             │ ipcMain.handle('freedive:*')
┌───────────────┴───────────────────────────────────────────────▼────────────────┐
│                                 Main process                                    │
│  app/electron-app.ts  window + overlay + tray + global shortcuts + IPC routing  │
│  app/controller.ts    AppController: bridge commands, activity, audio, doctor   │
│  core/orchestrator.ts turn loop: observe → plan → approve → act → re-observe    │
│  core/decision.ts     6-question decision layer (fail-closed, behind policy)    │
│  core/safety-policy   risk levels, approval scopes, provenance, secure fields   │
│  platform/*           native input drivers + pointer/key monitor                │
│  capture/*            screen snapshot → resize/JPEG → frame gate                │
│  audio/*              VAD → partial STT → decision/early start → TTS 3-tier     │
│  providers/*          turn HTTP, realtime resident session, CLI subprocess, demo│
│  settings/store.ts    0700 dir, 0600 files, safeStorage secrets                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

`src/shared/` holds the vendor-neutral contracts used by both sides: `actions.ts`, `action-schema.ts`, `provider.ts`, `events.ts` (engine + bridge events), `bridge.ts` (`BridgeCommands`, `BridgeEvent`, `AppState`, `SettingsView`), and `settings-v2.ts` (per-provider settings map `{[id]: {model?, baseUrl?, cliPath?}}` migrated from the v0.1 single fields, plus locale/STT/TTS/hotkey settings). Nothing in `shared` imports Electron, Node or React.

## Main process modules

| Module | Responsibility |
| --- | --- |
| `core/orchestrator.ts` | Session and turn state machine. Runs multi-step observe → plan → approve → act → re-observe loops in Drive mode (`maxStepsPerTurn` 1–25, default 10), enforces local frontmost `excludedApps` capture blocking (`code: 'excluded-app'`, 0 bytes transmitted), compacts long step ledgers (`compactStepLedger`), trips a 3-consecutive-no-change circuit breaker (`code: 'stuck'`), and owns epochs, approvals, budgets, egress, latency clocks, local-command fast path, takeover pausing (`TakeoverDetector` disarmed while awaiting approval), and `say`/`annotate`/`ask`/`done` actions. Skydive's guide mode is enforced, not only prompted: a *where* or *how* request (`where do I turn on dark mode?`, `어디서 켜?`, `どこで`, `在哪`, `कहाँ`; `asksToBeShown`) skips clicks, typing, keys and opening apps with `teach-only` and tells the model to point with `annotate`. `show me my calendar` still opens it. While paused by a takeover, `keep going` / `계속해` / `続けて` / `继续` / `जारी रखो` (`asksToContinue`) resumes like **Hand back** instead of becoming a new request. Within a minute of an `annotate`, `clear that` / `지워줘` / `消して` / `擦掉` / `हटाओ` (`asksToClearMarks`) only clears the drawings (any new sentence already does) and sends nothing, so an editor's text is not deleted by mistake; later it is a normal request ("keep going" would otherwise repeat the last scroll). |
| `core/safety-policy.ts` | `evaluateAction(action, ctx)` → risk (`safe` / `risky` / `destructive`), effect (`allow` / `ask` / `block`), approval scopes, signature, scope-change and provenance decisions. Modes: *Always ask* asks before every step that touches the screen; *Ask if risky* lets safe steps run and remembers approvals; *Full access* runs risky steps too. Destructive steps always ask. |
| `core/decision.ts` (v0.2) | Decision layer (Freefall 6 questions: `addressed_to_agent`, `intent_complete`, `target`, `step_done`, `risk`, `needs_replan`). Local deterministic heuristics only (~0 ms, no network): a model call here would add latency to every utterance. Fail-closed: unanswered = `null` = “not proven”, never “no”. Sits **behind** SafetyPolicy — `applyDecisionRisk` can only upgrade `allow` → `ask`. Log entries are content-free (question, verdict, confidence, backend, latency). |
| `core/risk.ts`, `core/action-validation.ts` | Coarse action classification helpers and strict runtime validation of model output against `ActionPlan`. |
| `core/plan-json.ts`, `core/prompt.ts` | Extract JSON plans from prose/fences; build turn and realtime prompts with active-app snapshot, fenced user `customInstructions` (safety policy always takes precedence), fenced macOS AX UI elements (`<<<UNTRUSTED_UI_ELEMENTS>>>`, skipping secure/sensitive windows), compacted step ledger, screen-text-as-data guard, excluded apps and approval mode. |
| `core/demo-provider.ts` | Deterministic offline provider for the demo, tests, E2E and offline self-test. |
| `core/memory.ts` | Spoken memory (Skydive's Memory): a final `remember that …` / `from now on, …` (and `기억해: …`, `覚えて: …`, `记住：…`, `याद रखो: …`) saves a note to `memory` (up to 10 × 200 chars, kept apart from the user's custom instructions; `withMemory` hands the model both), replies in the same language, and never starts a task — a running one carries on. Gated by Instant commands; when memory is full the reply says to forget a note in Settings. |
| `core/local-commands.ts` | Instant local commands (`scroll down 4`, `click 500,300`, `open Calculator`, `open downloads` (Downloads, Desktop, Documents, Pictures and Videos open as folders on every platform, from the model too), `switch to Safari`, `open Safari and Mail` (up to three; a name that matches no installed app sends the request to the model instead, so `switch to dark mode` still works), `press 7` (the key, unless numbers are shown), `wait 2s`, `type …`, `show numbers` then `click 3`) that bypass providers entirely. Browser and editing shortcuts (`go to the top`, `find on page`, `reopen closed tab`, `address bar`, `tab 3`, `last tab`, `switch apps`, `select all`, `copy`, `cut`, `paste`, `undo`, `redo`, `save`, `full screen`, `end of line`, `select previous word`, `bold the selection`, `left arrow`) are single key presses; closing a tab is not one, since it can lose work. Browser-only keys (`reload`, `new tab`, `reopen closed tab`, `address bar`, `tab 3`) stay instant only while the app behind Freedive is a browser (macOS `appBehindFreedive`; unknown elsewhere, so instant); otherwise the model decides (Freefall's everyday bench: `reload` in a text editor). Scroll, back/forward, tabs, reload, zoom, top/bottom, select all, copy, paste, undo, again and open also work in Korean, Japanese, Chinese and Hindi (`아래로 스크롤해 줘`, `Safari 열어줘`). `what did you say?` (`방금 뭐라고 했어?`, `もう一度言って`, `再说一遍`, `क्या कहा`) says the last reply again, spoken too when voice replies are on (Opensky `fe03f95`; with nothing said yet it goes to the model). `when I say morning, open Mail and Calendar` (also Korean, Japanese, Chinese) saves a routine as a memory note in one fixed form (`core/memory.ts`), so Settings › Memory lists, edits and forgets it; the phrase alone then runs the saved request (Opensky's saved workflows, by voice instead of a JSON array). `save that as a routine called morning` keeps the request just made the same way; the word *routine* is required so `save it as PDF` still reaches the app. |
| `core/settings.ts` | TypeBox schema, defaults, normalization with warnings, `applySettingsUpdate`, `toSettingsView` / `toSettingsViewV2`. Covers the per-provider map, `maxStepsPerTurn` (1–25), locale, STT language/model, TTS tier, motion preference, and hotkey (immediate re-register with rollback on failure). |
| `core/budget.ts`, `core/egress.ts` | Session time budget with `ok`/`warn`/`exceeded`: the orchestrator passes only `maxSessionMs` and `warnAtPercent`, while the class's optional `maxFrames`/`maxRequests` caps are not wired to settings. Counts frames/requests and per-provider egress counters plus domains (no content). |
| `core/event-log.ts` | Append-only JSONL with secret masking, redaction of action text, partial-line recovery (`parseJsonl` returns `{ records, corruptLines }`). |
| `core/takeover.ts` | 3 px tolerance + hysteresis detector for user pointer and key input. |
| `platform/macos.ts` | CGEvent via Koffi: pointer, clicks, drags (`releaseKeys` guarantees mouse-up/modifier-up), scroll, key events, Unicode string typing (`CGEventKeyboardSetUnicodeString`), URL/app `open-app`, secure-field detection, async-cached active-app & Accessibility `visibleElements` UI grounding. |
| `platform/windows.ts` (alpha) | `SendInput` via Koffi (`MOUSEEVENTF_VIRTUALDESK` multi-monitor absolute coordinates, unsigned `uint32` wheel delta encoding, Unicode typing, `GetCursorPos` struct), direct non-`cmd.exe` app/URL launching, held inputs, foreground app snapshot. CI-tested only; not yet live-verified. |
| `platform/linux.ts` | X11 via `xdotool` (case-sensitive X11 KeySym mapping, abort-safe `drag` `mouseup`, URL `open-app`, negative multi-monitor pointer coordinates); pure Wayland reports unavailable so the app stays in dry-run. |
| `platform/dry-run.ts` | Deterministic no-op driver used when a platform driver is unavailable or `FREEDIVE_FORCE_DRY_RUN=1`. |
| `platform/monitor.ts` | Polls pointer/keys during active sessions and forwards samples to the orchestrator. |
| `capture/capture-controller.ts`, `frame-pipeline.ts` | `desktopCapturer` snapshots, resize/max edge, JPEG encode, perceptual hash + gate to avoid duplicate frames. |
| `audio/vad.ts` | Energy VAD based on sample counts with pre-roll and hangover; no wall-clock drift; handles 22.05 kHz input. |
| `audio/audio-controller.ts` | Push-to-talk/auto-listen gating, chunk buffering, utterance flush on release, VAD→STT→transcript. |
| `audio/stt.ts`, `tts.ts` | Local Whisper via `@huggingface/transformers` (v0.2 default `Xenova/whisper-base`; the first download's per-file `progress_callback` goes out as `stt.download` every 200ms, then `null`, for the Model Pull card; tiny/base/small selectable; language from locale setting: auto + en/zh/ja/ko/hi). Partial transcripts are published ~1 s cadence while listening. TTS is three-tier (v0.2): platform voices (`say`/SAPI/`spd-say`→`espeak`, default on) → BYOK cloud voice (OpenAI Realtime `gpt-realtime-2.1-mini` reading the text aloud — `/v1/audio/speech` models shut down 2027-01-06; billed only when selected) → Realtime model audio; every tier barge-in stops (<200 ms observed in tests) on user speech/input/`Esc`. |
| `providers/registry.ts` | Single registry of provider descriptors, factories, shared HTTP 429/5xx exponential-backoff retry (`providers/http.ts`), loopback local server auto-detection (`providers/local-detect.ts`), and three-layer `checkProviderStatusV2` (configured / connected / authenticated; never billable). |
| `app/controller.ts` | `AppController` shared by Electron and headless tests: bridge commands, activity feed, audio wiring (including non-blocking `prewarmResidentRealtime()` on `audio.startListening`), settings, provider checks, doctor. |
| `app/electron-app.ts` | Window creation, transparent overlay window, panel window (top-center always-on-top, 480 px, grows with content, remembers its dragged spot), tray icon (localized), global shortcuts (`Control+Space` opens the panel and starts listening, or stops a running task, `Escape` double-tap emergency stop with self-destruct guard), IPC registration, permission handlers. |
| `app/window-guard.ts` | Freedive's windows only show Freedive: a link (`target="_blank"` or a plain click) opens http(s) in the default browser, never in an Electron window with the bridge; navigation away from the app's own pages is stopped. Pages get only the microphone (no camera) and clipboard writes; every other permission is denied (Electron grants all by default). |
| `app/login-item.ts`, `app/updates.ts` | Opening at login: the system login item on macOS and Windows, on Linux an autostart file that carries Freedive's marker (any other file there is never changed, and the setting names it); that is the only record, and a login launch keeps the main window hidden. Update check: on *Check for updates*, or once a day after you turn on *Check daily* (the renderer's `lib/update-check.ts` keeps the day across restarts), one GitHub releases request with nothing about you; a newer version is a link, never an install or restart. |
| `app/doctor.ts` | Environment checks: input driver, screen capture, permissions, settings dir, safeStorage, TTS, providers. |

## Turn lifecycle

0. **(v0.2) Partial transcripts and early start.** While listening, partial transcripts (~1 s cadence) are shown live. The decision layer answers its six questions over the partial text; when both `intent_complete` and `addressed_to_agent` score ≥ 0.7 the orchestrator may start a *provisional* plan before the utterance ends — reversible, non-transmitting actions only, Drive mode only (configurable off), and discarded by an epoch bump if the final transcript differs or the user cancels. The final transcription itself starts early too (Opensky's trick): once a pause reaches 200 ms the audio so far goes to speech-to-text, and if the pause becomes the end of speech that result is used, so the wait and the transcription overlap instead of adding up; speaking again drops it. The end of speech is 900 ms, so a pause for thought does not cut a request in two (Opensky #376), but when that early result is an instant command or "stop" and you are still quiet, the utterance ends at once — commands get faster, sentences stay whole. The decision result is merged behind SafetyPolicy (it can raise `allow` to `ask`, never reverse a `block`/pinned `ask`).

1. `sendText` (or a final voice transcript) enters `Orchestrator.sendText`.
2. Pre-flight: if a session budget is already `exceeded`, emit `budget` + recoverable `error` and return idle.
3. Phase → `thinking`. If `localCommands` is on and the text matches a local command, the plan is built locally with zero observe/transport/model clocks. Otherwise the orchestrator captures a frame, records it in egress/budget, builds the prompt with the active app, calls the provider and records transport/inference clocks.
4. Provider output is validated. Invalid plans emit a recoverable `error` (`invalid-plan`) instead of throwing.
5. `say` and `ask` text are emitted to the transcript and spoken if TTS is on.
6. For each action: policy evaluation → emit `planned`. `block` emits `blocked`; `ask` emits provenance (if scope change) + `awaiting-approval`, emits `approval.request` and waits for `respondToApproval` or countdown expiry. A denial (or expiry) stops the plan: the rest was planned on top of that step, so it is skipped as `cut-short` and the turn ends `stopped`. `always` scope is rejected for destructive signatures; `session` scope is remembered per session; `always` is persisted in settings only when the policy allows it.
7. Before dispatch: pacing delay between actions (`ACTION_SPEED_DELAYS`), phase → `acting`, emit `executing`, run the driver with an `AbortSignal` and pointer-anchor callback. Stop increments the epoch, aborts the signal, releases keys, and marks late results as cancelled/skipped.
8. After completion: a `done` action sets the summary; a mutating Drive-mode step triggers post-action re-observation (`appResponseMs`): Freedive re-captures until the screen shows a change, 120 ms later once more, and for a click about a second in all (120/250/500 ms, as Freefall waits up to 1.5 s for the first change) so a page that is still loading is not reported to the model as "no visible change" and appends to the running `stepLedger`. Before the next step's screenshot it settles (opendive `aefc06e` adaptive settle): a screen that matches the last look goes on at once, one that still changes (a page painting) is looked at again every 150 ms until it stops, at most 4 times, so the model sees where the step landed instead of a half-loaded page (this replaced a fixed 150 ms wait). The model is asked to send `done` with its last action when the result is predictable (Opendive `aefc06e` finish_on_success), which ends the task with no further model call — but only when the screen confirmed every change; a `done` beside an unconfirmed or failed action is not trusted, and the loop looks again. Unless the model emitted a confirmed `done` or an `ask`, Drive mode loops back to step 3 (up to `maxStepsPerTurn`, default 10) until done, the step limit, or a stuck stop (three steps in a row that change nothing, three failed steps, or a repeat that moved nothing; `code: 'stuck'`). A run that ends any of these ways reports `verification: 'stopped'`, so the UI says it stopped before finishing and names the cause.
9. A `latency` event carries the six clocks; an `egress` event carries the cumulative summary; post-turn budget is evaluated.
10. Every completed turn emits `session.state('done')` and `session.done` with its verdict and, when there is one, a summary (the action's summary, the `ask` question or the assistant `say`; an instant command has none, so the answer is the verdict alone), so the UI always closes the loop. Stop emits `Stopped (<reason>)`.

## Coordinates and typing

- Model space is `[0, 1000]` relative to the active display; `core/coordinates.ts` converts to and from display DIP × `scaleFactor` for multi-monitor, HiDPI layouts, with clamping.
- On macOS, `type` uses `CGEventKeyboardSetUnicodeString` so text is independent of the active keyboard layout (including Korean/ISO layouts). Other drivers type Unicode through platform APIs (`SendInput` with `KEYEVENTF_UNICODE` on Windows; `xdotool type --clearmodifiers`/`ydotool` on Linux).
- Clicks glide the real pointer to the target first (Skydive's "Mouse speed"): `CLICK_GLIDE_MS` by Action pacing — Deliberate 320 ms, Balanced 100 ms, Fast 0 (jump) — on macOS, Windows and Linux (one chained `xdotool mousemove … sleep …` call per glide, so it costs one process; ydotool still jumps), and the overlay pointer uses the same duration so both arrive together. Stop during the glide sends no click.
- Keys are parsed to canonical chords (`cmd+enter`, `ctrl+l`, `shift+tab`, …) and translated per platform.

## Latency clocks

`LatencyClocks` has six additive fields; the sidebar Latency panel renders each against an 800 ms budget and the sum as the turn total.

| Clock | Definition |
| --- | --- |
| `observeMs` | Frame capture age: from `capturedAt` to the moment the turn uses it. |
| `transportMs` | Provider network/startup latency up to the response (reported by the provider adapter when known). |
| `inferenceMs` | Model/CLI planning time. |
| `feedbackMs` | From the plan being ready to the first thing the user sees or hears (assistant text, approval card, or first action). Approval wait time is excluded. |
| `dispatchMs` | Sum of input driver execution time across actions. |
| `appResponseMs` | Post-action re-observation (screen snapshot after mutating actions in drive mode). |

## Storage

`~/.freedive` is created `0700`; files are written atomically (`*.tmp` then rename) with mode `0600`:

- `settings.json` — normalized `FreediveSettings` (v0.2: per-provider map, locale, STT/TTS, motion, hotkey).
- `secrets.json` — `{ [providerId]: base64(safeStorage.encryptStringAsync(key)) }`. `SettingsStore.open()` decrypts them once at startup and keeps them in main-process memory; saving encrypts before the update touches settings, so overlapping updates never overwrite each other.
- `events.jsonl` — sanitized engine events (masked secrets, redacted type text). Past 5 MB it rolls over to `events.jsonl.1`, so it stays under about 10 MB; Settings › Privacy › Clear history deletes both, along with the renderer's last 20 typed requests (`localStorage`).
- `benchmarks.jsonl` — append-only bench reports.

Settings updates are validated per-field against TypeBox schemas; invalid fields fall back to defaults and produce warnings instead of errors. On load, a corrupt `settings.json` falls back to safe defaults with a warning.

## Renderer

- **State**: `store/reducer.ts` is a pure `applyBridgeEvent(state, event)` covering session state, transcripts incl. partial transcripts (interim assistant text replaced by the final message), action card upsert by `actionId`, annotations, approval request/resolve, latency history (max 50), budget, egress, summaries, errors and provenance notes. `store/app-store.ts` wraps it in zustand and handles IPC commands, microphone capture, PCM playback for realtime audio, toasts and doctor runs. `store/setup-store.ts` holds onboarding/readiness state.
- **i18n**: `i18n/` is a typed custom dictionary + `Intl` runtime with full 5-locale coverage (`en`, `ko`, `zh`, `ja`, `hi`, including localized `*-ext.ts` bundles, `{name}` placeholders, `Intl.PluralRules` plurals, Korean `word-break: keep-all`, and English fallback with no raw-key leakage). Locale resolution: saved choice → Electron `app.getLocale()` → `navigator.languages` → `en`; switching is instant (no restart), sets `<html lang>`, and covers tray/Doctor strings in the main process too.
- **Screens**: `SessionScreen` (inset canvas, auto-collapsed Inspector on empty hero, double-layer affectUI Clean composer with the live partial transcript, 2×2 suggestions, timeline, approval slot, error-recovery card, completion summary, Inspector with Overview / Steps / Activity underline tabs), `ProvidersScreen` (3-up App Directory cards + detail panel/drawer, three-layer status, 1-click local server connect), `SettingsScreen` (sidebar sections collapsing to a horizontal pill bar at ≤960 px, bordered `.settings-card` containers, Safety 2×2 numeric grid incl. `maxStepsPerTurn`, Shortcuts reference card), `DoctorScreen` (grouped bordered cards, severity summary, parallel checks), `OnboardingScreen` (one card: screen permission → brain → try ⌃Space), `QuickPanel`, `OverlayHud`.
- **Panel**: `panel.html` in a 480 px transparent, always-on-top window at top-center, toggled by `⌃Space` (press again or Esc twice to stop, on every platform). It is the only control surface while a task runs: text or voice input (`⌘D`), steering mid-task, the step strip and current step, the approval card, Stop and *Hand back* after a takeover. Idle, it names the brain and model. It grows with its content (`panel.resize`), reopens where it was last dragged (`app/panel-position.ts`), and hides on blur only when no session is active.
- **Microphone**: only the main window captures (`lib/mic.ts`, 16-bit PCM over the bridge, nothing on disk). If the input leaves mid-listen (a headset unplugged, AirPods switching away), the track's `ended` reopens the mic on the new default, so listening carries on; a stop of our own never fires it.
- **Overlay**: `#overlay` renders `OverlayHud` in a transparent, always-on-top, click-through window: the gliding agent cursor (`PointerBeaconLayer`) and annotations (circle, box, point, label, arrow) with a hover `×`. Only annotation rects are interactive. Approvals live in the panel, not the overlay.
- **Design system**: `styles/tokens.css` holds the measured affectUI Clean `--aui-*` tokens and Freedive `--fd-*` aliases (light + dark); **19 active MIT components** live in `affectui/` with `NOTICE.affectui.md`, direct Tabler SVG subpaths live in `src/renderer/src/icons.ts` (~623 modules / ~213 ms production build), and Pro patterns are Freedive-owned components. See [design-system.md](design-system.md). Responsive across 960–1920 px desktop viewports; `prefers-reduced-motion` and Settings `data-motion="reduced"` collapse animations cleanly.
- **Studio bridge**: `bridge/studio.ts` implements the entire `BridgeCommands` surface and scripted event flows in the browser. It powers `pnpm dev:studio` and the Playwright studio suite without Electron, and lets the UI be developed and screenshot-tested headlessly. Its URL picks the case: `?scenario=` (approval, complete, partial, error, steer, …), `&locale=`, `&theme=`, `&screen=`, `#panel` / `#overlay`, and `&mode=drive` for a real run instead of a rehearsal (steps then carry their after-check, *Screen changed*).

## CLI and offline self-test

`src/cli/` runs inside Electron's main process (`electron . --cli <command>`):

- `args.ts` — pure argument parsing; `main.ts` — dispatch and JSON/text formatting.
- `synthetic.ts` — a pure-Node PNG encoder and synthetic UI generator (used by smoke tests and benchmarks).
- `bench.ts` — in-process benchmarks for frame resize/hash/gate, validation, policy, local commands, settings, budget, egress, VAD, event log and orchestrator paths.
- `offline-self-test.ts` — 17 end-to-end engine scenarios against the real `Orchestrator` with fake drivers/providers (v0.1's 14 plus decision fail-closed, early-start epoch discard, and TTS barge-in; the original 14 cover approvals, scopes, destructive pinning, secure fields, provenance, late responses, stop cancellation, takeover, budgets, egress, JSONL recovery).
- `live-self-test.ts` — opens a Freedive-owned `BrowserWindow` and verifies input driver, capture and own-window detection; real click/typing runs only when TCC grants screen recording and accessibility, otherwise those steps are reported as skipped with hints.
- `smoke-cli.ts` — one synthetic screenshot + read-only prompt per subscription CLI, accepting only `say`/`done`/`annotate` actions and printing no raw CLI output.
- `mcp-server.ts` — zero-dependency JSON-RPC 2.0 MCP server over `stdio` (`freedive --cli mcp`) exposing read-only / policy-audit tools (`freedive_status`, `freedive_list_providers`, `freedive_doctor`, `freedive_evaluate_action`) that inject no input, and — only while **Settings › Advanced › Let other apps start tasks** is on — `freedive_run`, `freedive_task_status` and `freedive_stop` (Freefall's Bridge). Those reach the running app through `app/control-server.ts`: a loopback port with a random token in `control.json` (mode 0600, removed when the setting is off or the app quits), one JSON line per request. A run is handed to the session exactly as typed text, so approvals, takeover, Esc and the step limits all apply; the MCP process never sends input itself.
