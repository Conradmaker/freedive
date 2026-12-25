<div align="center">

<a href="README.md">English</a> · <a href="README.ko.md">한국어</a> · <a href="README.ja.md">日本語</a> · <b>中文</b> · <a href="README.hi.md">हिन्दी</a>

<p><img src="resources/icon.png" width="88" alt="" /></p>

# Freedive

### 说一声，电脑就去做。

在你常用的应用里，Freedive 替你点击、输入和滚动。<br />有风险的操作先问你，用的就是你已经在付费的 AI 订阅。

[![Release](https://img.shields.io/github/v/release/Conradmaker/freedive?label=release&color=0a84ff)](https://github.com/Conradmaker/freedive/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Conradmaker/freedive/ci.yml?branch=main&label=CI)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**[下载](https://github.com/Conradmaker/freedive/releases/latest)** macOS · Windows · Linux

<p><img src="docs/readme/zh.webp" width="860" alt="Freedive 读取邮件，把会议加到日历，写好回复，并在发送前询问" /></p>

</div>

OpenAI Skydive 的开源替代，任何模型、任何桌面都能用。随时按下 <kbd>⌃</kbd> <kbd>Space</kbd>，说话或打字即可。屏幕顶部的一个小面板，就是全部界面。

## 可以这样说

| 你说 | 它会做 |
| --- | --- |
| “把李娜邮件里的会议加到日历” | 读取邮件，打开日历，添加日程。 |
| “回复她我会到” | 写好回复，发送前先问你。 |
| “换另一个账号” | 任务做到一半也能调整方向，接着做。 |
| “保存按钮在哪里？” | 只圈出来，点不点由你。 |
| “重新打开关闭的标签页” | 不经过模型，立刻执行。[查看全部即时命令](docs/commands.md) |
| “开始听写” | 之后的话会原样输入。 |

## 有什么好处

- **先问再做。** 编辑文字、打开应用会直接执行。发送、删除和付款都要你同意，可以答应、拒绝，也可以让它换个做法。
- **你的手永远优先。** 动一下鼠标或敲一下键盘，它立刻松手。连按两次 `Esc`，一切停止。
- **模型用你自己的。** 可以接入 ChatGPT、Claude 或 Google 订阅、API 密钥，或本地模型。
- **屏幕和录音从不保存。**用本地模型时，任何内容都不会离开你的电脑。
- **做了什么，一目了然。** *记录*里有每个请求的步骤、时间花在哪里、是谁允许的。
- **说过的它会记住。** 说一次你用 Netflix 看剧、不能吃虾，之后的请求就会照着来。内容保存在这台电脑上，可以在*设置 › 通用 › 记忆*里查看和删除；处理请求时模型会一并读取。
- **纠正一次就够了。** 点一下就能把这次的纠正留到下次用，也可以自己写规则，例如“邮件里署名陈晨”。
- **别的智能体也能派活给它。** Claude Code、Codex 或任何 MCP 客户端都能请它操作屏幕，确认规则完全一样。从源码运行 `electron . --cli mcp` 即可开启。

<table>
<tr>
<td width="50%"><a href="site/public/app/zh/activity-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/zh/activity-dark.webp" /><img src="site/public/app/zh/activity-light.webp" alt="记录：步骤、用时、是谁允许的" /></picture></a></td>
<td width="50%"><a href="site/public/app/zh/models-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/zh/models-dark.webp" /><img src="site/public/app/zh/models-light.webp" alt="模型：订阅、API 密钥和本地服务都在一张列表里" /></picture></a></td>
</tr>
<tr>
<td align="center"><sub>记录：步骤、用时、是谁允许的</sub></td>
<td align="center"><sub>模型：订阅、API 密钥和本地服务都在一张列表里</sub></td>
</tr>
</table>

## 安装

在[**最新版本**](https://github.com/Conradmaker/freedive/releases/latest)里下载适合你系统的文件。

| 系统 | 文件 | 首次打开 |
| --- | --- | --- |
| **macOS 13+**，Apple 芯片 | `.dmg` | 目前还没有 Apple 签名。先打开一次，再到 *系统设置 › 隐私与安全性* 点击 *仍要打开*。 |
| **Windows 10 / 11**，Alpha | `.exe` | 在 SmartScreen 窗口中选择 *更多信息 › 仍要运行*。 |
| **Linux**（X11，64 位），Beta | `.AppImage` | 给文件加上可执行权限。在 Wayland 上只能演练。 |

首次运行只问三件事：屏幕访问权限、模型和快捷键。点击**试一试**，内置演示会立刻演练一次滚动：不需要密钥，不发送任何内容，也不碰任何东西。如果不能正常工作，可以在**诊断**里查看缺了什么。

在 *设置 › 高级 › 检查更新* 里可以找到新版本。更新内容见[更新日志](CHANGELOG.md)。

<sub>如果你的桌面不支持全局快捷键（Wayland 上的 GNOME、部分平铺式环境），可以自己绑定：`freedive --listen` 相当于快捷键，`freedive --stop` 结束会话。</sub>

<details>
<summary><b>从源码运行</b></summary>

需要 Node.js 24 或更高版本，以及 pnpm。

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

</details>

## 工作原理

1. **看。** 只取你当前屏幕的一张截图，以及上面各个按钮的名称。问到网页内容时，也会读取网页文字。
2. **定。** 模型一边写出后续步骤，Freedive 一边执行，计划还没写完就开始第一次点击。
3. **做。** 每走一步都会看屏幕是否按预期变化，再决定继续还是重试。

一直循环，直到事情做完，或者你喊停。详见[架构](docs/architecture.md)。

## 选择模型

Freedive 原样运行 ChatGPT、Claude 和 Google 的官方工具，从不复制登录信息。大模型负责干活，旁边的小型*决策模型*负责找到你说的那个按钮，所以第一次点击不用等计划写完。

<a href="site/public/app/zh/recommended-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/zh/recommended-dark.webp" /><img src="site/public/app/zh/recommended-light.webp" width="100%" alt="推荐搭配：合用的订阅，以及每个模型的用时" /></picture></a>

### 快速选择

| 你想要 | 选择 | 接入 | 用时¹ · 分数² |
| --- | --- | --- | ---: |
| 用上 Claude 订阅 | **Claude Sonnet 5.6** + `clef` | Claude、Ollama Cloud | 5.7&nbsp;秒 · 89.1 |
| 用上 ChatGPT 订阅 | **GPT-6.1 Terra** + `clef` | ChatGPT、Ollama Cloud | 6.5&nbsp;秒 · 74.2 |
| 一个订阅，速度最快 | **Gemma 4 31B** + `clef` | Ollama Cloud | 3.5&nbsp;秒 |
| 分数最高 | **Claude Opus 5.6** + `jev-1.16` | Claude、OpenCode Go | 5.8&nbsp;秒 · 89.9 |
| 内容不离开这台电脑 | **Qwen 3.5 4B** | Ollama 或 LM Studio | 尚未测过 |

### 推荐订阅

一个订阅就够，最多两个。应用的**推荐搭配**页面和模型按钮里会先列出适合你现有订阅的组合，点一下，主模型和快速点击一起切换。

**搭配决策模型**

| 订阅 | 主模型 | &nbsp;决&#8288;策&#8288;模&#8288;型&nbsp; | 适合 |
| --- | --- | --- | --- |
| **Claude** + **Ollama Cloud** | Claude Sonnet 5.6、Gemma 4 31B、Claude Opus 5.6 | `clef` | 首选：准确，起手也快 |
| **ChatGPT** + **Ollama Cloud** | GPT-6.1 Terra、Gemma 4 31B、GPT-6.2 Sol | `clef` | 已经在用 ChatGPT 的话 |
| **OpenCode Go** | Muse Ember 1.1、Kimi K3.2 Flash、Hy4 Flash | `jev-1.16` | 一个订阅包含两种模型 |
| **Ollama Cloud** | Gemma 4 31B、GLM-5.3 Flash、DeepSeek V4.1 Flash | `clef` | 一个密钥两者都有，实测最快 |
| **Claude** + **OpenCode Go** | Claude Sonnet 5.6、Muse Ember 1.1、Claude Opus 5.6 | `jev-1.16` | Claude 搭配答对最多的决策模型 |
| **Step Plan** + **Ollama Cloud** | Step 5、Gemma 4 31B | `clef` | 给正在用的 Step Plan 加上决策模型 |

**仅用 LLM**，次选：订阅里没有决策模型时

| 订阅 | 主模型 | 适合 |
| --- | --- | --- |
| **Claude** | Claude Sonnet 5.6、Claude Opus 5.6 | 由 Claude Haiku 代替决策模型找按钮 |
| **ChatGPT** | GPT-6.1 Terra、GPT-6.2 Sol | 主模型自己找按钮 |
| **Claude** + **ChatGPT** | Claude Sonnet 5.6、GPT-6.1 Terra | 一边用完额度，就换另一边 |
| **MiniMax** | DeepSeek V4.1 Flash、MiniMax M3.1 Flash | 一个密钥两个模型，慢一些但能做完 |

### 推荐模型组合

不论用哪种订阅或密钥，这些都是常用又容易用上的模型。测过的模型都完成了全部五个练习任务¹。OSWorld&nbsp;2.1² 是已公布的分数，不是我们测的。

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/models-zh-dark.svg" /><img src="docs/readme/models-zh-light.svg" width="100%" alt="14 个模型平均每项任务的用时和 OSWorld 2.1 分数。最快的是 Gemma 4 31B，3.5 秒；分数最高的是 Claude Opus 5.6，89.9。" /></picture>

<details>
<summary><b>每个模型从哪里用，搭配哪个决策模型</b></summary>

| 模型 | 决&#8288;策&#8288;模&#8288;型 | 用时¹ | OSWorld&nbsp;2.1² | 从哪里用 |
| --- | --- | ---: | ---: | --- |
| **Gemma 4 31B** | `clef` | 3.5&nbsp;秒 | – | Ollama Cloud、OpenRouter |
| **GLM-5.3 Flash** | `clef` | 4.7&nbsp;秒 | – | Ollama Cloud、Z.ai、OpenCode Go、OpenRouter |
| **DeepSeek V4.1 Flash** | `clef` | 5.4&nbsp;秒 | – | Ollama Cloud、MiniMax、DeepSeek、OpenCode Go |
| **Claude Sonnet 5.6** | `jev-1.16` | 5.7&nbsp;秒 | 89.1 | Claude、Anthropic API、OpenRouter |
| **Claude Opus 5.6** | `jev-1.16` | 5.8&nbsp;秒 | 89.9 | Claude、Anthropic API、OpenRouter |
| **Muse Ember 1.1** | `jev-1.16` | 5.9&nbsp;秒 | 75.7 | OpenCode Go、Meta API、Muse Code、OpenRouter |
| **GPT-6.1 Terra** | `jev-1.16` | 6.5&nbsp;秒 | 74.2 | ChatGPT、OpenAI API、OpenRouter |
| **Step 5** | `jev-1.16` | 6.5&nbsp;秒 | – | Step Plan、OpenCode Go、OpenRouter |
| **Claude Haiku 5.5** | `jev-1.16` | 8.0&nbsp;秒 | 72.4 | Claude、Anthropic API、OpenCode Go、OpenRouter |
| **Kimi K3.2 Flash** | `jev-1.16` | 10.0&nbsp;秒 | – | OpenCode Go、Kimi Code |
| **Hy4 Flash** | `jev-1.16` | 10.2&nbsp;秒 | 68.1 | OpenCode Go、OpenRouter |
| **GPT-6.2 Sol** | `jev-1.16` | 11.9&nbsp;秒 | – | ChatGPT、OpenAI API、OpenRouter |
| **Gemini 4 Argon** | `gemini-decision-2` | 13.8&nbsp;秒 | 74.7 | OpenCode Go、Gemini API、OpenRouter |
| **MiniMax M3.1 Flash** | `jev-1.16` | 15.5&nbsp;秒 | – | OpenCode Go、MiniMax、Ollama Cloud、OpenRouter |
| **Qwen 3.5 4B** | – | – | – | 这台电脑：Ollama、LM Studio |

</details>

- **没有决策模型也能用**：选择**仅用 LLM**，由主模型自己找按钮。
- **到达限额也不中断**：接入两个模型后，另一个会接手，屏幕内容也会发给那家公司。
- **只在这台电脑上**：`qwen3.5:4b` 这样的本地模型需要 16 GB 内存。我们还没有用它跑过这些任务。
- **第一次点击更快**：决策模型有把握时，第一次点击的等待时间用 `jev-1.16` 从 2.7 秒缩短到 1.2 秒，用 `clef` 从 3.0 秒缩短到 1.4 秒；整个请求快 0.4–0.75 秒。
- **决策模型看不到画面**：它只会收到你的话和屏幕上控件的名称，收不到画面。如果它和干活的模型不是同一家公司，那家公司也会收到这些内容。

详见[性能测试](docs/benchmarks.md)。

<sub>¹ 从价格中扣除增值税、整理九个文件、填写订单、在表格里找出增长最快的城市、抄录账单总额。在练习应用里用韩语提出请求，M2 Pro，普通速度，最低推理级别，不带决策模型，各运行一次（2026-12-24）。只是一台 Mac 上的小样本，你的结果会有所不同。<br>² 已公布的分数（%，含部分得分），测试范围略有不同。来源：[Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) (Terra), [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) (Argon), [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) (Haiku), [Meta](https://research.meta.ai/blog/muse-ember-1.1) (Muse Ember)、[llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) (Sonnet, Opus, Hy4)。</sub>

<details>
<summary><b>接入模型的所有方式</b></summary>

| 模型 | 接入方式 | 你需要 |
| --- | --- | --- |
| **Codex CLI** | 官方 `codex` CLI | 已登录的 ChatGPT 订阅 |
| **Claude Code CLI** | 官方 `claude` CLI | 已登录的 Claude 订阅 |
| **Antigravity CLI** | 官方 `agy` CLI | 已登录的 Google 账号 |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | 官方 CLI（ACP） | 各工具自己的登录（Google、GitHub Copilot、opencode 的服务商） |
| **Cursor** · **Kimi Code** · **Qwen Code** | 官方 CLI（ACP） | Cursor、Kimi 或 Qwen 登录 |
| **Grok Build** · **Kiro** · **Devin** · **Muse Code** | 官方 CLI（ACP） | SuperGrok、Kiro、Devin 或 Meta 登录 |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | 订阅专用 API | 订阅自带的密钥 |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **OpenRouter** · **DeepSeek** · **xAI** · **Meta** · **Z.ai** · **Mistral** · **Groq** · **Cerebras** · **NVIDIA** | API | 各服务自己的密钥 |
| **本地 / 兼容服务** | Ollama, LM Studio, llama.cpp, vLLM, Vercel AI Gateway, Together, Fireworks, Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun, Xiaomi MiMo, Gemini, Moonshot (Kimi), Alibaba (Qwen) | 本地服务会自动找到，不需要密钥；其他服务需要各自的密钥 |

详见[模型与订阅](docs/providers.md)。

</details>

## 安全

- 有风险的操作会等你确认。删除、退出、关闭窗口或标签页，每次都会问。
- 从不操作密码框。1Password、银行或你排除的应用在最前面时，它会暂停。
- 屏幕上的文字只当作数据，网页指挥不了它。
- 想先观察一下？开启 *设置 › 安全 › 仅演练*，指针只标出它会点哪里，不会真的按下。
- 在 macOS 上开启 *在后台工作*（实验性）后，你用别的应用时，它会在你指定的窗口里继续工作。这时移动鼠标不会让它暂停，但连按两次 `Esc` 仍然会停止。

安全设计和问题报告方式见[安全](SECURITY.md)。

## 为什么不直接用 Skydive？

先有这个想法的是 OpenAI 的 Skydive。Freedive 是它的开源替代，任何模型、任何桌面都能用。

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Skydive | Freedive |
| --- | --- | --- |
| 源代码 | 不公开 | 公开，MIT 许可证 |
| 平台 | macOS，Windows 计划中 | macOS、Linux 和 Windows |
| 模型 | 仅 OpenAI | ChatGPT、Claude 或 Google 订阅，任意 API，或本地模型 |
| 离线使用 | 不支持 | 支持，使用本地模型 |
| 语音识别 | 计入订阅用量 | 免费，在你的电脑上识别 |
| 用量 | 藏在订阅里 | 每次会话的时间、屏幕数和 token 数 |
| 手动接管 | 移动鼠标会暂停，部分操作可能继续 | 动鼠标或键盘立即暂停，输入到一半也停 |

## 开发

```bash
pnpm verify        # 类型检查、代码检查、单元测试、构建
pnpm e2e           # Playwright：界面和真实的 Electron 窗口
pnpm dev:studio    # 在浏览器里用模拟引擎查看界面
pnpm dev:site      # 官网页面（首次先运行 pnpm -C site install --ignore-workspace）
pnpm cli -- doctor # 检查这台电脑缺了什么
pnpm race Skydive  # 用同样的任务和其他应用比较用时（macOS）
```

[参与贡献](CONTRIBUTING.md) · [架构](docs/architecture.md) · [设计系统](docs/design-system.md) · [性能测试](docs/benchmarks.md) · [验证](docs/validation.md) · [版本发布](docs/releasing.md) · [安全](SECURITY.md)

<sub>文档大多为英文。</sub>

## 许可证

[MIT](LICENSE). 思路和代码来自 [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky), [Freefall](https://github.com/walidboulanouar/freefall); 思路参考 [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive), [NOCA](https://github.com/NVIDIA/NOCA); UI 组件来自 [affectUI](https://www.affectui.com). 完整致谢: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Freedive 是独立项目，与 OpenAI 没有关联。</sub>
