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
- **Screens and audio are never stored.** With a local model, nothing leaves your computer.
- **It shows its work.** *Activity* lists every request with its steps, where the time went and who allowed it.
- **It remembers what you tell it.** Say once that you watch on Netflix or can't eat shrimp, and later requests go by it. The list is on this computer, under *Settings › General › Memory*, and the model reads it along with your requests.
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

1. **See.** One screenshot of the display you’re on, and the names of its controls. When you ask about a web page, its text too.
2. **Plan.** The model streams its next steps, so the first click starts before the plan is done.
3. **Act.** Each step runs through native input and is checked against the screen, then Freedive carries on or tries again.

The loop runs until the job is done or you say stop. More in [Architecture](docs/architecture.md).

## Pick a model

Freedive runs the official ChatGPT, Claude and Google tools as they are and never copies their sign-in. The brain does the work; a small *decision model* beside it finds the button you named, so the first click doesn’t wait for a plan.

<a href="site/public/app/en/recommended-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/en/recommended-dark.webp" /><img src="site/public/app/en/recommended-light.webp" width="100%" alt="Recommended: plans that go well together, and how long each model takes" /></picture></a>

### Quick picks

| You want | Pick | Connect | Time¹ · Score² |
| --- | --- | --- | ---: |
| To use your Claude plan | **Claude Sonnet 5.6** + `clef` | Claude, Ollama Cloud | 5.7&nbsp;s · 89.1 |
| To use your ChatGPT plan | **GPT-6.1 Terra** + `clef` | ChatGPT, Ollama Cloud | 6.5&nbsp;s · 74.2 |
| The quickest, from one plan | **Gemma 4 31B** + `clef` | Ollama Cloud | 3.5&nbsp;s |
| The highest score | **Claude Opus 5.6** + `jev-1.16` | Claude, OpenCode Go | 5.8&nbsp;s · 89.9 |
| Nothing to leave your computer | **Qwen 3.5 4B** | Ollama or LM Studio | not timed yet |

### Recommended plans

One subscription is enough, two are plenty. The app shows these under **Recommended** and behind the model button, those you have first; one click sets the main model and the quick click together.

**With a decision model**

| Subscription | Main model | Decision&nbsp;model | Good for |
| --- | --- | --- | --- |
| **Claude** + **Ollama Cloud** | Claude Sonnet 5.6, Gemma 4 31B, Claude Opus 5.6 | `clef` | Our first choice: sure, and quick to start |
| **ChatGPT** + **Ollama Cloud** | GPT-6.1 Terra, Gemma 4 31B, GPT-6.2 Sol | `clef` | If you already pay for ChatGPT |
| **OpenCode Go** | Muse Ember 1.1, Kimi K3.2 Flash, Hy4 Flash | `jev-1.16` | One plan has both models |
| **Ollama Cloud** | Gemma 4 31B, GLM-5.3 Flash, DeepSeek V4.1 Flash | `clef` | One key for both, and the quickest in our runs |
| **Claude** + **OpenCode Go** | Claude Sonnet 5.6, Muse Ember 1.1, Claude Opus 5.6 | `jev-1.16` | Claude with the decision model that was right most often |
| **Step Plan** + **Ollama Cloud** | Step 5, Gemma 4 31B | `clef` | Your Step Plan with a decision model beside it |

**LLM only**, the second best: no decision model in the plan

| Subscription | Main model | Good for |
| --- | --- | --- |
| **Claude** | Claude Sonnet 5.6, Claude Opus 5.6 | Claude Haiku finds the buttons instead |
| **ChatGPT** | GPT-6.1 Terra, GPT-6.2 Sol | The main model finds the buttons |
| **Claude** + **ChatGPT** | Claude Sonnet 5.6, GPT-6.1 Terra | Two strong models, for when one plan runs out |
| **MiniMax** | DeepSeek V4.1 Flash, MiniMax M3.1 Flash | One key, two models: slower, but they finish |

### Recommended models

Popular models that are easy to get, whichever plan or key you use. Each one we timed finished all five of our practice tasks¹. OSWorld&nbsp;2.1² is a published score, not ours.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/models-en-dark.svg" /><img src="docs/readme/models-en-light.svg" width="100%" alt="Average time per task and OSWorld 2.1 score of 14 models. Quickest: Gemma 4 31B, 3.5 s. Highest score: Claude Opus 5.6, 89.9." /></picture>

<details>
<summary><b>Where to get each model, and which decision model goes with it</b></summary>

