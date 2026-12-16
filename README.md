# Freedive

[![CI](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml/badge.svg)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)

Open-source, cross-platform computer-use copilot inspired by OpenAI Skydive. Freedive watches your screen, listens to your voice or text requests, and drives your desktop with you in control: **Dry run by default, explicit approval for risky actions, and a one-keystroke stop.**

It is an Electron + TypeScript desktop app for macOS, Linux and Windows (**Windows is currently alpha** — see [Verification scope](#verification-scope-honest)). It works with your own API keys **or** your existing Claude, ChatGPT and Google Antigravity subscriptions through their official CLIs (`claude`, `codex`, `agy`) — unmodified, with your existing sign-in, the same ToS-safe pattern [Paseo](https://github.com/getpaseo/paseo) uses.

**v0.3.0** rebuilds the entire product surface on the TASK-28 design bible and closes the reliability gaps found in a comparative review of open-source computer-use agents: a 2-step **Mode → Review** onboarding (FirstSuccess-231), rebuilt **Session / Inspector / Providers / Settings / Doctor / HUD / QuickPanel** screens on two weights and an 11–24 px type ladder, a new brand mark and icon system, a **warm Claude CLI spare** with `--strict-mcp-config`, steer-while-running, TTS echo prevention, real takeover detection, single-socket Realtime turns, multi-monitor capture matching, an own-UI guard, idle capture stop, honest egress accounting, and explicit-consent STT downloads. Details below and in [docs/validation.md](docs/validation.md).

![Freedive session, light theme](docs/screenshots/session-hero-light-1440.png)

![Quick panel](docs/screenshots/quickpanel-light.png)

| Approval gate | Partial transcript (early start) |
| --- | --- |
| ![Approval card](docs/screenshots/session-approval-light-1440.png) | ![Partial transcript](docs/screenshots/session-partial-light-1440.png) |

| Overlay HUD | Providers detail (dark) | Settings in Korean |
| --- | --- | --- |
| ![Overlay HUD](docs/screenshots/hud-approval-light.png) | ![Providers detail](docs/screenshots/providers-detail-dark-1440.png) | ![Settings Korean](docs/screenshots/settings-language-ko-light.png) |

| Session (dark) | Providers in Korean | Narrow window (960 px) |
| --- | --- | --- |
| ![Session dark](docs/screenshots/session-hero-dark-1440.png) | ![Providers Korean](docs/screenshots/providers-ko-light.png) | ![Narrow window](docs/screenshots/session-hero-light-960.png) |

## What's new in v0.3.0

- **Design bible applied to every screen.** Two weights (400/500), an 11–24 px type ladder (no 10 or 21 px), a 6/8/10/12/16/999 radius ladder, neutral light/dark surface ramps and an 800 px session column. Session renders hero, a 520 px approval card with a 300 ms resolved-row morph, a `DoneCard` with verified/unverified/asked/stopped states, and a 520 px error card with one primary Retry; the Inspector docks at 316 px from 1240 px and becomes a 360 px focus-trapped drawer below that; Onboarding, Providers, Settings, Doctor, the HUD and the QuickPanel were rebuilt on the same tokens. Narrow layouts 960–1920 px pass the axe serious/critical = 0 gate in English and key-width Korean. Details: [docs/design-system.md](docs/design-system.md).
- **FirstSuccess-231 onboarding.** Mode → Review in two screens with a 60 px mode radio pair; Step 2 carries permissions, provider summary and disclosure. Starting in Dry run takes two clicks and lands on a focused composer. Measured in studio at 1440×900 (ko): onboarding visible 0.40 s after load, hero 0.94 s after Continue, first verified Done 0.84 s after the first suggestion — **2.21 s total**, 2 screens, 3 pointer actions, 0 approvals. In the real Electron window (1240×820, fresh `FREEDIVE_HOME`), launch-to-onboarding was 2.1 s and onboarding-to-first-Done 0.89 s after reaching the hero manually.
- **Unified Providers hub.** Login-shell `PATH` resolution and verified executable paths, real login classification per CLI, a model catalog with `ModelPicker`, and a connection flow where saving a key never activates it — the active provider changes only when you choose it.
- **Warm Claude CLI spare.** When `cli-claude` is active, Freedive pre-spawns at most one one-shot CLI process (stdin open) on session start or provider/settings change, refills it as a request starts, and drains it after 60 s idle or on exit. Spare keys include model and args so a change respawns; a failure after the prompt is written is never retried. `--strict-mcp-config` (with no MCP config) keeps user/project MCP servers out of the request.
- **Steer while running.** A new message during an active turn replaces queued corrections and cancels/replans the current turn through the same guarded path the text box, voice transcripts and QuickPanel use; corrections during approval deny the pending approval instead of corrupting it.
- **TTS echo prevention and transcript queue.** Recent TTS text (plus a 1.5 s tail) is compared against incoming transcripts (word and CJK/Hangul bigram overlap ≥ 0.6) so Freedive does not stop its own speech, while real user corrections still interrupt. `bargeInMode` is `auto` (default), `always` or `off`; speech recognized while STT is busy waits in a bounded queue instead of being dropped.
- **Takeover and pause/resume.** A real input monitor (ignoring synthetic agent input and Freedive's own focused windows) pauses the agent after 200 ms of quiet real input; pause/resume is exposed over the bridge and wired to the HUD, clearing queued speech, approvals and held keys.
- **Own-UI guard.** Clicks, moves, scrolls and drag endpoints that land on Freedive's own HUD capsule, approval slot, QuickPanel or main window (8 px margin) are skipped as `skipped: own-ui` before approval, repeats or execution — it cannot be overridden by approval mode or session scope.
- **Realtime fixes.** Microphone PCM is normalized to 24 kHz mono before it reaches the socket; a turn uses one resident socket and returns the tool result plus the next frame on that same socket, falling back to one-shot only if connecting fails; the session receives sanitized live instructions with active and excluded apps; installed-app resolution blocks ambiguous or unknown `open-app` targets with candidates instead of guessing.
- **Multi-monitor capture and overlay honesty.** Capture matches sources by `display_id`, chooses the explicit target display, then the display under the cursor, then primary; a mismatch is reported as `null` plus mismatch stats rather than relabelled as primary. The HUD and QuickPanel move to the target display, `--hud-workarea-bottom` follows the display the overlay is actually on, and cross-display frame diffs return `null`. Negative-origin coordinates are tested.
- **Idle capture and honest egress.** Capture/JPEG work stops after 30 s idle and restarts on session, panel, approval, audio, hotkey or settings activity (never while an approval is pending). The egress ledger counts Realtime audio only for seconds actually written to the socket; local STT and BYOK text paths record 0 audio sent.
- **Explicit-consent STT with cache integrity.** The first Whisper download requires explicit consent (`stt-consent-required`); a complete cache loads offline without asking again; incomplete, malformed or unloadable caches are cleaned and re-requested with `recover`. Doctor reports cache/consent/load state honestly.
- **Session reliability and reachability.** Post-check verification, stale-capture skip, repeat-no-change skipping and dependent-coordinate blocking after an unverified post-check; an OS-global approval shortcut (`⌘⇧↵` / `Ctrl+Shift+Enter`) for a pending approval; local commands; a pointer event emitted once before each Drive coordinate action.
- **Cross-platform CI.** Linux and Windows unit-test failures fixed (absolute-path node shebangs, platform-deterministic PATH separators, win32 test contract), so all five CI jobs pass across macOS, Ubuntu and Windows.

## What makes Freedive different

Most computer-use demos optimize for the best-case demo. Freedive is built around the failure modes people actually report with Skydive and its open-source alternatives (we researched them in [docs/research/community-feedback.md](docs/research/community-feedback.md)):

- **Responsiveness is decoupled from model speed.** Action pacing has three deliberate speeds; risky actions always use a countdown. You can also type/click/scroll/open/wait locally without waiting on a model (`localCommands`). A steered correction during a run cancels and replans rather than being rejected.
- **Stop means stop.** Stop cancels in-flight actions mid-execution, invalidates the turn's epoch so late model responses are discarded, releases held keys and never re-acquires the pointer. `Esc` twice within 0.9 s or clicking Stop does the same.
- **Push-to-talk by default.** Audio is only captured while you hold the mic button. Auto-listen is opt-in, and no audio is sent to a provider when Freedive is not listening.
- **Egress ledger.** Every session shows frames, audio seconds, text turns and domains sent per provider — never their content — so you know exactly what left your machine. Audio seconds are counted only when audio is actually sent.
- **Instruction provenance.** On-screen text is treated as data. Changing scope (a new app or domain, a URL typed into the bar) requires approval, and destructive actions are always pinned to "Allow once" — they can never be remembered for the session or forever.
- **Session time budget.** Session time is the only configured and enforced budget: it warns at `warnAtPercent` (default 80 %) and stops the session when `sessionBudgetMinutes` is reached. Frames and requests are counted and shown, but no frame/request cap is configured or enforced yet (see [Known limitations](#known-limitations)).
- **You can take the mouse back.** A 3 px tolerance plus hysteresis separates your input from the agent's; any real input pauses the agent, and keys are released immediately.
- **The agent cannot click its own UI.** Freedive's overlay, approval card, QuickPanel and main window are excluded from coordinate actions before approval.
- **Keyboard-layout-independent typing.** On macOS, text is typed as Unicode strings so ISO, Korean and other layouts do not corrupt what the model asked to type.
- **Noisy input, handled honestly.** Sample-count VAD (no clock drift), `22.05 kHz` audio handled without resampling artifacts, echo-filtered transcripts, JSONL logs that recover from partially-written lines.
- **Safe settings.** Settings are schema-validated with safe defaults; the config directory is `0700`, files are `0600`, and invalid values fall back with warnings instead of bricking the app.
- **Recoverable model failures.** Invalid plans become recoverable errors, prompts include an active-app snapshot, `ask` is available for ambiguity, and the screen is re-observed after mutating actions.

## Verification scope (honest)

v0.3.0 was verified **offline** on the development machine plus one read-only live CLI smoke: unit/integration tests, the offline self-test, Playwright studio + Electron E2E (with the axe serious/critical gate), the A1–A12 acceptance checks and FirstSuccess-231 timings, benchmarks, packaging, a packaged-app launch check, and one synthetic read-only prompt per subscription CLI. Full evidence: [docs/validation.md](docs/validation.md).

Test counts below are from the final v0.3.0 tree, including the TASK-38 dialog-i18n tests (`5f753b4`). Earlier v0.3 runs before that commit recorded 64 files / 649 passed + 2 skipped (651) at `56ec69c`/`33faa11`.

| Platform | Automated checks | Live desktop run |
| --- | --- | --- |
| **macOS 26.3 (arm64, Apple Silicon)** | 656 unit/integration tests passed + 2 platform-specific tests skipped (65 files, 658 total); offline self-test 17/17; Playwright E2E 18/18 (studio 14 + Electron 4) including an axe serious/critical = 0 gate over 12 primary screens; benchmarks; packaging | Verified within what TCC allowed: real Electron app at 1240×820 (fresh home, Korean) for onboarding → demo → email approvals → done, HUD geometry on the physical display, packaged CLI and packaged GUI launch; `say`/`doctor`/`bench`. **TCC Screen Recording/Accessibility were not exercised**, so real click/typing injection was not live-tested (dry-run driver in E2E). |
| **Windows 11 (alpha)** | CI matrix: typecheck, lint, unit tests, build | **Alpha — not live-tested** on a real Windows machine. Platform driver is implemented with `SendInput`/`user32` via Koffi and unit-typed; follow [docs/manual-test-windows-linux.md](docs/manual-test-windows-linux.md) and expect rough edges. |
| **Linux (X11 / Wayland) (beta)** | CI matrix: typecheck, lint, unit tests, build | **Not live-tested** on a real Linux desktop. X11 uses `xdotool`/`ydotool` when installed; Wayland reports `linux-wayland-unavailable` and falls back to the dry-run driver. See the manual checklist. |

Subscription CLIs were smoke-tested live on macOS in v0.3 with one synthetic 640×400 screenshot and a read-only prompt each (`pnpm exec electron . --cli smoke-cli --provider all --json`, exit 0; no BYOK key, no billable API call). The smoke runs outside the app, so Claude is a cold one-shot (no warm spare):

- **Codex CLI 0.172.0** — passed in 10.2 s; returned `["done"]`.
- **Claude Code CLI 2.1.332** — passed in 3.7 s; returned `["annotate", "done"]`. (An earlier v0.1 smoke hit the account's 5-hour limit, which was reported cleanly in the error result; retry after reset passed.)
- **Antigravity CLI (`agy`) 1.5.32** — passed in 37.1 s; returned `["done"]`.

**Not exercised in v0.3.0:** real Whisper model download or live microphone transcription; real TTS audio playback; a live OpenAI Realtime socket; any billable API call; macOS TCC permission prompts and real desktop input injection in CI; Windows/Linux on real hardware; real multi-monitor capture and overlay movement; the native STT consent dialog flow; pressing the `⌃Space` global hotkey or the `⌘⇧↵` OS-global approval shortcut end-to-end in E2E; the Claude warm-spare path with a live paid call (covered by fake-CLI tests). Translation quality is verified only for key parity, placeholders and rendered copy. See [Known limitations](#known-limitations) and [docs/validation.md](docs/validation.md).

## Install and run

Requirements: Node.js 24+, pnpm 8+, and macOS 13+ / Linux / Windows 10+ (alpha).

```bash
pnpm install
pnpm dev            # Electron app with hot reload
pnpm build          # typecheck + build main/preload/renderer into out/
pnpm test           # Vitest unit + integration tests
pnpm verify         # typecheck + lint + vitest + build
pnpm e2e            # Playwright: studio UI suite + real Electron suite (needs pnpm exec playwright install chromium once)
pnpm package:mac    # unpacked macOS arm64 .app (dist/mac-arm64/Freedive.app)
```

On first launch the onboarding wizard opens on **Mode** (Dry run selected), then **Review** with permissions, provider and disclosure. Demo works offline in Dry run; the readiness bar stays visible afterwards.

### CLI

The CLI runs inside Electron's Node runtime (needed for `nativeImage` and capture APIs):

```bash
pnpm cli -- doctor                 # input driver, capture, permissions, storage, TTS, STT, providers
pnpm cli -- self-test              # 17 offline end-to-end engine scenarios, no network
pnpm cli -- self-test --live       # opens a Freedive-owned test window; real input only if TCC allows
pnpm cli -- bench                  # in-process latency benchmarks (writes ~/.freedive/benchmarks.jsonl)
pnpm cli -- smoke-cli --provider codex   # one synthetic screenshot + read-only prompt per CLI
pnpm cli -- help
```

Add `--json` for machine-readable output, `--iterations N` for bench, `--no-write` to skip appending benchmark history. Note: on some launches `--json` output is preceded by a `[login-shell-env] applied {...}` log block before the JSON body; strict JSON consumers should skip leading non-JSON lines. `FREEDIVE_HOME` overrides the config directory (`~/.freedive`), `FREEDIVE_FORCE_DRY_RUN=1` forces the dry-run input driver, and `FREEDIVE_CLI_PATH` overrides a CLI binary path for smoke tests.

## Providers

Choose a provider in **Providers** (or `settings.providerId`):

| Provider | Transport | Auth | Notes |
| --- | --- | --- | --- |
| `demo` | in-process | none | Offline scripted plans (demo turns, email flow, destructive action). Used by tests and first-run. |
| `openai` | HTTPS | `OPENAI_API_KEY` or saved key | Responses API with structured JSON action plans. Default model `gpt-5-mini`. |
| `anthropic` | HTTPS | `ANTHROPIC_API_KEY` or saved key | Messages API. Default model `claude-sonnet-4-5`. |
| `gemini` | HTTPS | `GEMINI_API_KEY` / `GOOGLE_API_KEY` or saved key | generateContent with JSON response mode. Default model `gemini-2.5-flash`. |
| `openai-compatible` | HTTPS | `FREEDIVE_COMPAT_API_KEY` or saved key | Any chat-completions endpoint (OpenRouter, Ollama, vLLM, LM Studio). Set base URL (`FREEDIVE_COMPAT_BASE_URL` fallback). |
| `openai-realtime` | WebSocket | `OPENAI_API_KEY` or saved key | Resident session; mic audio normalized to 24 kHz mono; one socket per turn with tool-result roundtrip (default `gpt-realtime-2.1-mini`, transcription `gpt-realtime-whisper`). |
| `cli-codex` | subprocess | existing `codex` login | `codex exec` with read-only sandbox, ephemeral session, ignored user config, JSON schema output. BYOK keys are stripped from the child env. |
| `cli-claude` | subprocess | existing `claude` login | `claude -p` print mode, tools disabled, no session persistence, no settings sources, `--strict-mcp-config`, JSON schema output, warm one-shot spare pool. BYOK keys stripped from the child env. |
| `cli-antigravity` | subprocess | existing `agy` login | `agy` print/stream-json mode in plan mode with sandbox and JSON schema output. BYOK keys stripped from the child env. |

Provider status is shown in three layers — configured / connected / authenticated — and **Check** never makes a billable request. Details, exact invocations and privacy notes for each CLI bridge are in [docs/providers.md](docs/providers.md). API keys are write-only from the renderer and stored through the OS secret store (`safeStorage`); they are never returned to the UI or written to logs.

## Safety model

- **Execution modes:** `dry-run` (default; actions are planned and validated but input is not injected) and `drive`. Switch in the header or with `session.setMode`; Drive is gated by a preflight check when permissions are missing.
- **Approval modes:** `ask` (every non-read-only action), `risky-only` (default; safe actions run, risky and destructive ask), `full-access` (only scope changes, instruction guard hits, destructive actions and secure fields still ask/block).
- **Always asked, never remembered:** destructive actions (`scopes: ['once']`), secret/password fields are blocked outright (macOS Accessibility secure-field detection), scope changes outside the session (new app, new domain), instruction-guard hits.
- **Own-UI guard:** coordinate actions that would touch Freedive's own HUD, approval slot, QuickPanel or main window are skipped before approval and cannot be approved around.
- **Decision layer:** fail-closed, behind SafetyPolicy — it can raise `allow` to `ask`, never the reverse. Decision log entries contain no transcript content. Early start (`streamingIntent.enabled`, default off) runs only reversible, non-transmitting actions in Drive mode and is discarded by epoch bump if the final transcript differs.
- **Countdown:** approval cards auto-deny when the countdown (default 20 s) expires.
- **Takeover:** moving the pointer beyond 3 px or pressing keys pauses the agent; keys are released immediately. A resumed turn re-observes the screen.
- **Budgets:** session time only — `sessionBudgetMinutes` (default 30) warns at `warnAtPercent` (default 80 %) and stops the session with `budget-exceeded` when reached. Frames and requests are counted and displayed, but no frame/request cap is configured or enforced yet (see [Known limitations](#known-limitations)).
- **Logs:** `~/.freedive/events.jsonl` records engine events, six latency clocks and egress counters with secret masking and without frames, audio, transcript or key contents. Corrupt/partial JSONL lines are skipped and counted, never fatal.
- **Own-UI, sensitive titles and excluded apps:** sensitive window-title blocking is implemented on macOS only; excluded apps are prompt-level instructions and do not redact capture (see [Known limitations](#known-limitations)).

## Measured performance

From `pnpm exec electron . --cli bench --json --no-write` on 2026-12-16, macOS arm64 (Apple Silicon), synthetic in-process data, no network. v0.2 and v0.1.0 values are from their release dates:

| Metric | v0.3 p50 | v0.2 p50 | v0.1.0 p50 |
| --- | ---: | ---: | ---: |
| Frame resize 2560×1440 → 1280×720 JPEG q72 (`nativeImage`) | 6.05 ms | 6.080 ms | 6.703 ms |
| Frame hash 1280×800 RGBA | 1.687 ms | 1.639 ms | 1.692 ms |
| Frame gate check | < 0.01 ms | < 0.01 ms | < 0.01 ms |
| Plan validation, 6 actions | 0.002 ms | 0.002 ms | 0.003 ms |
| Policy evaluation (risky type) | 0.002 ms | 0.001 ms | 0.001 ms |
| Local command parse | 0.001 ms | < 0.01 ms | < 0.01 ms |
| Settings normalize | 0.006 ms | 0.005 ms | 0.003 ms |
| Budget evaluate | < 0.01 ms | < 0.01 ms | < 0.01 ms |
| Egress record + summary | 0.001 ms | 0.001 ms | 0.001 ms |
| VAD 1 s @ 16 kHz | 0.127 ms | 0.128 ms | 0.133 ms |
| Event log append + read | 0.216 ms | 0.064 ms | 0.065 ms |
| Orchestrator local scroll dispatch (dry run) | 0.019 ms | 0.014 ms | 0.009 ms |
| Orchestrator demo turn (dry run) | 0.046 ms | 0.028 ms | 0.021 ms |

These are single-run medians on a shared machine, not a controlled comparison: `eventlog.append-and-read` and the dry-run orchestrator paths measured higher in v0.3 than in v0.2, though all local paths remain well under 1 ms. **Limits of these numbers:** they measure local engine overhead, not model, network, screen-capture or real input-injection latency; they are not a cross-platform claim. Model latency and transport are tracked per turn by the six latency clocks (observe, transport, model, dispatch, app response, feedback) and shown in the Latency panel against an 800 ms feedback budget; approval waits are excluded from the feedback clock.

## Architecture at a glance

```
src/
  shared/        Vendor-neutral contracts: action schema, events (incl. pointer), provider, IPC bridge, settings (incl. per-provider v2)
  main/
    core/        Orchestrator, safety policy, decision layer (core/decision.ts), own-UI guard, prompt, settings, budget, egress, latency clocks, local commands, takeover
    platform/    Native input drivers (macOS CGEvent, Windows SendInput, Linux xdotool/ydotool, dry-run), monitor, display/capture matching, installed apps inventory
    capture/     Frame pipeline (resize, JPEG, hash gate, display_id matching)
    audio/       Sample-count VAD, local STT with consent/cache checks (whisper-base default), partial transcripts, echo-aware 3-tier TTS with barge-in
    providers/   OpenAI / Anthropic / Gemini / compatible / Realtime resident session / Codex / Claude (+ warm cli-pool) / Antigravity / Demo
    settings/    0700 dir, 0600 files, safeStorage secrets
    app/         Electron app wiring, AppController bridge, doctor, overlay + quick-panel windows on the target display
  preload/       Narrow typed contextBridge API
  renderer/      React 19 + zustand UI on affectUI Clean tokens: i18n (5 locales), vendored affectui/ components + Freedive-owned Pro-pattern components, session, providers, settings, doctor, onboarding, quick panel, HUD
  cli/           doctor, self-test (17 scenarios), bench, smoke-cli
```

Full walkthrough: [docs/architecture.md](docs/architecture.md). Design system: [docs/design-system.md](docs/design-system.md). Validation evidence and methods: [docs/validation.md](docs/validation.md).

## Configuration

`~/.freedive` (mode `0700`):

- `settings.json` (`0600`) — validated settings, including per-provider model/baseUrl/cliPath; invalid fields fall back with warnings. UI language, STT language/model/consent, TTS tier/voice, barge-in mode, early start and the global hotkey are settings too (hotkey re-registers immediately, with rollback on failure).
- `secrets.json` (`0600`) — encrypted API keys (key names only; values are safeStorage ciphertext).
- `events.jsonl` (`0600`) — local session log with redaction; never contains frames, audio, transcript text or key contents.
- `benchmarks.jsonl` (`0600`) — append-only `bench` history.

Environment overrides: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` / `GOOGLE_API_KEY`, `FREEDIVE_COMPAT_API_KEY`, `FREEDIVE_COMPAT_BASE_URL`, `FREEDIVE_HOME`, `FREEDIVE_FORCE_DRY_RUN`, `FREEDIVE_CLI_PATH`. Note: BYOK keys in the environment are **removed** before any subscription CLI child process is spawned.

## Known limitations

- **macOS permissions:** Screen Recording and Accessibility are required for capture and input injection; without them Freedive stays in dry-run and `doctor`/`self-test --live` say so explicitly. The onboarding wizard explains the TCC restart requirement. Real native injection and capture through TCC were not exercised in v0.3; the Electron E2E runs the dry-run driver.
- **Linux is beta:** implemented and covered by CI builds and unit tests, but not live-verified on a real Linux desktop by the maintainer yet. Wayland input injection is unavailable (`linux-wayland-unavailable`); X11 needs `xdotool` or `ydotool`.
- **Windows is alpha:** implemented and covered by the CI matrix (typecheck, lint, unit tests, build), but its input driver (`SendInput`), CLI `.cmd` shim handling, overlay HUD, tray/hotkey and TTS paths have not been exercised on a real Windows desktop. Expect rough edges; run the manual checklist and report issues with `doctor`/`self-test` output before relying on it.
- **Sensitive-window blocking is macOS-only:** only the macOS driver reads the active window title; Windows, Linux and the dry-run driver have no active-app title, so the sensitive-title check cannot fire there. Legend/accessibility-label based detection was not adopted.
- **Excluded apps are prompt-level only:** `excludedApps` instructs the model not to read, summarize or act on those apps' content; screen capture is not redacted for them.
- **Local STT:** uses `@huggingface/transformers` (default `Xenova/whisper-base`; tiny/base/small selectable). The first download requires explicit consent in Settings (`sttConsent`) or the consent prompt; the native dialog flow itself was not E2E-verified. Cache validation is functional only — file presence, JSON parsing, non-empty ONNX files, `.tmp` residue and an offline load check — because the transformers.js cache has no per-file hash metadata; there is **no pinned SHA-256 verification**. Live mic → Whisper transcription was not exercised end-to-end in v0.3 (fake audio and fake loaders cover the unit paths).
- **Cloud TTS and Realtime:** opt-in and verified with fake fetch/socket fixtures, not live calls. Realtime mic audio is resampled to 24 kHz mono and one turn uses one socket; server VAD does not create responses directly, and voice turns still go through the orchestrator text path. A live OpenAI Realtime socket has not been run against the real API.
- **Subscription CLIs:** third-party tools whose flags can change. Each bridge has offline fake-CLI tests and the opt-in live `smoke-cli`. The Claude warm spare is a pre-spawned one-shot process only (no persistent multi-turn stdin); the first request after switching is cold, and the warm path is tested with fake CLIs, not a live paid call. The live `smoke-cli` runs outside the app (cold Claude). `--json` output may start with a `[login-shell-env]` log block before the JSON.
- **Antigravity CLI** can only accept images via its `view_file` tool in headless mode, so each frame is saved to a private `0600` temp file inside a `0700` temp directory that is deleted right after the call. Codex needs an image path too, handled the same way. Claude receives the image inline as base64.
- **Action set:** plans support `click`, `double-click`, `right-click`, `move`, `drag`, `scroll`, `key`, `type`, `wait`, `open-app`, `say`, `ask`, `done` plus annotation actions (`annotate`, `box`, `circle`, `arrow`, `label`, `point`). There are no `path`, `hold` or `open-url` actions; `open-app` resolves installed apps and blocks ambiguous/unknown names with candidates.
- **Guards and follow-ups:** capture/stale gates, post-check verification and repeat-no-change skipping are implemented, but there is no hard stop after three no-change actions and no separate `verifiedAt` field (dropped gated frames refresh `capturedAt`). Pointer events are emitted for Drive coordinate actions, but the renderer pointer beacon, context compression and HUD dragging are not built; the HUD is positioned on the target display, not draggable.
- **Decision layer wiring:** the local decider runs by default. `StructuredDecider` exists in `src/main/core/decision.ts`, but the controller does not inject it, so the optional BYOK structured-output backend is not active in the app. Early start is off by default (`streamingIntent.enabled: false`).
- **Budgets:** only the session time budget is wired. `SessionBudget` accepts optional `maxFrames`/`maxRequests` caps and the orchestrator counts frames and requests, but settings expose only `sessionBudgetMinutes` and `warnAtPercent` and the orchestrator passes no frame/request limit, so those caps never warn or stop the session. Adding frame/request settings and wiring them is a follow-up.
- **Approvals and dialogs:** approval cards auto-deny after the default 20 s countdown; there is no separate approval window. The `⌘⇧↵` OS-global approval shortcut and the `⌃Space` panel hotkey are not pressed end-to-end in E2E (their window-level and panel paths are covered).
- **Packaging:** no auto-update, no code signing or notarization; the macOS build is an unsigned 637 MB unpacked `dist/mac-arm64/Freedive.app` (`identity: null`). Windows builds (alpha) are configured as NSIS installers; Linux builds are AppImage.
- **Residual accessibility:** the axe gate covers serious/critical findings only; moderate heading-order and standalone-window region/landmark findings remain recorded in [docs/validation.md](docs/validation.md).
- **Studio mock content:** captured Korean screens keep English mock action text and annotation labels ("Thanks, I will take a look today.", "Confirm"); all app chrome, settings and doctor details are localized.
- **v0.1.0 and v0.2.0 history is preserved.** Their tags and releases remain as published; v0.3 results replace earlier numbers only where the docs say so.

## Research and design

- [Skydive teardown](docs/research/skydive.md) and [Skydive deep dive](docs/research/skydive-deep-dive.md)
- [Competitors: Opensky and Freefall](docs/research/competitors.md) and [competitors deep dive](docs/research/competitors-deep-dive.md)
- [Community feedback and improvement research](docs/research/community-feedback.md)
- [Design system: affectUI](docs/research/design-system.md) and [affectUI full audit](docs/research/affectui-full-audit.md)
- [UX gap audit](docs/research/ux-gap-audit.md)
- [Stack decision](docs/research/stack-decision.md)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and conventions, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## 한국어 요약

**Freedive**는 OpenAI Skydive에서 영감을 받은 오픈소스·크로스 플랫폼 컴퓨터 유즈 에이전트입니다. 화면을 보고 음성이나 텍스트 요청을 받아 데스크톱을 조작하되, **기본값은 Dry run**, 위험한 행동은 **명시적 승인**, 언제든 **Esc 두 번으로 즉시 중지**합니다.

- **v0.3.0 핵심**: 2단계 **모드 → 검토** 온보딩(FirstSuccess-231, 스튜디오 기준 로드→첫 완료 2.21초·2화면·포인터 3회·승인 0회)과 디자인 바이블 기반 전 화면 재구축(Session·Inspector·Providers·Settings·Doctor·HUD·QuickPanel, 두 가지 웨이트·11–24px 타입 래더·800px 세션 컬럼·316px 도킹 Inspector), 새 브랜드 마크·아이콘 체계, **Claude CLI 웜 예비 프로세스**(`--strict-mcp-config`, 60초 유휴 drain), 실행 중 교정(steer), TTS 에코 방지·전사 큐, 실제 Takeover 감지와 pause/resume, 자기 UI 클릭 차단, Realtime 24kHz 리샘플·단일 소켓 턴·설치 앱 모호성 차단, 다중 모니터 `display_id` 캡처·오버레이 정합성, 30초 유휴 캡처 중지, 실제 송신만 세는 egress 원장, 명시적 동의 STT 다운로드·캐시 무결성, OS 전역 승인 단축키(`⌘⇧↵`)·post-check/반복 가드입니다.
- **스택**: Electron + TypeScript(main) · React 19 + Vite + affectUI 토큰(renderer) · Koffi FFI 입력(CGEvent / SendInput / xdotool·ydotool) · `desktopCapturer` 캡처 · Transformers.js Whisper 로컬 STT(기본 `whisper-base`, 언어 설정 연동) · 플랫폼 TTS.
- **제공자**: Demo(오프라인), BYOK(OpenAI·Anthropic·Gemini·OpenAI 호환·OpenAI Realtime 상주 세션, 기본 모델 `gpt-realtime-2.1-mini`/`gpt-realtime-whisper`), 그리고 기존 로그인을 그대로 쓰는 공식 CLI 브리지(`codex`, `claude`, `agy`) — CLI는 수정하지 않고 안전 플래그와 JSON 스키마만 사용합니다. 구독 CLI 자식 프로세스에서는 BYOK 키를 env에서 제거해 구독이 API 과금으로 새지 않게 합니다.
- **안전**: 위험 행동 승인·카운트다운(기본 20초), 파괴적 행동은 "한 번만 허용" 고정, 비밀번호 필드 타이핑 차단, 화면 텍스트를 지시로 따르지 않는 출처 규칙, 스코프(새 앱·새 도메인·주소창) 변경 승인, 자기 UI 클릭 차단, 세션 시간 예산 경고·중지(프레임/요청은 집계만 하고 상한 미배선), push-to-talk 기본, Stop 시 인플라이트 동작 취소·늦은 응답 폐기·눌린 키 해제. decision 층은 fail-closed이며 SafetyPolicy 뒤에 있어 `allow`를 `ask`로만 올릴 수 있습니다(현재 로컬 결정자만 연결, `StructuredDecider`는 미연결).
- **투명성**: 세션별 실제 전송 프레임·오디오 시간·텍스트 턴·도메인을 보여주는 egress ledger, 프레임/오디오/전사/키 내용을 남기지 않는 로컬 JSONL 로그(`~/.freedive`, 0700/0600), 6개 지연 시계.
- **검증 범위(정직하게)**: macOS arm64에서 최종 HEAD `pnpm verify` 통과 — 단위·통합 656개 통과 + 플랫폼별 2건 스킵(65파일, 총 658개; TASK-38 테스트 추가 전 `56ec69c`/`33faa11` 실행은 649개·64파일·총 651개), 오프라인 self-test 17/17, Playwright E2E 18/18(스튜디오 14 + 실제 Electron 4, axe serious/critical 0 게이트 포함), A1–A12 수용 체크와 FirstSuccess-231 실측, 벤치마크, `pnpm package:mac`(637MB, `freedive 0.3.0`, 패키지 CLI self-test 17/17, 패키지 GUI 실행 확인). 실 CLI 스모크는 합성 640×400 이미지와 읽기 전용 프롬프트 1회씩(BYOK·과금 없음): Codex 0.172.0 10.2초 `["done"]`, Claude 2.1.332 3.7초 `["annotate","done"]`(앱 밖 실행이라 콜드), Antigravity 1.5.32 37.1초 `["done"]`. 반면 실 Whisper 다운로드·실마이크 전사·실 TTS 재생·Realtime 실소켓·과금 API 호출, TCC 권한 프롬프트와 실제 데스크톱 입력 주입, Windows/Linux 실기기, 실제 다중 모니터 이동, STT 동의 네이티브 대화, `⌃Space`/`⌘⇧↵` 전역 단축키 E2E는 **미실행**입니다. 민감 창 제목 차단은 macOS 전용, `excludedApps`는 프롬프트 지침일 뿐 캡처를 가리지 않으며, STT 캐시는 체크섬 고정 없이 기능적 무결성만 확인합니다. Linux(베타)와 Windows(**알파**)는 구현과 CI 매트릭스까지만 검증했고 [수동 검증 체크리스트](docs/manual-test-windows-linux.md)를 제공합니다. v0.1.0·v0.2.0 태그·릴리스·이력은 그대로 보존합니다. 자세한 내용은 [docs/validation.md](docs/validation.md)에 있습니다.
- **문서**: 연구 보고서(한국어)는 [docs/research](docs/research), 아키텍처·디자인 시스템·제공자·검증 문서는 [docs/architecture.md](docs/architecture.md), [docs/design-system.md](docs/design-system.md), [docs/providers.md](docs/providers.md), [docs/validation.md](docs/validation.md)에 있습니다.

## License

MIT
