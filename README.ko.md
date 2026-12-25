<div align="center">

<a href="README.md">English</a> · <b>한국어</b> · <a href="README.ja.md">日本語</a> · <a href="README.zh.md">中文</a> · <a href="README.hi.md">हिन्दी</a>

<p><img src="resources/icon.png" width="88" alt="" /></p>

# Freedive

### 말만 하세요. 컴퓨터가 합니다.

늘 쓰던 앱에서 Freedive가 대신 클릭하고, 입력하고, 스크롤합니다.<br />위험한 일은 먼저 묻고, 이미 내고 있는 AI 구독으로 움직입니다.

[![Release](https://img.shields.io/github/v/release/Conradmaker/freedive?label=release&color=0a84ff)](https://github.com/Conradmaker/freedive/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/Conradmaker/freedive/ci.yml?branch=main&label=CI)](https://github.com/Conradmaker/freedive/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](LICENSE)

**[다운로드](https://github.com/Conradmaker/freedive/releases/latest)** macOS · Windows · Linux

<p><img src="docs/readme/ko.webp" width="860" alt="Freedive가 메일을 읽고 회의를 캘린더에 넣은 뒤, 답장을 쓰고 보내기 전에 묻는 모습" /></p>

</div>

OpenAI Skydive의 오픈소스 대안으로, 어떤 모델과 어떤 데스크톱에서든 쓸 수 있습니다. 어디서든 <kbd>⌃</kbd> <kbd>Space</kbd>를 누르고 말하거나 입력하세요. 화면 위쪽의 작은 패널 하나가 전부입니다.

## 이렇게 말해 보세요

| 말하면 | 이렇게 합니다 |
| --- | --- |
| “지우 메일에 있는 회의 캘린더에 넣어줘” | 메일을 읽고 캘린더를 열어 일정을 넣습니다. |
| “간다고 답장해줘” | 답장을 쓰고, 보내기 전에 묻습니다. |
| “다른 계정으로 해줘” | 일하는 중에도 방향을 바꿔 이어서 합니다. |
| “저장 버튼 어디 있어?” | 동그라미만 치고 누르지 않습니다. |
| “닫은 탭 다시 열어줘” | 모델을 거치지 않고 바로 실행합니다. [즉시 명령 전체 보기](docs/commands.md) |
| “받아쓰기 시작” | 그다음부터는 말한 그대로 입력합니다. |

## 무엇이 좋은가요

- **먼저 묻습니다.** 글을 고치거나 앱을 여는 일은 바로 합니다. 보내기, 삭제, 결제는 허락을 받고 하며, 네·아니요 대신 다르게 하라고 해도 됩니다.
- **언제나 사람 손이 먼저입니다.** 마우스를 움직이거나 키를 누르면 바로 손을 뗍니다. `Esc`를 두 번 누르면 전부 멈춥니다.
- **모델은 쓰던 것으로.** ChatGPT·Claude·Google 구독, API 키, 로컬 모델을 연결합니다.
- **화면과 음성은 저장하지 않습니다.** 로컬 모델을 쓰면 아무것도 컴퓨터 밖으로 나가지 않습니다.
- **한 일을 보여 줍니다.** *기록* 화면에 요청마다 단계와 걸린 시간, 누가 허용했는지 남습니다.
- **말해 준 것을 기억합니다.** 넷플릭스를 본다거나 새우를 못 먹는다고 한 번만 말하면 다음 요청부터 반영합니다. 기억은 이 컴퓨터에 저장되고 *설정 › 일반 › 기억*에서 보고 지울 수 있으며, 요청할 때 모델이 함께 읽습니다.
- **한 번만 고쳐 주세요.** 고쳐 준 내용은 클릭 한 번으로 다음에도 씁니다. “메일 서명은 하늘 드림” 같은 규칙을 직접 적어도 됩니다.
- **다른 에이전트도 일을 맡깁니다.** Claude Code나 Codex 같은 MCP 클라이언트가 화면 작업을 부탁할 수 있고, 확인을 받는 규칙은 똑같습니다. 소스에서 `electron . --cli mcp`로 켭니다.

<table>
<tr>
<td width="50%"><a href="site/public/app/ko/activity-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ko/activity-dark.webp" /><img src="site/public/app/ko/activity-light.webp" alt="기록: 단계, 걸린 시간, 누가 허용했는지" /></picture></a></td>
<td width="50%"><a href="site/public/app/ko/models-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ko/models-dark.webp" /><img src="site/public/app/ko/models-light.webp" alt="모델: 구독, API 키, 로컬 서버를 한 목록에서" /></picture></a></td>
</tr>
<tr>
<td align="center"><sub>기록: 단계, 걸린 시간, 누가 허용했는지</sub></td>
<td align="center"><sub>모델: 구독, API 키, 로컬 서버를 한 목록에서</sub></td>
</tr>
</table>

## 설치

[**최신 릴리스**](https://github.com/Conradmaker/freedive/releases/latest)에서 내 컴퓨터에 맞는 파일을 받으세요.

| 시스템 | 파일 | 처음 열 때 |
| --- | --- | --- |
| **macOS 13 이상**, Apple 실리콘 | `.dmg` | 아직 Apple 서명이 없습니다. 한 번 연 다음 *시스템 설정 › 개인정보 보호 및 보안 › 그래도 열기*를 누르세요. |
| **Windows 10 / 11**, 알파 | `.exe` | SmartScreen 창에서 *추가 정보 › 실행*을 누르세요. |
| **Linux** (X11, 64비트), 베타 | `.AppImage` | 파일에 실행 권한을 주세요. Wayland에서는 리허설만 됩니다. |

처음 켜면 화면 접근 권한, 모델, 단축키 세 가지만 묻습니다. **열어 보기**를 누르면 들어 있는 데모가 바로 스크롤을 리허설해 보여 줍니다. 키도 필요 없고, 아무것도 보내거나 건드리지 않습니다. 잘 안 될 때는 **진단** 화면에서 무엇이 빠졌는지 볼 수 있습니다.

새 버전은 *설정 › 고급 › 업데이트 확인*에서 찾습니다. 바뀐 점은 [변경 기록](CHANGELOG.md)에 있습니다.

<sub>전역 단축키를 쓸 수 없는 데스크톱(Wayland의 GNOME, 일부 타일링 환경)이라면 직접 연결하세요. `freedive --listen`이 단축키 역할을 하고, `freedive --stop`이 세션을 끝냅니다.</sub>

<details>
<summary><b>소스에서 실행하기</b></summary>

Node.js 24 이상과 pnpm이 필요합니다.

```bash
git clone https://github.com/Conradmaker/freedive.git
cd freedive
pnpm install
pnpm dev
```

</details>

## 작동 방식

1. **보고,** 지금 쓰는 화면의 스크린샷 한 장과 그 안의 버튼 이름을 읽습니다. 웹페이지에 대해 물으면 그 글도 읽습니다.
2. **정하고,** 모델이 다음 단계를 흘려보내는 대로 받아서, 계획이 다 서기 전에 첫 클릭을 합니다.
3. **움직입니다.** 한 단계마다 화면이 바뀌어야 할 대로 바뀌었는지 보고, 이어 가거나 다시 해 봅니다.

일이 끝나거나 멈추라고 할 때까지 반복합니다. 자세한 내용은 [구조](docs/architecture.md)에 있습니다.

## 모델 고르기

ChatGPT, Claude, Google의 공식 도구를 그대로 실행하고 로그인 정보는 복사하지 않습니다. 큰 모델이 일을 하고, 옆에 붙은 작은 *결정 모델*이 말한 버튼을 찾습니다. 그래서 계획이 다 서기 전에 첫 클릭이 나옵니다.

<a href="site/public/app/ko/recommended-light.webp"><picture><source media="(prefers-color-scheme: dark)" srcset="site/public/app/ko/recommended-dark.webp" /><img src="site/public/app/ko/recommended-light.webp" width="100%" alt="추천 조합: 함께 쓰기 좋은 구독과 모델별 시간" /></picture></a>

### 빠른 선택

| 이럴 때 | 고를 것 | 연결할 것 | 시간¹ · 점수² |
| --- | --- | --- | ---: |
| Claude 구독이 있다면 | **Claude Sonnet 5.6** + `clef` | Claude, Ollama Cloud | 5.7&#8288;초 · 89.1 |
| ChatGPT 구독이 있다면 | **GPT-6.1 Terra** + `clef` | ChatGPT, Ollama Cloud | 6.5&#8288;초 · 74.2 |
| 구독 하나로 가장 빠르게 | **Gemma 4 31B** + `clef` | Ollama Cloud | 3.5&#8288;초 |
| 점수가 가장 높은 것 | **Claude Opus 5.6** + `jev-1.16` | Claude, OpenCode Go | 5.8&#8288;초 · 89.9 |
| 내 컴퓨터 안에서만 | **Qwen 3.5 4B** | Ollama 또는 LM Studio | 아직 재지 않음 |

### 추천 구독

구독은 하나로 충분하고, 많아야 둘이면 됩니다. 앱의 **추천 조합** 화면과 모델 버튼에서 이미 가진 구독에 맞는 것부터 보여 줍니다. 한 번 누르면 주 모델과 빠른 클릭이 함께 바뀝니다.

**결정 모델과 함께**

| 구독 | 주 모델 | &nbsp;결&#8288;정&nbsp;모&#8288;델&nbsp; | 이럴 때 |
| --- | --- | --- | --- |
| **Claude** + **Ollama Cloud** | Claude Sonnet 5.6, Gemma 4 31B, Claude Opus 5.6 | `clef` | 가장 먼저 추천, 정확하고 시작도 빠름 |
| **ChatGPT** + **Ollama Cloud** | GPT-6.1 Terra, Gemma 4 31B, GPT-6.2 Sol | `clef` | ChatGPT를 이미 쓰고 있다면 |
| **OpenCode Go** | Muse Ember 1.1, Kimi K3.2 Flash, Hy4 Flash | `jev-1.16` | 구독 하나에 두 모델이 다 있음 |
| **Ollama Cloud** | Gemma 4 31B, GLM-5.3 Flash, DeepSeek V4.1 Flash | `clef` | 키 하나로 둘 다, 직접 잰 것 중 가장 빠름 |
| **Claude** + **OpenCode Go** | Claude Sonnet 5.6, Muse Ember 1.1, Claude Opus 5.6 | `jev-1.16` | 가장 자주 맞힌 결정 모델을 Claude와 함께 |
| **Step Plan** + **Ollama Cloud** | Step 5, Gemma 4 31B | `clef` | 쓰고 있는 Step Plan에 결정 모델을 더함 |

**LLM만**, 차선책: 구독에 결정 모델이 없을 때

| 구독 | 주 모델 | 이럴 때 |
| --- | --- | --- |
| **Claude** | Claude Sonnet 5.6, Claude Opus 5.6 | 결정 모델 대신 Claude Haiku가 버튼을 찾음 |
| **ChatGPT** | GPT-6.1 Terra, GPT-6.2 Sol | 주 모델이 버튼까지 찾음 |
| **Claude** + **ChatGPT** | Claude Sonnet 5.6, GPT-6.1 Terra | 한쪽 한도가 차면 다른 쪽으로 |
| **MiniMax** | DeepSeek V4.1 Flash, MiniMax M3.1 Flash | 키 하나에 모델 두 가지, 느려도 끝까지 해냄 |

### 추천 모델 조합

구독이나 키 종류와 상관없이, 많이 쓰이고 구하기 쉬운 모델입니다. 직접 재 본 모델은 모두 연습 과제 다섯 개¹를 끝까지 해냈습니다. OSWorld&nbsp;2.1²은 직접 잰 값이 아니라 발표된 점수입니다.

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/readme/models-ko-dark.svg" /><img src="docs/readme/models-ko-light.svg" width="100%" alt="모델 14개의 과제당 평균 시간과 OSWorld 2.1 점수. 가장 빠른 모델은 Gemma 4 31B로 3.5초, 점수가 가장 높은 모델은 Claude Opus 5.6으로 89.9." /></picture>

<details>
<summary><b>모델별로 쓸 수 있는 곳과 어울리는 결정 모델</b></summary>

| 모델 | 결&#8288;정&nbsp;모&#8288;델 | 시간¹ | OSWorld&nbsp;2.1² | 쓸 수 있는 곳 |
| --- | --- | ---: | ---: | --- |
| **Gemma 4 31B** | `clef` | 3.5&#8288;초 | – | Ollama Cloud, OpenRouter |
| **GLM-5.3 Flash** | `clef` | 4.7&#8288;초 | – | Ollama Cloud, Z.ai, OpenCode Go, OpenRouter |
| **DeepSeek V4.1 Flash** | `clef` | 5.4&#8288;초 | – | Ollama Cloud, MiniMax, DeepSeek, OpenCode Go |
| **Claude Sonnet 5.6** | `jev-1.16` | 5.7&#8288;초 | 89.1 | Claude, Anthropic API, OpenRouter |
| **Claude Opus 5.6** | `jev-1.16` | 5.8&#8288;초 | 89.9 | Claude, Anthropic API, OpenRouter |
| **Muse Ember 1.1** | `jev-1.16` | 5.9&#8288;초 | 75.7 | OpenCode Go, Meta API, Muse Code, OpenRouter |
| **GPT-6.1 Terra** | `jev-1.16` | 6.5&#8288;초 | 74.2 | ChatGPT, OpenAI API, OpenRouter |
| **Step 5** | `jev-1.16` | 6.5&#8288;초 | – | Step Plan, OpenCode Go, OpenRouter |
| **Claude Haiku 5.5** | `jev-1.16` | 8.0&#8288;초 | 72.4 | Claude, Anthropic API, OpenCode Go, OpenRouter |
| **Kimi K3.2 Flash** | `jev-1.16` | 10.0&#8288;초 | – | OpenCode Go, Kimi Code |
| **Hy4 Flash** | `jev-1.16` | 10.2&#8288;초 | 68.1 | OpenCode Go, OpenRouter |
| **GPT-6.2 Sol** | `jev-1.16` | 11.9&#8288;초 | – | ChatGPT, OpenAI API, OpenRouter |
| **Gemini 4 Argon** | `gemini-decision-2` | 13.8&#8288;초 | 74.7 | OpenCode Go, Gemini API, OpenRouter |
| **MiniMax M3.1 Flash** | `jev-1.16` | 15.5&#8288;초 | – | OpenCode Go, MiniMax, Ollama Cloud, OpenRouter |
| **Qwen 3.5 4B** | – | – | – | 내 컴퓨터: Ollama, LM Studio |

</details>

- **결정 모델 없이도 됩니다**: **LLM만**을 고르면 주 모델이 버튼까지 찾습니다.
- **한도에 걸려도 계속**: 모델을 두 개 연결해 두면 다른 모델이 이어받습니다. 화면도 그 회사로 갑니다.
- **내 컴퓨터 안에서만**: `qwen3.5:4b` 같은 로컬 모델에는 메모리 16GB가 필요합니다. 이 과제로는 아직 재 보지 않았습니다.
- **첫 클릭이 빨라집니다**: 결정 모델이 확신한 자리에서는 첫 클릭이 `jev-1.16`은 2.7초에서 1.2초로, `clef`는 3.0초에서 1.4초로 빨라졌습니다. 요청 하나가 끝나는 시간은 0.4–0.75초 줄었습니다.
- **결정 모델은 화면을 보지 않습니다**: 요청한 말과 화면의 버튼 이름만 가고 화면 그림은 가지 않습니다. 일하는 모델과 다른 회사 것이면 그 회사에도 이 내용이 갑니다.

자세한 측정값은 [벤치마크](docs/benchmarks.md)에 있습니다.

<sub>¹ 가격에서 부가세 빼기, 파일 아홉 개 정리, 주문서 채우기, 표에서 가장 빨리 큰 도시 찾기, 청구서 합계 옮겨 적기. 연습용 앱에서 한국어로 요청했고, M2 Pro, 보통 속도, 가장 낮은 추론 단계로, 결정 모델 없이 한 번씩 쟀습니다(2026-12-24). Mac 한 대로 잰 작은 표본이라 환경에 따라 다릅니다.<br>² 발표된 점수(%), 부분 점수 기준이며 시험 범위는 조금씩 다릅니다. 출처: [Google](https://deepmind.google/models/model-cards/gemini-4-hydrogen/) (Terra), [Google](https://deepmind.google/models/model-cards/gemini-4-carbon/) (Argon), [Anthropic](https://www.anthropic.com/news/claude-haiku-5-5) (Haiku), [Meta](https://research.meta.ai/blog/muse-ember-1.1) (Muse Ember), [llm-stats.com](https://llm-stats.com/benchmarks/osworld-2.1-partial) (Sonnet, Opus, Hy4).</sub>

<details>
<summary><b>모델을 연결하는 모든 방법</b></summary>

| 모델 | 연결 방식 | 필요한 것 |
| --- | --- | --- |
| **Codex CLI** | 공식 `codex` CLI | 로그인한 ChatGPT 구독 |
| **Claude Code CLI** | 공식 `claude` CLI | 로그인한 Claude 구독 |
| **Antigravity CLI** | 공식 `agy` CLI | 로그인한 Google 계정 |
| **Gemini CLI** · **Copilot CLI** · **OpenCode** | 공식 CLI (ACP) | 각 도구의 로그인(Google, GitHub Copilot, opencode에 연결한 서비스) |
| **Cursor** · **Kimi Code** · **Qwen Code** | 공식 CLI (ACP) | Cursor, Kimi, Qwen 로그인 |
| **Grok Build** · **Kiro** · **Devin** · **Muse Code** | 공식 CLI (ACP) | SuperGrok, Kiro, Devin, Meta 로그인 |
| **Step Plan** · **Alibaba Token / Coding Plan** · **MiniMax M Plan** · **Ollama Cloud** · **Kimi Code** | 구독 전용 API | 구독에 딸린 전용 키 |
| **OpenAI** · **Realtime** | API | `OPENAI_API_KEY` |
| **Anthropic** | API | `ANTHROPIC_API_KEY` |
| **Gemini** · **Gemini Live** | API | `GEMINI_API_KEY` |
| **OpenRouter** · **DeepSeek** · **xAI** · **Meta** · **Z.ai** · **Mistral** · **Groq** · **Cerebras** · **NVIDIA** | API | 서비스의 키 |
| **로컬 · 호환 서버** | Ollama, LM Studio, llama.cpp, vLLM, Vercel AI Gateway, Together, Fireworks, Hugging Face, DeepInfra, SiliconFlow, Novita, SambaNova, StepFun, Xiaomi MiMo, Gemini, Moonshot (Kimi), Alibaba (Qwen) | 로컬 서버는 자동으로 찾으므로 필요 없음. 그 밖에는 서비스의 키 |

자세한 내용: [모델과 구독](docs/providers.md).

</details>

## 안전

- 위험한 일은 확인을 기다립니다. 삭제, 종료, 창이나 탭 닫기는 매번 묻습니다.
- 비밀번호 칸은 절대 만지지 않습니다. 1Password나 은행처럼 제외한 앱이 앞에 있으면 멈춥니다.
- 화면에 적힌 글은 자료로만 읽습니다. 웹페이지가 지시를 내릴 수 없습니다.
- 먼저 지켜보고 싶다면 *설정 › 안전 › 리허설만*을 켜세요. 포인터로 누를 곳만 보여 주고 실제로는 누르지 않습니다.
- macOS에서 *뒤에서 작업하기*(실험적)를 켜면 다른 앱을 쓰는 동안에도 부탁한 창에서 계속 일합니다. 이때는 마우스를 움직여도 멈추지 않지만, `Esc` 두 번은 그대로 통합니다.

안전 설계와 문제 신고 방법은 [보안](SECURITY.md)에 있습니다.

## Skydive를 쓰면 되지 않나요?

먼저 나온 것은 OpenAI의 Skydive입니다. Freedive는 어떤 모델, 어떤 데스크톱에서든 쓰도록 만든 오픈소스입니다.

| &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; | Skydive | Freedive |
| --- | --- | --- |
| 소스 | 비공개 | 공개, MIT 라이선스 |
| 플랫폼 | macOS, Windows는 예정 | macOS, Linux, Windows |
| 모델 | OpenAI만 | ChatGPT, Claude, Google 구독과 모든 API, 로컬 모델 |
| 오프라인 | 안 됨 | 로컬 모델로 가능 |
| 음성 인식 | 구독 사용량에서 차감 | 무료, 내 컴퓨터에서 인식 |
| 사용량 | 구독 안에 가려짐 | 세션마다 시간, 보낸 화면, 토큰 표시 |
| 직접 조작 | 마우스를 움직이면 멈추지만 일부 동작은 이어질 수 있음 | 마우스든 키보드든 쓰는 즉시, 입력 중에도 멈춤 |

## 개발

```bash
pnpm verify        # 타입 검사, 린트, 단위 테스트, 빌드
pnpm e2e           # Playwright: UI와 실제 Electron 창
pnpm dev:studio    # 모의 엔진으로 브라우저에서 UI 보기
pnpm dev:site      # 랜딩페이지 (처음 한 번: pnpm -C site install --ignore-workspace)
pnpm cli -- doctor # 이 컴퓨터에 무엇이 빠졌는지 확인
pnpm race Skydive  # 같은 과제로 다른 앱과 시간 비교 (macOS)
```

[기여하기](CONTRIBUTING.md) · [구조](docs/architecture.md) · [디자인 시스템](docs/design-system.md) · [벤치마크](docs/benchmarks.md) · [검증](docs/validation.md) · [릴리스](docs/releasing.md) · [보안](SECURITY.md)

<sub>문서는 대부분 영어로 되어 있습니다.</sub>

## 라이선스

[MIT](LICENSE). 아이디어와 코드를 가져온 곳: [Paseo](https://github.com/getpaseo/paseo), [Opensky](https://github.com/saadkamal/opensky), [Freefall](https://github.com/walidboulanouar/freefall); 아이디어를 얻은 곳: [Localdive](https://github.com/EschatiaLabs/localdive), [Opendive](https://github.com/BOT-HARI-01/opendive), [NOCA](https://github.com/NVIDIA/NOCA); UI 컴포넌트: [affectUI](https://www.affectui.com). 전체 출처: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

<sub>Freedive는 독립 프로젝트이며 OpenAI와 관계가 없습니다.</sub>
