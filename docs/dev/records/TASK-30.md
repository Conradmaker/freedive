# TASK-30 · Paseo·Opensky·Freefall 채택 재점검과 남은 고가치 기술 구현

**상태:** 완료 · 2026-12-16 · 구현 커밋 `ac06f1d`(캡처·음성·안전·로컬 명령), `2196c1a`(세션 가드·Realtime GA), `0ec86ab`(VAD 커밋 response.create) · base `bba2d2b`

## 의도와 사용자 요구·질문

- 사용자 지시: "getpaseo/paseo, saadkamal/opensky, walidboulanouar/freefall 저장소의 소스코드와 컨셉 + 로직들이 충실히 분석되고 착안되었는지 다시 한번 점검해서 최고의 Skydive 오픈소스 소프트웨어가 되어야 해." 품질 기준은 **1순위 완성도**.
- TASK-21/25/26/27 문서의 채택 주장과 실제 코드가 일치하는지 `file:line`으로 재감사하고, 세션 신뢰성·안전·응답성에 직결되는 미채택 항목을 구현한다.
- 전체 감사표(`file:line` 근거, 구현 결과, 보류 사유)는 공유 공간 `tasks/TASK-30/tech-adoption-audit.md`에 둔다.

## 감사 핵심 (문서 주장 대비 실제)

- **이미 실제 코드와 일치**: 로그인 셸 env 상속(`login-shell-env.ts:92,249`, `app/electron-app.ts:122`), 신뢰 실행 파일(`executable-resolution.ts:209`, `cli-runner.ts:345`), CLI env 허용목록(`cli-runner.ts:57,471,728`), 인증 분류(`cli-runner.ts:1003,1056,1101,1129`)와 fail-closed `unverified`(`registry.ts:617,820`), 모델 카탈로그(`model-catalog.ts:131`, `catalog.ts:209`), `checkBaseUrl`(`shared/base-url.ts:13`), `maskSecrets`(`event-log.ts:59`), Linux `basic_text` 거부(`secret-store-factory.ts:15-28`), 키 접두사 경고·호스트 변경 시 키 삭제(`store.ts:253,336-346`), 30초 TTL single-flight(`controller.ts:62,959-985`), 저장≠활성화(`store.ts:285-360`).
- **과장 정정 1 — "전역 승인 단축키"**: TASK-27 기록은 전역 CmdOrCtrl+Shift+Enter를 주장했지만 실제로는 `ApprovalCard.tsx:114,149`의 renderer window keydown뿐이었고 Electron `globalShortcut`은 Escape뿐이었다. main에 OS 전역 `CommandOrControl+Shift+Enter` 등록을 추가했다(`app/electron-app.ts:184-201`, 포커스 없을 때 pending approval 1회 승인, 중복 응답은 `orchestrator.ts:725-727`이 무시).
- **과장 정정 2 — 과거 emission 부재**: TASK-26/27이 reason/error 코드만 있고 emission은 보류했던 repeat/stuck/stale/post-check를 이번에 orchestrator에 연결했다. 다만 `verifiedAt` 별도 필드는 없고, 게이트에서 드롭된 프레임은 `capturedAt`을 갱신해 신선도를 유지한다(`capture-controller.ts:173-175`).
- **과장 정정 3 — 민감 제목 범위**: macOS `activeApp()`만 창 제목을 조회한다(`platform/macos.ts:477-503`). Windows/Linux 드라이버에는 `activeApp`이 없어 민감 제목 차단은 현재 macOS에서만 동작한다(`controller.ts:495`, `platform/types.ts:17`). AX 요소 라벨 기반 판정은 미채택.
- **미채택 확인**: 자기 UI 숨긴 캡처는 없고 `excludedSourceNames`로 소스 이름만 거른다(`capture-controller.ts:136-138`). 별도 승인 창(Opensky review) 대신 기존 승인 카드·HUD를 쓰며 크롭 미리보기는 유지한다(`ApprovalCard.tsx:242`, `capture-controller.ts:245`). 승인 타임아웃은 고정 24초가 아니라 기본 20초·설정 가능(`core/settings.ts:52,95`).
- **resident egress 이중 집계 수정**: `openai-realtime`은 `onProcessed` 집계를 건너뛰고 `forwardResidentAudio`만 오디오 초를 기록한다(`controller.ts:540-546,624-636`).

