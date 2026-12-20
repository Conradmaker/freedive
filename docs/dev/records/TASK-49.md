# TASK-49 · Freefall·Open-Skydive·Opensky 정밀 비교 분석 및 56회 반복 전면 개선

**상태:** 완료 · 2026-12-20

## 요구

- 사용자(12-20): `open-skydive`(v0.1.5)·`freefall`(v0.3.0)·`opensky`(v0.9.6) 3종과 Freedive를 정밀 비교해 OpenAI Skydive처럼 빠르게 동작하지 못하는 원인을 규명하고, 아키텍처·프로바이더/모델·음성·그라운딩·안전장치·프롬프트를 최소 50회 이상(56회) 반복 개선.

## 핵심 원인 진단 및 해결 (10개 커밋, 56회 반복)

- **W1 · 데드코드·스키마·캡처/검증·스트리밍·프롬프트 분리 (Iter 01–12)** — [`c0f46d9`], [`a779e80`], [`a66c8f0`]
  - `electron-app.ts`/`controller.ts`의 `AppleSpeech`(`freedive-speech`)·`sttServer` 누락 연결 복구 및 `ACTION_PLAN_JSON_SCHEMA`에 `element`·`GEMINI_PLAN_SCHEMA`에 `say`/`path`/`color`/`ttlMs` 동기화.
  - 24/7 유휴 4K 캡처 중단, `maxEdge` 직접 썸네일 캡처(9× 경량), 33MB 동기 SHA-1 제거, `WeakMap` 무디코드 `diffFrames`, 클릭 post-check 전체 프레임·활성 앱 폴백(870ms 거짓 실패 제거), 턴 종료 3중 캡처 및 비변이 액션 앞 대기 제거.
  - `ActionStream` 문자열 인식 파서·스트리밍 중 TTS 비차단, `early-start` 완료/부분 실행 시그니처 중복 실행 차단, `actions`-우선 JSON 및 `buildSystemPrompt`/`buildTurnUserPrompt` 분리, 6-clock 오프라인 벤치마크(`tests/perf/speed-benchmark.test.ts`) 추가.
- **W2 · 네이티브 macOS AX 그라운딩·고속 OS 조작 (Iter 13–21)** — [`e247422`], [`14c5bd7`]
  - 상주 Swift 헬퍼 `native/ax-helper.swift`(`freedive-ax`, 150개 컨트롤·`AXManualAccessibility` 웹 DOM·패스워드 차단·query RTT 1ms) 및 `MacOsAxClient` 구현, Background 직접 `AXPress`, 캡처+AX 병렬 실행(`observeWithElements`), `NSRunningApplication.activate` 포커스 복원.
  - 40자+ 비파괴 클립보드 붙여넣기(`paste.ts`), `Intl.Segmenter` 그래핌 타이핑+`kCGSessionEventTap` 격리, 손 이동 보존 커서 대여(`cursor-borrow.ts`), `click{modifiers}`·`type{element,clear,submit}`·근접 AX 스냅 추가.
- **W3 · 프로바이더 캐싱·추론 최적화·상주 CLI·가드 (Iter 22–33)** — [`4bc96dc`], [`0b67ae6`]
  - Anthropic `cache_control: ephemeral`·4.6 effort, OpenAI `instructions`/`store:false`/`prompt_cache_key`, Gemini `systemInstruction`·모델별 `thinkingConfig`(2.x=`0`, 3.0–3.7 Flash=`minimal`, 3.8/4.x=`low`), OpenAI-compatible system 분리·OpenRouter `reasoning:false`+400 폴백·DeepSeek `thinking:disabled`·스트림 usage, 전 HTTP/CLI 프로바이더 `warm()`, `OpenAiControlPicker`(`gpt-6-luna` `/v1/decisions`).
  - Codex app-server·Claude 상주 2..N턴 정적 프롬프트 중복 전송 제거, `StreamGuard` 중복 스트림 방어, 무화면 후속 대화(`conversation.ts`), `withMemory` 루틴 제외, `historyText` 실패/차단 결과 포함, `TrustedRouter` 프리셋 및 `streaming:true` 갱신.
