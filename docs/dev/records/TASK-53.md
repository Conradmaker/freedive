# TASK-53 · 레퍼런스 3종 정밀 재해부 및 Freedive 실런타임 속도·음성·모델·안전 근본 개선

**상태:** 완료 · 2026-12-21 · 관련: [TASK-52](TASK-52.md) · 커밋: `e1c93d2`, `ab452c8`, `50879ca`, `700e565`, `0ae9ec8`, `a89b5d2`, `d1b4965`

## 요구

- 사용자(12-21): `open-skydive`(`ccca466`)·`freefall`(`67d3757`)·`opensky` v0.9.8(`c6f06e1`)과 Freedive의 기술 차이를 샅샅이 분석하고, OpenAI Skydive처럼 음성 대화만으로 빠르고 안정적으로 목표를 달성하지 못하는 근본 원인을 찾아 아키텍처·프로바이더/모델·음성·캡처/AX·프롬프트·안전장치를 전면 개선.

## 근본 원인 진단 및 개선 결과 (6개 웨이브)

1. **Wave 1 (`e1c93d2`) — 액션 우선 스트리밍 스키마·교착·워크플로**:
   - 원인: `ACTION_PLAN_JSON_SCHEMA`·`GEMINI_PLAN_SCHEMA`가 `say`를 앞에 두어 OpenAI/Gemini/CLI constrained decoding이 `ActionStream`의 첫 토큰 실행을 차단; `Orchestrator.runTurn`이 `try/finally` 밖 5곳에서 조기 반환해 `turnRunning` 영구 교착 가능; `delete workflow`가 `memory` 노트를 남겨 재시작 시 부활.
   - 조치: `actions` 선행 스키마·`propertyOrdering: ['actions', 'say']` 적용, `ActionStream` 깊이 기반 최상위 파싱 견고화, `runTurn` 전체 `try/finally` 보호, `forgetWorkflowNote` 영구 삭제 및 CLI `streaming: true` 정합.
2. **Wave 2 (`ab452c8`) — Realtime/Live 음성·TTS 실런타임 수술**:
   - 원인: 자연 종료 `tts stop`이 WebAudio 큐를 8 ms 만에 강제 절단; `Ctrl+Space`가 Realtime을 프리워밍하지 않아 1턴이 로컬 STT로 이탈; 승인/일시정지 음성이 Realtime 소켓으로 이중 유출; OpenAI Realtime이 이전 `input_image`를 삭제하지 않아 컨텍스트 누적; 어댑터 매 호출 재생성.
   - 조치: `TtsBridgeEvent.drain`으로 자연 드레인 vs 바지인 분리, 실제 PCM 재생 잔여시간 기반 `ttsTailUntil`, `session.start({ voice: true })` Realtime 프리워밍, 승인/일시정지 이중 라우팅 차단, 어댑터 캐싱·`onBargeIn` 중단·소켓 정리, OpenAI Realtime `keep_images=2` 삭제·`element` 제거·음성 지정, Gemini Live `NON_BLOCKING`·`260ms`·`SILENT` 및 `gemini-duplex` 빠른 실패.
3. **Wave 3 (`50879ca`) — 음성 끝점 잡음 면역·첫 글자 프리워밍·IPC 정리**:
   - `VadDetector` 260 ms 휴지기 이후 `<60ms` 클릭 잡음 면역, `LocalDecider` 공손 접두어(`please`/`just`) 정규화, 첫 키 입력 `session.warm`(3s 디바운스) 및 `ServerTts.warm()`, `audio.level` 60 ms 스로틀링, TTS 에코 시 `speechStarted` 억제, `QuickPanel` `keydown` deps 수정 및 비오디오 창 중복 프로바이더 프로브 제거.
4. **Wave 4 (`700e565`, `d1b4965`) — 지연 JPEG·Retina 줌·AX 정합·토글 의미 검증**:
   - `CaptureController` `diffOnly` 무인코딩 스냅샷 + 지연 `encodeFrame()`(stale/post-check/settle 중 JPEG 제거), `age >= 0` 수정, `windowSource` `maxEdge` 클램핑, Retina 원본 기반 `cropRegion` 960 px 업스케일.
   - `native/ax-helper.swift` 앱별 80 ms AX 타임아웃 및 2세대 핸들 보존, `MacOsDriver.refreshActiveApp()` 추가, `lookupControlNames` 10 s 음수 캐시, Step 0 `wordPick` AX 재사용, Step N+1 정착 후 AX 갱신, `key`/`type` 직후 180 ms 검증 프레임 재사용 및 AX 토글 `on/off` 의미 검증.
