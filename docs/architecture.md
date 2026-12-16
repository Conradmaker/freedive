# Architecture

> v0.2 note: this document describes the current (v0.2) architecture. Sections that differ from v0.1.0 call out the change; v0.1.0-only numbers are marked historical in [validation.md](validation.md).

Freedive is one Electron application with three processes and a small, strictly layered main process. The main process owns everything that can observe or control the machine; the renderer is a pure view over a typed IPC bridge.

```
┌──────────────────────── Renderer (React 19 + zustand) ────────────────────────┐
│  App.tsx (Session / Providers / Settings / Doctor / Onboarding / QuickPanel)   │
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
| `core/orchestrator.ts` | Session and turn state machine. Owns epochs, approvals, budgets, egress, latency clocks, local-command fast path, takeover pausing, and the `ask`/`done` actions. |
| `core/safety-policy.ts` | `evaluateAction(action, ctx)` → risk (`safe` / `risky` / `destructive`), effect (`allow` / `ask` / `block`), approval scopes, signature, scope-change and provenance decisions. |
| `core/decision.ts` (v0.2) | Decision layer (Freefall 6 questions: `addressed_to_agent`, `intent_complete`, `target`, `step_done`, `risk`, `needs_replan`). Backends: `local` (deterministic heuristics, default), `structured` (optional BYOK structured output, strict validation, 2.5 s timeout, never auto-invoked), `hybrid`. Fail-closed: unanswered = `null` = “not proven”, never “no”. Sits **behind** SafetyPolicy — `applyDecisionRisk` can only upgrade `allow` → `ask`. Log entries are content-free (question, verdict, confidence, backend, latency). |
| `core/risk.ts`, `core/action-validation.ts` | Coarse action classification helpers and strict runtime validation of model output against `ActionPlan`. |
| `core/plan-json.ts`, `core/prompt.ts` | Extract JSON plans from prose/fences; build the system prompt with active-app snapshot, screen-text-as-data guard, excluded apps and approval mode. |
| `core/demo-provider.ts` | Deterministic offline provider for the demo, tests, E2E and offline self-test. |
| `core/local-commands.ts` | Instant local commands (`scroll down 4`, `click 500,300`, `open Calculator`, `wait 2s`, `type …`) that bypass providers entirely. |
| `core/settings.ts` | TypeBox schema, defaults, normalization with warnings, `applySettingsUpdate`, `toSettingsView`. v0.2 adds the per-provider map migration from legacy single `model`/`baseUrl`/`cliPath` fields, plus locale, STT language/model, TTS tier, motion preference, and hotkey (immediate re-register with rollback on failure). |
| `core/budget.ts`, `core/egress.ts` | Session time budget with `ok`/`warn`/`exceeded`: the orchestrator passes only `maxSessionMs` and `warnAtPercent`, while the class's optional `maxFrames`/`maxRequests` caps are not wired to settings. Counts frames/requests and per-provider egress counters plus domains (no content). |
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
| `audio/stt.ts`, `tts.ts` | Local Whisper via `@huggingface/transformers` (v0.2 default `Xenova/whisper-base`; tiny/base/small selectable; language from locale setting: auto + en/zh/ja/ko/hi). Partial transcripts are published ~1 s cadence while listening. TTS is three-tier (v0.2): platform voices (`say`/SAPI/`spd-say`→`espeak`, default on) → BYOK cloud speech (OpenAI `/v1/audio/speech`, billed only when selected) → Realtime model audio; every tier barge-in stops (<200 ms observed in tests) on user speech/input/`Esc`. |
| `providers/registry.ts` | Single registry of provider descriptors, factories and three-layer `checkProviderStatus` (configured / connected / authenticated; never billable). |
| `app/controller.ts` | `AppController` shared by Electron and headless tests: bridge commands, activity feed, audio wiring, settings, provider checks, doctor. |
| `app/electron-app.ts` | Window creation, transparent overlay window, quick-panel window (v0.2, top-center always-on-top), tray icon (localized), global shortcuts (`Control+Space` toggles the quick panel and listening, `Escape` twice to stop), IPC registration, permission handlers. |
| `app/doctor.ts` | Environment checks: input driver, screen capture, permissions, settings dir, safeStorage, TTS, providers. |

## Turn lifecycle

0. **(v0.2) Partial transcripts and early start.** While listening, partial transcripts (~1 s cadence) are shown live. The decision layer answers its six questions over the partial text; when both `intent_complete` and `addressed_to_agent` score ≥ 0.7 the orchestrator may start a *provisional* plan before the utterance ends — reversible, non-transmitting actions only, Drive mode only (configurable off), and discarded by an epoch bump if the final transcript differs or the user cancels. The decision result is merged behind SafetyPolicy (it can raise `allow` to `ask`, never reverse a `block`/pinned `ask`).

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

- `settings.json` — normalized `FreediveSettings` (v0.2: per-provider map, locale, STT/TTS, motion, hotkey).
- `secrets.json` — `{ [providerId]: base64(safeStorage.encrypt(key)) }`.
- `events.jsonl` — sanitized engine events (masked secrets, redacted type text).
- `benchmarks.jsonl` — append-only bench reports.

Settings updates are validated per-field against TypeBox schemas; invalid fields fall back to defaults and produce warnings instead of errors. On load, a corrupt `settings.json` falls back to safe defaults with a warning.

## Renderer

- **State**: `store/reducer.ts` is a pure `applyBridgeEvent(state, event)` covering session state, transcripts incl. partial transcripts (interim assistant text replaced by the final message), action card upsert by `actionId`, annotations, approval request/resolve, latency history (max 50), budget, egress, summaries, errors and provenance notes. `store/app-store.ts` wraps it in zustand and handles IPC commands, microphone capture, PCM playback for realtime audio, toasts and doctor runs. `store/setup-store.ts` holds onboarding/readiness state.
- **i18n (v0.2)**: `i18n/` is a typed custom dictionary + `Intl` runtime (5 locales × 617 keys, `{name}` placeholders, `Intl.PluralRules` plurals, English fallback with no raw-key leakage). Locale resolution: saved choice → Electron `app.getLocale()` → `navigator.languages` → `en`; switching is instant (no restart), sets `<html lang>`, and covers tray/Doctor strings in the main process too.
- **Screens**: `SessionScreen` (Voice Orb hero, suggestions, voice strip with partial transcript, timeline, approval slot, error-recovery card, completion summary, inspector with Latency / Budget & Egress / Activity as a drawer on narrow windows), `ProvidersScreen` (grouped cards + detail panel, three-layer status), `SettingsScreen` (sidebar sections: General/Language/Voice/Shortcuts…), `DoctorScreen` (human labels, severity summary, parallel checks), `OnboardingScreen` (4-step wizard), `QuickPanel`, `OverlayHud`.
- **Quick panel (v0.2)**: `#quickpanel` route in a top-center always-on-top window toggled by `⌃Space`; voice/text input, mini status and approval cards, “open main window”. The global hotkey press itself is not exercised end-to-end in E2E (panel covered by studio captures/E2E).
- **Overlay HUD v2**: `#overlay` renders `OverlayHud` in a transparent, always-on-top window. When idle the renderer draws nothing and the window is hidden/unfocusable; while an approval is pending the window shows but stays click-through (`setIgnoreMouseEvents(true, { forward: true })`, `setFocusable(false)`) except over the capsule/slot (window `mousemove` hit-test → `overlay.setInteractive`), and it positions itself above the work area (Dock/taskbar inset via `--hud-workarea-bottom`). Approval requests no longer force focus — the `overlay.setInteractive` bridge command is the only path. Annotations support circle, box, point, label and arrow with fade-out; a single unified approval card sits above a bottom capsule with the orb, phase and Stop / Open buttons (duplicate HUD approval buttons removed in v0.2).
- **Design system**: `styles/tokens.css` is the single source for measured affectUI Clean `--aui-*` tokens and Freedive `--fd-*` aliases (light + dark), with TASK-19's type ladder/geometry refinement; 36 MIT components are vendored in `affectui/` with `NOTICE.affectui.md`, and Pro patterns are Freedive-owned components. See [design-system.md](design-system.md). Responsive breakpoints at 1120 px and 980 px: at ≤1120 px the session header wraps inside the main column (in the 981–1100 px band the Inspector tab stays clickable instead of being covered by header actions) and the Inspector becomes a drawer/tab; at ≤980 px run-meta hides. `prefers-reduced-motion` plus a Settings override (`data-motion`).
- **Studio bridge**: `bridge/studio.ts` implements the entire `BridgeCommands` surface and scripted event flows in the browser. It powers `pnpm dev:studio` and the Playwright studio suite without Electron, and lets the UI be developed and screenshot-tested headlessly.

## CLI and offline self-test

`src/cli/` runs inside Electron's main process (`electron . --cli <command>`):

- `args.ts` — pure argument parsing; `main.ts` — dispatch and JSON/text formatting.
- `synthetic.ts` — a pure-Node PNG encoder and synthetic UI generator (used by smoke tests and benchmarks).
- `bench.ts` — in-process benchmarks for frame resize/hash/gate, validation, policy, local commands, settings, budget, egress, VAD, event log and orchestrator paths.
- `offline-self-test.ts` — 17 end-to-end engine scenarios against the real `Orchestrator` with fake drivers/providers (v0.1's 14 plus decision fail-closed, early-start epoch discard, and TTS barge-in; the original 14 cover approvals, scopes, destructive pinning, secure fields, provenance, late responses, stop cancellation, takeover, budgets, egress, JSONL recovery).
- `live-self-test.ts` — opens a Freedive-owned `BrowserWindow` and verifies input driver, capture and own-window detection; real click/typing runs only when TCC grants screen recording and accessibility, otherwise those steps are reported as skipped with hints.
- `smoke-cli.ts` — one synthetic screenshot + read-only prompt per subscription CLI, accepting only `say`/`done`/`annotate` actions and printing no raw CLI output.
