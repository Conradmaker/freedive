# TASK-50 · 100회 반복 고도화 (그라운딩·루프 속도·크로스플랫폼·프로바이더·음성·안전·UX)

**상태:** 완료 · 2026-12-20

## 요구

- 사용자(12-20): TASK-49(56회 개선)에 이어 100회 반복 루프를 추가 수행해 Freedive를 Skydive급 속도·정확도·음성 대화 완성도로 고도화.

## 주요 구현 (10개 웨이브, Iter 01–100)

- **W1 비전·그라운딩 (`c581010`)**: `inspect{x,y,width,height}` 영역 줌·다음 스텝 크롭 주입, `triple-click` 전 플랫폼/스키마/UI 배선, `diffGrayThumbs` `changedBoundingBox` 및 `stepLedger` 변경 영역 기록, `cleanAxLabel` 시크릿/OTP 제거, `hitAt` 사각형 히트테스트, `findBySpatialHint`, 즉시 `point to`/`가리켜줘` 명령.
- **W2 루프 속도·워크플로 (`3abb24f`)**: `isSystemAuthApp`(SecurityAgent/Keychain 등) 자동 입력 차단, `REFUSED_TURNS_LIMIT=3` 회로차단, Background `open-app` 힌트, `movesFocus` 포커스 복원 중복 제거, `60ms` 고속 키/스크롤 포스트체크·적응형 settle, 매개변수 음성 워크플로(`workflows.ts`), 지시대명사(`this`/`이거`) 포인터 요소 주입.
- **W3 크로스플랫폼 네이티브 (`4c189f0`)**: `native/ax-helper.swift` `focused{role,editable,secure,label}` 추가·재빌드 → 이미 포커스된 `SearchField`/`TextField` `fast_path` 타이핑 활성화, macOS 선택적 커서 빌림, Windows `SendInput` 자체 태그(`0x46524456`)·modifiers·그래핌/클립보드 타이핑·전면 창 조회, Linux modifiers·`activeApp`, 전 플랫폼 `paste.ts`, `PanelVisibilityGuard` 상태 머신.
- **W4 프로바이더 복원력 (`30c4da2`)**: `ProviderUsage.cachedInputTokens`, `http.ts` `retryAfterMs`/`warmHost`/SSE 주석 처리, OpenAI `luna`/`nano` minimal effort + 400 폴백, Anthropic 캐시 토큰·`output_config` 폴백, Gemini 3단계 `thinkingConfig` 폴백, OpenRouter 헤더·Ollama `keep_alive:10m`·`stream_options` 폴백, `model-advisor.ts`, `repairLocalVlmJson`, `ActionStream` `onSay`.
- **W5 음성·재생·바지인 (`245f9fb`)**: `playback.ts` 8ms GainNode 페이드아웃·30초 유휴 suspend, 다국어 방송/반복 음절 환각 필터, 180ms 지속 음성 바지인, 1.5초 중복 전사 디바운스, `LocalStt` 지연 진단, `ServerSpeech` 502/503 재시도·`ServerTts.warm()`, 음성 세션 승인(`approve-session`), 창/폴더/포인터 즉시 명령.
- **W6 Realtime 풀듀플렉스 (`7638130`)**: `RealtimeResidentSession` 멀티스텝 음성 도구 연속 실행(비요청 호출 차단 유지)·`latestUserTranscript` 스코프 전달·헬스 추적, OpenAI/Gemini Live/Duplex 실시간 토큰·캐시 집계, `toolCallCancellation`, Duplex 1초 버스트 프레임 병합, Realtime 단일 경로 `audio.level` RMS.
- **W7 프롬프트·메모리 (`3d82a14`)**: OS별 단축키 힌트, 밀집 AX 랭킹(`rankElementsForPrompt`), 2600토큰 동적 압축, Unicode BiDi 오버라이드 제거, 별칭 인식 `forApp`, 음성 메모리 조회/삭제(`parseForget`/`asksMemoryList`), 다국어 `quick-pick` 확장, 화면-비의존 모드 질의.
- **W8 안전·감사 (`724871b`)**: 승인 대기 중 전면 앱 전환 시 `stale-target` 중단, 금융/계정/초기화/로그아웃 클릭 위험 라벨 확장, Punycode/자격증명/외부 IP URL 핀 확인, AWS/Slack/Stripe/GitHub/JWT/PEM 마스킹, 한·일·중 `LocalDecider`, HiDPI `own-ui` 보정, `control-server` 경화, `EgressTracker` 캐시 토큰 집계.
- **W9 Studio UX·CLI (`5224f35`)**: `app-store` `audio.level` 델타 가드·`reducer` 300개 링버퍼, `Inspector` 캐시 히트율, `ApprovalCard` 음성/클릭 승인 배지, `ModelPicker` 속도 티어 배지, `Doctor` macOS 3종 헬퍼 점검, 5개 언어(`en`/`ko`/`ja`/`zh`/`hi`) 동기화, CLI `bench`(+4)·`self-test`(+3, 총 20개).
- **W10 E2E·스트레스·최종 검증**: `skydive-e2e-flow.test.ts`, `resilience-stress.test.ts`, `speed-benchmark.test.ts` 확장 및 전수 검증.

## 주요 결정 및 조정 (뒤집힌 선택 포함)

- **`auto` 바지인 에코 계약 유지**: 초기 `onSustainedVoice`를 `auto` 모드에도 연결했으나 `controller.test.ts`의 스피커 에코 무중단 불변식을 깨뜨려 `always` 모드 전용으로 한정(`auto`는 전사 에코 필터 유지).
- **`model-advisor` 토큰 경계**: 부분 문자열 `mini` 매칭이 `gemini-4.0-pro`를 `Ultra-fast`로 오분류해 구분자 경계 정규식으로 수정.
- **폴더 정규화 대소문자**: `open downloads`의 Freefall 벤치 계약을 유지하기 위해 `FOLDER_CANONICAL`을 소문자(`downloads`/`desktop`/`documents`)로 통일.
- **Realtime 지침 규칙 패리티**: `realtime-prompt.test.ts`의 `- ` 불릿 규칙 일치 계약을 유지하기 위해 음성 우선 지침을 단일 문단으로 배치.

## 검증

- `pnpm build:native`: `freedive-ax`, `freedive-names`, `freedive-speech` 3종 빌드 완료(Swift 경고 0).
- `pnpm verify`: `typecheck` 오류 0, `oxlint` 경고·오류 0(365파일), `vitest` **148 passed | 3 skipped (151파일), 1,231 passed | 6 skipped (1,237테스트)**, `electron-vite build` 통과.
- `pnpm cli -- self-test`: **20/20** 통과. `pnpm cli -- bench --no-write`: `frame.changed-bbox` 0.040ms, `element.hit-and-rank-150` 0.037ms, `prompt.split-and-sanitize` 0.004ms, `workflow.parse-and-compile` 0.003ms, `orchestrator.local-scroll-dispatch` 0.056ms.
- `pnpm e2e:studio`: Playwright Studio + axe **16/16** 통과(재생된 스크린샷 원복).
