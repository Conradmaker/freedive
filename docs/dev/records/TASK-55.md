# TASK-55 레퍼런스 갭 재검증·실시간 음성 결론·잔여 갭 웨이브 10–14

**상태:** 완료 · 2026-12-21 · 관련: [TASK-54](TASK-54.md), [TASK-51](TASK-51.md), [TASK-48](TASK-48.md) · 커밋: `d1669a6`, `0300d20`, `c54cd4b`, `625406e`, `8c7eaad`, `bdf90a7`

## 의도

- TASK-54 뒤 같은 목표(Skydive처럼 대화만으로 빠르게)의 남은 의문 두 가지: 레퍼런스 3종 갭 표가 현재 코드(HEAD `75420f6`)와 다시 대조되지 않았고, 구독으로는 실시간 음성이 안 된다는 결론의 근거가 부족했다.
- 세 갭 표(opensky 25행·freefall 35행·open-skydive 28행)의 PARTIAL/MISSING 행 전부를 레퍼런스 원문 줄과 Freedive 현재 줄로 다시 확인하고(병렬 읽기 전용 점검 3개), 남은 갭 중 API 키 없이도 효과가 있는 것만 고쳤다.

## 실시간 음성 결론 (근거)

- 세 레퍼런스 모두 실시간 음성(Live)은 API 키 경로다: open-skydive·freefall `live/`(Gemini Live·OpenAI Realtime·Qwen), opensky `realtime.js`·`gemini.js`. 구독 경로는 셋 다 로컬 STT + 상주 Codex로 Freedive와 같은 구조다(freefall은 Claude 구독을 약관상 거절, agy 경로 없음).
- Freedive 실시간 경로 설정은 opensky 최신과 같다: server_vad 270/300 ms, create_response·interrupt_response false + 말 시작 350 ms 선요청, Gemini Live 260 ms·context 압축·세션 재개, gpt-realtime-2.1 reasoning low.
- Codex 구독의 실시간(`thread/realtime/*`)은 API 키 인증을 요구(TASK-54 실측). 남은 길: 무료 Gemini API 키로 `gemini-4-live` 무료 등급(Google 요금·한도 문서 기준, 동시 세션·분당 토큰 제한).

## 같은 실창 12건 두뇌 비교 (`real-window-e2e`, 첫 단계 무화면 12/12)

| 두뇌 | 정답 | 첫 동작 p50 |
| --- | --- | --- |
| Antigravity helium-low | 12/12 | 2.39초 · 2.61초(두 번, 편차 범위) |
| Claude 구독 상주 | 12/12 | 1.24초 |

같은 요청 둘 보내기·다른 agy 모델은 TASK-51에서 이득 없음으로 버림 → agy 단계 시간은 더 줄일 수 없다.

## 웨이브

10. `d1669a6` 모델이 한 응답에 [open-app X, type]을 계획하면 픽셀 확인만 통과하고 X가 앞에 오기 전 입력이 이전 앱으로 갔다(TASK-54 Wave 5와 같은 버그의 모델 경로). 키·입력 직전에 앞 앱 대기, 실패 시 건너뜀(Freefall `_app_check`). 연쇄가 끊기면 남은 응답 스트림을 끊음(Freefall dispatch). 이전 요청 30분 만료(Freefall `HISTORY_TTL_S`), Return 무변화 시 제출 버튼 힌트(Freefall).
11. `0300d20` Codex `error` willRetry·Claude 두 번째 `message_start` 뒤 재시작된 응답을 스트림에 싣지 않음(같은 클릭 두 번 실행 방지, Freefall). 80개로 잘린 컨트롤 목록에 "N개 더" 안내(open-skydive).
12. `625406e` 팝업·슬라이더·게이지 현재 값 `= "값"`(open-skydive). 입력란 값은 계속 안 읽음. 실측: "사이드바 아이콘 크기" = "중간", "출력 음량" = "0.47".
13. `8c7eaad` 워크플로에서 모델에는 다음 고정 단계 직전까지만 넘기고 그 뒤는 다시 모델 없이(Opensky 단계별 재생).
14. `bdf90a7` 워크플로 "X 나올 때까지 기다려"·"wait for X"(150 ms × 4초, Opensky).
- `c54cd4b` 실측: 모델 경로 [open-app 계산기, type]이 콜드 226 ms·웜 156 ms에 계산기로. 대기를 빼면 136 ms에 Finder로(재현).

## 재검증 결과와 버린 선택

- 닫힘 확인: opensky 17·18·19·(3 일부), freefall 5·6·35(해석기), open-skydive 25, 이번 웨이브로 freefall 34·추가 항목(앞 앱·willRetry·Return 힌트), open-skydive 8(값)·잘린 목록, opensky 4.
- 버림(이유): 후처리 프레임 재사용(opensky 13: Freedive 확인은 첫 변화에서 멈춰 안정 화면이 아님, 이득은 캡처 1회), 입력 조각마다 대상 확인(22: 18자 조각 4 ms 간격·긴 줄은 붙여넣기라 창이 수십 ms), ACP 프레임 중복 제거(2: agy는 단계마다 새 세션이라 비교할 이전 이미지 없음), 확인 대기 1.5초로 늘리기(무변화 클릭마다 +0.6초).
- API 키 판단 모델 없이는 레퍼런스에서도 아무것도 안 하는 것: step_done 조기 확인·생성 중 재계획(freefall 21·23, open-skydive 16·17 — 로컬 판단 값 0.5·0.1 고정).
- 보류: 성공 실행에서 워크플로 학습(opensky 5·freefall 31, 라벨 재해석·중복 전송 위험), 내장 브라우저 DOM 클릭(opensky 추가 5, 큰 기능), 한 줄 명령 문법(open-skydive 26, 스트리밍 실행이라 첫 동작 이득 작음), 화면 캡처 스트림(측정 권한 없음).

## 검증

- 웨이브마다 `pnpm typecheck`·`pnpm lint`·`pnpm vitest run`(최종 177 files, 1,365 passed). 새 테스트는 수정 전 코드에서 실패 확인(Finder 입력, 5초 대기, 31분 전 요청, Return 힌트, Codex·Claude 재시도).
- `pnpm build:native`, 실창 `FREEDIVE_LIVE_REAL=cli-antigravity`·`cli-claude`, `FREEDIVE_LIVE_FRONT=1` 3/3. UI 변경 없음 → 스튜디오 E2E 해당 없음.

## 남은 일

- 후보: 워크플로 학습, 스크롤 방향 확인(opensky 16), 승인 키를 뗀 뒤 키 보내기(opensky 추가 1), Windows/Linux 컨트롤 값·비활성 표시.
