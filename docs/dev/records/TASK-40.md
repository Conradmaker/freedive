# TASK-40 · Freedive 전반 디자인·기술·문서 연속 개선 루프

**상태:** 완료 · 2026-12-16
**커밋:** `2ef4424` (Loop 1), `6958047` (Loop 2), `e2ec13c` (Loop 3), `ce5a4c9` (Loop 4), `258cd99` (Loop 5), `c02a36c` (Loop 6), `f63652b` (Loop 7), `45dbb77` (Loop 8), `8318654` (Loop 9), `b80216f` (Loop 10), `f2cb86c` (Loop 11), `deaf0fe` (Loop 12), `d97a07a` (Loop 13), `05b7573` (Loop 14), `3ffccb9` (Loop 15), `b866a45` (Loop 16), `271665c` (Loop 17), Loop 18 문서·최종 검증 커밋

## 의도와 사용자 요구

- OpenAI Skydive 오픈소스 대안 Freedive의 실행 정체·크래시·UI 완성도 문제를 근본 해소하고, 디자인/사용성(1순위) → 기술 완성도(2순위) → 오픈소스 README·기술 문서·커밋 규격 순으로 연속 개선 루프를 완주한다.
- 디자인은 `x.com/_heyrico`·`acedesign.io` 원칙과 `affectui.com` Clean variant(`App Shell Inset`, `Chat Composer`, `App Directory`, `Workflow Monitor`, underline tabs)를 실측 참고하고, 960–1920px 데스크톱 반응형과 5개 언어 간결한 워딩을 검증한다.
- 기술은 `paseo`, `opensky`, `freefall`, `localdive`, `opendive` 5개 저장소와 커뮤니티 피드백을 반영하되 최소 코드·단순 흐름을 유지한다.

## 주요 결정과 구현 요약

