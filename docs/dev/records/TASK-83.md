# TASK-83: 추천 구독과 추천 모델, 제공자·CLI 추가, 흑백 아이콘

- 상태: 완료 ([PR 6](https://github.com/Conradmaker/freedive/pull/6), [0.5.0](https://github.com/Conradmaker/freedive/releases/tag/v0.5.0))
- 날짜: 2026-12-24
- 관련: [TASK-75](TASK-75.md) 결정 모델 실측, [TASK-72](TASK-72.md) 다섯 과제, [TASK-81](TASK-81.md) README

## 사용자 요구

- 추천이 앱과 README 모두 구독 두 개를 기본으로 삼는다. 결정 모델과 LLM을 같이 쓰는 경우와, 차선으로 결정 모델이 없는 경우까지 생각해 **추천 구독**(최대 두 개, 그 안의 조합 2–3개)과 **추천 모델 조합**(구독과 상관없이 많이 쓰고 구하기 쉬운 것 15개쯤, 벤치마크 함께)으로 나눈다.
- 요즘 많이 쓰는 제공자와, 도구에 묶인 구독을 위한 CLI를 조금 더. 아이콘도 제대로 조사해서, 흑백으로.
- 첫 화면을 본 뒤: "너무 조잡한데? 우리가 따르는 acedesign, affectUI 스타일에 전혀 안 맞아."

## 결정

- **자료는 한 곳** `src/shared/model-combos.ts`: 구독 세트 10개(결정 모델 포함 6, LLM만 4), 모델 조합 15개. README 표는 `tests/app/readme.test.ts`가 이 자료와 같은지 본다.
- **숫자 두 가지를 섞지 않는다.** 시간은 우리가 잰 다섯 과제 평균, OSWorld 2.1은 발표된 점수. 출처가 다른 점수는 표 아래에 밝힌다.
- **다섯 과제를 모두 끝낸 모델만 추천.** GPT-6 Luna는 많이 쓰이지만 두 번 다 4/5였고 한 번은 끝났다고 잘못 말해 뺐다(23일의 5/5는 이전 빌드). 그 자리에 MiniMax M3.1 Flash. Inkling 2 Small 3/5, Qwen3.8 Flash 1/5, 가장 느린 Grok 4.7(26.1초)도 뺐다.
- **화면은 다시 그렸다.** 카드 격자와 버튼이 줄마다 있던 첫 안을 버리고, 구독은 affectUI Settings / Models처럼 한 줄을 펼치는 목록, 모델은 Ace의 Langdock 표처럼 로고·이름·흐린 한 줄. 줄 자체가 버튼이고, 스위치 하나(*결정 모델과 함께* / *LLM만*)가 두 구역에 같이 걸린다.
- **제공자 9개**(OpenRouter, DeepSeek, xAI, Meta, Z.ai, Mistral, Groq, Cerebras, NVIDIA)는 주소를 적을 필요 없이 한 줄씩. 구독 키와 같은 어댑터를 쓴다. 나머지 새 서비스는 호환 서버의 준비된 설정으로.
- **CLI 4개**(Grok Build, Kiro, Devin, Muse Code)는 이미 있던 ACP 클라이언트로. Devin은 기본 모델이 그림을 보지 못해 `swe-1-6-slow`를 부른다. Muse Code는 요청을 학습에 쓸 수 있는 contributor 모드를 끄고 연다.
- **아이콘은 Lobe Icons의 한 색 SVG 42개**(MIT, `THIRD_PARTY_NOTICES.md`). 글자색을 따르고 브랜드 색은 쓰지 않는다. 랜딩페이지도 같은 파일.
- 버린 것: Z.ai Coding Plan(약관이 지원 도구로 한정), Cline(Replit 합류로 2027-01-15 종료), 모델별 브랜드 색.

## 검증

- 다섯 과제를 모델마다 한 번씩, 보통 속도로 실행: [벤치마크](../../benchmarks.md). Luna(Codex) 측정 때는 Mac을 함께 쓰고 있어서 시간은 참고만.
- `pnpm typecheck`·`lint`·`test`(2345 통과), studio E2E 32개(다섯 언어의 모든 창 크기 포함), 랜딩페이지 테스트 12개.
- README 다섯 개를 GitHub 렌더러로 그려 굵은 글씨와 표를 확인.
- Devin은 실제로 그림 한 장을 4.3–5.2초에 맞게 읽었다.

## 남은 일

- Grok Build(설치 안 됨)와 Kiro(로그인 안 됨)는 실행해 보지 못했다. Muse Code는 세션까지 열렸고, 답은 계정의 결제 확인(402)에서 막혔다.
- Claude Sonnet 5.6·Opus 5.6과 Hy4 Flash의 OSWorld 점수는 만든 회사의 쪽을 열지 못해 llm-stats.com 값이다.
- 새 API 9개는 주소가 모델 목록이나 키 요청으로 답하는 것까지만 확인했고, 실제 키로 돌려 보지는 않았다.