5. **Wave 5 (`0ae9ec8`) — 프로바이더 폴백 캐싱·상주 CLI 프레임 중복 제거·턴 단위 이력**:
   - `OpenAiProvider`에 `serviceTier`(`fastReplies`) 연결·`response.incomplete` 처리·400 폴백 캐싱; Anthropic(`output_config`)·Gemini(`thinkingConfig`)·OpenAI-Compatible(`stream_options`+`response_format` 동시 제거 루프) 400 폴백 인스턴스 캐싱; Codex/Claude 상주 세션 SHA-1 동일 프레임 업로드 생략; `Orchestrator.history`를 스텝 중복 대신 턴 단위 통합 저장.
6. **Wave 6 (`a89b5d2`) — 보안 공백 차단 및 음성 과마찰 해소**:
   - `secureFieldFocused` 시 `Cmd+V`/`Ctrl+V`/`Shift+Insert` 붙여넣기 하드 차단 및 승인 후 비밀번호 필드 재검사, `type` 베어 도메인(`evil.com`) 스코프 검사(이메일 제외), 제외 앱·정책·승인 후 앱 전환에 실시간 `refreshActiveApp()` 적용, 배치 `[click SearchField, type, Enter]` 필드 역할 전파, `risky-only`에서 안전한 단일 `wordPick` 핸즈프리 허용(번호 선택·위험 라벨·`ask` 모드는 기존 승인 유지).

## 주요 결정과 버린 선택

- **짧은 영어 명령 `sentence-end.ts` 강제 변경 보류**: 기존 회귀 계약(`voice-flow-wave3.test.ts`: `open the mail app` / `click Save`는 `false`)과 느린 화자 끊김 방지를 위해 `sentence-end.ts`는 유지하고, 대신 VAD 중간 잡음 면역·공손어 프리픽스 조기 시작·첫 키 입력 프리워밍으로 체감 지연을 해소.
- **스크롤 후 180 ms 프레임 재사용 제외 (`d1b4965`)**: macOS 관성 스크롤은 60 ms 이후에도 애니메이션이 이어질 수 있어 `scroll`은 2회 adaptive settle을 유지하고 `key`/`type` 직후에만 180 ms 검증 프레임 재사용을 적용.
- **`CLICK_NAMED` vs `wordPick` 승인 분리**: 기존 테스트(`Archive 눌러줘`가 `risky-only`에서 확인 요청)와 번호 오인식 방어(`hud.reasonNumberPick`)를 유지하면서, 전체 라벨이 유일 일치하는 안전한 `wordPick`만 `risky-only`에서 LLM 클릭과 동일한 수준으로 핸즈프리 즉시 실행.

## 검증과 결과

- `pnpm build:native`: `freedive-ax`·`freedive-names`·`freedive-speech` 빌드 완료 + `freedive-ax` `active` JSONL 스모크 통과.
- `pnpm verify`: `tsc --noEmit` 0 errors, `oxlint` 0 warnings / 0 errors (395 files), Vitest **166 passed / 8 skipped (174 files)** · **1,314 passed / 12 skipped (1,326 tests)** (+23 신규 회귀 테스트), `electron-vite build` 통과.
- `pnpm cli -- self-test`: **20/20 passed** · `pnpm cli -- bench --no-write`: 전 17개 마이크로벤치 정상(`local-command.parse` p50 0.003 ms, `vad.1s-audio-16k` p50 0.140 ms, `orchestrator.local-scroll-dispatch` p50 0.058 ms).
- `pnpm e2e:studio`: **16/16 passed** (다크/라이트·컴팩트·온보딩·프로바이더·오버레이·axe 접근성 포함).

## 남은 일 (실기기 수동 확인)

- 실제 OpenAI Realtime·Gemini Live 키 및 마이크/스피커 환경에서 장문 TTS 자연 드레인·바지인·`Ctrl+Space` 첫 턴 지연을 실측 확인.
- macOS 접근성 권한이 부여된 실제 Electron 앱에서 `freedive-ax` 2세대 핸들 보존 및 Chrome/System Settings 멀티스텝 체감 속도 확인.