| Model | Decision&nbsp;model | Time¹ | OSWorld&nbsp;2.1² | Get it from |
| --- | --- | ---: | ---: | --- |
| **Gemma 4 31B** | `clef` | 3.5&nbsp;s | – | Ollama Cloud, OpenRouter |
| **GLM-5.3 Flash** | `clef` | 4.7&nbsp;s | – | Ollama Cloud, Z.ai, OpenCode Go, OpenRouter |
| **DeepSeek V4.1 Flash** | `clef` | 5.4&nbsp;s | – | Ollama Cloud, MiniMax, DeepSeek, OpenCode Go |
| **Claude Sonnet 5.6** | `jev-1.16` | 5.7&nbsp;s | 89.1 | Claude, Anthropic API, OpenRouter |
| **Claude Opus 5.6** | `jev-1.16` | 5.8&nbsp;s | 89.9 | Claude, Anthropic API, OpenRouter |
| **Muse Ember 1.1** | `jev-1.16` | 5.9&nbsp;s | 75.7 | OpenCode Go, Meta API, Muse Code, OpenRouter |
| **GPT-6.1 Terra** | `jev-1.16` | 6.5&nbsp;s | 74.2 | ChatGPT, OpenAI API, OpenRouter |
| **Step 5** | `jev-1.16` | 6.5&nbsp;s | – | Step Plan, OpenCode Go, OpenRouter |
| **Claude Haiku 5.5** | `jev-1.16` | 8.0&nbsp;s | 72.4 | Claude, Anthropic API, OpenCode Go, OpenRouter |
| **Kimi K3.2 Flash** | `jev-1.16` | 10.0&nbsp;s | – | OpenCode Go, Kimi Code |
| **Hy4 Flash** | `jev-1.16` | 10.2&nbsp;s | 68.1 | OpenCode Go, OpenRouter |
| **GPT-6.2 Sol** | `jev-1.16` | 11.9&nbsp;s | – | ChatGPT, OpenAI API, OpenRouter |
| **Gemini 4 Argon** | `gemini-decision-2` | 13.8&nbsp;s | 74.7 | OpenCode Go, Gemini API, OpenRouter |
| **MiniMax M3.1 Flash** | `jev-1.16` | 15.5&nbsp;s | – | OpenCode Go, MiniMax, Ollama Cloud, OpenRouter |
| **Qwen 3.5 4B** | – | – | – | This computer: Ollama, LM Studio |

</details>

- **Works without a decision model, too**: choose **LLM only**. The main model then finds the buttons itself.
- **Never stops at a limit**: With two brains connected, another one takes over. It gets your screen too.
- **Stays on this computer**: A local model such as `qwen3.5:4b` needs 16 GB of memory. We have not run the tasks with it.
- **Sooner to the first click**: Where the decision model is sure, the first click comes in 1.2 s instead of 2.7 with `jev-1.16`, and in 1.4 s instead of 3.0 with `clef`. A whole request gets 0.4–0.75 s shorter.
- **The decision model never sees your screen**: It gets your words and the names of the controls on screen, never the picture; if it comes from another company than your brain, that company gets those too.

More in [Benchmarks](docs/benchmarks.md).

<sub>¹ Take the VAT off a price, sort nine files, fill in an order form, find the fastest-growing city in a table, copy an invoice total. Practice apps, Korean requests, M2 Pro, normal speed tier, lowest reasoning, no decision model, one run each, 2026-12-24. A small sample from one Mac: expect yours to differ.<br>² Published scores in percent, partial credit, not all for the same part of the test: [Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) (Terra), [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) (Argon), [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) (Haiku), [Meta](https://research.meta.ai/blog/muse-ember-1.1) (Muse Ember), and [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) (Sonnet, Opus, Hy4).</sub>

<details>
<summary><b>All the ways to connect a model</b></summary>

| Brain | How it connects | You need |
| --- | --- | --- |
| **Codex CLI** | Official `codex` CLI | A ChatGPT plan, signed in |
| **Claude Code CLI** | Official `claude` CLI | A Claude plan, signed in |
| **Antigravity CLI** | Official `agy` CLI | A Google account, signed in |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | Official CLIs over ACP | Their own sign-in (Google, GitHub Copilot, opencode’s providers) |
| **Cursor** · **Kimi Code** · **Qwen Code** | Official CLIs over ACP | A Cursor, Kimi or Qwen sign-in |
| **Grok Build** · **Kiro** · **Devin** · **Muse Code** | Official CLIs over ACP | A SuperGrok, Kiro, Devin or Meta sign-in |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | The plan’s API | The subscription’s own key |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **OpenRouter** · **DeepSeek** · **xAI** · **Meta** · **Z.ai** · **Mistral** · **Groq** · **Cerebras** · **NVIDIA** | API | The service’s own key |
| **Local / compatible** | Ollama, LM Studio, llama.cpp, vLLM, Vercel AI Gateway, Together, Fireworks, Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun, Xiaomi MiMo, Gemini, Moonshot (Kimi), Alibaba (Qwen) | Nothing for local servers, which are found automatically; the service’s key otherwise |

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
