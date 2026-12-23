# TASK-55 레퍼런스 갭 재검증·실시간 음성 결론·잔여 갭 웨이브 10–26

**상태:** 완료 · 2026-12-21 · 관련: [TASK-54](TASK-54.md), [TASK-51](TASK-51.md), [TASK-48](TASK-48.md) · 커밋: `d1669a6`, `0300d20`, `c54cd4b`, `625406e`, `8c7eaad`, `bdf90a7`, `58aaf45`, `527d473`, `76e5ef4`, `b90d0bd`, `f739e78`, `762ee91`, `a37cac9`, `f02def2`, `7008c86`, `89f5020`, `08cf877`, `42ee5c3`

## 의도

- TASK-54 뒤 같은 목표(Skydive처럼 대화만으로 빠르게)의 남은 의문 두 가지: 레퍼런스 3종 갭 표가 현재 코드(HEAD `75420f6`)와 다시 대조되지 않았고, 구독으로는 실시간 음성이 안 된다는 결론의 근거가 부족했다.
- 세 갭 표(opensky 25행·freefall 35행·open-skydive 28행)의 PARTIAL/MISSING 행 전부를 레퍼런스 원문 줄과 Freedive 현재 줄로 다시 확인하고(병렬 읽기 전용 점검 3개), 남은 갭 중 API 키 없이도 효과가 있는 것만 고쳤다.

## 실시간 음성 결론 (근거)

- 세 레퍼런스 모두 실시간 음성(Live)은 API 키 경로다: open-skydive·freefall `live/`(Gemini Live·OpenAI Realtime·Qwen), opensky `realtime.js`·`gemini.js`. 구독 경로는 셋 다 로컬 STT + 상주 Codex로 Freedive와 같은 구조다(freefall은 Claude 구독을 약관상 거절, agy 경로 없음).
- Freedive 실시간 경로 설정은 opensky 최신과 같다: server_vad 270/300 ms, create_response·interrupt_response false + 말 시작 350 ms 선요청, Gemini Live 260 ms·context 압축·세션 재개, gpt-realtime-2.1 reasoning low.
- Codex 구독의 실시간(`thread/realtime/*`)은 API 키 인증을 요구(TASK-54 실측). 남은 길: 무료 Gemini API 키로 `gemini-4-live` 무료 등급(Google 요금·한도 문서 기준, 동시 세션·분당 토큰 제한).

## 같은 실창 12건 (`real-window-e2e`, 첫 단계 무화면)

Antigravity helium-low 12/12 · 첫 동작 p50 2.39/2.61초(두 번), Claude 구독 상주 12/12 · 1.24초. 같은 요청 둘·다른 agy 모델은 TASK-51에서 이득 없음 → agy 단계 시간은 바닥.

## 음성 전 구간 (`voice-e2e-live`, Opensky `docs/latency.md`와 같은 시계)

Mac 내장 음성 클립 → 20 ms 실시간 AudioController(끝점·멈춤 전사·부분 전사·멈춤 계획) → Apple 온디바이스 인식·이름 번역 → 실제 Orchestrator·두뇌. 마지막 소리 블록 → 첫 동작, p50, 전부 정답.

| 요청 | Antigravity | Claude 구독 | 참고(Opensky 자체 측정) |
| --- | --- | --- | --- |
| 로컬 스크롤(ko) | 말 끝 0.34초 **전** | 0.34초 전 | 로컬 0.266초 |
| 단어 고르기 en·ko("밝은 테마로 바꿔줘", "안전 설정 열어줘") | 0.26–0.28초 | 0.26–0.28초 | — |
| 모델 클릭("움직임 효과 줄여줘", "Use the lighter look.") | 2.1–2.6초 | 1.6–1.8초 | Gemini Live(API 키) 1.31초, ChatGPT 구독 3.47초 |

화면이 실제로 바뀌면 끝(확인 포함)은 첫 동작 + 0.2–0.3초, 두뇌 1회(앞선 "두 번째 확인 호출"은 동작 뒤에도 같은 바이트를 준 테스트 탓). Opensky 저자도 "Skydive만큼 빠를 수 없다, 코드로 우회 못 한다"(화면 영상을 보는 자체 모델)고 적었다(`ANNOUNCEMENT.md`).

## 구독·키 경로별 모델 클릭 (음성 전 구간, 12-21, 사용자 요청 "모든 구독·API 키")

