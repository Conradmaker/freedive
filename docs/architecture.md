# Architecture

Freedive is one Electron application with three processes and a small, strictly layered main process. The main process owns everything that can observe or control the machine; the renderer is a pure view over a typed IPC bridge.

```
┌──────────────────────── Renderer (React 19 + zustand) ────────────────────────┐
│  App.tsx (Session / Providers / Settings / Doctor / Onboarding)                │
│  OverlayHud.tsx (#overlay route: annotations + approval card + capsule)        │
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
│  core/safety-policy   risk levels, approval scopes, provenance, secure fields   │
│  platform/*           native input drivers + pointer/key monitor                │
│  capture/*            screen snapshot → resize/JPEG → frame gate                │
│  audio/*              VAD → local STT → transcript (push-to-talk default)       │
│  providers/*          turn HTTP, realtime WebSocket, CLI subprocess, demo       │
│  settings/store.ts    0700 dir, 0600 files, safeStorage secrets                 │
└─────────────────────────────────────────────────────────────────────────────────┘
```

`src/shared/` holds the vendor-neutral contracts used by both sides: `actions.ts`, `action-schema.ts`, `provider.ts`, `events.ts` (engine + bridge events), and `bridge.ts` (`BridgeCommands`, `BridgeEvent`, `AppState`, `SettingsView`). Nothing in `shared` imports Electron, Node or React.

## Main process modules

| Module | Responsibility |
| --- | --- |
| `core/orchestrator.ts` | Session and turn state machine. Owns epochs, approvals, budgets, egress, latency clocks, local-command fast path, takeover pausing, and the `ask`/`done` actions. |
| `core/safety-policy.ts` | `evaluateAction(action, ctx)` → risk (`safe` / `risky` / `destructive`), effect (`allow` / `ask` / `block`), approval scopes, signature, scope-change and provenance decisions. |
| `core/risk.ts`, `core/action-validation.ts` | Coarse action classification helpers and strict runtime validation of model output against `ActionPlan`. |
| `core/plan-json.ts`, `core/prompt.ts` | Extract JSON plans from prose/fences; build the system prompt with active-app snapshot, screen-text-as-data guard, excluded apps and approval mode. |
| `core/demo-provider.ts` | Deterministic offline provider for the demo, tests, E2E and offline self-test. |
| `core/local-commands.ts` | Instant local commands (`scroll down 4`, `click 500,300`, `open Calculator`, `wait 2s`, `type …`) that bypass providers entirely. |
| `core/settings.ts` | TypeBox schema, defaults, normalization with warnings, `applySettingsUpdate`, `toSettingsView`. |
| `core/budget.ts`, `core/egress.ts` | Session time/frame/request budgets with `ok`/`warn`/`exceeded`; per-provider egress counters plus domains (no content). |
| `core/event-log.ts` | Append-only JSONL with secret masking, redaction of action text, partial-line recovery (`parseJsonl` returns `{ records, corruptLines }`). |
| `core/takeover.ts` | 3 px tolerance + hysteresis detector for user pointer and key input. |
| `platform/macos.ts` | CGEvent via Koffi: pointer, clicks, drags, scroll, key events, Unicode string typing (`CGEventKeyboardSetUnicodeString`), secure-field detection via Accessibility API. |
| `platform/windows.ts` (alpha) | `SendInput` via Koffi (mouse, keyboard, Unicode typing), pointer position, held inputs, foreground app snapshot. Windows support is alpha: CI-tested only, not yet live-verified. |
| `platform/linux.ts` | X11 via `xdotool`/`ydotool` when available; Wayland reports unavailable so the app stays in dry-run. |
| `platform/dry-run.ts` | Deterministic no-op driver used when a platform driver is unavailable or `FREEDIVE_FORCE_DRY_RUN=1`. |
| `platform/monitor.ts` | Polls pointer/keys during active sessions and forwards samples to the orchestrator. |
| `capture/capture-controller.ts`, `frame-pipeline.ts` | `desktopCapturer` snapshots, resize/max edge, JPEG encode, perceptual hash + gate to avoid duplicate frames. |
| `audio/vad.ts` | Energy VAD based on sample counts with pre-roll and hangover; no wall-clock drift; handles 22.05 kHz input. |
| `audio/audio-controller.ts` | Push-to-talk/auto-listen gating, chunk buffering, utterance flush on release, VAD→STT→transcript. |
| `audio/stt.ts`, `tts.ts` | Local Whisper via `@huggingface/transformers`; speech synthesis via macOS `say`/platform TTS abstraction. |
| `providers/registry.ts` | Single registry of provider descriptors, factories and `checkProviderStatus`. |
| `app/controller.ts` | `AppController` shared by Electron and headless tests: bridge commands, activity feed, audio wiring, settings, provider checks, doctor. |
| `app/electron-app.ts` | Window creation, transparent overlay window, tray icon, global shortcuts (`Control+Space` toggle listening, `Escape` twice to stop), IPC registration, permission handlers. |
| `app/doctor.ts` | Environment checks: input driver, screen capture, permissions, settings dir, safeStorage, TTS, providers. |

## Turn lifecycle

