<div align="center">

<img src="resources/icon.png" width="72" alt="" />

# Freedive

**Press ⌃Space. Say what you want. Watch your computer do it.**

An open-source alternative to OpenAI Skydive — for macOS, Windows and Linux, with any model you like.

[![CI](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml/badge.svg)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
![Platform](https://img.shields.io/badge/macOS%20·%20Windows%20·%20Linux-lightgrey.svg)

<img src="docs/screenshots/hud-approval-studio.png" width="820" alt="The Freedive panel at the top of the screen, pausing for review before it types a reply" />

</div>

## What it does

Freedive watches your screen, listens when you talk, and operates your apps — clicking, typing, scrolling — while you watch. One small panel at the top of the screen is the whole interface.

- **Speak or type, mid-task.** Change your mind while it works: say "use the other account" or type it into the panel. Say "dictate:" and the rest is typed exactly as you said it. Say "slow down" or "go faster" to change its pace. Press `↑` to bring back your last request.
- **It learns your habits.** Keep a correction for next time with one click, or write instructions like "In Mail: sign as Sam" that apply only in that app.
- **Point and talk.** Ask "where do I turn on dark mode?" and Freedive points at the switch instead of flipping it; say "turn it on" and it does. Say "click this" with the pointer on it, or "show numbers" and then "3" to click the third control. Simple requests like "reopen closed tab" run instantly, with no model call: [all commands](docs/commands.md).
- **Or just show me.** Ask "where is Save?" and it circles the button and says the next step — without clicking. "Make it red" or "clear that" restyles or removes its marks at once.
- **It pauses before anything risky.** Sending, deleting and paying wait for your OK. Move your mouse to take over and hand back to carry on; press `Esc` twice to stop.
- **Other agents can hand it work.** Turn on *Let other apps start tasks* and Claude Code, Codex or any MCP client can ask Freedive to do something on screen (`freedive_run`), with the same approvals and the same Esc. Add `electron . --cli mcp` (from a clone) as an MCP server, or run one request from a terminal or script with `electron . --cli run "open the downloads folder"`.
- **Bring any brain.** Your ChatGPT, Claude or Google subscription through their official CLIs, an API key, or a local model on your own machine.
- **Private by default.** Frames and audio are never stored, and the little it keeps (recent requests, a masked session log) clears in one click. On macOS you can send only the window in front, with the rest blacked out. With a local model, nothing leaves your computer.

<img src="docs/screenshots/quickpanel-light.png" width="480" alt="The idle panel: one field, a mic and nothing else" />

## How it works

1. **See** — a screenshot of the display you're on, scaled down and sent only when it changed.
2. **Plan** — the model streams its next steps, so the first click starts before the plan is done.
3. **Act** — each step runs through native input, is checked against the screen, and pauses for you if it's risky.

That loop repeats until the task is done or you say stop. More in [docs/architecture.md](docs/architecture.md).

## Why not just Skydive?

| | Skydive | Freedive |
| --- | --- | --- |
| Source | Closed | MIT |
| Platforms | macOS (Windows planned) | macOS, Linux, Windows |
| Models | OpenAI only | Your ChatGPT, Claude or Google plan, any API, or local |
| Offline | No | Yes, with a local model |
| Usage | Hidden in your plan | Time, screens sent and tokens on every session |
| Listening | Counts against your plan | Free: speech is recognized on your computer |
| Taking over | Moving the mouse pauses; some actions may continue | Moving the mouse or typing pauses it at once, even mid-word; nothing keeps running |

## Quick start

Requires Node.js 24+ and pnpm.

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

The first run asks for three things — screen access, a brain, and your shortcut. Press **Try it** and the built-in Demo rehearses a scroll right away: no keys, nothing sent, nothing touched.

## Brains

| Brain | How it connects | You need |
| --- | --- | --- |
| **Codex CLI** | Official `codex` CLI | A ChatGPT plan, signed in |
| **Claude Code CLI** | Official `claude` CLI | A Claude plan, signed in |
| **Antigravity CLI** | Official `agy` CLI | A Google account, signed in |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | Official CLIs over ACP | Their own sign-in (Google, GitHub Copilot, opencode's providers) |
| **Cursor** · **Kimi Code** · **Qwen Code** | Official CLIs over ACP | A Cursor, Kimi or Qwen sign-in |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **Local / compatible** | Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini, Moonshot (Kimi), Alibaba (Qwen), Z.ai (GLM) | Nothing for local servers (found automatically); the service's key otherwise |

Freedive runs the official CLIs as they are and never copies their credentials. Which is fastest: [picking a model](docs/providers.md#picking-a-model). Details: [docs/providers.md](docs/providers.md).

## Safety

- Risky actions wait for review; destructive ones (deleting, quitting, closing a window or tab) ask every time, by key or by click.
- Your input always wins: moving the mouse or typing pauses the agent. Or, on macOS, turn on **Work in the background (experimental)**: it keeps working in the window that was in front when you asked while you use other apps, and Esc twice still stops it.
- Password fields are never touched, and Freedive pauses whenever an excluded app (1Password, banking…) is in front. Its pointer and highlights are hidden from screenshots.
- On-screen text is treated as untrusted data, never as instructions.
- Want to watch without acting? Turn on **Settings › Safety › Rehearse only**: a pointer labeled *Rehearsal* shows where it would click, and nothing is pressed.

## Platforms

| | Status |
| --- | --- |
| macOS 12+ | Primary — native input, Accessibility grounding |
| Linux (X11, 64-bit) | Beta — Wayland rehearses only |
| Windows 10/11 | Alpha |

Freedive asks for Screen Recording and Accessibility on macOS the first time you run it; **Doctor** shows what's missing.

Where the desktop won't give an app a global shortcut (GNOME on Wayland, some tiling setups), bind your own: `freedive --listen` acts like the hotkey and `freedive --stop` ends the session.

## Develop

```bash
pnpm verify      # typecheck, lint, unit tests, build
pnpm e2e         # Playwright: Studio UI + real Electron window
pnpm dev:studio  # the UI in a browser with a mock engine
pnpm cli -- doctor
```

[Architecture](docs/architecture.md) · [Design system](docs/design-system.md) · [Validation](docs/validation.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## 한국어

**⌃Space를 누르고 말하면, 컴퓨터가 그대로 해냅니다.** Freedive는 OpenAI Skydive의 오픈소스 대안입니다. 화면 상단의 작은 패널 하나로 말하거나 입력하고, 작업 중에도 방향을 바꿀 수 있습니다. "저장 버튼 어디 있어?"처럼 물으면 누르지 않고 표시만 해 줍니다. 보내기·삭제 같은 위험한 동작 전에는 멈춰서 확인을 받고, 마우스를 움직이면 바로 제어권이 돌아옵니다. ChatGPT·Claude·Google 구독(공식 CLI), API 키, 로컬 모델 중 무엇이든 연결할 수 있고, 세션마다 쓴 시간·보낸 화면·토큰을 보여 줍니다. 화면과 음성은 저장하지 않고, 남는 기록(최근 입력, 비밀을 가린 세션 로그)도 설정에서 한 번에 지울 수 있습니다.

## License

[MIT](LICENSE). Built on ideas and code from [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky) and [Freefall](https://github.com/walidboulanouar/freefall), with ideas from [Localdive](https://github.com/EschatiaLabs/localdive) and [Opendive](https://github.com/BOT-HARI-01/opendive); UI components from [affectUI](https://www.affectui.com). Full credits: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