| 경로 | 첫 동작 p50 | 비고 |
| --- | --- | --- |
| Claude 구독 | 1.6–1.8초 | 상주 stream-json, 멈춤은 interrupt(웨이브 17) |
| ChatGPT 구독(Codex) | ko 1.69–1.94초 · en 1.78–1.91초(전 3.8초) | 웨이브 23·26 |
| Antigravity 구독 | 2.1–2.6초 | 바닥(위) |
| Copilot | 4.9–9.7초 | 이 계정은 `auto`만(다른 모델 "not available"), 서버 쪽 ~4초 → 코드로 못 줄임 |
| OpenCode | 1.05–3.0초 | 기본 모델이 끝을 안 알려 확인 호출 1회 더(끝 4.9–14초) — 모델 품질, 그대로 둠 |
| Gemini CLI | 안내 즉시 | Google이 개인 계정 지원 종료(웨이브 24) |
| API 키 실시간 | Gemini Live 1.31초(Opensky 측정) | 이 기기엔 키 없음 → 측정 못 함 |

## 웨이브

10. `d1669a6` 모델이 한 응답에 [open-app X, type]을 계획하면 픽셀 확인만 통과하고 X가 앞에 오기 전 입력이 이전 앱으로 갔다(TASK-54 Wave 5와 같은 버그의 모델 경로). 키·입력 직전에 앞 앱 대기, 실패 시 건너뜀(Freefall `_app_check`). 연쇄가 끊기면 남은 응답 스트림을 끊음(Freefall dispatch). 이전 요청 30분 만료(Freefall `HISTORY_TTL_S`), Return 무변화 시 제출 버튼 힌트(Freefall). 실측(`c54cd4b`): [open-app 계산기, type]이 콜드 226 ms·웜 156 ms에 계산기로, 대기를 빼면 Finder로(재현).
11. `0300d20` Codex `error` willRetry·Claude 두 번째 `message_start` 뒤 재시작된 응답을 스트림에 싣지 않음(같은 클릭 두 번 실행 방지, Freefall). 80개로 잘린 컨트롤 목록에 "N개 더" 안내(open-skydive).
12. `625406e` 팝업·슬라이더·게이지 현재 값 `= "값"`(open-skydive). 입력란 값은 계속 안 읽음. 실측: "사이드바 아이콘 크기" = "중간", "출력 음량" = "0.47".
13. `8c7eaad` 워크플로에서 모델에는 다음 고정 단계 직전까지만 넘기고 그 뒤는 다시 모델 없이(Opensky 단계별 재생).
14. `bdf90a7` 워크플로 "X 나올 때까지 기다려"·"wait for X"(150 ms × 4초, Opensky).
15. `58aaf45` "방금 한 거 X 워크플로우로 저장해줘"·"save what you just did as workflow X": 실행된 동작을 단계로(클릭은 컨트롤 이름, 입력 글은 `{{text}}`로만, 키는 단축키·이름 있는 키만, 실패·30분 지난 일은 안 배움; Opensky FLOW-9).
16. `527d473` 로컬 판단이 "~줘"·"Use …"를 요청으로 못 봐 말 멈춤 계획이 안 돌았다 → 요청 어미·동사 추가. 영어 모델 클릭 3.0–5.3초 → 2.2–2.9초.
17. `76e5ef4` Claude 상주: 멈춘 단계를 프로세스 종료 대신 stream-json `interrupt`로 멈추고 프로세스 유지(실측 0.73초에 멈춤, 다음 단계 1.1초, 콜드 ~5초). `abortDestructive` 해제 → Claude도 말 멈춤 계획. 영어 모델 클릭 1.54초.
18. `b90d0bd` 음성 헬퍼 `SpeechAnalyzer.Options(.userInitiated, .processLifetime)`: 두뇌 차례 뒤 전사 0.6–0.72초 → 40건 p50 121 ms·p90 196 ms.
19. `f739e78` 말하는 중 잘못 들린 부분 전사("…loop")를 버릴 때 같은 최종 문장의 말 멈춤 계획까지 버리던 버그(0.7초·두뇌 1회 추가).
20. `762ee91` 스크롤은 휠 근처 내용이 요청 방향으로 밀렸을 때만 된 것으로(Opensky `outcome.js`): 전체 화면 비교는 시계 하나에도 "변함"이라 페이지 끝 스크롤을 또 시켰다. 실제 스크린샷 판정 정답, 0–3 ms.
21. `a37cac9` 단어 고르기의 기기 내 이름 번역("밝은 테마"→"Light Theme", 0.35–0.45초)을 말이 끝난 뒤가 아니라 말 멈춤 때 물음. 음성 테스트에도 앱처럼 연결: 한국어 이름 요청이 두뇌 없이 0.26초.
22. `f02def2` 별도 브라우저 창(Opensky `app/browser`·`browser-commands.js` 이식, 처음엔 보류했다가 Stop 훅 지적으로 구현): "open browser https://…", "browser [in 구역 >] click/type/select 이름 [= 글]", "close browser"를 모델 없이 실행. 일회용 세션·같은 사이트만·디버거 격리 세계에서 이름이 하나뿐인 컨트롤만, 승인 카드는 창 안 대상 사진·손으로만(`hud.reasonBrowser`). 입력 글·주소 쿼리는 대화·로그에 안 남고 부분 전사·말 멈춤 선요청·이름 도우미·워크플로로 모델에 안 감. Opensky와 달리 음성으로도 받음(로컬 전사라 모델 전에 가로챔, 승인은 손). 앱 창 보호기(밖 링크를 사용자 브라우저로)를 이 창에서 제외 — 창 자체 이동 차단이 먼저 막아 스모크로는 차이가 안 보이는 이중 방어.