1. `sendText` (or a final voice transcript) enters `Orchestrator.sendText`.
2. Pre-flight: if a session budget is already `exceeded`, emit `budget` + recoverable `error` and return idle.
3. Phase → `thinking`. If `localCommands` is on and the text matches a local command, the plan is built locally with zero observe/transport/model clocks. Otherwise the orchestrator captures a frame, records it in egress/budget, builds the prompt with the active app, calls the provider and records transport/inference clocks.
4. Provider output is validated. Invalid plans emit a recoverable `error` (`invalid-plan`) instead of throwing.
5. `say` and `ask` text are emitted to the transcript and spoken if TTS is on.
6. For each action: policy evaluation → emit `planned`. `block` emits `blocked`; `ask` emits provenance (if scope change) + `awaiting-approval`, emits `approval.request` and waits for `respondToApproval` or countdown expiry. `always` scope is rejected for destructive signatures; `session` scope is remembered per session; `always` is persisted in settings only when the policy allows it.
7. Before dispatch: pacing delay between actions (`ACTION_SPEED_DELAYS`), phase → `acting`, emit `executing`, run the driver with an `AbortSignal` and pointer-anchor callback. Stop increments the epoch, aborts the signal, releases keys, and marks late results as cancelled/skipped.
8. After completion: a `done` action sets the summary; a mutating drive-mode plan triggers post-action re-observation (`appResponseMs`).
9. A `latency` event carries the six clocks; an `egress` event carries the cumulative summary; post-turn budget is evaluated.
10. Every completed turn emits `session.state('done')` and `session.done` with a summary (the action's summary, the `ask` question, the assistant `say`, or `Task finished.`), so the UI always closes the loop. Stop emits `Stopped (<reason>)`.

## Coordinates and typing

- Model space is `[0, 1000]` relative to the active display; `core/coordinates.ts` converts to and from display DIP × `scaleFactor` for multi-monitor, HiDPI layouts, with clamping.
- On macOS, `type` uses `CGEventKeyboardSetUnicodeString` so text is independent of the active keyboard layout (including Korean/ISO layouts). Other drivers type Unicode through platform APIs (`SendInput` with `KEYEVENTF_UNICODE` on Windows; `xdotool type --clearmodifiers`/`ydotool` on Linux).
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

- `settings.json` — normalized `FreediveSettings`.
- `secrets.json` — `{ [providerId]: base64(safeStorage.encrypt(key)) }`.
- `events.jsonl` — sanitized engine events (masked secrets, redacted type text).
- `benchmarks.jsonl` — append-only bench reports.

Settings updates are validated per-field against TypeBox schemas; invalid fields fall back to defaults and produce warnings instead of errors. On load, a corrupt `settings.json` falls back to safe defaults with a warning.

## Renderer

- **State**: `store/reducer.ts` is a pure `applyBridgeEvent(state, event)` covering session state, transcripts (interim assistant text replaced by the final message), action card upsert by `actionId`, annotations, approval request/resolve, latency history (max 50), budget, egress, summaries, errors and provenance notes. `store/app-store.ts` wraps it in zustand and handles IPC commands, microphone capture, PCM playback for realtime audio, toasts and doctor runs.
- **Screens**: `SessionScreen` (Voice Orb hero, suggestions, voice strip, timeline, approval slot, inspector with Latency / Budget & Egress / Activity), `ProvidersScreen`, `SettingsScreen`, `DoctorScreen`, `OnboardingScreen`, `OverlayHud`.
- **Overlay**: `#overlay` renders `OverlayHud` in a transparent, always-on-top, click-through window (`setIgnoreMouseEvents(true, { forward: true })`); the main process makes it interactive while an approval is pending (`setOverlayInteractive`). Annotations support circle, box, point, label and arrow; a compact approval card with Deny / Allow once sits above a bottom capsule with the orb, phase and Stop / Open buttons.
- **Design system**: `styles/tokens.css` carries the affectUI `--aui-*` tokens and Freedive aliases; `styles/app.css` composes components on those tokens in light and dark themes, with responsive breakpoints at 1120 px and 980 px and reduced-motion support.
- **Studio bridge**: `bridge/studio.ts` implements the entire `BridgeCommands` surface and scripted event flows in the browser. It powers `pnpm dev:studio` and the Playwright studio suite without Electron, and lets the UI be developed and screenshot-tested headlessly.

## CLI and offline self-test

`src/cli/` runs inside Electron's main process (`electron . --cli <command>`):

- `args.ts` — pure argument parsing; `main.ts` — dispatch and JSON/text formatting.
- `synthetic.ts` — a pure-Node PNG encoder and synthetic UI generator (used by smoke tests and benchmarks).
- `bench.ts` — in-process benchmarks for frame resize/hash/gate, validation, policy, local commands, settings, budget, egress, VAD, event log and orchestrator paths.
- `offline-self-test.ts` — 14 end-to-end engine scenarios against the real `Orchestrator` with fake drivers/providers (approvals, scopes, destructive pinning, secure fields, provenance, late responses, stop cancellation, takeover, budgets, egress, JSONL recovery).
- `live-self-test.ts` — opens a Freedive-owned `BrowserWindow` and verifies input driver, capture and own-window detection; real click/typing runs only when TCC grants screen recording and accessibility, otherwise those steps are reported as skipped with hints.
- `smoke-cli.ts` — one synthetic screenshot + read-only prompt per subscription CLI, accepting only `say`/`done`/`annotate` actions and printing no raw CLI output.
