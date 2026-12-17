# TASK-43 · Skydive 사용자 반응 기반 개선 루프

**상태:** 진행 중 · 2026-12-17
**커밋:** Loop 51 `b3831a4` (받아쓰기) · Loop 52 `27b4dcb` (작업 중 음성 교정) · Loop 53 `edb0b85` (README 듣기 비용) · Loop 54 `20468d9` (studio 마이크) · Loop 55 `3e006e7` (연속 실패 차단) · Loop 56 `66cc496` (opendive 대조·패널 승인 카드) · Loop 57 `39ca89b` (점검) · Loop 58 `89da99d` (클릭 라벨 승인) · Loop 59 `6fad2a3` (말하면서 동작) · Loop 60 `fdcbc4a` (스트리밍 실행) · Loop 61 `a025760` (API 제공자 스트리밍) · Loop 62 `a1a1934` (Claude CLI 스트리밍) · Loop 63 `6dded45` (960px 점검·계속 듣기) · Loop 64 `afdd780` (커서 이름표) · Loop 65 `3cb0ca2` (지연 요약·죽은 코드) · Loop 66 (직접 조작 버튼)
**이전:** [TASK-42](TASK-42.md) Loop 16–50 (Skydive 사실, 리뷰·X 반응, 설정·패널·온보딩 정리)

## 의도

- TASK-42에서 모은 Skydive 사용자 반응(X·HN·리뷰)을 하나씩 Freedive 기능으로 답한다. 1순위 디자인·사용성, 2순위 기술 완성도. 사용자 목표는 "토큰을 다 쓸 때까지 개선 루프".

## 근거로 쓰는 반응 (TASK-42 Loop 44·50)

- 비용: 분당 약 $2, 듣기만 해도 한도 차감 → Freedive는 로컬 STT, 세션 화면 수·토큰 표시.
- 기억 못함 → Loop 50 "다음에도 기억하기".
- 받아쓰기를 지시로 오해 → Loop 51.
- 데스크탑 전체를 봄 → Loop 46 앞 창만 보내기.
- 전면 점유로 멀티태스킹 불가 → Background 모드는 보류 유지(창 밖 캡처 필요).

## 루프