- **W4 · 실시간 음성·풀듀플렉스·저지연 오디오/승인 (Iter 34–43)** — [`0260e3a`], [`72eae2e`]
  - Realtime WebSocket 연결 시 중복 로컬 STT 생략 및 음성 `act` 툴 호출을 `Orchestrator.executeExternalPlan`(전체 SafetyPolicy·승인·사후검증·`consumeVoiceTurn` 미요청 차단)으로 직결; Gemini Live 네이티브 24kHz PCM 출력·`MEDIA_RESOLUTION_MEDIUM`·단일 패스 리샘플링; `GeminiDuplexProvider`(`gemini-live-duplex-1`, 100ms 무음 keepalive, 자동 재연결) 구현.
  - 20ms `AudioWorklet` 캡처(`mic.ts`), 다운샘플링 안티앨리어싱(`vad.ts`), partial/early 경합 차단·strict-quiet 무효화·중국어 종결어, `control-names.swift` 예열 세션 재사용 및 `speech.swift` 포맷 캐싱(Swift 경고 0), `CloudTts` 60초 영구 WS 풀링(reasoning 제거), `voice-approval.ts`(160ms 암·`needsHandApproval` 가드)·paused 음성 재개 데드락 해소, 다국어 앱/스크린샷 명령 확장.
- **W5 · 안전 정밀도·하드닝 (Iter 44–51)** — [`a618b26`]
  - 탭/앱 전환 단축키 safe 분류, `right-click` 라벨 검사, Freefall `fast_path` 안전 단일행 입력, 한국어 앱/서비스 스코프 동기화, 제로폭 제거·확장 파괴 명령·비http(s) URI 고정 확인·5분 인메모리 분할 명령 버퍼.
  - macOS `CGEventSourceCounterForEventType` 전체 키 takeover 감지·8px 트랙패드 떨림 허용치, `SessionBudget` 토큰 집계·한도, 승인 후 라이브 AX 컨트롤 동일성 재검증, Drive 전용 더블-Escape, `plainNote` 챗 템플릿 토큰 제거.
- **W6 · 네이티브 빌드·UI 동기화·최종 검증 (Iter 52–56)** — [`3a02aa7`]
  - `SettingsScreen` 및 5개 언어(en/ko/ja/zh/hi) 로케일에 `decider:'openai'` 추가.

## 결정과 버린 선택

- 영어 일반 명령(`"click Save"`, `"open the mail app"`)은 Opensky #376 생각 멈춤 보호 테스트 계약을 지키기 위해 `soundsFinished` 조기 종결에서 제외하고, 중국어 종결어와 `AudioController` strict-quiet 무효화·partial/early 직렬화로 실지연을 단축.
- Realtime 미요청 서버 `act`는 `consumeVoiceTurn()`(실제 마이크 오디오 스트리밍+커밋 확인) 없이는 거부해 보안 불변식을 유지.

## 검증 및 실측

- `pnpm build:native`: `freedive-ax`·`freedive-names`·`freedive-speech` 3종 경고 0 빌드 (`freedive-ax` query RTT 1ms, active RTT 29ms).
- `pnpm verify`: `typecheck` 0 errors, `lint` 0 warnings/0 errors (351 files), `vitest` **137 passed | 3 skipped (140 files), 1,167 passed | 6 skipped (1,173 tests)** (+69 테스트), `electron-vite build` 성공.
- `pnpm cli -- self-test`: **17/17 passed**; `pnpm cli -- bench --no-write`: resize 6.16ms, validate 0.003ms, policy 0.002ms, local-scroll 0.051ms, demo-turn 0.097ms (p50).
- `pnpm e2e:studio`: **16/16 passed** (Playwright Studio + axe 접근성 스모크).
