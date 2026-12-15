# 경쟁 제품·구독 CLI 연동 조사

조사일: 2026-12-15 · 대상: Opensky, Freefall, Paseo, 로컬 CLI 환경

## 1. Opensky (`saadkamal/opensky`)

**정체**: OpenAI Skydive의 실험적 오픈소스 대안(macOS/Windows/Linux). MIT. GPT-6.3 Astra in Codex로 제작.

**스택**: Electron + Node.js 24 + npm. Electron 렌더러가 입력·마이크·화면 캡처를 담당, preload 브리지로 제한된 IPC, 메인 프로세스가 세션·키·제공자·행동 실행을 담당. 투명 오버레이 창으로 라벨/박스/드로잉을 그림. macOS/Windows 입력은 Koffi로 네이티브 API 호출, Linux는 xdotool/grim/Hyprland.

**기능**
- 음성/텍스트 명령 바, 내장 로컬 명령(`open calculator`, `scroll down`, `click`, `type`, `press`, `label`, `screenshot`, `record N`)은 모델 없이 즉시 실행.
- 좌표계 통일: 좌상단 `[0,0]`, 우하단 `[1000,1000]` 정규화 → 디스플레이 스케일링 매핑.
- 바(Bar)가 클릭 대상 버튼을 가리지 않도록 겹칠 때 자동 숨김(약 35ms).
- 제공자: Codex CLI(ChatGPT 구독), Gemini Live(Google AI Studio), Gemini Live via OpenRouter, OpenAI Realtime API, Vercel AI Gateway, OpenRouter, Ollama, MonstarX Studio, MiniCPM Live(로컬).
- 로컬 Whisper STT(20ms 오디오 블록, 13개 무음 블록=260ms 종료 대기), Qwen3-VL 등 비전 모델 포인팅.
- 안전/제어: Dry-run 없이도 사용자가 마우스 이동/타이핑으로 탈취, 배치당 최대 8개 행동 검증, 세션 카운터로 늦게 도착한 응답 폐기, `Esc`로 중지.
- 성능 측정 공개: 오버레이 업데이트 7.7ms(중앙값), 로컬 Whisper "scroll down" 발화 종료 후 약 309~369ms(그중 260ms는 의도적 무음 대기), Gemini Live 발화 종료→첫 검증 행동 1.16~1.31s.

**강점**: 크로스플랫폼, 풍부한 제공자, 투명한 벤치마크/블로그, 로컬 명령 최적화, 검증된 Electron 운영.
**약점**: Electron 메모리/번들 크기, 연속 실시간 비디오-오디오 모델 루프는 Gemini Live(1fps 비디오 제한) 중심, 구독 CLI는 Codex 정도만 활용, 네이티브 감성/디자인 완성도는 제한적.

## 2. Freefall (`walidboulanouar/freefall`)

**정체**: "The #1 open-source alternative to OpenAI Skydive." macOS 14+ 전용, MIT. "Talk, it clicks."

**스택**: Swift 네이티브 macOS 앱(메뉴바 앱 + 온스크린 컴패니언, `⌃Space` push-to-talk) + Python 3.11 "brain" 서버(WebSocket `ws://127.0.0.1:8765`). 앱이 brain을 자동 기동. Python은 외부 벤더 SDK 없이 얇은 HTTP 클라이언트 어댑터.

**기능**
- 화면: ScreenCaptureKit, 변경된 프레임만 다운스케일·타임스탬프와 함께 전송, Retina/멀티디스플레이, 앱 제외 옵션.
- 음성: 라이브 마이크/WAV, 부분 전사로 발화 도중 요청 완성 감지.
- 플래너: 한 줄에 하나의 명령(`click`, `type`, `press`, `drag`, `scroll`...)을 스트리밍으로 쓰고, 각 줄이 완성되는 즉시 실행. 명령 문법 공개.
- 빠른 판단용 decision model: "이 발화가 나에게 향한 것인가/완료되었는가/위험한가/계획이 낡았는가" 같은 제한된 질문을 별도 모델/구조화 출력/휴리스틱에 위임.
- 제공자: `openai:`, `openai-realtime:`, `anthropic:`, `gemini:`, `gemini-live:`, `gemini-computer-use:`, `openrouter:`, `ollama:`, `lmstudio:`, `vllm:`, `openai-compatible:` + 결정 모델(`openai`, `structured`, `jev`, `local`).
- 세 가지 모드: **Dry-run**(계획과 표시만, 입력 주입 없음), **Background**(Accessibility로 대상 앱 안에서만 조작, 포인터 안 움직임), **Drive**(실제 마우스/키보드, 사용자 입력 시 중단).
- 안전: CLI 기본 dry-run, `--live` 명시 필요, `Esc` 두 번(1초 내) 중지+눌린 키 해제, 위험 행동 확인 카운트다운(30초), 전송/삭제/구매 확인, MCP HTTP는 127.0.0.1 + bearer token.
- 컴패니언 7상태(Idle/Listening/Thinking/Working/Paused/Error/Done)와 화면 위 확인 pill.
- MCP 서버(stdio/HTTP): observe, run_task, task_status, act, decide, point, stop, set_mode.
- 벤치마크: 6개 시계(observation/transport/inference/dispatch/app response/feedback) JSONL, `freefall replay`, `freefall bench`.
- Live mode(preview): Gemini Live/OpenAI Realtime, 도구 `act`/`find`/`check`/`say`/`task`, 대상 앱 격리·비밀번호 필드 보호.

