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

- **Speak or type, mid-task.** Say "use the other account" while it works. Start with "dictate:" and the rest is typed exactly as you said it.
- **Everyday jobs run without asking.** Editing text, opening apps and finding things just happen. Sending, deleting and paying wait for your OK, and you can answer with yes, no or something else to do instead.
- **Your input always wins.** Move the mouse or type to take over; press `Esc` twice to stop.
- **Ask where things are.** "Where is Save?" circles the button without clicking it. "Click this", or "show numbers" and then "3", works too.
- **Simple requests need no model.** "Reopen closed tab" runs at once: [all commands](docs/commands.md).
- **Bring any brain.** A ChatGPT, Claude or Google plan through its official CLI, a plan with its own key, an API key, or a local model.
- **See what it did.** *Activity* lists every request, its steps, where the time went and who allowed it.
- **It learns your habits.** Keep a correction for next time with one click, or write instructions like "In Mail: sign as Sam".
- **Other agents can hand it work.** Claude Code, Codex or any MCP client can ask Freedive to do something on screen, with the same approvals: `electron . --cli mcp` from a clone, or `electron . --cli run "open the downloads folder"` in a script.
- **Private by default.** Frames and audio are never stored; the short history it keeps clears in one click. With a local model, nothing leaves your computer.

<img src="docs/screenshots/quickpanel-light.png" width="480" alt="The idle panel: one field, a mic and nothing else" />

## How it works

1. **See** — a screenshot of the display you're on and the names of its controls.
2. **Plan** — the model streams its next steps, so the first click starts before the plan is done. Beside it, a small decision model finds a button you named.
3. **Act** — each step runs through native input and is checked against the screen. Freedive confirms what it can itself, from the window's title and text, instead of asking the model again.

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

## Install

