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
2. **모델 없는 단어 고르기(word pick)** — Freefall/open-skydive의 `match_ax`처럼 짧은 한 번 클릭 요청을 AX 표의 라벨 단어로 바로 맞춤(`src/main/core/word-pick.ts`). 라벨 단어가 모두 들렸고 하나만 맞을 때만 클릭, 동률·텍스트 필드·"보여줘"는 모델로. 비영어는 온디바이스 이름(실측 5/5·약 0.34초) 후 같은 규칙. AX 헬퍼가 토글 상태(`on`)를 읽어 "이미 꺼져 있음"은 클릭 없이 답함(Opensky AX 상태 확인), 프롬프트에도 `(on)/(off)`와 "바꿀 때만 클릭" 규칙. "switch to …"가 없는 앱이면 단어 고르기로 넘어가도록 앱 확인 순서를 앞당김. 설계 벤치(3화면·50요청) 36/36 클릭·오클릭 0.
3. **프롬프트 속도 규칙·앞 앱 키 지침** — Freefall/open-skydive 프롬프트를 다시 읽고 빠진 규칙을 시스템 프롬프트에 추가: 가장 쓸모 있는 액션 먼저·확신하는 몇 개만, 앱 열기·전환은 `open-app`(Spotlight·cmd+tab 금지), 메뉴 대신 단축키, 화면이 크게 바뀌는 액션 뒤로는 계획하지 않기. 앞 앱별 키 한 줄(`src/main/core/app-playbooks.ts`, 브라우저·Finder·Mail·메모·메시지·Slack·캘린더·시스템 설정·코드 편집기·Notion·음악·문서 앱, 현지화 이름 포함)은 캐시를 깨지 않게 턴 본문에만. 보내기 키는 "요청했을 때만". 라이브 재측정: Claude haiku 5/5·2.29초, Codex luna+priority 5/5·1.82초(회귀 없음).
4. **음성 끝점·안전 라벨** — 영어 요청은 문장 끝 표지가 없어(`soundsFinished`는 한·일·중만) 늘 0.9초 침묵을 기다렸음. 지금 화면의 컨트롤 하나로 단어 고르기가 되는 요청이면 완결로 보고 Opensky처럼 260ms에 끝냄(`wordPickReady`, 천천히 말하기·제외 앱·민감 창이면 끔). 단어 고르기로 쉬워진 클릭을 점검하다 `Allow`·`Accept all`·`Install`·`Subscribe`·`Book now`·`Sign up` 등이 안전으로 분류돼 전체 접근에서 묻지 않던 것을 발견 → 새 위험 분류 `reasonClickCommits`(5개 언어)로 묻게 함(모델 클릭에도 적용).
5. **Antigravity 바닥 확인과 웹 검색 지역 명령** — `agy acp`를 직접 재보니 "ok"만 답하는 빈 요청도 모드·모델과 무관하게 2.0–2.5초(첫 조각=끝, 토큰 스트림 없음). 기본 세션 모델은 `gemini-4-neon-high`라 Freedive의 빠른 모델 지정이 맞음. 이 두뇌는 우리 쪽에서 더 줄일 수 없으니 모델을 건너뛰는 길을 넓힘: 브라우저가 앞에 있을 때만 사이트 없는 "search for …"/"… 검색해줘"/"…を検索して"/"搜索…"를 구글 검색 열기로 바로 처리(Slack·Mail에선 앱 검색이라 모델로, "이거"·"이 페이지에서"·"넷플릭스에서"는 모델로). 웹 검색 요청은 `google.com`을 요청 범위로 넣어 묻지 않음.

## 결정과 버린 선택

- Codex priority 티어를 기본 켜기: 플랜 사용량을 더 쓰므로 Opensky처럼 옵트인으로 둠.
- Apple 온디바이스 고르기 재도입: TASK-46에서 18/32로 기각된 기록이 있어 다시 하지 않음.
- Antigravity 빠른 모델 교체: hydrogen-low도 3.1초로 차이 없음(에이전트 오버헤드가 바닥).
- 단어 고르기 첫 안은 `in`·`up`을 군말로 버려 "sign out"이 "Sign in"을 누를 수 있었음 → 군말에서 빼고 동사까지 들린 단어로 라벨을 확인. "turn off X"는 토글만, "open X"는 스위치 제외, 라디오는 끄기 대상 아님.
- 제외 앱이 앞에 있을 때 단어 고르기가 화면을 읽던 회귀(loop16 테스트)를 잡아 제외 앱·민감 창이면 읽지 않게 함.

## 검증

- 반복 1: `pnpm typecheck`·`pnpm lint` 0, `pnpm test` 148 파일 1,233 통과.
- 반복 5: typecheck·lint 0, `pnpm test` 152 파일 1,250 통과.
- 반복 4: typecheck·lint 0, `pnpm test` 151 파일 1,246 통과 후 테스트 추가(끝점 판정·승인 라벨).
- 반복 3: typecheck·lint 0, `pnpm vitest run tests/core` 41 파일 343 통과, 라이브 위 표.
- 반복 2: `pnpm build:native`, typecheck·lint 0, `pnpm test` 150 파일 1,242 통과, 온디바이스 이름 라이브 2/2. 실제 토글 창 AX 상태 라이브 확인은 백그라운드 창이 노출되지 않아 미확인.

## 남은 일

- 안착(settle)·조기 완료, 음성 끝점, 종합 재측정.