23. `7008c86` Codex: 잘못 들린 말로 시작한 말 멈춤 계획을 멈추면 그 스레드를 버리고 새 스레드를 열었다(취소 직후 첫 단어 2.9–4.8초, 따뜻한 턴 1.0–1.3초). Opensky처럼 `turn/interrupt` 뒤 같은 스레드에서 "이전 요청 취소됨" 한 줄과 함께 묻고(끝 확인 1–4 ms, 1.5초 안에 안 끝나면 버림), 턴 번호 전에 취소돼도 번호가 오면 바로 interrupt. 취소 직후 1.9–2.1초, 남은 0.6–0.8초는 서버 쪽.
24. `89f5020` Gemini CLI: 개인 Google 계정은 "no longer supported for Gemini Code Assist for individuals"를 2.5–6초 뒤에 매번 받음 → 첫 거절 뒤 즉시 "Antigravity(같은 Google 로그인)나 Gemini API 키" 안내, 설정에서 다시 고르면 다시 물음.
25. `08cf877` Anthropic API 키 기본 모델 Sonnet 5.5 → `claude-haiku-5-5`(Claude 구독 경로·Freefall 기본과 같게, Anthropic 문서상 "Fastest", effort low·이미지 지원). 키가 없어 응답 시간은 측정 못 함.

26. `42ee5c3` Codex 웨이브 23 뒤집음(이유: 직접 프로토콜 실측, 다음 요청 첫 단어가 멈춘 스레드 p50 2.31초 vs 준비된 예비 0.98초). 멈춘 스레드는 버리고 준비된 예비 3개 중 하나로, 쓰면 바로 새 예비 준비. 예전에도 버렸지만 예비가 6턴째 직전에만 있어 차가운 새 스레드였다. 3개인 이유: 단어 고르기 취소와 잘못 들린 멈춤 계획 취소가 2초 안에 이어지는데 예비 준비가 2.5–3.5초(2개면 세 번째 요청이 멈춘 스레드로 가서 en 2.65초). 예비가 없을 때만 멈춘 스레드에 취소 안내와 함께. 실측 en 2.8 → 1.78–1.91초.

## 재검증 결과와 버린 선택

