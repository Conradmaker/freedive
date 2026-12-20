# TASK-48 · 대안 재분석과 가장 넓은 프로바이더 연결 + 구독 CLI 속도

**상태:** 완료 · 2026-12-20 · 커밋 `0007297` `7a0bb02` `25b9f8d` `fa3ec84` `578d72f` `c8513d6`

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

## 버린 선택

- Claude 상주 stream-json 프로세스: 턴당 2.5–3초로 지금 예비 프로세스(3.7–4.6초) 대비 이득이 작고, Claude Code 자체 처리 1.8초는 못 줄임. 보류.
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

- Cursor·Kimi Code·Qwen Code는 실제 계정으로 한 번 돌려 볼 것(설치 필요).
- Copilot은 사용자 설정의 모델(gpt-5.4)이 실패 → 모델 고르기 안내. Gemini CLI는 `GOOGLE_CLOUD_PROJECT` 필요한 계정이 있음.
- 음성 합성 서버는 24kHz PCM을 가정(Kokoro). 22.05kHz Piper 목소리는 높게 들릴 수 있음.
- Gemini Live `sessionResumption`, 로컬 판단 모델(Nemotron 등)은 후보로 남김.