- **Loop 51 받아쓰기**: "동사: 내용"이면 내용을 문장부호까지 그대로 입력(모델 호출 없음). 동사는 dictate/type/받아써/입력해/入力/输入/लिखो, 콜론이 있어야만 받아쓰기라 지시와 구분됨. 콜론 없는 "dictate a reply…"는 그대로 모델로. 입력은 조기 시작에서 항상 보류(되돌릴 수 없음)라 말하는 도중 타이핑되지 않음, 승인 정책도 기존 type과 같음.
- **Loop 52 작업 중 음성 교정(버그)**: X 불만 "마이크가 말없이 꺼짐"을 따라가다 발견. 렌더러가 phase가 'listening'일 때만 마이크를 열어서, 실행 중(thinking/acting) 마이크를 눌러도 main만 듣고 오디오가 안 옴 → 음성 교정이 조용히 무시됨. 또 '지속 청취(autoListen)' 설정이 저장만 되고 어디서도 안 쓰임. 해결: main이 마이크를 열고 닫을 때마다 `mic` 이벤트 방송(`setMic`), 렌더러는 그 값으로 캡처·패널 마이크 표시. autoListen이 켜져 있으면 교정 후에도 열어 두고 작업이 끝나면 닫음.
- **Loop 53 README**: 비교표에 Listening 행 추가(Skydive는 듣기만 해도 한도 차감, Freedive는 기본 STT가 로컬 Whisper라 무료).
- **Loop 54 studio 마이크**: studio 브리지가 실행 중에도 phase를 'listening'으로 덮어써 실제 엔진과 달랐음 → 엔진처럼 쉬는 상태에서만 listening, 매번 `mic` 이벤트 방송. 패널에서 켜기/끄기 확인.
- **Loop 55 연속 실패 차단**: localdive `docs/modes.md`(done·fail·단계 한도·정지·연속 3회 실패에서 멈춤) 대조. Freedive는 화면 무변화 3회만 멈추고, 동작이 계속 실패해도 화면만 바뀌면 단계 한도(10)까지 모델을 다시 부름(비용) → 실패한 단계 3연속이면 `stuck`으로 종료. 수정 전 테스트는 10회 호출로 실패함을 확인.
- **Loop 56 opendive 대조**: 워크플로(이름 붙인 명령 묶음)는 가르치기, 승인 미리보기 크롭은 `targetCrop`, 로컬 명령은 즉시 명령으로 이미 대응. 패널 승인 카드가 넓은 컨테이너에서 `max-width:580px; margin:auto`로 가운데 떠 있음(실제 480px 창에선 문제없음) → compact는 폭을 꽉 채우게.
- **Loop 57 점검만**: freefall README 재대조(Guide·즉시 명령·로컬 Whisper·MCP·지연 기록) 모두 대응됨, 음성 답변은 Skydive처럼 기본 켬 유지. 패널 승인 버튼 흐림·오브 빈칸은 캡처 시점 문제(1.2초에 불투명도 1, 캔버스 픽셀 있음)라 수정 안 함.
- **Loop 58 클릭 라벨 승인**: 리뷰(ZDNET 요약, roo3): Skydive가 묻지 않고 CMS 글을 게시. Freedive도 클릭은 무조건 safe였음(좌표만 있음). opendive·freefall처럼 컨트롤 텍스트로 판단: 클릭에 선택 `label`(모델이 버튼 글자를 채움), 보내기·게시·결제류는 risky(묻기), 삭제류는 destructive(매번 묻기). 라벨 없으면 기존대로 safe라 속도 영향 없음. 타임라인·승인 카드·활동 기록도 "“Send” 클릭"으로 표시. 버린 선택: 클릭 지점 AX 조회 — 플랫폼별 구현·지연이 큼.
- **Loop 59 말하면서 동작(속도)**: 사용자 목표 보강 "대화만으로 빠르고 부드럽게, 코어는 레퍼런스 구조와 비슷하게". 루프 대기 점검: 동작 사이 60–280ms·단계 사이 150ms·스냅샷은 즉시 캡처라 작음. 큰 병목은 모델 답의 say를 TTS로 끝까지 말한 뒤에야 첫 클릭(음성 답변 기본 켬). → 뒤에 입력 동작이 있으면 말과 동작을 동시에(Skydive처럼), 말은 큐로 순서대로 겹치지 않게. ask는 기다림. 바뀐 테스트 3개는 "말하는 동안 대기"를 전제했던 것.
- **Loop 60 스트리밍 실행(속도)**: freefall "commands run as they stream"처럼 모델이 계획을 쓰는 중에 완성된 동작부터 실행. 제공자는 `onText`로 원문 조각만 넘기고, `ActionStream`이 `"actions":[` 안의 완성된 객체를 하나씩 꺼냄(문자열·이스케이프 처리, 항목별 검증, 8개 제한), `LivePlan`이 실행 루프에 다음 동작을 기다리게 함. 오케스트레이터는 "전체 답 vs 첫 동작" 경주 후 루프만 살아 있는 목록을 읽고, 끝나면 최종 계획으로 보정(놓친 동작 추가·토큰 기록·중간 오류 보고). 실시간(tool call) 제공자는 그대로. 1차: OpenAI 호환(Ollama·OpenRouter·LM Studio 등) SSE. 로컬 모델 서버가 없어 실제 스트림은 테스트로만 확인.
- **Loop 61 API 제공자 스트리밍**: OpenAI Responses(`response.output_text.delta`, 사용량은 `response.completed`), Anthropic(`content_block_delta`, 사용량은 `message_start`·`message_delta`), Gemini(`streamGenerateContent?alt=sse`, thought 파트 제외)도 같은 `onEvent`로 스트리밍. strict 출력의 null 필드는 파서에서 제거. - **Loop 62 Claude CLI 스트리밍**: `--include-partial-messages`로 구조화 출력 도구의 `input_json_delta`가 계획 JSON을 조각으로 흘림(실제 CLI로 확인: 3클릭 계획에서 첫 동작 2.74초, 종료 3.81초 → 약 1초 먼저 시작). CLI 프로세스에 실행별 `onStdout` 추가(웜 풀 유지). 실측에서 say가 동작 뒤에 오는 것을 발견 → 스트림이 끝난 뒤 늦게 온 say도 말함. Codex CLI는 `exec --json`이 완성된 메시지만 내보내 스트리밍 불가, 그대로.
- **Loop 63 960px 점검**: 세션·제공자·진단·설정 7개 섹션을 960×640에서 넘침·잘림 검사 → 없음. 대신 '지속 청취 (선택)'이 실제 동작(Loop 52: 말한 뒤에도 열어 두고 작업 끝나면 닫음)과 다른 설명이었고, 푸시 투 토크(기본 켬)와 함께 켜면 설정 정규화가 조용히 되돌림 → 이름 '계속 듣기'와 설명을 5개 언어로 고치고, 둘 중 하나를 켜면 다른 하나를 끔.
- **Loop 64 커서 이름표**: affectUI 컴포넌트 목록에서 Freedive와 가장 가까운 `computer-use`(Pro, 커서 따라다니는 이름표 + 진행 4/6 + Take over)·`voice-session` 확인. 이름표 실측(`ui-cpuc__flag`: #141416, 분홍→보라→파랑 그라데이션 테두리, 반경 9, 4px 9px, 12px 600, 커서에서 12/17px, 색 글로우)대로 오버레이 이름표를 맞춤. 이동 곡선도 같은 cubic-bezier, 길이는 빠른 동작을 따라가도록 260ms 유지(원본 720ms). 다음 후보: 패널에 '4/6 · 단계' 진행 표기와 Take over 버튼.
- **Loop 65 지연 요약**: affectUI `voice-session` 실측(큰 숫자 20/28 w500 -0.2px + 단위 12px 흐림, 막대 6px 반경 3·조각 반경 2·간격 2)대로 세부 정보 개요의 지연 요약을 맞춤. '디스패치' 같은 전문어를 '입력'으로(5개 언어). 렌더되지 않던 `LatencyPanel`·`BudgetEgressPanel`·`ActivityFeed`·`UsageMeter`와 그 문구 키를 지움(세션 헤더·패널이 이미 화면·요청·토큰을 보여 줌).
- **Loop 66 직접 조작**: affectUI Computer Use의 'Take over'를 패널 바닥에 추가 — 생각·실행 중에만 보이고 기존 `session.pause`를 부름(중지 아님), 일시 정지면 '다시 맡기기'로 재개. 문구 '제어권 가져오기/돌려주기'를 '직접 조작/다시 맡기기'로 줄임. 스튜디오 데모가 일시 정지를 무시하고 재개 시 대기로 가던 것도 엔진처럼 고침. 단계 표기 '4/6'은 계획이 흘러 들어와 총수를 미리 알 수 없어 보류.

## 남은 일

- 실제 창 확인: 앞 창 마스킹(Loop 46), 패널 끌기 기억(Loop 47).
- `safeStorage` 비동기 API 이전(비밀 저장소 전체 async 필요, 보류).
