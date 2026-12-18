# TASK-45 · 응답 속도 (인식→판단→행동 1초대 목표)

**상태:** 진행 중 · 2026-12-19
**이전:** [TASK-44](TASK-44.md)

## 의도

- 사용자 요청(12-19): "모델 reasoning이 너무 느리다, 다른 서비스는 말하면 1초 안에 인식·응답·행동한다, 레퍼런스를 분석하고 decision model도 봐라."
- 사용자 화면: Antigravity CLI · Gemini Helium (Low), 한 단계 11.6초 중 모델 11.6초.

## 측정 (이 Mac, agy 1.6.0)

- 기록(`~/.freedive/events.jsonl`): 화면 10–47 ms, 실행 0–702 ms, 추론 7.8–13.3초(한 번 32.6초). 느린 곳은 추론 한 곳.
- `agy --print` 한 번: 전체 6.2초 중 모델 2.0초 → 단계마다 CLI 시작 약 4초.
- 화면이 있을 때는 stream-json이 글만 받아 스크린샷을 파일로 두고 `view_file`로 열게 함 → 모델 왕복이 한 번 더.
- `agy acp`(Agent Client Protocol): `initialize` 0.09초, `session/new` 2.5초, 이미지를 직접 넣은 `session/prompt` 2.0초(Helium Low). 같은 화면 질문 Hydrogen 3.3, Carbon 4.4, Neon 5.0초.

## 레퍼런스 대조

- Freefall: 모델 없는 즉시 명령, 줄 단위 스트리밍 실행, 별도 빠른 판단 모델(gpt-6-luna Decisions API 약 0.4초), Live 모드(gemini-live), 빠른 기본 모델(haiku-5.5).
- Opensky: 로컬 Whisper 260 ms 쉼, Gemini Live로 말 끝→첫 동작 1.16–1.31초.
- Freedive에는 이미 있음: 즉시 명령, 스트리밍 실행, 로컬 판단(정규식, 약 0 ms — 모델 판단기는 TASK-44 Loop 263에서 지연 때문에 뺌), Gemini Live·OpenAI Realtime 두뇌. 판단 모델이 없어서 느린 게 아니라 구독 CLI 경로가 단계마다 프로세스를 새로 띄워서 느렸다.

## 결정

- **Antigravity를 상주 `agy acp` 하나로** (`providers/cli/antigravity-acp.ts`): 단계마다 새 ACP 세션(기록이 쌓이지 않게), 다음 세션은 지금 단계와 동시에 미리 열기, 제공자 선택·세션 시작 때 미리 띄우기, 스크린샷은 image 블록, 도구 권한은 모두 거절, 10분 쉬면 종료. ACP에 스키마 옵션이 없어 프롬프트에 동작 모양 예 한 줄(처음엔 `{"action":"scroll_down"}`처럼 답해 검증 실패).
- `agy acp`가 `initialize`에 답하지 않으면(옛 버전) 그 앱 실행 동안 기존 한 번 실행 경로로.
- 버린 선택: `agy --server` 공유 서버(인쇄 모드에서 "only supported for interactive" 오류), stream-json 프로세스 재사용(약 2초로 빠르지만 여전히 `view_file` 왕복, 대화 기록이 쌓임), 판단 모델 다시 넣기(지연 추가).

## 같은 세션의 다른 요청

- 음성 설정 기본값(사용자 화면 그대로, Whisper 제외): 푸시 투 토크 끔, 계속 듣기 켬, 말하는 동안 시작 켬, 말하기 속도 1.2 (f5589ec).
- 새 세션을 열어도 아일랜드에 이전 세션 단계가 남던 것: 새 세션 ID를 받으면 모든 창이 비움 (1329b1b).

- **가드 오탐**(사용자 화면 "유튜브 다시 열어줘" → "Instruction guard: Typing a link to www.youtube.com is outside…"): 범위가 승인된 동작에서만 생기고 사용자 말은 보지 않았음. 이제 사용자 요청의 주소·흔한 사이트 이름(유튜브→youtube.com, 하위 도메인 포함)·앱 이름(계산기→Calculator, 또는 영어 앱 이름이 단어로)이 처음부터 범위에 들어감. 모델이 스스로 고른 사이트·앱은 그대로 묻는다. ‘다음’(Daum)은 보통 낱말이라 뺌. 단계에 영어로 붙던 가드 줄은 지움(승인 카드가 같은 이유를 한국어로 보여 줌).
- **예산**: 사용자 기록의 ‘예산 초과’ 반복은 12-17 것(12-18 5bcfe46에서 이미 고침). 남은 문제: 한도 뒤 첫 요청은 한 번 실패하고 다시 말해야 했음 → 이제 바로 새 세션에서 실행하고 대화는 이어 감.
- **단계 순서 1·4·3·2**: 순서 버그가 아니라 요청마다 걸린 단계 수. 한국어 "3단계"가 ‘세 번째 단계’로 읽혀 → "단계 3개".

## 검증

- 실제 agy, 실제 프롬프트·Freedive 스크린샷 3단계: ACP 6.1(시작 포함)·3.3·3.0초 vs 한 번 실행 11.6·12.0·10.6초.
- 가짜 ACP 에이전트 테스트 5개(이미지 블록, 다음 세션 미리, 권한 거절, 취소, 옛 agy 대체). typecheck·lint, vitest 1012, e2e 21/21.

## 남은 일

- ‘Fastest’ 속도 옵션(codex minimal, Gemini thinking 끔 등)은 실제 키 없이 측정 못 함.
- 1초 이내 응답은 실시간 두뇌(Gemini Live)가 맞음 — 실제 키 시험은 사용자 몫.
