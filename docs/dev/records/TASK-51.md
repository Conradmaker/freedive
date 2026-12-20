# TASK-51 · 레퍼런스 3종 재분석과 구독 두뇌 속도 반복 개선

**상태:** 진행 중 · 2026-12-20

## 요구

- 사용자(12-20): open-skydive·freefall·opensky 최신본과 Freedive 차이를 분석하고, Skydive처럼 빠르게 동작하지 못하는 이유를 찾아 모델·아키텍처·음성·안전·프롬프트를 최소 5회 반복 개선. 개선 중에도 레퍼런스를 다시 찾아가며 진행.

## 진단 (실측 기반)

- 레퍼런스 최신본: open-skydive `ccca466`(12-19, Windows 연속 음성), freefall `67d3757`(12-18, everyday bench), opensky `0d42ee6`(0.9.7). TASK-49 이후 변경분까지 서브에이전트 3개로 file:line 분석(스크래치 폴더, 저장소 밖).
- 사용자 실제 설정: 두뇌 `cli-antigravity`(`gemini-helium-low`), API 키 없음(구독 CLI만: agy·claude·codex·gemini·copilot·opencode). 따라서 Decisions 빠른 고르기·Realtime/Live는 꺼진 상태.
- 로컬 이벤트 로그(12-19): 단계당 추론 8–33초. 오늘 라이브 측정(`tests/live/brains-live.test.ts`, Freedive 설정 화면 1280px JPEG + 번호 요소 21개 + 클릭 요청 5개):

| 두뇌 | 정확 | warm 중앙 | 첫 액션 |
| --- | --- | --- | --- |
| Antigravity helium-low / hydrogen-low | 5/5 | 3.3 / 3.1초 | 2.5–3.2초(토큰 스트림 없음) |
| Claude 기본(설정 소스 없음 → CLI 기본) | 4/5 | 3.4초 | — |
| Claude `haiku` | 5/5 | 1.9초 | 1.6–2.3초 |
| Codex 기본 `gpt-6.2-sol` | 5/5 | 2.9초 | — |
| Codex sol + priority 티어 | 5/5 | 2.0초 | 1.6–1.9초 |
| Codex `gpt-6-luna` + priority | 5/5 | 1.95초 | 1.5–1.9초 |

- 결론: 느린 핵심은 **단계마다 3초 안팎의 CLI 두뇌 왕복**. 정확도는 번호 요소 덕에 이미 충분. 레퍼런스 3종은 모두 기본 두뇌를 작은 모델(haiku-5.5·gpt-6-luna·flash-lite)로 두고 thinking을 끔. Opensky는 Codex Fast(`serviceTierForTurn`)를 옵트인으로 둠.
- Codex Computer Use 앱(OpenAI)의 앱별 지침 파일은 독점 내용이라 읽지 않고 "앞 앱별 플레이북" 기법만 참고.

## 반복 기록

1. **두뇌 기본 모델·티어** — Claude 미지정 시 `--model haiku`(`CLAUDE_FAST_MODEL`), Codex 미지정 시 라이브 `model/list`에 있으면 `gpt-6-luna`(`CODEX_FAST_MODEL`), 설정 `fastReplies`(기본 꺼짐) 켜면 카탈로그가 제공할 때만 `serviceTierForTurn:'priority'`. 설정 화면 스위치·5개 언어 문구. 테스트: 카탈로그 유무·선택 모델 우선·티어 미제공 시 미전송.

## 결정과 버린 선택

- Codex priority 티어를 기본 켜기: 플랜 사용량을 더 쓰므로 Opensky처럼 옵트인으로 둠.
- Apple 온디바이스 고르기 재도입: TASK-46에서 18/32로 기각된 기록이 있어 다시 하지 않음.
- Antigravity 빠른 모델 교체: hydrogen-low도 3.1초로 차이 없음(에이전트 오버헤드가 바닥).

## 검증

- 반복 1: `pnpm typecheck`·`pnpm lint` 0, `pnpm test` 148 파일 1,233 통과.

## 남은 일

- 모델 없이 끝나는 빠른 클릭 경로(구독 사용자용), 프롬프트 속도 규칙, 이후 반복.
