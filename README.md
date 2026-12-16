# Freedive

[![CI](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml/badge.svg)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)

Freedive is an open-source desktop assistant inspired by OpenAI Skydive. It can use your screen and take voice or text requests. It starts in **Dry run**. In **Drive**, your approval settings determine which actions need review. On Windows, press **Esc** once or click Stop to cancel the remaining steps.

It is an Electron + TypeScript desktop app for macOS, Linux and Windows (**Windows is currently alpha** — see [Verification scope](#verification-scope-honest)). It works with your own API keys **or** your existing Claude, ChatGPT and Google Antigravity subscriptions through their official CLIs (`claude`, `codex`, `agy`) — unmodified, with your existing sign-in, the same ToS-safe pattern [Paseo](https://github.com/getpaseo/paseo) uses.

The **v0.2.0 release** rebuilt the product surface around a Skydive-grade session experience: the measured **affectUI Clean** design system (MIT-vendored components plus Freedive-owned Pro-pattern components), a **5-language UI** (English, 中文, 日本語, 한국어, हिन्दी) with no-restart switching, a 4-step permission **onboarding wizard** with a persistent readiness bar, redesigned **Providers / Settings / Doctor** screens with honest three-layer provider status, live **partial transcripts with early start** gated by a fail-closed **decision layer**, three-tier **TTS with barge-in**, a resident **OpenAI Realtime** session, the **quick panel**, and overlay **HUD v2**. It retained the v0.1.0 engine and safety core. See [v0.1.0](https://github.com/Conradmaker/freedive/releases/tag/v0.1.0) for the original release.

![Freedive session, light theme](docs/screenshots/session-hero-light-1440.png)

![Quick panel](docs/screenshots/quickpanel-light.png)

| Approval gate | Partial transcript (early start) |
| --- | --- |
| ![Approval card](docs/screenshots/session-approval-light-1440.png) | ![Partial transcript](docs/screenshots/session-partial-light-1440.png) |

| Overlay HUD v2 | Providers detail (dark) | Settings in Korean |
| --- | --- | --- |
| ![Overlay HUD](docs/screenshots/hud-approval-light.png) | ![Providers detail](docs/screenshots/providers-detail-dark-1440.png) | ![Settings Korean](docs/screenshots/settings-language-ko-light.png) |

| Session (dark) | Providers in Korean | Narrow window (960 px) |
| --- | --- | --- |
| ![Session dark](docs/screenshots/session-hero-dark-1440.png) | ![Providers Korean](docs/screenshots/providers-ko-light.png) | ![Narrow window](docs/screenshots/session-hero-light-960.png) |

## What's new in v0.2

- **affectUI Clean design system.** Measured Clean tokens as the single source in `tokens.css` (light + dark), refined by TASK-19 into a strict desktop type ladder (11–30 px, body 14/1.6, never below 11 px), 2 px spacing grid, 32/36/40 px controls, card/composer radii 12/16 px, and 120–420 ms motion on `cubic-bezier(0.22,1,0.36,1)`; a few measured colors are deliberately deepened for WCAG AA contrast (documented in the token table). 36 MIT-licensed affectUI components are vendored under `src/renderer/src/affectui/` with `NOTICE.affectui.md`; Pro patterns (Chat Composer, Voice Orb, Approval Card, Model Picker, HUD) are reimplemented as Freedive-owned components from the public previews — no Pro source is copied. Narrow windows (981–1100 px) keep the session header inside the main column with the Inspector tab reachable. Details: [docs/design-system.md](docs/design-system.md).
- **5-language UI (en / zh / ja / ko / hi).** Matching keys and placeholders across locales, `Intl` number/date/relative-time/list formatting, locale detection (saved choice → Electron locale → browser languages → English), `<html lang>` tracking, and instant switching without restart — including the tray menu and Doctor labels. STT language follows the same locale choice.
- **Onboarding and readiness.** The current two steps cover permissions, then readiness and mode. Check access again after a change, choose a provider when needed or start in Dry run. The readiness bar and Drive confirmation explain missing permissions.
- **Honest provider setup.** Per-provider settings (model, base URL, CLI path) with migration from the old single-field shape. Status is three-layered — *configured* (entered), *connected* (binary/endpoint responds), *authenticated* (sign-in/key verified) — so a key that merely exists never shows as “Ready”. Providers are grouped (Demo / API keys / Realtime / Subscription CLIs) with a detail panel: write-only key save results, env fallback, CLI path browsing with resolved path/version/sign-in state, custom models, and parallel **Check all**.
- **Skydive-grade session.** Floating quick panel (voice/text input, mini status and approval cards), live partial transcripts (~1 s cadence), a completion summary that outranks phase labels, recoverable error cards (cause, retry, Settings/Doctor), a “new items” badge instead of forced auto-scroll, and HUD v2 (single unified approval card, arrow annotations, fade-out).
- **Voice, decision layer, early start.** Local Whisper STT (default raised to `whisper-base`, tiny/base/small selectable) in the configured language. A new decision layer (`src/main/core/decision.ts`) asks Freefall's six questions — `addressed_to_agent`, `intent_complete`, `target`, `step_done`, `risk`, `needs_replan` — locally by default, with an optional BYOK structured-output backend (strict validation, 2.5 s timeout, never invoked automatically). It is fail-closed (no answer ≠ “no”) and sits behind SafetyPolicy, so it can only turn an *allow* into an *ask*. Windows waits for the final transcript before acting. On other platforms, when both `intent_complete` and `addressed_to_agent` score ≥ 0.7 on a partial transcript, Freedive starts a provisional plan before you finish speaking — reversible, non-transmitting actions only, discarded by epoch bump if the final transcript differs or you cancel (Drive mode only, can be turned off).
- **TTS in three tiers, with barge-in.** Platform voices (macOS `say`, Windows SAPI, Linux `spd-say` → `espeak`) on by default; opt-in BYOK cloud speech (OpenAI `/v1/audio/speech`, billed only when you select it); or Realtime model audio. The interruption target is 200 ms on speech, input or `Esc`.
- **OpenAI Realtime resident session.** The old one-turn adapter is now a resident session: streaming mic audio, server VAD, barge-in, frame sending, and tool calls routed through the same validation → SafetyPolicy → approval pipeline with epoch discard and egress accounting. Defaults moved off the end-of-life models: `gpt-realtime-2.1-mini` (premium `gpt-realtime-2.1`) and `gpt-realtime-whisper` transcription.
- **CLI bridge hygiene.** Subscription CLI child processes have BYOK keys (`OPENAI_API_KEY` and friends) stripped from their environment, so a subscription can never silently turn into API billing; CLI auth failures never fall back to paid APIs.

## What makes Freedive different

Most computer-use demos optimize for the best-case demo. Freedive is built around the failure modes people actually report with Skydive and its open-source alternatives (we researched them in [docs/research/community-feedback.md](docs/research/community-feedback.md)):

- **Action pacing.** Choose one of three speeds. Approval requests have a separate countdown. Local commands can type, click, scroll, open an app or wait without a model call.
- **Stop controls.** During an operation on Windows, press `Esc` once or click the round stop control. On macOS and in the focused Linux app, press `Esc` twice within 0.9 s. Stopping cancels remaining steps, discards late responses and attempts to release held inputs. Completed actions stay in the target application.
- **Voice controls.** By default, hold the microphone button to speak and release it to stop. The listening shortcut works differently. Press it once to start listening and again to stop. Continuous listening is optional.
- **Egress ledger.** Every session shows frames, audio seconds, text turns and domains sent per provider — never their content — so you know exactly what left your machine.
- **Instruction provenance.** On-screen text is treated as data. Changing scope (a new app or domain, a URL typed into the bar) requires approval, and destructive actions are always pinned to "Allow once" — they can never be remembered for the session or forever.
- **Budgets.** Time, frame and request budgets warn at 80 % and stop the session when exceeded.
- **Manual control on Windows.** Press `Esc` or click Stop before taking over. Losing the target window interrupts input. Moving the pointer can interrupt typing and repeated scrolling. These checks do not detect every manual action.
- **Keyboard-layout-independent typing.** On macOS, text is typed as Unicode strings so ISO, Korean and other layouts do not corrupt what the model asked to type.
- **Noisy input, handled honestly.** Sample-count VAD (no clock drift), `22.05 kHz` audio handled without resampling artifacts, and JSONL logs recover from partially-written lines.
- **Safe settings.** Settings are schema-validated with safe defaults; the config directory is `0700`, files are `0600`, and invalid values fall back with warnings instead of bricking the app.
- **Recoverable model failures.** Invalid plans become recoverable errors, prompts include an active-app snapshot, `ask` is available for ambiguity, and the screen is re-observed after mutating actions.

## Verification scope (honest)

The original v0.2.0 release was verified **offline** on a macOS development machine. A later [Windows contributor run](docs/validation.md#windows-11-x64) covered installation, app-owned input and cancellation. The checks covered unit/integration tests, the offline self-test, Playwright studio + Electron E2E, benchmarks, and packaging. That release run did **not** exercise real Whisper model download, live microphone transcription, real TTS audio playback, a live OpenAI Realtime socket, any billable API/CLI call, macOS TCC permission prompts and real desktop input injection in CI, and Windows/Linux on real hardware. The `⌃Space` global hotkey itself was not pressed end-to-end in E2E (the panel is covered by studio captures and E2E). Live affectUI.com capture was blocked in the build environment, so earlier public previews were used as references. Full evidence: [docs/validation.md](docs/validation.md).

| Platform | Automated checks | Live desktop run |
| --- | --- | --- |
| **macOS 26.3 (arm64, Apple Silicon)** | 386 unit/integration tests passed + 1 Windows-only test skipped (43 files; 387 total) on macOS, offline self-test 17/17, Playwright E2E 11/11 (studio 8 + Electron 3, including an axe accessibility smoke over primary screens with a serious/critical = 0 gate), benchmarks, packaging | Verified within what TCC allowed: real Electron app, IPC, demo flow, overlay route, CLI `doctor`/`self-test`/`bench`. **Screen Recording and Accessibility were denied to the dev Electron binary**, so real click/typing live steps were skipped (they report hints instead of pretending). |
| **Windows 11 x64 (alpha)** | CI checks types, lint, tests and build. See [Windows validation](docs/validation.md#windows-11-x64) for a contributor run. | The live test used a Freedive-owned window for `SendInput` clicks and Unicode typing. Follow the [manual checklist](docs/manual-test-windows-linux.md) before using Drive. |
| **Linux (X11 / Wayland) (beta)** | CI matrix: typecheck, lint, unit tests, build | **Not live-tested** on a real Linux desktop. X11 uses `xdotool`/`ydotool` when installed; Wayland reports as unavailable and falls back to the dry-run driver. See the manual checklist. |

The three subscription CLIs from the v0.1.0 cycle were smoke-tested live on macOS with one synthetic UI screenshot and a read-only prompt each (results in [docs/validation.md](docs/validation.md)):

- **Codex CLI 0.172.0** — passed in 9.0 s; accurately described the synthetic layout and returned a single `done` action.
- **Claude Code CLI 2.1.332** — passed in 9.2 s; accurately described the synthetic layout and returned a single `done` action. (An earlier attempt hit the account's 5-hour subscription limit and was reported cleanly; the retry after reset passed.)
- **Antigravity CLI (`agy`) 1.5.31** — passed in 54.8 s; viewed the synthetic screenshot through its `view_file` tool and returned a single `done` action.

## Install and run

Requirements: Node.js 24+, pnpm 8+, and macOS 13+ / Linux / Windows 10+ (alpha).

```bash
pnpm install
pnpm dev            # Electron app with hot reload
pnpm build          # typecheck + build main/preload/renderer into out/
pnpm test           # Vitest unit + integration tests
pnpm e2e            # Playwright: studio UI suite + real Electron suite (needs pnpm exec playwright install chromium once)
pnpm package:mac    # unpacked macOS arm64 .app (dist/mac-arm64/Freedive.app)
pnpm package:win    # Windows x64 NSIS installer in dist/ (run on Windows)
pnpm smoke:win      # test the unpacked Windows app and MCP connection
```

On first launch the onboarding wizard checks permissions, offers the Demo provider (works offline in Dry run), and starts you in Dry run. The readiness bar stays visible afterwards.

### Connect Codex on Windows

Use the optional [stdio MCP server](docs/codex-mcp.md) to check the driver, run offline tests, preview a command or propose a list of 2–8 navigation steps. Review suggestions in Freedive. A single typing command always needs one-time approval. Codex receives a handoff status only. The separate `cli-codex` provider lets Freedive use Codex for planning.

In **Drive**, focus the target and press **F8** when prompted. Check the marker before confirming a click. Press **Esc once** or click the stop control to cancel. The Windows app captures frames on demand. Local MCP suggestions need no screen capture or model request.

### CLI

The CLI runs inside Electron's Node runtime (needed for `nativeImage` and capture APIs):

```bash
pnpm cli -- doctor                 # input driver, capture, permissions, storage, TTS, providers
pnpm cli -- self-test              # 17 offline end-to-end engine scenarios, no network
pnpm cli -- self-test --live       # opens a Freedive-owned test window; real input only if TCC allows
pnpm cli -- bench                  # in-process latency benchmarks (writes ~/.freedive/benchmarks.jsonl)
pnpm cli -- smoke-cli --provider codex   # one synthetic screenshot + read-only prompt per CLI
pnpm cli -- help
```

Add `--json` for machine-readable output, `--iterations N` for bench, `--no-write` to skip appending benchmark history. `FREEDIVE_HOME` overrides the config directory (`~/.freedive`), `FREEDIVE_FORCE_DRY_RUN=1` forces the dry-run input driver, and `FREEDIVE_CLI_PATH` overrides a CLI binary path for smoke tests.

## Providers

Choose a provider in **Providers** (or `settings.providerId`):

| Provider | Transport | Auth | Notes |
| --- | --- | --- | --- |
| `demo` | in-process | none | Offline scripted plans (demo turns, email flow, destructive action). Used by tests and first-run. |
| `openai` | HTTPS | `OPENAI_API_KEY` or saved key | Responses API with structured JSON action plans. Default model `gpt-5-mini`. |
| `anthropic` | HTTPS | `ANTHROPIC_API_KEY` or saved key | Messages API. Default model `claude-sonnet-4-5`. |
| `gemini` | HTTPS | `GEMINI_API_KEY` / `GOOGLE_API_KEY` or saved key | generateContent with JSON response mode. Default model `gemini-2.5-flash`. |
| `openai-compatible` | HTTPS | `FREEDIVE_COMPAT_API_KEY` or saved key | Any chat-completions endpoint (OpenRouter, Ollama, vLLM, LM Studio). Set base URL (`FREEDIVE_COMPAT_BASE_URL` fallback). |
| `openai-realtime` | WebSocket | `OPENAI_API_KEY` or saved key | Resident session streaming mic audio + frames (default `gpt-realtime-2.1-mini`, transcription `gpt-realtime-whisper`). |
| `cli-codex` | subprocess | existing `codex` login | `codex exec` with read-only sandbox, ephemeral session, ignored user config, JSON schema output. BYOK keys are stripped from the child env. |
| `cli-claude` | subprocess | existing `claude` login | `claude -p` print mode, tools disabled, no session persistence, no settings sources, JSON schema output. BYOK keys stripped from the child env. |
| `cli-antigravity` | subprocess | existing `agy` login | `agy` print/stream-json mode in plan mode with sandbox and JSON schema output. BYOK keys stripped from the child env. |

Provider status is shown in three layers — configured / connected / authenticated — and **Check** never makes a billable request. Details, exact invocations and privacy notes for each CLI bridge are in [docs/providers.md](docs/providers.md). API keys are write-only from the renderer and stored through the OS secret store (`safeStorage`); they are never returned to the UI or written to logs.

## Safety model

- **Execution modes:** `dry-run` (default; actions are planned and validated but input is not injected) and `drive`. Switch in the header or with `session.setMode`; Drive is gated by a preflight check when permissions are missing.
- **Approval modes.** For ordinary actions classified as risky, `ask` requires one-time approval, `risky-only` (the default) can reuse a prior grant and `full-access` can allow them directly. The policy classifies clicks and scrolls as safe. In Windows Drive, confirm the intended target with **F8** when prompted.
- **Additional checks.** Destructive actions and MCP typing require one-time approval in every mode. With the instruction guard enabled, opening a new app, typing a new domain or focusing the address bar can prompt for approval, including a session grant. On macOS, Accessibility can detect secure fields and block input.
- **Decision layer:** fail-closed, behind SafetyPolicy — it can raise `allow` to `ask`, never the reverse. Decision log entries contain no transcript content.
- **Countdown.** The app declines a request at its deadline (20 seconds by default). The timer continues while you review. Tab to Deny and press Enter to decline immediately.
- **Takeover.** Windows checks the selected foreground window and process. It also checks the pointer before repeated scrolls and during typing. In a typing operation, movement beyond three physical pixels or a detected held key can interrupt the remaining text. The driver samples selected controls between characters. Switching a tab or text field within one window can go undetected.
- **Budgets:** `sessionBudgetMinutes` (default 30), frames and requests; warning at `warnAtPercent` (default 80 %), hard stop at 100 %.
- **Logs.** The local event log records engine events, latency and provider usage counts. It can contain final transcripts from ordinary sessions after secret masking. For an MCP proposal, the log replaces the user command with `[local command]` and stores only the length of typed input. Malformed records are skipped and counted.

## Measured performance

From `pnpm cli -- bench --json --no-write` on 2026-12-16, macOS arm64 (Apple Silicon), synthetic in-process data, no network (v0.1.0 numbers from 2026-12-15 in parentheses):

| Metric | v0.2 p50 | v0.1.0 p50 |
| --- | ---: | ---: |
| Frame resize 2560×1440 → 1280×720 JPEG q72 (`nativeImage`) | 6.080 ms | 6.703 ms |
| Frame hash 1280×800 RGBA | 1.639 ms | 1.692 ms |
| Frame gate check | < 0.01 ms | < 0.01 ms |
| Plan validation, 6 actions | 0.002 ms | 0.003 ms |
| Policy evaluation (risky type) | 0.001 ms | 0.001 ms |
| Local command parse | < 0.01 ms | < 0.01 ms |
| Settings normalize | 0.005 ms | 0.003 ms |
| Budget evaluate | < 0.01 ms | < 0.01 ms |
| Egress record + summary | 0.001 ms | 0.001 ms |
| VAD 1 s @ 16 kHz | 0.128 ms | 0.133 ms |
| Event log append + read | 0.064 ms | 0.065 ms |
| Orchestrator local scroll dispatch (dry run) | 0.014 ms | 0.009 ms |
| Orchestrator demo turn (dry run) | 0.028 ms | 0.021 ms |

**Limits of these numbers:** they measure local engine overhead, not model, network, screen-capture or real input-injection latency. They were measured on one Apple Silicon machine and are not a cross-platform claim. Model latency and transport are tracked per turn by the six latency clocks (observe, transport, model, dispatch, app response, feedback) and shown in the Latency panel against an 800 ms feedback budget; approval waits are excluded from the feedback clock.

## Architecture at a glance

```
src/
  shared/        Vendor-neutral contracts: action schema, events, provider, IPC bridge, settings (incl. per-provider v2)
  main/
    core/        Orchestrator, safety policy, decision layer (core/decision.ts), settings, budget, egress, latency clocks, local commands, takeover
    platform/    Native input drivers (macOS CGEvent, Windows SendInput, Linux xdotool/ydotool, dry-run), monitor
    capture/     Frame pipeline (resize, JPEG, hash gate)
    audio/       Sample-count VAD, local STT (whisper-base default, configurable language/model), partial transcripts, 3-tier TTS with barge-in
    providers/   OpenAI / Anthropic / Gemini / compatible / Realtime resident session / Codex / Claude / Antigravity / Demo
    settings/    0700 dir, 0600 files, safeStorage secrets
    app/         Electron app wiring, AppController bridge, doctor, overlay + quick-panel windows
  preload/       Narrow typed contextBridge API
  renderer/      React 19 + zustand UI on affectUI Clean tokens: i18n (5 locales), vendored affectui/ components + Freedive-owned Pro-pattern components, session, providers, settings, doctor, onboarding, quick panel, HUD
  cli/           doctor, self-test (17 scenarios), bench, smoke-cli
```

Full walkthrough: [docs/architecture.md](docs/architecture.md). Design system: [docs/design-system.md](docs/design-system.md). Validation evidence and methods: [docs/validation.md](docs/validation.md).

## Configuration

`~/.freedive` (mode `0700`):

- `settings.json` (`0600`) — validated settings, including per-provider model/baseUrl/cliPath; invalid fields fall back with warnings. UI language, STT language/model, TTS tier/voice, and the global hotkey are settings too (hotkey re-registers immediately, with rollback on failure).
- `secrets.json` (`0600`) — encrypted API keys (key names only; values are safeStorage ciphertext).
- `events.jsonl` stores local session events. It omits frames and audio. Ordinary final transcripts can contain personal information even after masking. Review the file before sharing it.
- `benchmarks.jsonl` (`0600`) — append-only `bench` history.

Environment overrides: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` / `GOOGLE_API_KEY`, `FREEDIVE_COMPAT_API_KEY`, `FREEDIVE_COMPAT_BASE_URL`, `FREEDIVE_HOME`, `FREEDIVE_FORCE_DRY_RUN`, `FREEDIVE_CLI_PATH`. Note: BYOK keys in the environment are **removed** before any subscription CLI child process is spawned.

## Known limitations

- **macOS permissions:** Screen Recording and Accessibility are required for capture and input injection; without them Freedive stays in dry-run and `doctor`/`self-test --live` say so explicitly. The onboarding wizard explains the TCC restart requirement.
- **Linux is beta:** implemented and covered by CI builds and unit tests, but not live-verified on a real Linux desktop by the maintainer yet. Treat it as beta until the manual checklist passes on your machine. Wayland input injection is unavailable; X11 needs `xdotool` or `ydotool`.
- **Windows is alpha.** The [Windows run](docs/validation.md#windows-11-x64) covers one display and an isolated test window. Physical multi-monitor setups, manual takeover, live speech and input into third-party apps still need testing. Check the target field yourself before typing. Windows cannot reliably identify password fields.
- **Local STT** uses `@huggingface/transformers` (default `Xenova/whisper-base`; tiny/base/small selectable) and downloads the model on first use; the first transcription is slow and requires network unless the model is cached. Live mic → Whisper transcription has not been exercised end-to-end in CI (TCC/offline constraints) — it is covered by unit tests with fake audio.
- **Cloud TTS and Realtime** are opt-in and were verified with fake fetch/socket fixtures, not live calls: cloud speech bills only when selected, and a live OpenAI Realtime socket session has not been run against the real API by the maintainer.
- **Subscription CLIs** are third-party tools; their flags can change. Each bridge is covered by offline unit tests with fake CLIs and by the opt-in `smoke-cli` command. Freedive never reads their credentials and never calls undocumented vendor endpoints.
- **Antigravity CLI** can only accept images via its `view_file` tool in headless mode, so each frame is saved to a private `0600` temp file inside a `0700` temp directory that is deleted right after the call. Codex needs an image path too, handled the same way. Claude receives the image inline as base64.
- **No auto-update, no code signing or notarization**; macOS builds are ad-hoc unsigned (`identity: null`). Windows builds (alpha) are configured as NSIS installers; Linux builds are AppImage.
- **v0.1.0 history is preserved.** The `v0.1.0` tag and release remain as originally published; v0.2 results replace the earlier numbers only where the docs say so.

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

**Freedive**는 OpenAI Skydive에서 영감을 받은 오픈소스·크로스 플랫폼 컴퓨터 유즈 에이전트입니다. 화면을 보고 음성이나 텍스트 요청을 받습니다. **Dry run**이 기본값입니다. **Drive**에서는 승인 설정에 따라 확인이 필요한 동작이 달라집니다. Windows에서는 **Esc 한 번**으로 남은 동작을 중지합니다. macOS와 포커스된 Linux 앱에서는 Esc를 두 번 누릅니다.

- **현재 주요 기능**: 실측 **affectUI Clean** 디자인 시스템(MIT 벤더링 컴포넌트 36개 + Pro 패턴 독자 구현, [docs/design-system.md](docs/design-system.md)), 영어·중국어·일본어·한국어·힌디어 **5개 언어 UI**(재시작 없이 즉시 전환), 2단계 **권한 및 준비 상태 온보딩**와 상시 readiness 바, 정직한 3층 상태(configured/connected/authenticated)를 갖춘 **Providers·Settings·Doctor 재설계**, 부분 전사·**decision 층**·조기 착수, **TTS 3단 + barge-in**, OpenAI **Realtime 상주 세션**, **퀵 패널**, 오버레이 **HUD v2**입니다.
- **Windows용 Codex 연결**. Freedive에서 제안을 검토한 후 대상 창에 포커스를 두고 안내에 따라 **F8**을 누르세요. 클릭하기 전에는 표시된 위치를 확인하세요. **Esc 한 번** 또는 중지 버튼으로 남은 동작을 취소할 수 있습니다.
- **스택**: Electron + TypeScript(main) · React 19 + Vite + affectUI 토큰(renderer) · Koffi FFI 입력(CGEvent / SendInput / xdotool·ydotool) · `desktopCapturer` 캡처 · Transformers.js Whisper 로컬 STT(기본 `whisper-base`, 언어 설정 연동) · 플랫폼 TTS.
- **제공자**: Demo(오프라인), BYOK(OpenAI·Anthropic·Gemini·OpenAI 호환·OpenAI Realtime 상주 세션, 기본 모델 `gpt-realtime-2.1-mini`/`gpt-realtime-whisper`), 그리고 기존 로그인을 그대로 쓰는 공식 CLI 브리지(`codex`, `claude`, `agy`) — CLI는 수정하지 않고 안전 플래그와 JSON 스키마만 사용합니다. 구독 CLI 자식 프로세스에서는 BYOK 키를 env에서 제거해 구독이 API 과금으로 새지 않게 합니다.
- **안전**: 모드별 승인 설정과 요청별 카운트다운, 파괴적 행동은 "한 번만 허용" 고정, macOS 접근성 API로 감지한 비밀번호 필드 입력 차단, 화면 텍스트를 지시로 따르지 않는 출처 규칙, 스코프(새 앱·새 도메인·주소창) 변경 승인, 세션 예산 경고, push-to-talk 기본, Stop 시 인플라이트 동작 취소·늦은 응답 폐기·눌린 키 해제. decision 층은 fail-closed이며 SafetyPolicy 뒤에 있어 `allow`를 `ask`로만 올릴 수 있습니다.
- **투명성**. 세션별 네트워크 전송량과 지연 시간을 확인할 수 있습니다. 로컬 이벤트 로그에는 화면과 오디오가 저장되지 않습니다. 일반 세션의 최종 대화 내용은 민감한 값을 가린 뒤 기록될 수 있습니다. MCP 제안 원문은 `[local command]`로 대체되며 입력 동작에는 글자 수만 기록됩니다.
- **v0.2.0 릴리스 검증 범위**: macOS arm64에서 단위·통합 386개 통과 + 1건 스킵(43파일, 총 387개, Windows 전용 1건 스킵), 오프라인 self-test 17개, Playwright E2E 11개(스튜디오 8 + 실제 Electron 3, axe 접근성 스모크 포함 — serious/critical 0 게이트), 벤치마크, 패키징을 통과했습니다. TASK-19에서 타이포·여백·밀도를 정제했고 좁은 창(981–1100px)에서 헤더가 Inspector 탭을 가리던 회귀를 수정했습니다. 다만 실 Whisper 다운로드·실마이크 전사·실 TTS 발음·Realtime 실소켓·과금 API/CLI 호출, TCC 권한 프롬프트와 실제 데스크톱 입력 주입, Windows/Linux 실기기는 **미실행**이며(전부 fake/픽스처·CI 매트릭스로 검증), `⌃Space` 전역 핫키도 E2E에서 직접 누르지는 못했습니다(패널 자체는 캡처·E2E로 확인). 릴리스 이후 기여자가 [Windows 11 x64](docs/validation.md#windows-11-x64)에서 설치와 테스트 창의 클릭, 다국어 입력 및 중지 동작을 확인했습니다. Windows는 여전히 **알파**입니다. [수동 검증 체크리스트](docs/manual-test-windows-linux.md)와 [Codex 연결 방법](docs/codex-mcp.md)을 참고하세요. v0.1.0 태그·릴리스·이력은 그대로 보존합니다. 자세한 내용은 [docs/validation.md](docs/validation.md)에 있습니다.
- **문서**: 연구 보고서(한국어)는 [docs/research](docs/research), 아키텍처·디자인 시스템·제공자·검증 문서는 [docs/architecture.md](docs/architecture.md), [docs/design-system.md](docs/design-system.md), [docs/providers.md](docs/providers.md), [docs/validation.md](docs/validation.md)에 있습니다.

## License

MIT