**강점**: macOS 네이티브 감성, Dry-run/Background/Drive 안전 모델, 명령 스트리밍 실행, MCP, 계측/벤치마크, 상세 문서.
**약점**: Python brain 별도 런타임/패키징, UI/디자인 완성도는 기능 중심, 실시간 음성-비디오 모델의 라이브 품질은 아직 preview/측정 부족, 구독 CLI 브리지 없음.

## 3. Paseo (`getpaseo/paseo`) — 구독 CLI 연동 레퍼런스

**정체**: Claude Code, Codex, Copilot, OpenCode, Pi, Antigravity, Muse Code 등 코딩 에이전트 CLI를 하나의 인터페이스로 오케스트레이션하는 오픈소스(Apache-2.0) 앱/데몬. 데스크톱(Electron), 모바일(Expo), 웹, CLI, 서버 데몬, SDK로 구성.

**핵심 원칙 (ToS 안전)**: 사용자가 **직접 설치하고 로그인한 공식 CLI 바이너리를 그대로 서브프로세스로 실행**한다. Paseo는 제공자 엔드포인트를 직접 호출하거나 토큰을 추출하지 않는다. 구독·설정·스킬·MCP는 CLI에 그대로 남는다. Paseo 사용 자체는 추가 과금이 없고 각 CLI의 구독 한도/약관을 따른다.

**제공자별 연동 방식 (공식 문서)**
- **Codex**: 공식 `codex` CLI + `app-server` 인터페이스, 로컬 설치와 기존 OpenAI(ChatGPT) 로그인 사용. `codex login`으로 ChatGPT 구독 로그인, 또는 API 키 로그인.
- **Claude Code**: 공식 `claude` CLI + Claude Agent SDK, 로컬 설치와 기존 Claude 계정 사용. 구독 플랜 한도에서 차감.
- **Antigravity**: 공식 `agy` CLI(1.5.1+)의 **ACP(Agent Client Protocol) stdio 서버** (`agy acp`)에 연결. 로컬 CLI의 기존 로그인을 사용하며 Google 엔드포인트를 직접 호출하지 않는다. Antigravity 약관/FAQ가 "수정되지 않은 하네스를 지원 인터페이스로 실행하는 것"을 허용한다고 명시. 사용량은 `agy -p "/usage" --output-format json`(모델 턴 없이 quota 조회)으로 확인. 이미지 첨부/세션 import/도구 승인 모드 지원.
- **일반 ACP 에이전트**: Gemini CLI, Cursor 등 30+개를 `agentclientprotocol.com` ACP 어댑터로 연결.
- 설정은 `~/.paseo/config.json`, 바이너리 override, 환경변수 alias 지원.

**시사점**: Freedive의 구독 CLI 브리지는 이 패턴을 그대로 따른다. 즉 (1) CLI 설치/로그인은 사용자 몫, (2) Freedive는 공식 CLI를 수정 없이 headless 모드로 실행하고 결과만 파싱, (3) CLI 인증 실패 시 절대 API 키 과금으로 자동 폴백하지 않음, (4) 토큰/쿠키/자격증명 파일을 읽거나 복제하지 않음, (5) 가능한 한 CLI가 제공하는 안전한 인터페이스(JSON schema/구조화 출력, read-only/plan 모드, 도구 비활성화)를 사용.

## 4. 이 머신의 CLI 환경 (읽기 전용 확인)

