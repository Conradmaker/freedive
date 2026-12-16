<div align="center">

# Freedive

**Open-source desktop computer-use copilot — see your screen, speak or type, stay in control.**

[![CI](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml/badge.svg)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
![Platform](https://img.shields.io/badge/platform-macOS%20%7C%20Linux%20%7C%20Windows-lightgrey.svg)
![Languages](https://img.shields.io/badge/i18n-EN%20%7C%20KO%20%7C%20ZH%20%7C%20JA%20%7C%20HI-blue.svg)

[Quick Start](#quick-start) · [Providers](#providers) · [Safety Model](#safety-model) · [Architecture](#architecture) · [한국어 안내](#한국어-안내)

</div>

---

Freedive is an open-source, cross-platform alternative to OpenAI Skydive built with Electron, React 19, and TypeScript. It observes your active display, plans and executes multi-step desktop actions, and keeps a human firmly in the loop: **Dry run by default, explicit approval for risky actions, live on-screen feedback, and instant stop at any moment.**

Use your own API keys, local vision models (Ollama, LM Studio, llama.cpp, vLLM), or your existing ChatGPT, Claude, and Google subscriptions via their official CLIs (`codex`, `claude`, `agy`) without copying credentials.

![Freedive session hero](docs/screenshots/session-hero-light-1440.png)

| Approval gate & Inspector | Overlay HUD & luminous VoiceOrb |
| :---: | :---: |
| ![Approval gate](docs/screenshots/session-approval-light-1440.png) | ![Overlay HUD](docs/screenshots/hud-approval-studio.png) |

| Providers hub | Dark theme & Settings |
| :---: | :---: |
| ![Providers hub](docs/screenshots/providers-light-1440.png) | ![Settings dark](docs/screenshots/settings-dark-1440.png) |

<details>
<summary>More screenshots (Quick Panel, Korean locale, compact 960px desktop)</summary>

| Quick Panel (`⌃Space`) | Providers (한국어) | Compact 960px |
| :---: | :---: | :---: |
| ![Quick Panel](docs/screenshots/quickpanel-light.png) | ![Providers KO](docs/screenshots/providers-ko-light.png) | ![Compact 960px](docs/screenshots/session-hero-light-960.png) |

</details>

---

## Why Freedive

- **Safe by default, auditable at every step.** Starts in **Dry run** so nothing is clicked or typed until you switch to **Drive**. Risky actions pause for approval with an auto-deny countdown, and destructive actions are always pinned to *Allow once*.
- **Multi-step execution with visual + AX grounding.** Runs autonomous observe → act → verify loops (up to 25 steps), pairs screenshots with macOS Accessibility UI element hints, and shows live pointer beacons and annotations on the overlay HUD.
- **Stop actually means stop.** Press **Stop**, tap `Esc` twice, or simply move your mouse / type on your keyboard to pause immediately, cancel in-flight actions, discard stale model responses, and release held keys.
- **Any provider, zero lock-in.** First-class support for OpenAI Responses & Realtime, Anthropic, Gemini, any OpenAI-compatible server (with automatic localhost detection for Ollama & LM Studio), and ToS-safe official subscription CLIs (`codex`, `claude` with warm process pool, `agy`).
- **Private voice & transparent egress.** Push-to-talk by default, on-device Whisper speech-to-text, OS keychain secret storage, prompt-injection fencing, an own-UI click guard, and a live egress ledger showing exact frames, audio seconds, and turns sent.
- **Native 5-language interface.** Full UI coverage in English, 한국어, 中文, 日本語, and हिन्दी.

---

## Quick Start

Requires **Node.js 24+** and **pnpm 8+**.

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

On first launch, Freedive opens a 2-step **Mode → Review** setup and starts in offline **Demo + Dry run** so you can test the full workflow safely with zero keys.

### Useful commands

```bash
pnpm verify          # typecheck + oxlint + Vitest + production build
pnpm e2e             # Playwright Studio UI + real Electron E2E (with axe WCAG AA checks)
pnpm cli -- doctor   # check input driver, capture, permissions, storage, audio & providers
pnpm cli -- self-test # run 17 offline end-to-end engine scenarios
pnpm cli -- mcp      # run the zero-dependency read-only / policy-audit MCP server over stdio
pnpm package:mac     # build macOS arm64 .app into dist/
```

---

## Providers

Configure providers in **Providers** — saving an API key never switches your active provider until you explicitly activate it, and **Check** never triggers billable model calls.

| Provider | Transport | Auth | Highlights |
| --- | --- | --- | --- |
| **Codex CLI** (`cli-codex`) | Official CLI | Existing `codex` login | Read-only sandbox, ephemeral session, strict JSON schema |
| **Claude Code CLI** (`cli-claude`) | Official CLI | Existing `claude` login | Print mode, tools disabled, `--strict-mcp-config`, warm spare pool |
| **Antigravity CLI** (`cli-antigravity`) | Official CLI | Existing `agy` login | Plan mode, live `agy models` catalog, sandboxed frame handoff |
| **OpenAI** (`openai`) | HTTPS | API key / `OPENAI_API_KEY` | Responses API, strict JSON schema, reasoning-effort aware |
| **Anthropic** (`anthropic`) | HTTPS | API key / `ANTHROPIC_API_KEY` | Messages API with Claude 5.5 / 4.5 vision models |
| **Google Gemini** (`gemini`) | HTTPS | API key / `GEMINI_API_KEY` | `generateContent` JSON mode, thinking-budget aware |
| **OpenAI-compatible** (`openai-compatible`) | HTTPS / local | Optional key + Base URL | OpenRouter, Ollama, LM Studio, llama.cpp, vLLM (auto-detects local servers) |
| **OpenAI Realtime** (`openai-realtime`) | WebSocket | API key / `OPENAI_API_KEY` | Resident session, 24 kHz mono audio, GA event protocol |
| **Demo** (`demo`) | Offline | None | Deterministic scripted runs for onboarding, QA, and tests |

See [docs/providers.md](docs/providers.md) for CLI flag details, privacy boundaries, and adding custom providers.

---

## Safety Model

- **Three approval modes:** `Always ask`, `Ask if risky` (default), and `Full access` (scope changes, instruction-guard hits, destructive actions, and secure fields still ask or block).
- **Local excluded-app capture guard:** When a user-excluded app (e.g., `1Password`, `Keychain Access`, banking windows) is frontmost, Freedive pauses before capturing or transmitting any frame (`0` bytes sent).
- **Own-UI & secure-field protection:** Coordinate actions targeting Freedive's own windows or HUD are skipped automatically; password fields and sensitive titles are blocked on macOS.
- **Prompt-injection guard & custom instructions:** On-screen text, conversation history, steering notes, and AX UI labels are strictly fenced as untrusted data; optional **Custom instructions** (Settings › General) guide defaults while safety policy always takes precedence.
- **Local-only config & redacted logs:** Stored in `~/.freedive` (`0700` dir, `0600` files) with OS keychain encryption for secrets. `events.jsonl` never records frames, audio, transcripts, or keys.

---

## Platform Support

| Platform | Status | Notes |
| --- | --- | --- |
| **macOS (Apple Silicon / Intel)** | Primary | Native CGEvent input via Koffi, Accessibility secure-field & UI-element grounding, system `say` TTS, Screen Recording / Accessibility preflight. |
| **Linux (X11 / Wayland)** | Beta | CI-tested; X11 uses `xdotool`/`ydotool`. Wayland stays safely in Dry run. See [manual checklist](docs/manual-test-windows-linux.md). |
| **Windows 10 / 11** | Alpha | Implemented with `SendInput`/`user32` via Koffi and verified in CI; not yet live-tested on physical hardware. |

Full verification evidence and honest test boundaries live in [docs/validation.md](docs/validation.md).

---

## Architecture & Docs

```text
src/
  shared/     Action schema, engine events, provider descriptors, IPC bridge, v2 settings
  main/       Orchestrator, safety policy, AX grounding, native drivers, capture, local STT/TTS, providers
  preload/    Typed contextBridge API
  renderer/   React 19 + Zustand UI on affectUI Clean tokens, 5-language i18n, Session/Providers/Settings/Doctor/HUD/QuickPanel
  cli/        doctor, self-test (17 scenarios), bench, smoke-cli, mcp (stdio JSON-RPC 2.0)
```

- [Architecture guide](docs/architecture.md) · [Design system](docs/design-system.md) · [Providers guide](docs/providers.md) · [Validation report](docs/validation.md)
- [Research notes](docs/research) · [Contributing & commit guide](CONTRIBUTING.md) · [Security policy](SECURITY.md)

---

## 한국어 안내

**Freedive**는 OpenAI Skydive에서 영감을 받은 오픈소스 데스크톱 컴퓨터 유즈 코파일럿입니다.

- **안전 우선 실행**: 기본값은 **드라이런(Dry run)**이며, 위험한 작업은 카운트다운 승인 카드로 확인하고 파괴적 작업은 항상 *한 번만 허용*으로 고정됩니다. `Esc` 두 번, **중지**, 또는 마우스·키보드 조작으로 즉시 멈출 수 있습니다.
- **멀티스텝 실행과 AX 그라운딩**: 최대 25단계 관찰→실행→검증 루프, macOS 접근성(AX) UI 요소 힌트, Drive 모드 실시간 포인터 비콘과 오버레이 주석을 제공합니다.
- **유연한 프로바이더**: OpenAI·Anthropic·Gemini·Realtime·OpenAI 호환(Ollama/LM Studio 로컬 자동 감지)은 물론, 기존 구독 계정의 공식 CLI(`codex`, `claude`, `agy`)를 자격 증명 복사 없이 안전하게 연동합니다.
- **투명한 프라이버시와 5개국어 지원**: Push-to-talk 기본, 로컬 Whisper 음성 인식, OS 키체인 암호화, 외부 전송량 원장(Egress ledger), 한국어·영어·중국어·일본어·힌디어 전 화면 현지화를 지원합니다.

---

## License

[MIT](LICENSE) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream credits.
