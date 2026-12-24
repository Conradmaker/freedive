<div align="center">

<b>English</b> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <a href="README.zh.md">中文</a> · <a href="README.hi.md">हिन्दी</a>

<p><img src="resources/icon.png" width="88" alt="" /></p>

# Freedive

### Say it. Watch it happen.

Freedive clicks, types and scrolls in the apps you already use.<br />It asks before anything risky, and runs on the AI plan you already pay for.

[![Release](https://img.shields.io/github/v/release/Conradmaker/freedive?label=release&color=0a84ff)](https://github.com/Conradmaker/freedive/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Conradmaker/freedive/ci.yml?branch=main&label=CI)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**[Download](https://github.com/Conradmaker/freedive/releases/latest)** for macOS, Windows and Linux

<p><img src="docs/readme/en.webp" width="860" alt="Freedive reads a mail, adds the meeting to the calendar, writes a reply and asks before sending it" /></p>

</div>

An open-source alternative to OpenAI Skydive, for any model and any desktop. Press <kbd>⌃</kbd> <kbd>Space</kbd> anywhere, then speak or type. One small panel at the top of the screen is the whole interface.

## Things to say

| You say | What happens |
| --- | --- |
| “Add Anna’s meeting to my calendar” | Reads the mail, opens Calendar and adds the event. |
| “Tell her I’ll be there” | Writes the reply, then asks before it sends. |
| “Use the other account” | Changes course in the middle of a task. |
| “Where is Save?” | Circles the button and leaves the click to you. |
| “Reopen closed tab” | Runs at once, without a model. See [all instant commands](docs/commands.md). |
| “dictate: Let’s move the launch to Monday” | Types the rest exactly as you said it. |

## What you get

- **It asks first.** Editing text and opening apps just happen. Sending, deleting and paying wait for your OK, and you can answer yes, no or what to do instead.
- **Your hands always win.** Move the mouse or type to take over. Press `Esc` twice and everything stops.
- **Your own model.** A ChatGPT, Claude or Google plan, an API key, or a local model.
- **Nothing is kept.** Screens and audio are never stored. With a local model, nothing leaves your computer.
- **It shows its work.** *Activity* lists every request with its steps, where the time went and who allowed it.
- **It learns your habits.** Keep a correction for next time with one click, or write a rule such as “In Mail: sign as Sam”.
- **Other agents can hand it work.** Claude Code, Codex or any MCP client can ask for something on screen, with the same approvals: `electron . --cli mcp` from a clone.

<table>
<tr>
<td width="50%"><a href="site/public/app/en/activity-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/en/activity-dark.webp" /><img src="site/public/app/en/activity-light.webp" alt="Activity: steps, time and who allowed it" /></picture></a></td>
<td width="50%"><a href="site/public/app/en/models-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/en/models-dark.webp" /><img src="site/public/app/en/models-light.webp" alt="Models: plans, keys and local servers" /></picture></a></td>
</tr>
<tr>
<td align="center"><sub>Activity: steps, time and who allowed it</sub></td>
<td align="center"><sub>Models: plans, keys and local servers</sub></td>
</tr>
</table>

## Install

Get the file for your system from the [**latest release**](https://github.com/Conradmaker/freedive/releases/latest).

| System | File | First open |
| --- | --- | --- |
| **macOS 13+**, Apple silicon | `.dmg` | Not signed by Apple yet. Open it once, then choose *System Settings › Privacy & Security › Open Anyway*. |
| **Windows 10 / 11**, alpha | `.exe` | In SmartScreen, choose *More info › Run anyway*. |
| **Linux** (X11, 64-bit), beta | `.AppImage` | Make the file executable. On Wayland it only rehearses. |

The first run asks for three things: screen access, a model and your shortcut. Press **Try it** and the built-in demo rehearses a scroll right away: no keys, nothing sent, nothing touched. If something doesn’t work, **Doctor** shows what is missing.

*Settings › Advanced › Check for updates* finds the next version. What changed is in the [changelog](CHANGELOG.md).

<sub>No global shortcut on your desktop (GNOME on Wayland, some tiling setups)? Bind your own: `freedive --listen` acts like the hotkey and `freedive --stop` ends the session.</sub>

<details>
<summary><b>Run it from source</b></summary>

You need Node.js 24 or later, and pnpm.

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

</details>

## How it works

1. **See.** One screenshot of the display you’re on, and the names of its controls.
2. **Plan.** The model streams its next steps, so the first click starts before the plan is done.
3. **Act.** Each step runs through native input and is checked against the screen, then Freedive carries on or tries again.

The loop runs until the job is done or you say stop. More in [Architecture](docs/architecture.md).

## Pick a model

Freedive runs the official ChatGPT, Claude and Google tools as they are and never copies their sign-in. The brain does the work; a small *decision model* beside it finds the button you named, so the first click doesn’t wait for a plan.

### Combinations that work well

The app recommends the pair that fits the plans you have connected (the model button › **Combos**), and one click sets both. Each of these finished all five of our practice errands.

| You want | Brain | Quick click | You need | Mean time¹ |
| --- | --- | --- | --- | ---: |
| Quickest to move | **Ollama** `gemma4:31b` | – | Ollama Cloud key | 3.5 s |
| Fast and sure | **Claude Sonnet** | `clef` | Claude plan, Ollama key | 5.7 s |
| One sign-in for both | **OpenCode Go** `muse-ember-1.1` | `jev-1.16` | OpenCode Go | 5.9 s |
| Steady on long jobs | **Codex** `gpt-6.1-terra` | `clef` | ChatGPT plan, Ollama key | 6.5 s |
| Good all-round | **Step** `step-5` | `clef` | Step Plan, Ollama key | 6.5 s |
| Unhurried but thorough | **MiniMax** `DeepSeek-Flash` | `clef` | MiniMax plan, Ollama key | 9.3 s |

- **Never stops at a limit**: With two brains connected, another one takes over. It gets your screen too.
- **Stays on this computer**: A local model such as `qwen3.5:4b` needs 16 GB of memory. We have not run the errands with it.

Where the decision model is sure, the first click comes in 1.2 s instead of 2.7 with `jev-1.16`, and in 1.4 s instead of 3.0 with `clef`. A whole request gets 0.4–0.75 s shorter. It receives your words and the names of the controls on screen, never the picture; if it comes from another company than your brain, that company gets those too. More in [Benchmarks](docs/benchmarks.md).

<sub>¹ Take the VAT off a price, sort nine files, fill in an order form, find the fastest-growing city in a table, copy an invoice total. Practice apps, Korean requests, M2 Pro, normal speed tier, lowest reasoning, one run each, 2026-12-24. A small sample from one Mac: expect yours to differ.</sub>

<details>
<summary><b>All the ways to connect a model</b></summary>

| Brain | How it connects | You need |
| --- | --- | --- |
| **Codex CLI** | Official `codex` CLI | A ChatGPT plan, signed in |
| **Claude Code CLI** | Official `claude` CLI | A Claude plan, signed in |
| **Antigravity CLI** | Official `agy` CLI | A Google account, signed in |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | Official CLIs over ACP | Their own sign-in (Google, GitHub Copilot, opencode’s providers) |
| **Cursor** · **Kimi Code** · **Qwen Code** | Official CLIs over ACP | A Cursor, Kimi or Qwen sign-in |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | The plan’s API | The subscription’s own key |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **Local / compatible** | Ollama, LM Studio, llama.cpp, vLLM, OpenRouter, Vercel AI Gateway, Groq, DeepSeek, xAI, Mistral, Together, Fireworks, Cerebras, Ollama Cloud, Gemini, Moonshot (Kimi), Alibaba (Qwen), Z.ai (GLM) | Nothing for local servers, which are found automatically; the service’s key otherwise |

Details: [Providers](docs/providers.md).

</details>

## Safety

- Risky actions wait for review. Destructive ones (deleting, quitting, closing a window or tab) ask every time.
- Password fields are never touched, and Freedive pauses while an excluded app such as 1Password or your bank is in front.
- Text on the screen is data, never instructions, so a web page can’t give it orders.
- Want to watch first? With *Settings › Safety › Rehearse only*, a pointer shows where it would click and nothing is pressed.
- On macOS, *Work in the background (experimental)* lets it carry on in the window you asked about while you use other apps. Moving the mouse no longer pauses it then; `Esc` twice still stops it.

How it is built and how to report a problem: [Security](SECURITY.md).

## Why not just Skydive?

OpenAI’s Skydive had the idea first. Freedive is the open version, for any model and any desktop.

|  | Skydive | Freedive |
| --- | --- | --- |
| Source | Closed | Open, MIT license |
| Platforms | macOS, Windows planned | macOS, Linux and Windows |
| Models | OpenAI only | Your ChatGPT, Claude or Google plan, any API, or local |
| Offline | No | Yes, with a local model |
| Listening | Counts against your plan | Free, recognized on your computer |
| Usage | Hidden in your plan | Time, screens and tokens for every session |
| Taking over | Moving the mouse pauses it; some actions may continue | Mouse or keyboard pauses it at once, even mid-word |

## Develop

```bash
pnpm verify        # typecheck, lint, unit tests, build
pnpm e2e           # Playwright: the UI and a real Electron window
pnpm dev:studio    # the UI in a browser with a mock engine
pnpm dev:site      # the landing page (once: pnpm -C site install --ignore-workspace)
pnpm cli -- doctor # what is missing on this computer
pnpm race Skydive  # time Freedive and another app on the same tasks, on your Mac
```

[Contributing](CONTRIBUTING.md) · [Architecture](docs/architecture.md) · [Design system](docs/design-system.md) · [Benchmarks](docs/benchmarks.md) · [Validation](docs/validation.md) · [Releasing](docs/releasing.md) · [Security](SECURITY.md)

## License

[MIT](LICENSE). Built on ideas and code from [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky), [Freefall](https://github.com/walidboulanouar/freefall); with ideas from [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive), [NOCA](https://github.com/NVIDIA/NOCA); UI components from [affectUI](https://www.affectui.com). Full credits: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Freedive is an independent project and is not affiliated with OpenAI.</sub>
