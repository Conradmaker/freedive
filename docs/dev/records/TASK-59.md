# TASK-59 키로 연결하는 구독과 늘 최신인 모델 목록

**상태:** 완료 · 2026-12-22 · 관련: [TASK-58](TASK-58.md), [TASK-48](TASK-48.md) · 커밋: 없음(작업 트리)

## 의도와 요구

- "step plan / alibaba token plan / minimax m plan / ollama cloud 등의 다른 구독들도 api나 oauth등으로 연결 가능하게 하고 등록된 모델 목록도 최신으로 받아와 졌으면 좋겠어. ocx나 opencode / omp 같은 다른 오픈소스에서 어떻게 가져오나 보고, 우리에 가장 잘 맞는 방법으로 붙여줘."

## 다른 오픈소스는

- **opencode:** 프로바이더와 모델을 [models.dev](https://models.dev)에서 받고, 이 구독들은 전용 키로 연결한다. OAuth는 ChatGPT·Copilot·SuperGrok·GitLab·Google 등에만 있다.
- **opencodex(ocx):** 직접 적은 목록과 지역 선택. Alibaba는 목록을 받지 않고 고정.
- **oh-my-pi(omp):** 적어 둔 목록에 실시간 조회를 더한다.
- 셋 다 이 구독들의 OAuth는 없다. 회사들이 다른 앱에 로그인을 열어 주지 않는다.

## 결정

- **전용 키 + 고정 주소**(`src/shared/plan-providers.ts`): Step Plan, Alibaba Token/Coding Plan, MiniMax M Plan, Ollama Cloud, Kimi Code. 설정에 "구독 (키로 연결)" 그룹, 지역 선택, 키 발급 페이지 링크.
- ~~이미 OpenCode에 로그인돼 있으면 키 없이 한 번에 그쪽으로 연결하는 버튼~~ → **없앴다**(12-22). 사용자: "opencode에서 step/minimax를 호출하라는게 아니라 해당 구독을 이용하라는거야". Freedive가 구독 주소를 자기 키로 직접 부르는 길만 둔다.
- **모델 목록:** 구독의 목록이 먼저, 이름·화면 인식 여부·은퇴 여부는 models.dev(하루 한 번, 연결했을 때만). 화면을 못 보는 모델은 뺀다. Codex·Claude·OpenCode 등은 CLI에 직접 묻는다(모델 호출 없음, 0.4–2.5초).
- **키 확인:** 목록을 아무에게나 주는 곳(Ollama, Alibaba Coding)은 없는 모델로 1토큰 요청을 보내 401인지 본다. 생성은 없다.
- **생각 줄이기:** 끄기 → 가장 약한 단계 → 그대로. 거절된 설정은 기억하고 다시 보내지 않는다.

### 버린 선택

- 다른 앱의 OAuth client id 빌려 쓰기, 비공개 주소(Ollama `/api/me`), 다른 CLI의 키 파일 읽기: SECURITY.md 원칙에 어긋난다.
- **Z.ai Coding Plan:** 약관이 "공식 지원 도구"로 한정해 넣지 않았다.
- models.dev의 전체 프로바이더 가져오기: 목록만 길어지고 약관을 하나씩 확인할 수 없다.

## 측정 (OpenCode를 거쳐 10개 요청씩, 일반 티어, 첫 동작 p50 / p90)

| 구독 · 모델 | 초 | 정답 |
| --- | --- | --- |
| Ollama gemma4:31b (기본) | 0.91 / 1.61 | 10/10 |
| Ollama minimax-m3.1-flash · deepseek-v4.1-flash · mimo-v2.6-flash | 1.09 / 1.34 · 1.24 / 3.64 · 1.28 / 1.90 | 10/10씩 |
| Ollama glm-5.3-flash | 1.35 / 1.53 | 9/10 |
| MiniMax DeepSeek-Flash (기본) · MiniMax-M3.1-Flash | 1.39 / 2.79 · 2.94 / 5.51 | 10/10씩 |
| Step step-5 low (기본) · step-3.7-flash low | 2.27 / 4.03 · 6.10 / 7.43 | 9/10씩 |

- 처음엔 이름만 보고 step-3.7-flash를 기본으로 했다가 측정 뒤 step-5로 바꿨다.
- **Alibaba는 재지 않았다.** 약관이 스크립트·자동·일괄 사용을 금지한다. 앱에도 키 옆에 적어 두었다.

## 검증

- 새 테스트: `tests/providers/plan-providers.test.ts`, `tests/providers-cli/model-catalog.test.ts`, `tests/ui/setup-screens.test.tsx`. 라이브: `tests/live/model-lists-live.test.ts`, `plan-lists-live.test.ts`(둘 다 모델 호출 없음).
- 모든 주소가 가짜 키를 401로 거절하는 것 확인.

## 남은 일

- **실제 구독 키로 Freedive에서 직접 연결한 적은 없다**(키는 사용자가 넣어야 한다). 위 수치는 모두 OpenCode를 거친 것이다.
- 직접 연결이 OpenCode를 거치는 것보다 빠른지 재기(Alibaba 제외).