| CLI | 버전 | 상태 | 비고 |
| --- | --- | --- | --- |
| `claude` | 2.1.332 | claude.ai Pro 로그인 확인 (`claude auth status`) | `-p` / `--output-format stream-json` / `--input-format stream-json` / `--json-schema` / `--bare` / `--tools` 계열 플래그 존재 |
| `codex` | 0.172.0 | ChatGPT 로그인 확인 (`codex login status`) | `codex exec`에 `-i/--image`, `--json`, `--sandbox`, `--output-schema` 계열, `app-server` 서브커맨드 존재 |
| `agy` | 1.5.30 | 설치됨 (`~/.local/bin/agy`) | `-p`, `--output-format json/stream-json`, `--input-format stream-json`, `--json-schema`, `--mode plan`, `acp` 서브커맨드 |
| `gh` | 설치·Conradmaker 로그인 | repo/workflow 스코프 보유 | 저장소 생성/푸시 가능 |

주의: 로그인 상태 확인 외에 실제 모델 호출은 사용자 동의 없이 수행하지 않는다. 자격증명 값은 읽거나 기록하지 않는다.

## 5. 경쟁 비교표

| 항목 | OpenAI Skydive | Opensky | Freefall | Freedive (제안) |
| --- | --- | --- | --- | --- |
| 라이선스 | 독점 | MIT | MIT | MIT |
| 플랫폼 | macOS | macOS/Win/Linux | macOS 14+ | macOS (Swift 네이티브) |
| UI 스택 | ChatGPT 앱 | Electron + JS | Swift AppKit/SwiftUI | Swift 호스트 + React/TS/Tailwind (WKWebView) |
| 엔진 | 비공개 GPT-6.1 Terra 하네스 | Node/Electron + Koffi | Swift 앱 + Python brain | Swift 코어 (ScreenCaptureKit/AVFoundation/CGEvent/Speech) |
| 입력 | 음성+텍스트, 중간 개입 | 음성+텍스트 | 음성(PtT)+텍스트 | 음성+텍스트, 중간 개입/끼어들기 |
| 화면 | 연속 라이브 비디오 | 제공자별(1fps Live 등) | 변경 감지 프레임 스트림 | 연속 캡처 + 변경 감지 + 적응 FPS |
| 모델 | GPT-6.1 Terra 고정 | BYOK/Codex/로컬 다수 | BYOK 다수 + 로컬 | BYOK(Realtime 포함) + 구독 CLI 3종 + 로컬 |
| 구독 CLI | (내장) | Codex CLI | 없음 | Codex + Claude Code + Antigravity (ACP/headless) |
| 안전 모드 | 확인 정지, 사용자 우선, Esc×2 | 사용자 우선, Esc | Dry-run/Background/Drive, 확인 pill, Esc×2 | Dry-run/Drive, 승인 게이트, 사용자 우선, Esc×2, 키보드/마우스 락 |
| 오버레이 | 텍스트/주석/그림 | 라벨/박스 | 컴패니언+확인 pill | Voice Orb + 주석/레이저 + 활동 HUD |
| 계측 | 내부 | 공개 벤치마크 | 6-clock JSONL/bench | 6-clock JSONL + `freedive bench`/self-test |
| 디자인 | 매우 높음 | 기능 중심 | 높음(기능 중심) | affectUI 기반 고완성도, 라이트/다크, 모션/접근성 |
| 가격 | $100~$500/월 | 무료 + 모델 비용 | 무료 + 모델 비용 | 무료 오픈소스 + 사용자 키/구독 |

## 6. 시장 공백과 Freedive의 차별화

1. **네이티브 성능 + 유지보수 가능한 UI 스택의 결합**: Opensky는 Electron, Freefall은 Python brain. Freedive는 감지/제어/오디오를 Swift로, UI를 React/TS/Tailwind/affectUI로 분리해 속도와 디자인·생산성을 동시에 노린다.
2. **구독 CLI 3종 통합**: Codex·Claude Code·Antigravity를 공식 CLI 그대로 연결한 컴퓨터 사용 에이전트는 아직 없다. 구독 사용자는 추가 API 비용 없이, BYOK 사용자는 최저 지연 실시간 모델을 쓸 수 있다.
3. **디자인 완성도**: affectUI의 토큰·모션·접근성 원칙을 데스크톱 에이전트 경험(Voice Orb, Composer, Tool Call Card, 승인 카드, 자율성 다이얼, 세션 타임라인)에 적용한다.
4. **신뢰·검증**: 오프라인 픽스처 데모로 키 없이 전체 흐름을 검증하고, 지연/안전/테스트 근거를 저장소에 공개한다.