Each release from the one after 0.3.0 comes with installers: [**Releases**](https://github.com/Conradmaker/freedive/releases/latest).

| | File | First open |
| --- | --- | --- |
| macOS 13+ (Apple silicon) | `.dmg` | Not signed by Apple yet: open it once, then allow it in *System Settings › Privacy & Security › Open Anyway* |
| Windows 10/11 (alpha) | `.exe` | SmartScreen: *More info › Run anyway* |
| Linux X11, 64-bit (beta) | `.AppImage` | Make it executable |

*Settings › Advanced › Check for updates* finds the next version. What changed: [CHANGELOG.md](CHANGELOG.md).

## From source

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
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | The plan's API | The subscription's own key |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **Local / compatible** | Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini, Moonshot (Kimi), Alibaba (Qwen), Z.ai (GLM) | Nothing for local servers (found automatically); the service's key otherwise |

Freedive runs the official CLIs as they are and never copies their credentials. Details: [docs/providers.md](docs/providers.md).

### Combinations that work well

The brain does the work. A small *decision model* beside it finds the button you named, so the first click does not wait for a plan. The app looks at the plans you have connected and recommends the pair that fits them best (the model button › **Combos**, and the Models screen); with none connected it says which plans are worth getting. One click sets both.

| You want | Brain | Quick click | You need | Five errands¹ | Mean time |
| --- | --- | --- | --- | ---: | ---: |
| Quickest to move | Ollama `gemma4:31b` | its own | Ollama Cloud key | 5/5 | 3.5 s |
| Fast and sure | Claude Sonnet | `clef` | Claude plan, Ollama key | 5/5 | 5.7 s |
| Steady on long jobs | Codex `gpt-6.1-terra` | `clef` | ChatGPT plan, Ollama key | 5/5 | 6.5 s |
| Good all-round | Step `step-5` | `clef` | Step Plan, Ollama key | 5/5 | 6.5 s |
| Unhurried but thorough | MiniMax `DeepSeek-Flash` | `clef` | MiniMax plan, Ollama key | 5/5 | 9.3 s |
| One sign-in for both | OpenCode Go `muse-ember-1.1` | `jev-1.16` | OpenCode Go | 5/5 | 5.9 s |
| Never stops at a limit | Any, with *Another connected one takes over* | quickest connected | Two brains | | |
| Stays on this computer | Local `qwen3.5:4b` | off | 16 GB of memory | not run | |

With OpenCode Go connected its `jev-1.16` does the quick click instead: `gemini-decision-2` found a few more (35 of 36), but OpenCode's model list says that `jev-1.16` keeps nothing it is sent and does not say so of the other, so `jev-1.16` is the default. Without either key the same brains work as they are.

A decision model gets your words and the names of the controls on screen, never the picture; from another company than your brain, that company gets those too. It more than halves the wait for the first click where it is sure (2.7 → 1.2 s with `jev-1.16`, 3.0 → 1.4 s with `clef`) and takes 0.4–0.75 s off a whole request. Ten more brains, web tasks and what each number means: [docs/benchmarks.md](docs/benchmarks.md).

<sub>¹ Take the VAT off a price, sort nine files into folders, fill in an order form, find the fastest-growing city in a table, copy an invoice total. Practice apps, Korean requests, M2 Pro, normal speed tier, lowest reasoning, one run each, 2026-12-24. Small samples from one Mac: expect yours to differ.</sub>

## Safety

- Risky actions wait for review; destructive ones (deleting, quitting, closing a window or tab) ask every time, by key or by click.
- Your input always wins: moving the mouse or typing pauses the agent. Or, on macOS, turn on **Work in the background (experimental)**: it keeps working in the window that was in front when you asked while you use other apps, and Esc twice still stops it.
- Password fields are never touched, and Freedive pauses whenever an excluded app (1Password, banking…) is in front. Its pointer and highlights are hidden from screenshots.
- On-screen text is treated as untrusted data, never as instructions.
- Want to watch without acting? Turn on **Settings › Safety › Rehearse only**: a pointer labeled *Rehearsal* shows where it would click, and nothing is pressed.

## Platforms

| | Status |
| --- | --- |
| macOS 13+ | Primary — native input, Accessibility grounding |
| Linux (X11, 64-bit) | Beta — Wayland rehearses only |
| Windows 10/11 | Alpha |

Freedive asks for Screen Recording and Accessibility on macOS the first time you run it; **Doctor** shows what's missing.

Where the desktop won't give an app a global shortcut (GNOME on Wayland, some tiling setups), bind your own: `freedive --listen` acts like the hotkey and `freedive --stop` ends the session.

## Develop

```bash
pnpm verify      # typecheck, lint, unit tests, build
pnpm e2e         # Playwright: Studio UI + real Electron window
pnpm dev:studio  # the UI in a browser with a mock engine
pnpm dev:site    # the landing page (site/, a package of its own: run pnpm install --ignore-workspace there once)
pnpm cli -- doctor
pnpm race Skydive # time Freedive and another app on the same tasks, on your Mac
pnpm release 0.4.0 # version, changelog date, commit and tag; see docs/releasing.md
```

[Architecture](docs/architecture.md) · [Design system](docs/design-system.md) · [Benchmarks](docs/benchmarks.md) · [Validation](docs/validation.md) · [Releasing](docs/releasing.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## 한국어

**⌃Space를 누르고 말하면, 컴퓨터가 그대로 해냅니다.** Freedive는 OpenAI Skydive의 오픈소스 대안입니다.

- 말하거나 입력하세요. 작업 중에도, 확인 카드가 떠 있을 때도 방향을 바꿀 수 있습니다.
- 글 고치기, 앱 열기 같은 평범한 일은 묻지 않고 합니다. 보내기, 삭제, 결제 전에는 멈춰서 확인을 받습니다.
- 마우스를 움직이면 바로 제어권이 돌아오고, `Esc`를 두 번 누르면 멈춥니다.
- "저장 버튼 어디 있어?"라고 물으면 누르지 않고 표시만 합니다.
- ChatGPT·Claude·Google 구독(공식 CLI), 전용 키가 있는 구독, API 키, 로컬 모델을 연결할 수 있습니다.
- *기록* 화면에서 무엇을 했고 시간이 어디에 쓰였는지 볼 수 있습니다.
- 화면과 음성은 저장하지 않습니다. 짧게 남는 기록은 한 번에 지울 수 있습니다.

**추천 조합.** 앱이 연결된 구독을 보고 가장 알맞은 조합을 먼저 추천하고, 연결된 것이 없으면 추천 구독을 보여 줍니다(모델 버튼 › *추천 조합*, 모델 화면). 괄호는 일상 과제 다섯 개를 끝낸 수와 끝났다고 말할 때까지 걸린 평균 시간입니다(2026-12-24, M2 Pro, 보통 속도, 1회씩).

- 가장 먼저 움직이게: Ollama `gemma4:31b` (5/5, 3.5초)
- 빠르고 정확하게: Claude Sonnet + `clef` (5/5, 5.7초)
- 긴 일도 꾸준하게: Codex `gpt-6.1-terra` + `clef` (5/5, 6.5초)
- 두루 무난하게: Step `step-5` + `clef` (5/5, 6.5초)
- 느긋하지만 끝까지: MiniMax `DeepSeek-Flash` + `clef` (5/5, 9.3초)
- 로그인 하나로 둘 다: OpenCode Go `muse-ember-1.1` + `jev-1.16` (5/5, 5.9초)

뒤의 작은 모델은 말한 버튼을 대신 찾아 주는 판단 모델입니다. 확신한 자리에서 첫 클릭이 `jev-1.16`은 2.7초에서 1.2초로, `clef`는 3.0초에서 1.4초로 빨라졌고 잘못 누른 적은 없습니다. 끝까지 걸리는 시간은 0.4–0.75초 줄었습니다. 이미 빠른 두뇌에서는 차이가 작고, 글을 쓰는 일에는 영향이 없습니다. 다른 회사의 두뇌와 함께 쓰면 요청한 말과 화면의 버튼 이름이 판단 모델 회사에도 갑니다(화면 그림은 가지 않습니다).

다른 두뇌 열 가지와 자세한 측정값은 [docs/benchmarks.md](docs/benchmarks.md)에 있습니다.

## License

[MIT](LICENSE). Built on ideas and code from [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky) and [Freefall](https://github.com/walidboulanouar/freefall), with ideas from [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive) and [NOCA](https://github.com/NVIDIA/NOCA); UI components from [affectUI](https://www.affectui.com). Full credits: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