- 닫힘 확인: opensky 17·18·19·(3 일부), freefall 5·6·35(해석기), open-skydive 25, 이번 웨이브로 freefall 34·추가 항목(앞 앱·willRetry·Return 힌트), open-skydive 8(값)·잘린 목록, opensky 4.
- 버림(이유): 후처리 프레임 재사용(opensky 13: Freedive 확인은 첫 변화에서 멈춰 안정 화면이 아님, 이득은 캡처 1회), 입력 조각마다 대상 확인(22: 18자 조각 4 ms 간격·긴 줄은 붙여넣기라 창이 수십 ms), ACP 프레임 중복 제거(2: agy는 단계마다 새 세션이라 비교할 이전 이미지 없음), 확인 대기 1.5초로 늘리기(무변화 클릭마다 +0.6초).
- API 키 판단 모델 없이는 레퍼런스에서도 아무것도 안 하는 것: step_done 조기 확인·생성 중 재계획(freefall 21·23, open-skydive 16·17 — 로컬 판단 값 0.5·0.1 고정).
- 측정으로 본 착시: 같은 Claude 세션의 `post_turn_summary`(결과 2.4초 지연)는 이 데스크톱 세션의 `CLAUDE_CODE_*` 환경변수 탓, Freedive는 자식 환경을 허용 목록으로 만들어 해당 없음. 언어 전환(ko↔en) 직후 첫 전사 0.3–0.7초는 한 언어 사용자는 안 겪음(테스트는 언어별 헬퍼).
- 실측으로 버림: 규칙집을 Claude `--system-prompt`로(규칙집 ~1.1k 토큰, 첫 단어 1.0–1.25초로 차이 없음), 가드레일 우회 문구(이름 49개 중 "움직임 효과"·"고급 설정" 2개는 어떤 문구로도 Apple 입력 검사가 거절 → 두뇌로 안전하게 넘어감). 승인 키(⌘⇧↩)를 뗀 뒤 보내기(opensky 추가 1)는 Mac에서 이미 해당: 모든 키·클릭·스크롤 이벤트에 수식키 플래그를 0으로 지정.
- Claude 구독(haiku) 생각 끄기 실측으로 버림(같은 6요청 × 2회, 첫 단어 p50): 기본 1.46초, `--effort low` 1.48초, `MAX_THINKING_TOKENS=0`·`--settings {"alwaysThinkingEnabled":false}`·"고민 없이 바로" 한 줄 모두 생각 블록이 그대로(애매한 요청 절반에서 모델이 스스로 생각, 그때 1.5–2.6초·아닐 때 1.06–1.4초). Copilot은 이 계정에 `auto`만(다른 모델 이름은 "not available"). 두 구독 동시에 묻고 먼저 답한 쪽 쓰기(Claude+Codex, 음성 4회): 첫 글자로 고르면 ko 1.66·en 1.85초, 첫 동작 완성으로 고르면 ko 1.96·en 1.77초 — 혼자(1.5–1.9초)와 편차 안이고 사용량은 두 배라 버림(긴 꼬리 3.5초→2.1초만 줄어듦). Codex 계획은 55토큰·추론 0, 클릭의 null 필드 정리는 ~10토큰이라 안 함. 말 멈춤 판정은 이미 Opensky와 같음(120 ms + 전사). agy 세션 재사용 재확인: 같은 세션 2·3번째 1.58–3.27초 vs 새 세션 1.79–3.49초로 편차 안(TASK-48 결론 유지), agy는 답을 한 번에 줘서 첫 단어=첫 동작.
- 보류: 한 줄 명령 문법(open-skydive 26), 화면 캡처 스트림(이 세션은 화면 기록 권한이 없어 `screencapture`도 빈 결과 → 검증 못 한 캡처 경로를 내보내지 않음).

## 검증

- 웨이브마다 `pnpm typecheck`·`pnpm lint`·`pnpm vitest run`(최종 182 files, 1,393 passed), self-test 20/20, `pnpm verify`. 새 테스트는 수정 전 코드에서 실패 확인(Finder 입력, 5초 대기, 31분 전 요청, Return 힌트, Codex·Claude 재시도, 멈춤 계획, Codex 취소 뒤 같은 스레드·번호 전 취소, Gemini CLI 거절 기억, Codex 취소 뒤 준비된 예비, Claude 프로세스 유지, 부분 전사 폐기, 페이지 끝 스크롤, 멈춤 때 이름).
- `pnpm build:native`, 실창 `FREEDIVE_LIVE_REAL`·`FREEDIVE_LIVE_FRONT=1` 3/3·`FREEDIVE_LIVE_VOICE`·`FREEDIVE_LIVE_CLAUDE_INTERRUPT=1`.
- Wave 22: `pnpm cli -- browser-smoke`(실제 Chromium, 합성 페이지) 7묶음 통과, 오케스트레이터 테스트 5개 중 4개 이전 코드에서 실패, 승인 카드 변경으로 스튜디오 E2E 16/16(첫 실행 프로바이더 화면 1건은 부하 간헐, 단독·재실행 통과). `pnpm package:mac`로 배포판 재빌드(서명 없음, 헬퍼 3개가 `resources/bin`과 같음), 배포판에서 browser-smoke 7묶음·self-test 20/20.

## 남은 일

- 남은 속도 차이는 두뇌 응답 시간(위 표)이고, 그보다 빠른 길은 API 키 실시간(Gemini Live 1.31초, Freedive 설정은 Opensky와 같은 260 ms)뿐 — 키를 넣으면 바로 쓰임.
- 사용자 결정(12-22): 구독 바닥(Claude 1.6–1.8·ChatGPT 1.7–1.9·agy 2.1–2.7초)에서 마무리, Gemini API 키는 지금 넣지 않음 → Gemini Live 실측은 키가 생기면.
- 후보: Windows/Linux 컨트롤 값·비활성 표시, 가드레일에 막힌 이름용 작은 UI 용어집.
