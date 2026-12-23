# TASK-48 · 대안 재분석과 가장 넓은 프로바이더 연결 + 구독 CLI 속도

**상태:** 완료 · 2026-12-20 · 커밋 `0007297` `7a0bb02` `25b9f8d` `fa3ec84` `578d72f` `c8513d6` · 2차 `5ab6515` `c4d6026` `3abfdd8` · 3차 Claude 상주, Antigravity 빠른 기본 모델

## 요구

- 사용자(12-20): Freefall·Opensky 등 대안을 다시 분석해 모델·판단·음성 구조와 실행 방식을 비교하고, 오픈소스 중 가장 넓은 범위로 여러 프로바이더(Codex·Claude·Antigravity 등 구독, API 키)를 쓸 수 있게. Skydive처럼 빠르고 말한 대로 정확한 조작이 매우 중요.

## 분석 (하위 에이전트 3개 + 이 Mac 실측)

- Freefall·open-skydive·Opensky: Codex를 `codex app-server`로 상주시켜 씀. 판단 모델(OpenAI·Gemini Decisions·Nemotron 등)을 두뇌와 따로 고름. 음성 인식은 `/audio/transcriptions` 서버와 ONNX Parakeet, 음성 응답은 `gpt-4o-mini-tts` PCM 스트림.
- divemakeup·DeskDive: ACP 표로 OpenCode·Antigravity·Kimi·Cursor·Copilot·Gemini CLI·Qwen Code 등을 붙임. osmodive는 Claude 프로세스 상주.
- Freedive 차이: 구독은 Codex·Claude·Antigravity 셋뿐, Codex는 단계마다 `codex exec`(7.2–17.9초), 음성 인식·합성 서버 없음, 판단 모델은 Gemini 두뇌 전용.

## 결정과 구현

- **Codex 상주(app-server)**: 스레드를 6턴 재사용, 다음 스레드는 미리 열어 한 번 데움. 사용자 훅(턴당 3.7초)과 MCP(2초)를 끄고 읽기 전용·승인 거절. 첫 말이 시작되면 `warm()`. 실패 시 예전 `codex exec`로.
- **ACP 구독 6종**: Gemini CLI·Copilot CLI·OpenCode(실측), Cursor·Kimi Code·Qwen Code(공식 문서대로, 미설치라 미실행). 모델은 실행 인자로(OpenCode에는 `session/set_model` 없음). initialize에서 `promptCapabilities.image`를 밝힌 에이전트에만 스크린샷을 보냄.
- **API 키 서비스 13곳**: OpenAI 호환 칩(OpenRouter·Vercel·Groq·DeepSeek·xAI·Mistral·Together·Fireworks·Cerebras·Ollama·LM Studio·llama.cpp·vLLM), 서비스별 환경 변수 키(GROQ_API_KEY 등). 호스트로 알아봄.
- **음성**: 인식 서버(OpenAI·Groq·내 whisper 서버), 합성 서버(Kokoro·speaches·LocalAI PCM 스트림, 4초 안에 소리 없으면 Mac 목소리).
- **빠른 클릭 판단 분리**: 설정 `decider` auto/gemini/off. gemini면 Codex·Claude 등 어떤 두뇌에서도 Gemini Decisions가 이름 클릭을 0.3초에 정함(보내는 것은 말과 컨트롤 이름뿐).

## 2차 (남은 빈틈 메우기)

- **Copilot**: `~/.copilot/settings.json`의 모델(gpt-5.4, 플랜에 없음)·effort xhigh를 그대로 써서 매 단계 실패. 모델을 안 골랐으면 `--model auto --reasoning-effort none`(auto는 다른 effort 거부), 골랐으면 `--reasoning-effort low`. 실측 "검색 눌러" → Search 클릭, 10.2초→4.7초. 실패가 답 글로 오면 그 이유를 보임.
- **Gemini CLI**: Workspace 계정은 `GOOGLE_CLOUD_PROJECT` 필요 → 로그를 고정 문구 표와만 맞춰(저장 안 함) "~/.gemini/.env에 추가"로 안내. 개인 Code Assist 계정은 Google이 지원 종료(Antigravity로 안내)라 설명을 고침.
- **판단기 compat**: 제공자 → OpenAI 호환의 모델(Ollama·LM Studio·Groq…)이 어떤 두뇌에서든 이름 클릭을 정함(2.5초 한도, 확신 0.9). 실제 호환 엔드포인트(Google `/v1beta/openai`, flash-lite)로 3/3 정답·"메일 보내줘"는 none, 0.58–0.78초.
- **Gemini Live 이어받기**: setup에 `sessionResumption`, 최신 핸들 기억, goAway·무통보 끊김이면 새 소켓으로 바꿔 끼움. 실서버에서 소켓을 끊은 뒤 다음 요청이 새 소켓으로 답함(closed 0회).

## 3차 · Claude 상주 (1차의 보류를 뒤집음)