- **Loop 1 (`2ef4424`) 코어 P0 결함 해소·멀티스텝 루프**: `orchestrator.ts` 최대 25스텝 자율 실행 루프 도입, `openai.ts` strict JSON Schema 변환·reasoning effort 적용, `gemini.ts` `part.thought` 필터링·`thinkingConfig`, `macos.ts` `CFStringRef` 수정(SIGSEGV 해소)·비동기 `activeApp` 캐시·`drag`/`releaseKeys`/`open-app` 수정, `TakeoverDetector` 승인 대기 무시, 전역 `Escape` 자기 자폭 차단, 3창 마이크/오디오 중복 실행 제거, `say`/`annotate`/`transcript.partial` 배선, `doctor.ts` 선택 프로바이더 오판 해소, `login-shell-env` stderr 분리.
- **Loop 2 (`6958047`) 프로바이더·실시간·모델 카탈로그**: `http.ts` 429/5xx 지수 백오프 재시도, `openai-realtime.ts` GA 오디오 이벤트·strict `act` 스키마, `resident-session.ts` 세션 스코프 abort·텍스트 응답 즉시 종료(30초 행 해소), 최신 모델 카탈로그 갱신, OpenRouter 비전 모델 필터링, `local-detect.ts` 로컬 서버(Ollama/LM Studio/llama.cpp/vLLM) 감지 모듈 추가.
- **Loop 3 (`e2ec13c`) 디자인 시스템·인셋 쉘·세션·번들 경량화**: `icons.ts` 직접 경로 매핑 및 미사용 affectUI 17종 제거(7,554→623모듈, 1.86MB→1.0MB, `-9,514`줄), neutral chrome + 인셋 화이트/다크 캔버스, 빈 히어로 Inspector 자동 접기, affectUI Clean 이중 레이어 컴포저, Inspector underline 탭, `ApprovalCard`/`ToolCallCard`/`ErrorCard` 정비.
- **Loop 4 (`ce5a4c9`) 전 화면·HUD·VoiceOrb 개편**: Providers affectUI `App Directory` 카드·3열 그리드·중복 CTA/링크 제거, Settings/Doctor Rico 보더 카드·v2 단일 저장·`auto` 언어 감지, Onboarding 중앙 집중 레이아웃, HUD 실시간 포인터 비콘·화살표 앵커 수정·유체 그라데이션 `VoiceOrb`, QuickPanel 창 높이 `184px` 최적화.
- **Loop 5 (`258cd99`) 5개 언어 번역 완성·상태 버그 수정**: `zh-ext`/`ja-ext`/`hi-ext` 134개 키 전량 번역, 힌디어 키릴 오타·일본어 배지 충돌·중국어 중복 제목·`formatDuration`·`hud.focusedField` 수정, 개발자 용어 제거, `MicCapture` 조기 종료 누수·`playback` resume/정지·승인 실패 롤백·`setup-store` 이중 초기화·`UsageMeter` 유휴 타이머 수정.
- **Loop 6 (`c02a36c`) 데스크톱 반응형 시각 QA**: 960–1920px 7개 해상도 × Light/Dark × EN/KO 자동 검사 및 실사 검수(콘솔 오류 0·오버플로 0·클리핑 0), 960px 승인 카드 겹침 해소·설정 가로 탭 전환·한국어 `word-break: keep-all`·스크린샷 갱신.
- **Loop 7 (`f63652b`) AX 그라운딩·로컬 감지 연결·정리**: macOS 비동기 캐시 JXA `visibleElements` 및 언트러스티드 펜스 그라운딩(보안/민감 창 제외), `END_UNTRUSTED_*` 펜스 제거 정규식 보완, `openai-compatible` 로컬 서버 자동 감지 연결, 미사용 `turn-adapter.ts` 제거.
- **Loop 8 (`45dbb77`) README·커밋 규격**: `README.md` 오픈소스 쇼케이스 전면 개편, `CONTRIBUTING.md`에 사용자 저장소 스타일 기반 커밋 규격 문서화, Electron E2E `.approval-reason` 계약 복원.
- **Loop 9 (`8318654`) 온보딩 2단계 Bento·다크 링크·CLI 카피**: Onboarding 2단계 2열 Bento + 언어 바, Settings › Shortcuts 내장 단축키 카드, Advanced About 경계선 정리, 5개 언어 `cliSubscriptionOnly` 오안내 수정, 다크 링크 대비 개선, `Button.tsx` `data-motion="reduced"` 준수.
- **Loop 10 (`b80216f`) 멀티스텝 원장·무변화 차단기·Realtime 사전 연결·드래그 HUD**: `orchestrator.ts` 실행 `stepLedger` 및 3회 연속 무변화 차단기(`stuck`), `audio.startListening` 시 비차단 `prewarmResidentRealtime()`, 포인터 드래그 가능한 HUD 캡슐(더블클릭 초기화).
- **Loop 11 (`f2cb86c`) 로컬 서버 원클릭·최대 단계 수·FormField 대비**: OpenAI-compatible 감지 로컬 서버 1클릭 저장 배너, Settings › Safety `maxStepsPerTurn`(1–25) 설정 및 5개 언어 번역, `FormField` 정적 힌트 페이드인 제거(WCAG AA 대비 레이스 해소).
- **Loop 12 (`deaf0fe`) Linux/Windows 드라이버·Safety 2×2·미사용 CSS 정리**: Linux X11 대소문자 KeySym 매핑·drag 중단 `mouseup` 보장·URL `open-app`·음수 좌표, Windows `MOUSEEVENTF_VIRTUALDESK`·`uint32` 스크롤 `>>> 0`·`GetCursorPos` 구조체·비-`cmd.exe` 직접 실행, Safety 2×2 균형 그리드, Onboarding H1 초기 포커스 링 제거, 미사용 CSS 185줄 삭제.
- **Loop 13 (`d97a07a`) 기술 문서 동기화**: `docs/architecture.md`, `docs/providers.md`, `docs/design-system.md`, `docs/validation.md`를 Loop 1–12 최신 상태와 일치하도록 갱신.
- **Loop 14 (`05b7573`) Electron 한국어 실사 QA 마감**: `orchestrator.ts` 정책 사유 `detailKey` 전달(ToolCallCard 영문 누출 해소), `Inspector.tsx` 프로바이더명 현지화, `ReadinessBar.tsx` 중복 설정 버튼 정리(1240px 한 줄 유지), `ModelPicker.tsx` 활성 프로바이더 범위 모델 탐색 수정(`Demo`에서 `CLI 기본값` 오표시 해소), `Button.tsx` `data-motion="reduced"` CSS 준수 및 E2E 스크린샷 갱신.
- **Loop 15 (`3ffccb9`) affectUI Clean 심화·Skydive 인터랙션**: Inspector Overview에 `Voice Session`식 6시계 스택 지연 바·800ms 예산 배지, Steps에 `Agent Trail` 연결 레일, OverlayHud에 `Computer Use` 글라이딩 커서+태그 배지 및 주석 hover `×` 닫기(`app-store` pointer 전파 수정 포함), 실행 중 `Agent Steering` 힌트, Session/QuickPanel `⌘D`/`Ctrl+D` 음성 토글 및 Shortcuts 카드 반영.
- **Loop 16 (`b866a45`) 로컬 프라이버시 실차단·Skydive Custom Instructions**: 전경 창이 사용자 제외 앱일 때 캡처·프로바이더 호출 자체를 차단(`code: 'excluded-app'`, 송신 0바이트), Settings › General에 `customInstructions`(1000자, `<<<USER_CUSTOM_INSTRUCTIONS>>>` 펜스) 추가, `TextArea` jsdom 가드 및 5개 언어 번역.
- **Loop 17 (`271665c`) 장기 루프 컴팩션·AX 정밀화·무의존 MCP 서버**: `compactStepLedger`로 10–25스텝 장기 원장 압축, macOS AX `help()` 폴백 및 근접 중복 제거, 외부 의존성 없는 JSON-RPC 2.0 `freedive --cli mcp` stdio 서버(읽기 전용·안전 정책 감사 4종 도구) 추가.
- **Loop 18 문서 동기화 & 최종 검증**: `README.md`, `docs/*.md`, `TASK-40.md` 최신화, Settings General/Shortcuts Light·Dark 실사 검수 및 전체 검증 완료.
- **버린 선택**: Codex CLI 모델 목록 임의 생성은 기존 정직한 카탈로그 계약(`tests/providers-cli/model-catalog.test.ts`)에 어긋나 기각; MCP 서버는 미승인 라이브 OS 입력 주입 없이 읽기 전용/정책 감사 도구로 한정해 안전 원칙 유지.

## 검증과 결과

- `pnpm verify`: 0 warnings, 0 errors (246파일), Vitest 72파일 681 passed / 2 skipped, `electron-vite build` 623모듈 ~219ms.
- `pnpm exec electron . --cli self-test --json`: 순수 JSON 출력, 17/17 시나리오 통과; `--cli mcp` live JSON-RPC 2.0 stdio 왕복 통과.
- `pnpm e2e`: Studio 14/14(axe WCAG AA 0 violations) + Electron 4/4 통과, 960–1920px 데스크톱 반응형 QA 0 issues.

## 관련 문서

- [README.md](../../README.md) · [CONTRIBUTING.md](../../CONTRIBUTING.md) · [docs/architecture.md](../architecture.md) · [docs/providers.md](../providers.md) · [docs/design-system.md](../design-system.md) · [docs/validation.md](../validation.md)