## 주요 결정과 이유

- **capture**: Freefall `ChangeGate`를 Freedive 해시 게이트에 보완했다. 96×60 회색 썸네일, 평균차 임계 1.5, 2초 하트비트(`frame-compare.ts:21,117-133`, `capture-controller.ts:75,144`). `diffFrames`는 타깃이 있으면 정확히 17×17 원해상도 패치를 비교하고(`capture-controller.ts:196-234`), 없으면 64×40 전체 비교를 한다. 패치는 디스크에 쓰지 않는다.
- **오케스트레이터 검증**: `FrameSource.diffFrames`가 있는 drive 모드에서만 가드를 켠다(기존 하네스·dry-run 계약 보존). 실행 후 새 스냅샷이 동일하면 120ms 뒤 재샘플하고, 여전히 변화가 없으면 `action.postCheck='unverified'` + 다음 좌표 액션을 `post-check-unverified`로 스킵한다(`orchestrator.ts:1662-1723`). 1.5초 넘은 프레임 또는 승인 후 85ms에는 대상 패치를 다시 비교해 `stale-target`으로 스킵하고 피드백을 다음 프롬프트에 넣는다(`orchestrator.ts:155,459-478,1542-1598`). 같은 무변화 뮤테이팅 플랜은 첫 반복 경고→다음 반복 스킵→전부 스킵 시 `stuck` 오류로 닫는다(`orchestrator.ts:1435-1456,1805-1834`). 완료 `verification`은 post-check 근거와 함께 fail-closed로 산정한다(`orchestrator.ts:1868-1882`). 좌표 대상이 있는 승인 액션은 승인 직후 85ms 대기 후 패치를 재검사한다(현재 클릭 등은 safe라 decision 층이 ask로 올린 경우에만 도달).
- **안전**: 파괴적 셸 명령 타이핑(POSIX·Windows, `$IFS`/백슬래시 정규화)을 `destructive`·pinned·1회 승인으로 분류하고 `hud.reasonDestructiveTyping`을 추가했다(`risk.ts:35-55,172-182`). 다국어 민감 창 제목은 NFKC/포맷문자 제거 후 검사해 `type`을 ask 없이 block한다(`risk.ts:62-73`, `safety-policy.ts:88-102`). 5개 로케일 키 추가, parity 테스트 통과.
- **음성**: `utterance.ts`에 30ms 창 -55 dBFS 무음 게이트, 노이즈 태그 정제, 다국어 정지어(EN/KO/JA/ZH/HI/AR/RU/FR/ES/DE 등)를 이식했다. STT 전사·부분 전사 모두 무음이면 호출하지 않고, 정지어는 새 요청으로 보내지 않으며 `onStopPhrase`로 세션을 멈춘다(`audio-controller.ts:155,231-240`, `controller.ts:567-574`).
- **로컬 명령**: Freefall `instant.py` 문법을 확장해 페이지 스크롤·`another`·탭 전환·줌·`press <chord>`·`again`/`a little more`(15초)·TASKY 가드를 지원한다(`local-commands.ts:30-43,156-346`). Freedive 스키마에 맞춰 페이지 이동은 30노치(상한 50), 클릭은 좌표 명령만 지원한다.
- **프롬프트**: 이전 턴 히스토리를 `<<<UNTRUSTED_HISTORY>>>` 펜스로 감싸고 마커를 제거하며, 내부 가드 피드백을 별도 섹션으로 넣는다(`prompt.ts:19-82`). Provider CLI들은 프롬프트만 받으므로 히스토리 주입 경로가 이 펜스로 닫힌다.
- **Realtime GA**: Opensky `realtime.js`에 맞춰 `output_modalities:['text']`, 2.1 모델 low reasoning, `audio.input` 24kHz/전사/server_vad(270ms·300ms·`create_response:false`·`interrupt_response:false`), `response.created`/`response.output_text.*`/`call_id` 파싱으로 교체했다(`openai-realtime.ts:41-182`). `create_response:false`에 맞춰 `audio_committed`에서 `requestResponse()`→`response.create`를 보낸다. 상주 세션은 350ms 프리페치(첫 프레임 즉시 업로드, 커밋 시 최신 프레임), 조기 액션 전달, call_id 중복 거부, 20라운드 상한, barge-in 시 응답 폐기, invalidate/세션 교체 가드를 가진다(`resident-session.ts:52-54,166-291`, `controller.ts:153-190`). 단 `handleResidentActions`는 no-op이고 일반 음성 턴은 one-shot `plan()` 경로를 타므로 resident action 실사용 브리지는 후속 과제다(`controller.ts:296-301,616-621`).
- **Codex app-server는 보류**: P2이며 장기 JSON-RPC 클라이언트·dynamicTools·MCP fail-closed 검증·turn/interrupt·실 CLI 검증이 필요해 단일 태스크에서 검증 없이 켜기에는 위험하다. 기존 `codex exec` 경로는 read-only·ephemeral·ignore-user-config·신뢰 실행 파일·env 허용목록으로 유지한다.
- **VoiceStrip 빈 히어로(D-14)는 보류**: 렌더러 레이아웃은 디자인 에이전트 소유이고 TASK-28 바이블에 음성 표면 사양이 없어 최소 hunk로도 충돌 위험이 있다. TASK-27 기록대로 후속 디자인 작업에 남긴다.

