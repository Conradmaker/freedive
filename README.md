# Freedive

[![CI](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml/badge.svg)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)

Open-source, cross-platform computer-use copilot inspired by OpenAI Skydive. Freedive watches your screen, listens to your voice or text requests, and drives your desktop with you in control: **Dry run by default, explicit approval for risky actions, and a one-keystroke stop.**

It is an Electron + TypeScript desktop app for macOS, Linux and Windows (**Windows is currently alpha** — see [Verification scope](#verification-scope-honest)). It works with your own API keys **or** your existing Claude, ChatGPT and Google Antigravity subscriptions through their official CLIs (`claude`, `codex`, `agy`) — unmodified, with your existing sign-in, the same ToS-safe pattern [Paseo](https://github.com/getpaseo/paseo) uses.

![Freedive session, light theme](docs/screenshots/session-hero-light-1440.png)

| Approval gate | Done state |
| --- | --- |
| ![Approval card](docs/screenshots/session-approval-light-1440.png) | ![Done state](docs/screenshots/session-done-light-1440.png) |

| Overlay HUD | Providers | Settings (dark) |
| --- | --- | --- |
| ![Overlay HUD](docs/screenshots/hud-approval-studio.png) | ![Providers](docs/screenshots/providers-light-1440.png) | ![Settings](docs/screenshots/settings-dark-1440.png) |

## What makes Freedive different

Most computer-use demos optimize for the best-case demo. Freedive is built around the failure modes people actually report with Skydive and its open-source alternatives (we researched them in [docs/research/community-feedback.md](docs/research/community-feedback.md)):

- **Responsiveness is decoupled from model speed.** Action pacing has three deliberate speeds; risky actions always use a countdown. You can also type/click/scroll/open/wait locally without waiting on a model (`localCommands`).
- **Stop means stop.** Stop cancels in-flight actions mid-execution, invalidates the turn's epoch so late model responses are discarded, releases held keys and never re-acquires the pointer. `Esc` twice within 0.9 s or clicking Stop does the same.
- **Push-to-talk by default.** Audio is only captured while you hold the mic button. Auto-listen is opt-in, and no audio is sent to a provider when Freedive is not listening.
- **Egress ledger.** Every session shows frames, audio seconds, text turns and domains sent per provider — never their content — so you know exactly what left your machine.
- **Instruction provenance.** On-screen text is treated as data. Changing scope (a new app or domain, a URL typed into the bar) requires approval, and destructive actions are always pinned to "Allow once" — they can never be remembered for the session or forever.
- **Budgets.** Time, frame and request budgets warn at 80 % and stop the session when exceeded.
- **You can take the mouse back.** A 3 px tolerance plus hysteresis separates your input from the agent's; any real input pauses the agent, and keys are released immediately.
- **Keyboard-layout-independent typing.** On macOS, text is typed as Unicode strings so ISO, Korean and other layouts do not corrupt what the model asked to type.
- **Noisy input, handled honestly.** Sample-count VAD (no clock drift), `22.05 kHz` audio handled without resampling artifacts, and JSONL logs recover from partially-written lines.
- **Safe settings.** Settings are schema-validated with safe defaults; the config directory is `0700`, files are `0600`, and invalid values fall back with warnings instead of bricking the app.
- **Recoverable model failures.** Invalid plans become recoverable errors, prompts include an active-app snapshot, `ask` is available for ambiguity, and the screen is re-observed after mutating actions.

## Verification scope (honest)

| Platform | Automated checks | Live desktop run |
| --- | --- | --- |
| **macOS 26.3 (arm64, Apple Silicon)** | Unit/integration tests, offline self-test, Playwright E2E (studio + real Electron), benchmarks, packaging, CLI smokes | Verified on this machine within what TCC allowed: real Electron app, IPC, demo flow, overlay route, CLI `doctor`/`self-test`/`bench`. **Screen Recording and Accessibility were denied to the dev Electron binary**, so real click/typing live self-test steps were skipped (they report hints instead of pretending). |
| **Windows 11 (alpha)** | CI matrix: typecheck, lint, unit tests, build | **Alpha — not live-tested** on a real Windows machine. Platform driver is implemented with `SendInput`/`user32` via Koffi and unit-typed; follow [docs/manual-test-windows-linux.md](docs/manual-test-windows-linux.md) and expect rough edges. |
| **Linux (X11 / Wayland) (beta)** | CI matrix: typecheck, lint, unit tests, build | **Not live-tested** on a real Linux desktop. X11 uses `xdotool`/`ydotool` when installed; Wayland reports as unavailable and falls back to the dry-run driver. See the manual checklist. |

The three subscription CLIs were smoke-tested live on macOS with one synthetic UI screenshot and a read-only prompt each (results in [docs/validation.md](docs/validation.md)):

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
```

On first launch the onboarding screen checks permissions, offers the Demo provider (works offline in Dry run), and starts you in Dry run.

### CLI

The CLI runs inside Electron's Node runtime (needed for `nativeImage` and capture APIs):

```bash
pnpm cli -- doctor                 # input driver, capture, permissions, storage, TTS, providers
pnpm cli -- self-test              # 14 offline end-to-end engine scenarios, no network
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
| `openai-realtime` | WebSocket | `OPENAI_API_KEY` or saved key | Streams mic audio + frames over the Realtime API (`gpt-realtime`). |
| `cli-codex` | subprocess | existing `codex` login | `codex exec` with read-only sandbox, ephemeral session, ignored user config, JSON schema output. |
| `cli-claude` | subprocess | existing `claude` login | `claude -p` print mode, tools disabled, no session persistence, no settings sources, JSON schema output. |
| `cli-antigravity` | subprocess | existing `agy` login | `agy` print/stream-json mode in plan mode with sandbox and JSON schema output. |

Details, exact invocations and privacy notes for each CLI bridge are in [docs/providers.md](docs/providers.md). API keys are write-only from the renderer and stored through the OS secret store (`safeStorage`); they are never returned to the UI or written to logs.

## Safety model

- **Execution modes:** `dry-run` (default; actions are planned and validated but input is not injected) and `drive`. Switch in the header or with `session.setMode`.
- **Approval modes:** `ask` (every non-read-only action), `risky-only` (default; safe actions run, risky and destructive ask), `full-access` (only scope changes, instruction guard hits, destructive actions and secure fields still ask/block).
- **Always asked, never remembered:** destructive actions (`scopes: ['once']`), secret/password fields are blocked outright (macOS Accessibility secure-field detection), scope changes outside the session (new app, new domain), instruction-guard hits.
- **Countdown:** approval cards auto-deny when the countdown (default 20 s) expires.
- **Takeover:** moving the pointer beyond 3 px or pressing keys pauses the agent; keys are released immediately. A resumed turn re-observes the screen.
- **Budgets:** `sessionBudgetMinutes` (default 30), frames and requests; warning at `warnAtPercent` (default 80 %), hard stop at 100 %.
- **Logs:** `~/.freedive/events.jsonl` records engine events, six latency clocks and egress counters with secret masking and without frames, audio or key contents. Corrupt/partial JSONL lines are skipped and counted, never fatal.

## Measured performance

From `pnpm cli -- bench --json --no-write` on 2026-12-15, macOS 26.3.1 arm64 (Apple Silicon), Node 24.14, 30 iterations (20 for the frame encode, 10 for the orchestrator demo turn). Synthetic data, in-process, no network or provider calls:

| Metric | p50 | p95 | Max |
| --- | ---: | ---: | ---: |
| Frame resize 2560×1440 → 1280×720 JPEG q72 (`nativeImage`) | 6.70 ms | 9.08 ms | 9.35 ms |
| Frame hash 1280×800 RGBA | 1.69 ms | 1.87 ms | 2.18 ms |
| Frame gate check | < 0.01 ms | < 0.01 ms | 0.004 ms |
| Plan validation, 6 actions | 0.003 ms | 0.009 ms | 0.013 ms |
| Policy evaluation (risky type) | 0.001 ms | 0.005 ms | 0.016 ms |
| Local command parse | < 0.01 ms | 0.002 ms | 0.005 ms |
| Settings normalize | 0.003 ms | 0.012 ms | 0.031 ms |
| Budget evaluate | < 0.01 ms | 0.004 ms | 0.006 ms |
| Egress record + summary | 0.001 ms | 0.005 ms | 0.015 ms |
| VAD 1 s @ 16 kHz | 0.133 ms | 0.164 ms | 0.167 ms |
| Event log append + read | 0.065 ms | 0.13 ms | 0.17 ms |
| Orchestrator local scroll dispatch (dry run) | 0.009 ms | 0.045 ms | 0.299 ms |
| Orchestrator demo turn (dry run) | 0.021 ms | 0.032 ms | 0.034 ms |

**Limits of these numbers:** they measure local engine overhead, not model, network, screen-capture or real input-injection latency. They were measured on one Apple Silicon machine and are not a cross-platform claim. Model latency and transport are tracked per turn by the six latency clocks (observe, transport, model, dispatch, app response, feedback) and shown in the Latency panel against an 800 ms feedback budget; approval waits are excluded from the feedback clock.

## Architecture at a glance

```
src/
  shared/        Vendor-neutral contracts: action schema, events, provider, IPC bridge
  main/
    core/        Orchestrator, safety policy, settings, budget, egress, latency clocks, local commands, takeover
    platform/    Native input drivers (macOS CGEvent, Windows SendInput, Linux xdotool/ydotool, dry-run), monitor
    capture/     Frame pipeline (resize, JPEG, hash gate)
    audio/       Sample-count VAD, local STT (transformers.js), TTS, audio controller
    providers/   OpenAI / Anthropic / Gemini / compatible / Realtime / Codex / Claude / Antigravity / Demo
    settings/    0700 dir, 0600 files, safeStorage secrets
    app/         Electron app wiring, AppController bridge, doctor, overlay window
  preload/       Narrow typed contextBridge API
  renderer/      React 19 + zustand UI on affectUI tokens (session, providers, settings, doctor, onboarding, HUD)
  cli/           doctor, self-test, bench, smoke-cli
```

Full walkthrough: [docs/architecture.md](docs/architecture.md). Validation evidence and methods: [docs/validation.md](docs/validation.md).

## Configuration

`~/.freedive` (mode `0700`):

- `settings.json` (`0600`) — validated settings; invalid fields fall back with warnings.
- `secrets.json` (`0600`) — encrypted API keys (key names only; values are safeStorage ciphertext).
- `events.jsonl` (`0600`) — local session log with redaction; never contains frames, audio or key contents.
- `benchmarks.jsonl` (`0600`) — append-only `bench` history.

Environment overrides: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` / `GOOGLE_API_KEY`, `FREEDIVE_COMPAT_API_KEY`, `FREEDIVE_COMPAT_BASE_URL`, `FREEDIVE_HOME`, `FREEDIVE_FORCE_DRY_RUN`, `FREEDIVE_CLI_PATH`.

## Known limitations

- **macOS permissions:** Screen Recording and Accessibility are required for capture and input injection; without them Freedive stays in dry-run and `doctor`/`self-test --live` say so explicitly.
- **Linux is beta:** implemented and covered by CI builds and unit tests, but not live-verified on a real Linux desktop by the maintainer yet. Treat it as beta until the manual checklist passes on your machine. Wayland input injection is unavailable; X11 needs `xdotool` or `ydotool`.
- **Windows is alpha:** implemented and covered by the CI matrix (typecheck, lint, unit tests, build), but its input driver (`SendInput`), CLI `.cmd` shim handling, overlay HUD, tray/hotkey and TTS paths have not been exercised on a real Windows desktop. Expect rough edges; run the manual checklist and report issues with `doctor`/`self-test` output before relying on it.
- **Local STT** uses `@huggingface/transformers` (`Xenova/whisper-tiny`) and downloads the model on first use; the first transcription is slow and requires network unless the model is cached.
- **Subscription CLIs** are third-party tools; their flags can change. Each bridge is covered by offline unit tests with fake CLIs and by the opt-in `smoke-cli` command. Freedive never reads their credentials and never calls undocumented vendor endpoints.
- **Antigravity CLI** can only accept images via its `view_file` tool in headless mode, so each frame is saved to a private `0600` temp file inside a `0700` temp directory that is deleted right after the call. Codex needs an image path too, handled the same way. Claude receives the image inline as base64.
- **No auto-update, no code signing or notarization** in v0.1.0; macOS builds are ad-hoc unsigned (`identity: null`). Windows builds (alpha) are configured as NSIS installers; Linux builds are AppImage.
- **Linux build on CI** produces the app bundle only; creating the AppImage needs FUSE on some hosts.

## Research and design

- [Skydive teardown](docs/research/skydive.md)
- [Competitors: Opensky and Freefall](docs/research/competitors.md)
- [Community feedback and improvement research](docs/research/community-feedback.md)
- [Design system: affectUI](docs/research/design-system.md)
- [Stack decision](docs/research/stack-decision.md)

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, checks and conventions, and [SECURITY.md](SECURITY.md) for private vulnerability reporting.

## 한국어 요약

**Freedive**는 OpenAI Skydive에서 영감을 받은 오픈소스·크로스 플랫폼 컴퓨터 유즈 에이전트입니다. 화면을 보고 음성이나 텍스트 요청을 받아 데스크톱을 조작하되, **기본값은 Dry run**, 위험한 행동은 **명시적 승인**, 언제든 **Esc 두 번으로 즉시 중지**합니다.

- **스택**: Electron + TypeScript(main) · React 19 + Vite + affectUI 토큰(renderer) · Koffi FFI 입력(CGEvent / SendInput / xdotool·ydotool) · `desktopCapturer` 캡처 · Transformers.js Whisper 로컬 STT · 플랫폼 TTS.
- **제공자**: Demo(오프라인), BYOK(OpenAI·Anthropic·Gemini·OpenAI 호환·OpenAI Realtime), 그리고 기존 로그인을 그대로 쓰는 공식 CLI 브리지(`codex`, `claude`, `agy`) — CLI는 수정하지 않고 안전 플래그와 JSON 스키마만 사용합니다.
- **안전**: 위험 행동 승인·카운트다운, 파괴적 행동은 "한 번만 허용" 고정, 비밀번호 필드 타이핑 차단, 화면 텍스트를 지시로 따르지 않는 출처 규칙, 스코프(새 앱·새 도메인·주소창) 변경 승인, 세션 예산 경고, push-to-talk 기본, Stop 시 인플라이트 동작 취소·늦은 응답 폐기·눌린 키 해제.
- **투명성**: 세션별 전송 프레임·오디오 시간·텍스트 턴·도메인을 보여주는 egress ledger, 프레임/오디오/키 내용을 남기지 않는 로컬 JSONL 로그(`~/.freedive`, 0700/0600), 6개 지연 시계.
- **검증 범위(정직하게)**: macOS arm64에서 단위·통합 201개, 오프라인 self-test 14개, Playwright E2E 7개(스튜디오 6 + 실제 Electron 1), 벤치마크, 패키징, 구독 CLI 3종 실호출 스모크를 통과했습니다. 다만 이 Mac에서 TCC 화면 기록·손쉬운 사용 권한이 개발용 Electron 바이너리에 허용되지 않아 실제 클릭·유니코드 타이핑 self-test는 건너뛰었습니다(안내 메시지 출력). Linux(베타)와 Windows(**알파**)는 구현과 CI 매트릭스(타입체크·린트·단위 테스트·빌드)까지만 검증했고 실제 데스크톱 실행은 아직 하지 않았으며, [수동 검증 체크리스트](docs/manual-test-windows-linux.md)를 제공합니다. 특히 Windows는 알파 버전으로, 실제 Windows 데스크톱에서 입력 드라이버·CLI 셰임 처리·오버레이·트레이/TTS 경로가 아직 실행 검증되지 않았습니다. 자세한 내용은 [docs/validation.md](docs/validation.md)에 있습니다.
- **문서**: 연구 보고서(한국어)는 [docs/research](docs/research), 아키텍처·제공자·검증 문서는 [docs/architecture.md](docs/architecture.md), [docs/providers.md](docs/providers.md), [docs/validation.md](docs/validation.md)에 있습니다.

## License

MIT