- 1차 bench는 상주 2.5–3초로 이득이 작다고 봤으나, 다시 재니 두 번째 메시지부터 2.0–2.2초(예비 프로세스 4.2–5.3초)였고 첫 메시지만 ~5초. Codex처럼 6단계마다 다음 프로세스를 미리 열어 작은 메시지로 데우면 첫 메시지 비용이 단계에서 빠진다.
- 구현 `claude-resident.ts`: 단계는 한 번에 하나, 멈춤·시간 초과면 그 프로세스를 끝냄(stream-json 입력에 중단이 없음), 한마디도 못 하고 죽으면 과금 없음 → 예비 프로세스 경로로, 말한 뒤 실패는 다시 보내지 않음.
- 실측(구독, 스크린샷+클릭 요청 4개): **단계당 1.3–1.4초, 4/4 정답** (전 3.7–4.6초).
- 말 끊기(멈춤) 뒤: 그 프로세스를 끝내면서 다음 프로세스를 바로 데움 → 다음 단계 1.8초(전엔 새로 시작 ~5초).

- Antigravity: 모델을 고르지 않으면 agy 기본(4.6–5.4초) 대신 `gemini-4-hydrogen-low`(2.3–3.3초, 정답 동일)를 세션마다 요청. 고른 모델이 우선, 계정이 거절하면 agy 기본 유지. 세션 재사용은 이득 없음(4.3–5.4초)이라 버림. 실경로 2.7–3.5초 2/2. 여러 단계 요청 2개도 기본 모델과 같은 계획(7.0–11.4초→2.8–3.3초).

- 모델 선택으로 더 빨라지는지: Codex는 기본 1.7–2.2초 vs luna 1.5–1.8초로 차이가 작아 기본 유지. Copilot 계정은 `auto`만 제공해 고를 모델이 없음.

- Kimi Code 2.10.1·Qwen Code 0.30.8 (사용자 허락 후 공식 npm을 임시 폴더에, 빈 HOME으로): initialize 0.7/1.1초, 둘 다 이미지 지원, 로그인 전엔 session/new가 "Authentication required". 이제 에이전트별 로그인 방법을 알려줌(`kimi login`, `qwen`→`/auth`). Kimi 로그인 명령 메타도 `kimi login`으로 고침. 로그인한 실제 단계는 계정이 없어 못 돌림.

- 호환 서비스 프리셋 5개 추가: Ollama Cloud(`ollama.com/v1`, 이전 질문), Gemini OpenAI 호환, Moonshot(Kimi), Alibaba DashScope 국제(Qwen), Z.ai(GLM). 주소마다 `/models` 응답 확인, Gemini 프리셋은 실제 계획 2.2초 정답.

## 버린 선택

- (뒤집힘) Claude 상주 보류: 1차에 "이득이 작다"고 봤으나 3차에서 미리 데운 다음 프로세스로 1.3–1.4초가 되어 채택.
- Codex `-c mcp_servers.X.enabled=false`: 표를 통째로 바꿔 "invalid transport". thread/start `config`에 전체 transport와 함께 넘김.
- 음성 합성 OpenAI 프리셋: `gpt-4o-mini-tts`·`tts-1`이 2027-01-06 종료(94960d4). 넣었다가 뺌(`c8513d6`), OpenAI는 Realtime 클라우드 음성에 남김.
- Codex priority 티어·작은 모델(gpt-6-luna): 시간 차이 없음.

## 실측 (이 Mac, 12-20)

- Codex 0.172.0: `codex exec` 7.2/17.9초 → app-server(훅·MCP 끔, 스레드 재사용) 글만 1.3–1.6초, 1280px JPEG 1.7–1.8초. 실제 프롬프트로 데운 뒤 1.7–2.1초, 4/4 정답. 데우지 않은 첫 단계 8.3초 → 말 시작 시 데우면 1.8초.
- Claude Code 2.1.332: 예비 프로세스 3.7–4.6초, haiku 2.9–3.9초(API 자체 0.7초).
- OpenCode 2.5.1: initialize 0.23초, 첫 세션 4.3초, 단계 0.95–1.6초. Copilot 1.0.112·Gemini CLI 0.4.0: 프로토콜 정상, 계정 설정(모델·Cloud 프로젝트) 필요.
- 설치된 4개 ACP 에이전트 모두 `image:true` 선언(initialize만, 사용량 없음).
- 음성 합성 서버: 로컬 HTTP 서버로 홀수 크기 조각 21개 → 100,820/100,821바이트 16비트 단위 재생, 끼어들기 후 6.9ms에 끝.

## 검증

- 매 커밋 typecheck·lint 통과, vitest 1084 통과(6 skip), e2e 21/21, 스튜디오 화면(제공자 9개 구독, 서비스 칩, 음성 설정) 확인.
- 새 테스트는 모두 옛 코드에서 실패하는 것을 확인(stash 후 실행).

## 남은 일

- Cursor·Kimi Code·Qwen Code는 실제 계정으로 한 번 돌려 볼 것(설치·로그인 필요, 이 Mac에 없음).
- 음성 합성 서버는 진짜 Kokoro로 재지 못함(로컬 가짜 HTTP 서버로만). 24kHz PCM 가정이라 22.05kHz Piper 목소리는 높게 들릴 수 있음.
- 로컬 Ollama·LM Studio 판단기 속도는 서버가 없어 재지 못함.