## 검증과 결과

- `pnpm verify`: typecheck 통과, oxlint 0 warnings/0 errors, vitest **55 files · 522 passed · 2 skipped**, build 성공(비차단 Vite dynamic-import 경고 1건).
- 신규 단위 테스트: `tests/core/frame-compare.test.ts`(6), `tests/audio/utterance.test.ts`(5), `tests/core/orchestrator-guards.test.ts`(7) + 기존 suites 확장(policy 16, local-command 16, audio-controller 7, frame gate 13, resident-session 11, realtime 10).
- Studio E2E **14/14**, Electron E2E **4/4** (`pnpm e2e:studio`, `pnpm e2e:electron`). 오프라인 self-test **17/17** (`pnpm cli -- self-test --json`).
- 라이브 스모크 1회/CLI (합성 이미지 + 읽기 전용 프롬프트, BYOK 없음): `pnpm cli -- smoke-cli --provider all --json` → Codex 8.9s `ok:true`, Claude 4.8s `ok:true`, Antigravity 60.0s `ok:true`. 요약만 기록했고 원문 출력·PII는 남기지 않았다.
- `self-test --live`(실제 데스크톱 입력)는 데스크톱 제어 권한·간섭 위험 때문에 건너뛰었다.

## 남은 일·후속

- Codex app-server 승격(P2), Gemini Live provider(P2, 별도 와이어), Ed25519/GitHub 업데이터(릴리스 인프라), AX 컨트롤 맵·요소 해석·복구 힌트·held 모디파이어·앱 노트(P2/v0.4)는 보류.
- 자기 UI 숨긴 캡처, 최초 프레임 capture-lost 상태, `verifiedAt` 명시 필드는 미구현. Windows/Linux `activeApp` 부재로 민감 제목 차단은 macOS 한정.
- VoiceStrip 빈 히어로 상태(D-14)는 디자인 후속.

## 관련 문서

- 공유 문서: `tasks/TASK-30/tech-adoption-audit.md`, `tasks/TASK-30/plan.md`, `tasks/TASK-26/opensky-freefall-analysis.md`, `tasks/TASK-21/provider-connection-audit.md`
- 코드·문서: `THIRD_PARTY_NOTICES.md`, `docs/dev/records/TASK-25.md`, `docs/dev/records/TASK-27.md`, `docs/dev/README.md`
