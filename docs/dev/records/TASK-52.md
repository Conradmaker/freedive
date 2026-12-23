# TASK-52 · 레퍼런스 3종 전면 대조 및 실런타임 속도·음성·안전 전면 고도화

**상태:** 완료 · 2026-12-21 · 커밋 `c8728cf` `8a2bb15` `f1cb3a9` `a8e1837` `4b07887` `4b405b6`

## 요구

- 사용자(12-21): `open-skydive`(`ccca466`)·`freefall`(`67d3757`)·`opensky`(`8a1c1ec`, PR #565 `voice-request-recovery`)와 Freedive 차이를 정밀 분석하고, OpenAI Skydive처럼 대화만으로 빠르게 컴퓨터를 조작하지 못하는 근본 원인을 찾아 아키텍처·프로바이더/모델·음성·안전·프롬프트를 전면 개선.

## 근본 원인 진단 (실런타임 포렌식)

- **프로덕션 배선 결함**: `electron-app.ts` `guardedDriver`가 `refreshElements`·`pressElement`·`focusElement`·`focusedField`·`dispose`를 누락해 다단계 2..N턴 AX·`safeTextField`·직접 `AXPress`가 사문화. `controller.ts`가 `appBehindFreedive`를 미연결해 브라우저 웹 검색·단축키 가드가 미작동. `Ctrl+Space`가 `panelWindow.focus()`로 포커스를 빼앗아 첫 턴 AX/앱 문맥이 Freedive 자신을 읽고, macOS 메인 창 닫기 시 오디오 소유 창이 소멸.
- **캡처·다단계 폭포수**: 백그라운드 2fps 폴링이 변화 게이트 전 매번 JPEG+base64 인코딩, 미세 애니메이션(<2%)마다 `settledSnapshot` 4회×150ms 대기, 배치 `[click, type, done]`에서 이미 포커스된 클릭의 `unverified`가 추가 LLM 턴 유발, 중간 `say` TTS가 Step 2 블로킹, `cleanAxLabel`이 `"Passwords"`·`"API Keys"`·날짜 라벨까지 제거.
- **음성·Realtime 단절**: OpenAI Realtime `executeExternalPlan` 후 `response.create` 누락으로 2단계 멈춤, Gemini Live `inputTranscription` 비최종 델타 미누적으로 스코프 소실, 네이티브 음성 위 로컬 `say` 이중 발화, `autoListen` 턴 종료마다 마이크 차단, 조기 전사 실패/빈 응답 시 전체 발화 재시도 누락.
- **프로바이더·안전 마찰**: `streamingIntent` 중단이 `ClaudeResidentClient`를 `kill`해 ~5초 콜드 스타트 유발, `resolveProvider()` 매 호출 재생성으로 `warm()`/OpenRouter 캐시 초기화, `model-advisor`에 잘못된 ID(`codex-cli`)와 종료 모델 잔존, `AXSearchField` 검색 제출·스코프 내 `cmd+l` 과잉 승인 및 민감 창 붙여넣기(`cmd+v`) 공백.

## 구현 요약 (6개 웨이브)

1. **실런타임 배선·포커스·네이티브 AX (`c8728cf`)** — `wrapDriverWithEscapeGuard` 분리로 전체 `PlatformDriver` 메서드·`dispose` 전달 복구, `appBehindFreedive` 연결, `Ctrl+Space` 비포커스 패널(`focus: false`), macOS 메인 창 닫기 시 숨김+`backgroundThrottling: false`. `freedive-ax`에 `excludePid`·자식 텍스트 라벨·`transientRoots`·Chromium 첫 질의 60ms 재시도·1800노드 탐색 및 `NSRunningApplication.activate` 우선 적용.
2. **캡처·다단계 지연 제거 (`8a2bb15`)** — 백그라운드 폴링 변화 게이트 선행으로 미변화 시 JPEG+base64 생략, `settledSnapshot` 미세 반복 영역(<2%) 조기 탈출·Step 0 200ms 프레임 재사용, `[click, type, done]` 포커스 클릭 보정, 다단계 중간 TTS 비차단, `ControlNames` 64건 LRU 캐시, fast 전경 직접 `AXPress`·`namedControl`/`hitAt` AX 매칭, `cleanAxLabel` 정밀화.
3. **Realtime 다단계·지속 청취·바지인 (`f1cb3a9`)** — `ToolResultInput.continueResponse`로 OpenAI Realtime 다단계 연속(단일 완료는 침묵 종료), Gemini Live 델타 누적·AX 컨트롤 요약 첨부, `nativeAudio` 로컬 TTS 억제·120초 유휴 타이머 연장, `autoListen`/`asked`/`inDictation`/Realtime 연쇄 시 마이크 유지, `auto` 모드 비에코 부분/쉼 전사 즉시 바지인, `server` STT 불필요 1Hz 부분 업로드 차단, 영어 완결 끝표지 조기 종결, Realtime 프롬프트 라벨 그라운딩 명확화.
4. **프로바이더 안정화·캐싱 (`a8e1837`)** — `abortDestructive` 플래그로 `cli-claude` 투기 중단 보호, Claude·ACP 6종 전체 `textFirst: true` 확장, `resolveProvider()` 인스턴스 캐싱 및 세션 시작 `warm()`.
5. **고레버리지 명령·플레이북·안전 정밀도 (`4b07887`)** — 브라우저 지정 웹 검색(`find X on Chrome`/`크롬에서 X 찾아줘`), 복합 사전 실행(`parseLaunchFirst`: `"open Spotify and play lo-fi"` → 앱 즉시 실행 후 후속만 계획, 후속이 지역 명령이면 LLM 0회), Spotify·Discord·Figma·Linear·Zoom·KakaoTalk 플레이북 추가, `safeSearchField` 검색 Enter/제출 허용·스코프 내 `cmd+l` 허용·민감 창 붙여넣기 고정 확인.
6. **음성 요청 복구·모델 어드바이저 현행화 (`4b405b6`)** — Opensky PR #565 조기 전사 예외/빈 응답 시 전체 발화 1회 재전사, `model-advisor` 실제 ID(`cli-codex`·`cli-claude`·`cli-antigravity`) 및 현행 고속 모델 반영.

## 결정과 버린 선택

- `app-playbooks`에 Terminal을 추가하려다 기존 테스트(`appPlaybook('Terminal') === undefined`)와 충돌하고 터미널은 별도 고위험 경계라 제외.
- `VIEW_ONLY_SHORTCUTS`에 `cmd+r`/`cmd+[`/`cmd+k`를 전역 허용하는 안은 기존 안전 테스트(`policy.test.ts`) 및 터미널 `cmd+k` 위험을 고려해 기각하고 `safeSearchField`·스코프 내 `cmd+l`로 정밀 해소.
- 실행 중인 묶음 `.app`은 macOS TCC 권한 재요청을 피하기 위해 덮어쓰지 않음(기존 `TASK-51` 원칙 유지).

## 검증

- `pnpm build:native`: `freedive-ax`·`freedive-names`·`freedive-speech` 0 경고 빌드 및 `freedive-ax` `excludePid` 스모크 통과.
- `pnpm verify`: `typecheck` 0 errors, `lint` 0 warnings/0 errors (389 files), Vitest **160 passed | 8 skipped (168 files), 1,291 passed | 12 skipped (1,303 tests)** (+24 신규 테스트), `electron-vite build` 성공.
- `pnpm cli -- self-test`: **20/20 passed**, `pnpm cli -- bench --no-write`: resize 6.02ms / local-scroll 0.054ms / demo-turn 0.093ms.
- `pnpm e2e:studio`: **16/16 passed** (자동 재생성된 `docs/screenshots/`는 원복).
