# Freedive v0.1.0 UX·기능·국제화 감사와 v0.2 개편 요구사항

작성: 2026-12-15 · 대상: `freedive@0.1.0` (commit `e9c8416`) · 범위: 렌더러 화면 전체, 메인 프로세스 provider·권한·IPC, 스크린샷 13장, 테스트·문서 대조 · 실행: 오프라인 로컬(typecheck·단위테스트 재실행, 실제 API/CLI 과금 호출 없음, 소스 무수정)

표기 규칙: **[검증됨]**은 코드·스크린샷·테스트 실행으로 확인한 결함/사실, **[제안]**은 v0.2 설계 판단이다. 파일 경로는 저장소 기준 상대 경로다.

---

## 0. 요약: "엔진은 탄탄하고, 제품 껍질이 얇다"

사용자 지적("디자인이 이상하고 provider 설정이 어색하며 완성도와 동작이 낮다, Skydive 이해가 얕다")을 코드와 스크린샷으로 대조한 결론은 다음과 같다.

1. **엔진·안전 코어는 v0.1치고 완성도가 높다.** 타입 체크 0 오류, 단위·통합 테스트 201개 전부 통과(이번 감사에서 재실행 확인), 승인 scope 정책(파괴적 행동 once 고정), secure field 차단, egress ledger, 0700/0600 저장, safeStorage write-only 키가 실제로 구현돼 있다. 문제는 이 코어를 감싸는 **제품 표면(product surface) — 온보딩, provider 설정, 상태 가시성, 복구 UX, 언어 지원 — 이 데모 수준에 머문다**는 점이다.

2. **"동작이 안 된다"의 상당 부분은 버그가 아니라 상태 비가시성이다.** 권한이 거부돼도 메인 화면은 아무 말도 하지 않고, provider가 "Ready"라고 말해도 실제 호출은 키 오류로 실패하며, STT는 영어 고정이라 한국어 발화가 깨진다. 사용자는 원인을 Doctor 화면까지 파고들어야 알 수 있다.

3. **Provider 설정이 어색한 이유는 구조적이다.** 설정(model/baseUrl/cliPath)이 provider별로 분리되지 않았고, 모델 목록이 닫힌 하드코딩이며, CLI 경로는 저장해도 다시 보이지 않고, 상태 체크는 키 존재만으로 "Ready"를 선언한다. 카드 9장과 상세 폼이 모든 provider에 같은 무게로 나열돼 있어 BYOK와 구독 CLI의 차이가 드러나지 않는다.

4. **국제화(i18n)는 기반 자체가 없다.** 로케일 설정·키 체계·번들 폰트가 모두 없고, UI 문자열 약 183행(추정)이 하드코딩돼 있으며, 날짜·숫자 포맷은 시스템 로케일에 암묵 의존한다. 5개 언어(en/zh/ja/ko/hi) 지원은 문자열 번역 작업이 아니라 아키텍처 신설 작업이다.

5. **Skydive 대비 격차는 UX 패러다임 차이**다: 스트리밍 의도 반영(streaming intent), 행동 중 지속 관찰, 말로 끼어들기(steer), 음성↔텍스트 단일 세션 혼합, 화면 위 협업 오버레이 같은 "실시간 copilot" 경험이 Freedive에는 요청-응답 턴 루프 + 사후 승인 카드 수준으로 축소돼 있다. 기존 리서치(`docs/research/skydive.md`, `docs/research/competitors.md`)는 이를 이미 정리하고 있었으나 제품 요구사항으로 번역되지 않았다.

v0.2는 엔진 재작성이 아니라 **제품 표면의 재설계**가 핵심이다. 아래에 화면별 결함 목록(§2), 횡단 결함(§3), "동작 안 됨" 원인 규명(§4), 개편 요구사항(§5), 우선순위 백로그와 체크포인트 계획(§6)을 정리한다.

### 가장 먼저 고쳐야 할 10가지 [전부 검증됨]

| # | 결함 | 핵심 근거 |
|---|---|---|
| 1 | 권한 거부 상태가 메인 UI에 표시되지 않음 | `permissions.get`은 init 1회만 호출(`src/renderer/src/store/app-store.ts:219`), 새로고침 버튼은 온보딩에만(`OnboardingScreen.tsx:87`) |
| 2 | Screen Recording 권한을 앱 안에서 요청할 길이 없음 | 거부 시 `canRequest=false`가 돼 Request 버튼이 사라지고 힌트 텍스트만 남음(`src/main/app/platform-info.ts`, `OnboardingScreen.tsx:110-114`) |
| 3 | Provider 상태가 거짓 "Ready"를 보고함 | BYOK는 키 존재만으로 ready(`src/main/providers/registry.ts`의 `checkProviderStatus`), compatible는 baseUrl만으로 ready, `unauthenticated`는 타입에만 있고 생성자가 없음 |
| 4 | CLI 경로를 저장해도 다시 표시되지 않음 | `SettingsView`에 `cliPath`가 없어 `ProvidersScreen`이 cast로 읽은 값이 항상 `undefined`(`src/shared/bridge.ts`, `ProvidersScreen.tsx:77-82`) |
| 5 | 모델/baseUrl/cliPath가 provider별로 분리되지 않음 | `FreediveSettings` 단일 필드(`src/main/core/settings.ts`), 전환 시 덮어쓰거나 소실됨 |
| 6 | 커스텀 모델 입력 불가, CLI는 선택지 1개인 드롭다운 | descriptor `models` 하드코딩(`src/main/providers/cli/codex.ts:14` 등), compatible도 고정 3개뿐 |
| 7 | 키 저장 실패가 성공 토스트로 표시됨 | safeStorage 불가 시 warning만 쌓고 view 반환, 컨트롤러가 warning을 버림, 화면은 무조건 성공 메시지를 띄움(`src/main/settings/store.ts`, `ProvidersScreen.tsx:103-110`) |
| 8 | STT 언어가 `'en'` 고정 | `src/main/audio/stt.ts:43` — 한국어/일본어/힌디어 발화 전사 불가 |
| 9 | 좁은 창에서 Inspector(예산·egress·지연·활동)가 통째로 사라짐 | `@media (max-width: 980px)`의 `display:none`(`src/renderer/src/styles/app.css`), 접을 수 있는 대체 UI 없음 |
| 10 | 로케일 설정 자체가 없음 | settings 스키마에 locale 없음, `src/renderer/index.html`의 `lang="en"` 고정, `Intl.*` 사용처 0건 |

---

## 1. 감사 방법과 한계

- **읽은 것**: `src/renderer/src` 화면 6종(`Session/Providers/Settings/Doctor/Onboarding/OverlayHud`)과 컴포넌트 7종, 스토어(`app-store.ts`, `reducer.ts`), `src/shared/*` 계약, `src/main/app/*`(controller/electron-app/doctor/platform-info), `src/main/providers/*`(registry, turn 4종, CLI 3종+runner, realtime), `src/main/settings/store.ts`, `src/main/capture/*`, `src/main/audio/stt.ts`, `src/main/core/orchestrator.ts`(부분), `src/renderer/src/styles/{tokens,app}.css`, `e2e/studio.spec.ts`, `e2e/electron.spec.ts`, `tests/ui/*`, `docs/{architecture,providers,validation}.md`와 기존 리서치 3종.
- **실행한 것**: `pnpm typecheck`(0 오류), `pnpm test`(201 passed, 21 files) — 2026-12-15 이 머신에서 재실행. Playwright E2E는 재실행하지 않았고(빌드+브라우저 기동 필요), 기존 스크린샷 13장을 코드와 대조했다. 실제 API/CLI 과금 호출, 실제 마이크·캡처·입력 라이브 검증은 하지 않았다.
- **한계**: Electron 실앱의 TCC 권한 부여 상태, Windows/Linux 실기기 동작, 실제 음성 세션은 범위 밖이다. `docs/validation.md` §7·§10이 이미 명시하듯 v0.1의 실경로(권한 있는 캡처/입력)는 라이브 검증되지 않았으므로, "동작 안 됨"의 원인은 코드 근거로만 확정한다.

---

## 2. 화면별 감사

### 2.1 온보딩 / 권한 (OnboardingScreen, platform-info)

**현재 모습**: 단일 스크롤의 카드 3장(Permissions / Provider / Safety defaults) + 하단 "Start in Dry run" 버튼. 단계(step)·진행 표시·검증 게이트 없음. 스크린샷 `docs/screenshots/onboarding-light-1440.png`(전부 granted)와 `docs/screenshots/electron/packaged-onboarding.png`(screen/accessibility denied)로 대조했다.

**[검증됨] 결함**

1. **권한 상태가 온보딩 이후 사라진다.** `permissions`는 store init에서 1회 로드되고(`app-store.ts:219`), 갱신 경로는 온보딩의 Refresh 버튼과 `requestPermission` 후 자동 새로고침뿐이다(`app-store.ts:385-402`). 온보딩을 마치면 Session/Header/Sidebar 어디에도 권한 배너·준비(readiness) 표시가 없다. 거부된 상태로 세션을 시작하면 캡처 실패의 원인을 화면에서 알 수 없다.
2. **denied된 마이크·화면녹화는 사용자가 할 수 있는 행동이 없다.** macOS에서 microphone은 `not-determined`일 때만 `canRequest=true`이고, screen은 `canRequest = status !== 'granted'`이나 실제 요청은 시스템 설정 창을 여는 것뿐이다(`src/main/app/platform-info.ts`의 `requestPermission`). denied 화면녹화에서는 Request 버튼이 설정 앱을 열지만, 돌아와서 "다시 확인"을 누를 동선이 온보딩 Refresh뿐이다.
3. **온보딩이 게이트가 아니다.** `dismissOnboarding`은 `onboardingComplete: true`만 기록하고(`app-store.ts:440-442`), 권한·provider가 준비돼 있지 않아도 "Start in Dry run"으로 통과한다. Dry run 기본값 설계상 의도된 동작이긴 하나, 이후 Drive 모드로 전환할 때 권한 재확인이 없어 사용자는 실패를 런타임에 처음 겪는다.
4. **Provider 카드는 현재 선택값만 보여준다.** 카드의 제목은 provider id 문자열 그대로(`status?.providerId ?? settings.providerId`)이며, 어떤 키/CLI가 필요한지, 왜 demo인지 설명이 없다. "Choose provider"는 Providers 화면으로 이동할 뿐 온보딩 흐름으로 돌아오지 않는다(`OnboardingScreen.tsx:130-140` 부근, `App.tsx:211`의 `showOnboarding` 조건이 providers/doctor 화면을 예외 처리).
5. **플랫폼별 차이를 UI가 설명하지 않는다.** Windows/Linux에서는 `getPermissions`가 screen/accessibility를 무조건 `granted`로 반환한다(`platform-info.ts`). Windows의 미디어 권한, Linux의 X11/Wayland 차이(캡처 불가 시 dry-run 폴백)가 온보딩에 드러나지 않는다.
6. **권한 행의 `settingsHint`가 텍스트만 제공된다.** macOS 설정 경로(`System Settings → Privacy & Security → Screen Recording`)를 클릭해 열 수 없고, 복사도 안 된다. 스크린샷(packaged-onboarding)에서는 힌트가 회색 작은 글자로만 보인다.

**[제안]** §5.1 참조 — 스텝형 위저드 + 메인 창 지속 배너.

### 2.2 세션 메인 / 빈 상태 / 완료 / 에러 (SessionScreen, Timeline, Inspector)

**현재 모습**: 히어로 오브 + 제안 칩 5개(빈 상태) → voice strip + 타임라인 + 승인 슬롯(활성 상태), 우측 Inspector에 Budget/Egress/Latency/Activity. 스크린샷 `session-hero-light-1440.png`, `session-approval-light-1440.png`, `session-done-light-1440.png`로 대조했다.

**[검증됨] 결함**

1. **에러 상태의 전용 UI가 없다.** `phase === 'error'`인 경우 voice strip은 분기에서 기본값("Ready for the next instruction")으로 떨어지고, 에러 본문은 Timeline의 `tl-error` 행에만 쌓인다(`SessionScreen.tsx` voice-strip 분기들, `Timeline.tsx`의 error 케이스). 재시도 버튼, Settings 열기, Doctor로 이동 같은 복구 액션이 없고, 에러가 뜬 뒤 phase가 idle로 돌아오면 사용자는 "왜 실패했는가"를 타임라인 위쪽으로 스크롤해야 찾을 수 있다 [부분 검증: voice-strip 분기 코드는 확정, 실제 error phase 전이 타이밍은 미실행].
2. **완료 직후 표시가 혼선이다.** `session-done-light-1440.png`에서 헤더 배지는 `Acting`, voice strip은 "Acting…"인데 타임라인 하단에는 완료 요약("Reply drafted and sent.")이 있다. voice-strip 로직이 `thinking/acting`을 `lastSummary`보다 우선하기 때문이다(`SessionScreen.tsx`). 파일명과 화면이 어긋나는 것은 studio 시나리오 타이밍 탓일 수 있으나, 분기 우선순위 자체는 결함이다.
3. **Inspector가 좁은 창에서 증발한다.** `@media (max-width: 980px)`에서 `.inspector { display: none; }`(`app.css:3163`). 창 최소 너비 1000px(`electron-app.ts:234`)라 실제로는 1000~1120px 구간에서 Inspector(280px)가 본문을 압박하다가 그 이하에선 예산·egress 같은 핵심 신뢰 정보가 사라진다. 접기/펼치기 토글이 없다.
4. **예산 표시의 정확도 문제.** Budget 패널은 `egress.startedAt`이나 타임라인 첫 항목으로 경과 시간을 추정한다(`Inspector.tsx`의 `BudgetEgressPanel`). 모델이 실제로 프레임을 보낸 시점과 사용자 체감 시작점이 다를 수 있고, "0:00 of 30:00"이 세션 시작 후에도 갱신되지 않는 구간이 스크린샷(session-approval)에 그대로 보인다(3 frames/1 request인데 elapsed 0:00).
5. **자동 스크롤이 강제된다.** `session-body`는 timeline 길이·phase·approval이 바뀔 때마다 `scrollTo({behavior:'smooth'})`로 맨 아래로 이동한다(`SessionScreen.tsx` useEffect). 사용자가 과거 로그를 읽는 중에도 끌어내린다. "맨 아래에 있지 않으면 새 항목 배지" 패턴이 없다.
6. **제안 칩이 demo 전용 문구를 노출한다.** "Send the email — shows the approval flow", "scroll down — local, zero model calls" 같은 힌트는 studio/demo 맥락의 설명이다. 실제 provider로 전환해도 동일한 칩이 남는다. "Summarize this page"는 화면 내용이 없을 때도 전송된다.
7. **헤더의 Drive 전환에 확인이 없다.** Dry run/Drive Segmented를 한 번 클릭하면 즉시 `settings.mode`가 바뀐다(`SessionScreen.tsx`, `app-store.ts:setMode`). Drive 경고 `InlineNotice`는 본문 상단에 뜨지만 모달·확인·되돌리기가 없다. 권한(accessibility)이 없는 상태에서 Drive로 바꾸면 실패가 조용히 일어난다.
8. **"New" 버튼이 세션을 리셋하며 맥락을 잃는다.** `newSession`은 stop + 로컬 reset만 한다(`app-store.ts:312-323`). egress/budget은 유지되나(`resetForNewSession`이 둘을 보존) 왜 보존되는지 UI 설명이 없다.

**[검증됨] 잘 된 점**: 타임라인은 `role="log"` + `aria-live="polite"`, interim transcript 교체 로직(reducer `assistant-interim`), action upsert가 테스트로 고정돼 있다. 히어로의 오브 애니메이션은 `prefers-reduced-motion`을 존중한다.

### 2.3 승인 카드 / 오버레이 HUD (ApprovalCard, OverlayHud)

**현재 모습**: 메인 화면 타임라인 하단 슬롯 + 투명 오버레이 창 하단 캡슐 위 카드. 위험도 배지, 카운트다운 바, Deny / Allow for session / Always allow / Allow once 버튼. 스크린샷 `session-approval-light-1440.png`, `hud-approval-studio.png`, `electron/hud-approval.png`로 대조했다.

**[검증됨] 결함**

1. **키보드 승인이 사실상 불가능하다.** 카드는 `tabIndex={-1}`로 카드 자체에 포커스를 주지만(`ApprovalCard.tsx` useEffect) 첫 버튼으로 이동하지 않고, Enter/Y/N 같은 숏컷도 없다. Esc는 전역 핸들러가 Deny로 처리한다(`App.tsx`) — 키보드로 "허용"할 방법이 없다. 위험한 행동일수록 빠르게 허용/거부해야 하는ิตย์, 마우스 필수 UX는 이 제품의 핵심 흐름과 충돌한다.
2. **HUD에 같은 승인 액션이 두 번 표시된다.** `OverlayHud`는 `ApprovalCard(compact)` 아래에 Deny/Allow once 퀵 버튼을 별도로 렌더링한다. 스크린샷(hud-approval-studio)에서 카드 내부 버튼과 하단 퀵 버튼이 중복된다. compact 카드에는 scope 버튼이 빠져 있어 메인 화면과 동작이 다르다.
3. **카운트다운이 이중 타이머로 리렌더된다.** ApprovalCard는 120ms, HUD는 200ms 간격으로 `setNow`를 호출해 카드 전체를 다시 그린다(`ApprovalCard.tsx:28`, `OverlayHud.tsx:96`). 초 단위 숫자만 필요하므로 250~500ms 간격 + 숫자 정밀도로 충분하고, 매 틱 카드 리렌더는 불필요하다.
4. **오버레이가 승인을 놓칠 수 있다.** 오버레이 창은 `setIgnoreMouseEvents(true, {forward:true})`가 기본이고, `approval.request` 수신 시에만 interactive가 된다(`controller.ts` handleEvent → `electron-app.ts:setOverlayInteractive`). 사용자가 직접 오버레이에 마우스를 올려도 `onMouseLeave` 가드 때문에 승인 외 상황에서는 다시 click-through가 된다(`OverlayHud.tsx:128-132`). 승인 카운트다운 만료 시 자동 거부는 되나, HUD 캡슐의 phase/headline이 `describeAction`으로만 표시돼 "무엇을 승인하는지"가 캡슐만으로는 부족하다.
5. **주석(annotation) 피드백이 약하다.** HUD 주석은 circle/box/point/label만 렌더링하고 arrow는 기본값(default → null)으로 누락된다(`OverlayHud.tsx` AnnotationLayer). 등장 애니메이션(`annot-in`)은 있으나 사라짐(clear) 전환이 없어, 주석이 갑자기 사라진다.

### 2.4 Provider 설정 (ProvidersScreen, registry, store) — 핵심 불만 영역

**현재 모습**: provider 9장 카드 그리드 + 하단 상세 카드(Model/API key/Base URL/CLI path 필드). 스크린샷 `providers-light-1440.png`로 대조했다.

**[검증됨] 결함** (감사 10대 결함 중 5개가 여기 해당한다)

1. **상태 체크가 정직하지 않다.** `checkProviderStatus`(`registry.ts`)는 BYOK provider에 대해 API 키 존재 여부만 보고 `'ready'`를 반환한다. 잘못된 키도 Ready로 표시되고, 실제 실패는 턴 실행 시점에야 드러난다. `openai-compatible`은 baseUrl 설정만으로 ready(연결·인증·모델 확인 없음). `unauthenticated` 상태값은 `ProviderStatusInfo`와 `ProviderStatus` 타입에만 존재하고 생성하는 코드가 없다 — ProvidersScreen의 "Sign in needed" 라벨(ProvidersScreen.tsx statusLabel)은 영원히 표시되지 않는다. CLI 체크는 binary 존재+버전만 확인(`checkCliBinary`)해, 미로그인 상태도 "CLI missing"으로 뭉뚱그려지거나 ready로 보고된다.
2. **자격증명 종류에 맞는 입력이 구분되지 않는다.** `needsBaseUrl = selected.id === 'openai-compatible' || isHttp`라 모든 HTTP/Realtime provider에 Base URL 필드가 항상 노출된다(placeholder `https://api.example.com/v1`). OpenAI에 base URL을 넣으면(mistyped) 의도치 않게 엔드포인트가 바뀌지만 경고가 없다. 반대로 compatible에 필요한 키는 `requiresApiKey: false`라 키 입력란이 숨겨져, Ollama/OpenRouter처럼 키가 필요한 로컬 서버를 쓸 수 없다.
3. **CLI path가 저장돼도 화면에 돌아오지 않는다.** `SettingsView`에 `cliPath` 필드가 없는 반면 ProvidersScreen은 `(settings as unknown as { cliPath?: string })` cast로 읽는다(`ProvidersScreen.tsx:77-82`). 저장 후 화면을 벗어나 돌아오면 필드가 비어 있어, 사용자는 경로를 저장했는지 알 수 없다. 파일 탐색기/경로 검증("이 파일이 실행 가능한가")도 없다 — 문자열을 타이핑해 Save를 눌러야 한다.
4. **설정이 provider별로 분리되지 않았다.** `FreediveSettings`에는 `providerId` 하나와 `model`, `baseUrl`, `cliPath` 단일 필드만 있다(`src/main/core/settings.ts`). Provider를 바꾸면 `provider.defaultModel`로 model이 덮어쓰이고(ProvidersScreen 선택 핸들러, Composer 선택 핸들러 동일 로직), 이전 provider로 돌아오면 사용자 선택이 소실된다. baseUrl/cliPath도 마찬가지다. secrets는 provider별로 분리 저장(`secrets[providerId]`)되는데 설정은 아닌 어긋남이다.
5. **모델 선택이 닫힌 목록뿐이다.** `models` 배열이 코드에 하드코딩돼 있다(`openai.ts:13`의 3개, `anthropic.ts:13`의 3개, `gemini.ts:12`의 2개). 새 모델이 나와도 앱 업데이트 전까지 선택 불가하고, CLI provider는 `models: ['codex-cli']` 같은 가짜 싱글턴 모델을 드롭다운으로 보여준다. `docsUrl`이 descriptor마다 있는데 UI 어디에도 링크가 없다.
6. **키 저장 실패가 성공으로 둔갑한다.** safeStorage가 불가하면 store는 warning만 추가하고 `view()`를 반환한다(`store.ts` update). `AppController.updateSettings`는 `{ view, warnings }`에서 warnings를 버리고 view만 반환한다(`controller.ts`). ProvidersScreen은 어떤 경우에도 "API key saved to encrypted storage" 토스트를 띄운다. Linux libsecret 미설치 환경에서 사용자는 키가 저장된 줄 알고 헤맨다.
7. **"어느 키가 저장됐는가"를 알 수 없다.** `hasApiKey`는 현재 선택 provider 기준 boolean 하나만 SettingsView로 온다(`store.ts:view()`). 카드 목록의 각 provider 키 유무를 한눈에 보여주는 상태가 없고, env var fallback(`ENV_KEY_NAMES`)이 실제로 쓰이는지도 UI에 표시되지 않는다.
8. **카드 그리드의 정보 위계가 평탄하다.** Demo, BYOK 4종, Realtime, CLI 3종이 동일 크기로 나열돼 "무료로 바로 쓸 수 있는 것 / 키가 필요한 것 / 구독이 필요한 것" 구분이 색·아이콘·그룹핑으로 드러나지 않는다. 상태 detail은 카드에서는 `title` 툴팁에만 있고, 화면 하단 상세 카드의 status detail 한 줄이 유일한 설명이다. 상세 카드는 그리드 아래에 있어 1440px에서도 CLI path 힌트가 잘리는 경우가 스크린샷에 보인다.
9. **Check 버튼이 카드마다 있어 전체 상태 갱신이 분산돼 있다.** init 시 `providers.status`로 9개를 **순차** 체크하는데(`controller.ts:providerStatusesAll`) CLI 3종은 `--version` 프로세스를 각각 실행하므로 느리고, 이후 개별 Check만이 갱신 경로다. "모두 다시 확인" 버튼이 없다.
10. **Composer에도 provider/model 셀렉트가 중복 노출된다.** 세션 화면 하단 바에서 provider와 model을 바로 바꿀 수 있는데(Composer.tsx), ProvidersScreen과 역할이 겹치고, 여기서 바꾸면 위 4번 문제(덮어쓰기)가 발생한다.

**[검증됨] 잘 된 점**: 키가 write-only(절대 되돌려 보여주지 않음), env fallback 순서가 명확하고, CLI provider는 공식 CLI를 그대로 실행하며 스크린샷 임시파일을 0600/0700으로 다룬다(`docs/providers.md`). 문제는 전달(표현)층이지 실행층이 아니다.

### 2.5 설정 화면 (SettingsScreen)

**[검증됨] 결함**

1. **로케일·언어 설정이 없다.** (10대 결함 #10) Theme만 있을 뿐 Language가 없다. §5.5 참조.
2. **STT 모델/언어 설정이 없다.** `sttModel`은 settings 스키마에 있으나 SettingsView에도 설정 UI에도 없다. Whisper 모델을 바꾸거나 언어를 지정할 방법이 없다.
3. **핫키 변경이 재시작을 요구하지만 재등록 경로가 없다.** 온블러/Enter 저장은 되나 토스트("Restart Freedive to re-register")만 남는다(`SettingsScreen.tsx`). `registerShortcuts`는 앱 시작 시 1회만 실행된다(`electron-app.ts:313-320` 부근의 `registerShortcuts()` 호출은 `if (!e2e)` 블록에서 시작 시에만).
4. **숫자 설정의 하한이 스키마와 다르다.** Approval countdown은 UI 최소값 5초인데 스키마 하한은 2초, Session budget UI 최대 240분 vs 스키마 480분 — UI가 스키마보다 좁아 사용자가 도달 가능한 범위가 숨겨진다. NumberSetting은 블러/Enter 시에만 커밋하고 범위 초과 시 조용히 clamp한다(피드백 없음).
5. **Excluded apps가 쉼표 텍스트 필드다.** 앱 목록을 고르는 UX 없이 콤마 구분 문자열을 직접 입력해야 한다. 현재 실행 중인 앱 목록에서 선택하는 경로가 없다.
6. **"Show onboarding again"이 세션 화면으로 튕긴다.** onboardingComplete를 false로 만들고 `setScreen('session')`을 호출하는데, App의 `showOnboarding` 조건이 screen이 session이면 온보딩을 보여주므로 결과적으로 동작은 하나 흐름이 우회적이다.
7. **저장 실패 피드백이 settings.update 실패 토스트뿐이다.** `applySettingsUpdate`의 필드별 warning(잘못된 값 무시)은 controller에서 버려져(§2.4-6과 동일 패턴) 사용자에게 전달되지 않는다.

### 2.6 활동 / Inspector (Inspector 활동 피드)

**[검증됨] 결함**

1. **Activity 아이콘이 부정확하다.** `ACTIVITY_ICON` 맵에서 `error` 타입이 `IconClock`으로 매핑돼 있다(`Inspector.tsx`). 에러 항목이 시계 아이콘으로 표시된다. `action.*` 나머지 타입은 전부 기본 아이콘으로 뭉개진다.
2. **활동 갱신이 best-effort라 누락이 조용하다.** `refreshActivity`는 invoke 실패를 삼킨다(`app-store.ts`), `activity.list`가 실패하면 미갱신 상태가 그대로 남는다. 새로고침 버튼도 없다 — 이벤트(120ms debounce)만 트리거다.
3. **Latency 패널의 "800 ms budget"은 상수다.** `LATENCY_BUDGET_MS = 800` 하드코딩. provider마다 실제 목표가 다름에도 동일한 바·hot 판정(600ms 초과 시 붉음)이 적용된다.

### 2.7 Doctor

**[검증됨] 결함**

1. **내부 ID가 그대로 라벨이다.** DoctorScreen은 `label.startsWith('Provider:')`로 그룹핑하고(`DoctorScreen.tsx`), 실제 라벨은 "Provider: cli-codex"처럼 provider id 원문이 노출된다(스크린샷 doctor-light-1440). Permission도 "Permission: screen" 원문이다.
2. **"No blocking errors"가 오해를 부른다.** `ok`는 `error` 상태가 하나도 없을 때 true인데, denied 권한·미설정 provider는 전부 `warn`이라 summary는 "N checks passed"로 표시된다(`doctor.ts`의 반환값 계산, `DoctorScreen.tsx` summary). 권한이 거부된 사용자는 "문제없음"으로 읽는다.
3. **9개 provider를 순차 체크해 느리다.** `for (const providerId of providerIds)` 루프에서 각 CLI의 `--version`을 직렬 실행한다(`doctor.ts`). 취소/타임아웃 표시가 없고, 실행 중 버튼 외 피드백은 스피너뿐이다.
4. **STT 체크가 항상 ok다.** `status: 'ok'` 하드코딩 + 모델명 detail만 있다(모델이 실제로 다운로드됐는지·로드 가능한지 확인 없음).

### 2.8 트레이 / 메뉴 / 전역 단축키 / 윈도우

**[검증됨] 결함**

1. **트레이 아이콘이 없으면 트레이 자체가 없다.** `trayTemplate.png`가 없으면 `createTray`가 곧바로 반환한다(`electron-app.ts`). 패키징 누락 시 조용한 기능 상실이다.
2. **메뉴·단축키 문자열이 하드코딩 영어다.** "Open Freedive / Toggle listening / Stop session / Quit Freedive" — i18n 범위에서 메인 프로세스 문자열도 포함해야 한다(§5.5).
3. **Esc Esc 정지는 macOS에서만 전역 동작한다.** `updateEscapeShortcut`은 `process.platform !== 'darwin'`에서 즉시 반환하고, 등록 실패 시 catch에서 `escapeRegistered = false`로 조용히 포기한다(`electron-app.ts`). Windows/Linux에서 앱에 포커스가 없을 때는 정지할 키가 없다(렌더러 keydown은 포커스 시에만 동작).
4. **라이트 테마 초기 배경색이 어둡다.** 메인 윈도우 `backgroundColor: '#111112'` 고정이라 light/system 테마 사용자에게도 시작 직후 어두운 플래시가 보인다.
5. **480px 사이드바가 없다.** minWidth 1000이라 §2.2-3의 Inspector 소실 구간이 실제로는 넓다. 작은 창 프리셋이 없는 것도 Porter 어포던스 부족이다.

### 2.9 음성 / 컴포저 (Composer, VoiceOrb, mic)

**[검증됨] 결함**

1. **busy 상태 입력 차단을 텍스트만으로 알린다.** textarea는 busy여도 `disabled`가 아니고(`Composer.tsx`), 전송은 `canSend`/submit 가드로 막힌다. placeholder만 "Freedive is working…"으로 바뀌며, 초안이 있는 상태로 busy가 시작되면 사용자가 보낸 줄 알고 기다리는 구간이 생긴다.
2. **전역 단축키 안내가 플랫폼 의존 문자열 하드코딩이다.** "Hold ⌃ Space to talk"류 힌트는 `hotkeyParts`로 만들지만, `Cmd/Ctrl+K`와 `/` 포커스 단축키는 Composer 로컬 리스너에만 있고 설정·도움말 UI가 없다.
3. **VoiceOrb 캔버스가 idle에도 계속 그려진다.** 260 파티클 rAF 루프(`VoiceOrb.tsx`)는 reduced-motion에서만 멈춘다. 메인 창 + 오버레이 창이 각각 인스턴스를 돌리므로 상시 2개의 rAF 루프가 돈다. `size`가 바뀌면 effect가 캔버스를 재초기화하는데, voice-strip은 listening 여부에 따라 84↔116으로 바뀌어 매 전이마다 재초기화가 발생한다.
4. **마이크 실패 피드백이 토스트뿐이다.** `MicCapture` 시작 실패 시 store가 에러 토스트를 띄우고 `audio.stopListening`을 호출하지만(`app-store.ts` `startMic`), 권한 거부인지 기기 없음인지 구분하는 복구 액션(설정 열기)이 없다.

---

## 3. 횡단 결함: 상태·접근성·모션·성능

### 3.1 상태 표현 (로딩/빈 상태/에러)

- **[검증됨]** 부팅은 `VoiceOrbLoader` + "Starting Freedive…"뿐이다(`App.tsx`의 `!ready`). `app.getState`가 실패하면 토스트를 띄우고 `ready: true`로 강행 진입한다(`app-store.ts` init catch) — settings/providers가 비어 있는 채로 세션 화면이 뜨고, 각 화면의 `!settings` 가드는 빈 헤더만 보여준다(Providers/Settings의 로딩 가드 참조). 재시도 버튼이 없다.
- **[검증됨]** 권한 배열이 비면 온보딩은 "No permission data reported on this platform." 한 줄만 표시한다(`OnboardingScreen.tsx`). 플랫폼 판별 실패와 권한 없음이 구분되지 않는다.
- **[검증됨]** 빈 상태 컴포넌트(`EmptyState` in `ui.tsx`)는 구현돼 있으나 화면 어디에서도 사용되지 않는다. Doctor 로딩, Activity 빈 상태 등은 각각 인라인 마크업으로 제각각이다.

### 3.2 접근성 / 키보드

- **[검증됨]** 전역 `:focus-visible` 룰이 한 개(`app.css:67`)이고, 입력 요소 `:focus`가 두 건뿐이라 버튼·카드·칩 단위의 포커스 링 일관성이 보장되지 않는다. 승인 카드 포커스 처리(§2.3-1), Segmented의 라디오 키보드 모델, Switch의 `role="switch"`는 구현돼 있으나(`ui.tsx`) 탭 순서·포커스 가시성은 테스트로 고정돼 있지 않다.
- **[검증됨]** 스크린리더 고지는 부분적이다: Timeline `role=log`, Toast `aria-live`, phase sr-only(status)는 있으나 `error` 타임라인 행은 `role="alert"`라 phase 변경과 겹쳐 이중 고지가 가능하다. VoiceOrb는 `aria-hidden`이고 대체 텍스트가 voice strip 문구뿐이다.
- **[제안]** §5.7의 접근성 요구사항(포커스 링 토큰, 승인 카드 키보드 숏컷, HUD 대체 텍스트, axe 기반 e2e)을 v0.2 게이트로 삼는다.

### 3.3 모션 / 피드백 (유기적 전환의 현주소)

- **[검증됨]** `motion` 패키지가 의존성에 있으나 import가 0건이다(grep 확인). 즉 선언된 모션 라이브러리가 쓰이지 않는다. 전환은 CSS transition/keyframe만으로 구성된다: `tl-in`(280ms, stagger 최대 6), `approval-in`(320ms), `toast-in`(240ms), `annot-in`(260ms). 화면 전환(사이드바 네비게이션, 온보딩↔세션, 히어로↔타임라인)에는 전환이 없어 즉시 교체된다.
- **[검증됨]** Button `:active` 스케일(90ms) 등 마이크로 피드백은 있으나, 상태 전이(phase thinking→acting, Dry run→Drive)에는 색·배지 변경 외 피드백이 없다. `prefers-reduced-motion` 대응은 전역 kill-switch(`app.css:3171`)로, 단계적 축소가 아니다.
- **[제안]** §5.3 — `motion`을 실제로 쓰든 CSS만으로 정리하든, 화면 전환·카드 등장·v0.2의 유기적 피드백 기준을 명문화한다.

### 3.4 성능

- **[검증됨]** CaptureController`가 항상 단발성 `captureNow()`를 호출하는데, 잘못된 크기의 source thumbnail을 요청한다 — `thumbnailSize`를 디스플레이 전체 해상도(최대 3840×2160)로 잡아 `desktopCapturer`가 매번 전체 크기 썸네일을 만든 뒤에야 다운스케일한다. `targetSize`로 maxEdge까지 줄이는 과정이 있으나, 원본 썸네일 자체의 생성 비용은 피할 수 없다. fps 설정(기본 2fps)과 무관하게 이 비용이 폴링마다 발생한다. 오버레이 창은 투명 + content protection이라 메인 창이 캡처 대상일 때 자기 자신을 제외해야 하는데, `excludedSourceNames`는 타이틀 문자열 매칭이라 localize된 타이틀에서 깨질 수 있다.
- **[검증됨]** `providerStatusesAll`은 9개 provider를 **직렬**로 체크한다(`controller.ts`). CLI 3종은 각각 `--version` 프로세스 실행이므로 init 시 수 초가 걸릴 수 있고, 그사이 상태는 전부 unknown으로 보인다. doctor도 동일하게 직렬이다(`doctor.ts`).
- **[검증됨]** `app-store`의 `syncMic`는 studio에서 110ms 간격으로 `set({micLevel})`을 쏘고, `BudgetEgressPanel`은 1초 간격 틱, `VoiceOrb`는 rAF 루프를 상시 돌린다. 어느 하나도 "탭이 숨겨졌거나 창이 가려졌을 때" 멈추지 않는다(README/문서가 주장하는 탭 백그라운드 중지는 구현 없음).
- **[검증됨]** 벤치마크 숫자는 존재한다(`docs/validation.md` §5: frame resize p50 6.7ms, hash 1.7ms 등)가, 측정 범위가 로컬 엔진 오버헤드뿐이고 캡처·모델·네트워크가 빠져 있다. 제품 안에 성능 가시성(CPU·캡처 지연·스트림 품질)이 없어 "느리다" 신고를 반박도 수용도 할 수 없다.

---

## 4. "동작이 안 된다"의 원인 규명 — 버그와 오해의 분리

사용자가 체감한 "doesn't work properly"를 코드 근거로 분류한다. [검증됨]은 재현 경로가 코드에 명시된 경우, [미검증]은 라이브 실행 없이 확정할 수 없는 경우다.

### 4.1 실제로 깨진 동작 [검증됨]

| 증상 | 원인 | 근거 |
|---|---|---|
| 한국어(및 영어 외 언어)로 말하면 엉뚱한 전사 | STT `language: 'en'` 고정 | `src/main/audio/stt.ts:43` |
| CLI 경로를 저장해도 다음 방문 시 비어 있음 | SettingsView에 cliPath 없음 → 항상 빈 입력란 | `ProvidersScreen.tsx:77-82`, `src/shared/bridge.ts` |
| 잘못된 API 키여도 Ready로 표시됨 | status 체크가 키 존재만 확인 | `src/main/providers/registry.ts` `checkProviderStatus` |
| OpenAI-compatible에 올바른 baseUrl을 넣어도 키 입력란이 없음 | `requiresApiKey: false` 고정 | `src/main/providers/turn/openai-compatible.ts` descriptor |
| safeStorage 없는 환경(Linux libsecret 미설치 등)에서 키 저장 성공으로 표시되지만 실제로는 미저장 | warning을 controller가 버리고 UI가 무조건 성공 토스트 | `settings/store.ts` update, `ProvidersScreen.tsx` saveKey |
| Hotkey를 바꿔도 재시작 전까지 새 단축키가 동작하지 않음 | 등록이 시작 시 1회만 | `electron-app.ts` registerShortcuts |
| HUD 주석 arrow가 안 그려짐 | AnnotationLayer default 케이스가 null | `OverlayHud.tsx` |

### 4.2 깨진 게 아니라 "상태를 알려주지 않아" 깨진 것처럼 보이는 동작 [검증됨]

- **권한 거부**: 캡처 권한이 없으면 세션은 도는 것처럼 보이지만 드라이버가 빈 프레임을 반환하고, 실패 원인은 Doctor나 시스템 설정에 가야만 알 수 있다. 메인 UI에 readiness 배너가 없으므로 사용자는 "앱이 고장났다"고 결론짓는다.
- **Dry run 기본값**: 처음 쓰는 사용자는 "클릭이 안 된다"고 느낀다. Drive 전환 확인이 없고, 전환 후에도 권한이 없으면 조용히 dry-run처럼 보인다.
- **프롬프트 경고(Instruction guard)**: `promptInjectionGuard`가 기본 on이라, 화면 텍스트에 지시문이 섞이면 provenance 경고가 타임라인 note로 쌓인다. `[검증됨]` 이 알림은 `provenance` 이벤트로 reducer에 쌓이지만(§2.2), 사용자가 "왜 막혔지"를 읽을 위치가 타임라인 중간이다.

### 4.3 코드만으로 확정 불가 [미검증]

- 실제 마이크 캡처·Whisper 추론·TTS 재생의 라이브 품질 (단위 테스트로 대체됨, `docs/validation.md` §10)
- Windows/Linux에서의 SendInput·xdotool 실단말 동작 (CI 유니트 테스트만 존재)
- 실제 Electron 창에서의 VoiceOrb rAF 부하·캡처 폴링 CPU (벤치마크 범위 외)

---

## 5. v0.2 개편 요구사항

### 5.1 권한 온보딩과 메인 화면 지속 readiness

**목표**: 권한 문제는 "온보딩에서 한 번 묻고 끝"이 아니라, 앱이 켜져 있는 동안 항상 보이는 상태 신호가 돼야 한다.

**요구사항**

1. **[필수] 스텝형 온보딩 위저드**: Permissions → Provider → Safety preview → Done의 4단계. 각 단계에서 검증(권한 granted 여부, provider check 결과)을 실시간으로 보여주고, 다음 단계 버튼은 필수 항목이 충족됐을 때 활성화된다. 건너뛰기는 Dry run 한정으로 허용하되, 건너뜀 사실과 남은 과제를 Done 단계에 명시한다.
2. **[필수] 메인 창 지속 readiness 배너**: 상단 헤더 또는 사이드바 하단에 권한·provider 상태를 상시 표시하는 상태 줄(status bar)을 둔다. denied 권한이 있으면 경고색 + "권한 설정 열기" 버튼, provider 미설정이면 "Provider 설정" 링크를 제공한다. 사이드바 카드(`App.tsx` Sidebar)는 이미 provider 상태 한 줄을 보여주므로, 이를 재설계해 권한 상태도 한 줄로 통합한다.
3. **[필수] 재확인/재시도 동선**: 권한 카드의 Refresh를 온보딩뿐 아니라 메인 배너·Doctor·Settings에서도 같은 액션으로 재사용한다. macOS screen recording처럼 재시작이 필요한 권한은 "앱 재시작 필요"를 명시하고, 설정 창 열기 후 자동으로 상태를 다시 읽는 폴링(예: 창 복귀 시 `permissions.get` 재호출)을 추가한다.
4. **[필수] 플랫폼별 차이 명시**: macOS(화면 녹화/손쉬움/마이크), Windows(마이크만 실제 권한, 나머지는 무조건 granted로 표시하되 alpha 표기), Linux(X11/Wayland, xdotool/ydotool 유무)를 위저드 첫 화면에서 플랫폼별 체크리스트로 보여준다. `getPermissions`의 하드코딩 granted를 UI가 그대로 믿지 않도록 플랫폼별 설명 문구를 분리한다.
5. **[권장] 권한 프리플라이트 게이트**: Drive 모드 전환, 첫 캡처, 첫 마이크 사용 직전에 해당 권한을 재확인하고, 거부 시 차단 사유와 설정 링크를 모달로 제공한다. 조용한 실패를 차단한다.

### 5.2 Provider 설정 재설계

**목표**: "키가 있어요 / CLI가 있어요"가 아니라 "지금 이 provider로 실제 턴을 돌릴 수 있어요"를 UI가 증명하게 한다.

**구조 원칙**

1. **[필수] provider별 설정 분리**: `FreediveSettings`의 단일 `model/baseUrl/cliPath`를 `providers: Record<providerId, { model?, baseUrl?, cliPath? }>`로 분리한다. provider 전환 시 다른 provider의 설정을 덮지 않는다. 기존 단일 필드는 마이그레이션으로 읽어 해당 provider 항목으로 옮긴다.
2. **[필수] 상태 3층 분리**: 상태 표시를 ① 구성됨(configured: 키/경로 입력됨) ② 연결됨(connected: CLI `--version` 성공 / HTTP 엔드포인트 응답 확인) ③ 인증됨(authenticated: 실제 가벼운 검증 — BYOK는 모델 목록 또는 1토큰 호출, CLI는 실제 로그인 상태 확인)으로 나눈다. 현재의 "키 존재 = Ready"를 폐기한다. `unauthenticated`를 실제로 생성해야 한다 (CLI check가 로그인 없음·키 거부 응답을 감지했을 때).
3. **[필수] 검증 가능한 Check**: Check 버튼은 네트워크/프로세스 실호출을 하고 결과를 카드에 문구+시각과 함께 남긴다. BYOK 체크는 과금 없는 가벼운 엔드포인트(모델 목록 조회 등)를 쓰고, 실패 시 HTTP 상태·메시지를 사람이 읽을 수 있게 표시한다. compatible은 baseUrl + 선택 키로 실제 `GET /models`(또는 chat completions 핑)를 시도한다.
4. **[필수] 그룹핑과 위계**: 카드를 Demo / BYOK / Realtime / Subscription CLI 그룹으로 묶고, 각 그룹에 필요한 것(무료·API 키·구독 로그인)을 설명한다. 카드 본문에는 상태(3층 중 어디까지 통과했는지), 모델 수, 전송 방식만 남기고 상세 설정은 선택 시 오른쪽 패널(또는 모달)로 분리한다. 현재처럼 9장 카드 + 하단 상세 카드의 이단 구조를 폐기한다.
5. **[필수] write-only 키 UX 정비**: 키 입력란은 붙여넣기 전용으로 유지하되, 저장 성공/실패를 실제 결과로 토스트한다. safeStorage 불가 시 "저장 불가 — 환경변수를 쓰세요"를 명확히 표시한다. 저장된 키가 있는지(provider별), env fallback이 쓰이는지를 카드에 아이콘으로 표시한다. 제거 버튼은 확인 모달을 거친다.
6. **[필수] CLI path에 파일 선택과 검증**: 텍스트 필드 + "Browse" 버튼 + 입력 즉시 실행 가능 여부(`accessSync X_OK` + 버전 실행) 표시를 제공한다. 경로를 저장하면 SettingsView를 통해 다시 읽어 표시한다(cliPath 노출 버그 수정). PATH 기본값이면 "PATH에서 찾음: /usr/local/bin/codex (0.172.0)"처럼 해석된 실제 경로를 보여준다.
7. **[필수] 모델 선택 자유화**: 드롭다운은 추천 목록으로 유지하되 커스텀 모델명 텍스트 입력을 허용한다. CLI provider의 가짜 싱글턴 모델(`codex-cli` 등)은 드롭다운에서 제거하고 "CLI 기본 모델 사용"으로 표시한다. compatible은 `/models` 응답으로 목록을 채울 수 있게 한다(연결 후 갱신).
8. **[필수] 고급 설정 접기**: baseUrl은 HTTP provider에만, "고급" 섹션으로 접는다. 기본 엔드포인트를 명시하고, 사용자가 바꿨을 때 경고(의도치 않은 게이트웨이 변경 가능)를 표시한다. `docsUrl`을 "공식 문서" 링크로 노출한다.
9. **[권장] Composer 중복 제거**: 세션 하단 바의 provider/model 셀렉트는 제거하고 현재 provider 이름 + 설정으로 가는 링크만 남긴다. 설정 변경 위치를 하나로 통일한다.

### 5.3 세션·승인·음성 UX와 유기적 피드백

1. **[필수] 승인 카드 키보드 조작**: 카드 등장 시 첫 버튼(Deny가 아닌 명시된 기본값)에 포커스, `Y`/`Enter`=Allow once, `N`/`Esc`=Deny, scope 선택은 명시적 단축키(`1`/`2`/`3` 또는 스페이스 순환)를 제공한다. 포커스 트랩은 없애고(모달이 아니므로), 시각적 포커스 링을 토큰화한다.
2. **[필수] HUD 중복 제거**: HUD는 compact 카드 하나로 통일하고 퀵 버튼을 카드 내부 버튼 스타일로 합친다. 캡슐에는 "무엇을 승인하는지"(describeAction) + 남은 시간 + 위험도를 한 줄로 표시한다.
3. **[필수] phase별 음성 피드백**: VoiceOrb 상태(아이디어는 있으나 실제로는 thinking 속도만 다름)에 더해, listening→transcribing→thinking→acting 단계마다 orb 색·속도·라벨이 유기적으로 전이되게 한다. `motion` 패키지를 실제로 쓸지 CSS로 통일할지 결정하고, 미사용 의존성은 제거한다(현재는 선언만 있고 import 0건).
4. **[필수] 화면 전환 모션**: 사이드바 네비게이션, 온보딩→세션, 히어로→타임라인 전환에 fade/slide를 적용한다. `prefers-reduced-motion`에서는 전역 kill이 아닌 즉시 전환으로 처리한다.
5. **[필수] 에러 복구 카드**: 에러 phase 전용 카드(원인 번역, 재시도 버튼, 관련 설정/Doctor 열기)를 타임라인 상단 또는 voice strip 아래에 고정 표시한다. 완료 요약이 voice strip의 phase 라벨을 이기게 분기 순서를 고친다(done이면 summary 우선).
6. **[권장] 스크롤 배지**: 자동 스크롤을 강제하지 않고, 맨 아래가 아니면 "새 항목" 배지를 띄운다.
7. **[권장] Drive 전환 확인**: Drive로 전환 시 권한 상태에 따라 확인 모달(기능+권한 요구사항+되돌리기)을 띄운다.

### 5.4 설정·활성(Activity)·Doctor 개선

**SettingsScreen**

1. **[필수] 언어 설정 항목 추가** (§5.5): Language 셀렉트(자동 감지 + 5개 언어 수동 선택).
2. **[필수] STT 설정 노출**: 언어(자동/수동), 모델 선택(whisper-tiny/base 등), 로컬 처리 명시. `sttModel`을 SettingsView에 노출한다.
3. **[필수] 핫키 즉시 재등록**: 저장 시 `globalShortcut` 재등록을 시도하고 실패 시 토스트로 되돌린다. 재시작 요구를 없앤다.
4. **[필수] excludedApps 선택 UX**: 현재 실행 앱 목록(디스플레이별 창 제목)에서 체크박스로 고르게 한다. 텍스트 입력은 고급으로 유지한다.
5. **[권장] 숫자 범위 동기화**: UI min/max를 스키마와 일치시키고, clamp 시 어떤 값으로 보정됐는지 표시한다.

**Activity / Inspector**

1. **[필수] 아이콘·타입 정정**: error 아이콘을 경고 아이콘으로, `action.*`를 상태별(실행/차단/실패/건너뜀)로 색상·아이콘 분리한다.
2. **[필수] Inspector 반응형**: 980px 이하에서 숨기지 말고 접을 수 있는 드로어/탭으로 전환한다(예산·egress는 항상 접근 가능해야 하는 신뢰 정보).
3. **[권장] 새로고침/폴링 명시**: 실패 시 마지막 성공 시각과 재시도 버튼을 표시한다.

**Doctor**

1. **[필수] 사람이 읽는 라벨**: provider id 원문 대신 descriptor label, permission kind를 번역된 이름으로 표시한다. 그룹핑 문자열 매칭(`startsWith('Provider:')`)을 구조화된 `group` 필드로 교체한다.
2. **[필수] Warn 요약 분리**: summary를 "오류 0 · 경고 N · 통과 M"으로 표시하고, denied 권한은 error급으로 상향해 "차단 중"으로 표시한다.
3. **[필수] 병렬 체크 + 진행 표시**: provider 체크를 `Promise.all`로 병렬화하고 항목별 완료 상태를 스트리밍한다.
4. **[권장] STT 실검증**: 모델 로딩 가능 여부를 실제로 확인한다(단, 다운로드 없이 캐시 확인까지).

### 5.5 국제화(i18n) 아키텍처 — en / zh / ja / ko / hi

**현황 [검증됨]**: 로케일 설정 없음, `Intl` API 사용처 0건(`formatClock`의 `toLocaleTimeString([], ...)`만 시스템 로케일에 암묵 의존), 하드코딩 문자열 약 183행 추정(렌더러 tsx/ts의 사용자 표시 문자열 기준, studio 브리지 포함 시 더 많음), `lang="en"` 고정, 폰트 스택에 CJK/Devanagari 명시 없음(시스템 폴백에만 의존), STT 언어 영어 고정, 메인 프로세스 문자열(트레이 메뉴·doctor detail·에러 메시지) 영어 하드코딩.

**라이브러리 선택 [제안 — 근거 포함]**

- **1안(권장): 커스텀 경량 타입 사전 + `Intl` 표준**. 이유: (1) 이 앱은 Electron 번들로 배포되며 `react-i18next`급 런타임(플루럴 엔진·ICU 파서·동적 로드)은 번들 크기와 복잡도를 키운다. (2) 다섯 언어(en/zh/ja/ko/hi) 중 복수형 규칙이 복잡한 것은 영어뿐이고, 나머지는 대체로 단일 형태라 `Intl.PluralRules` + 소수 키로 충분하다. (3) 키를 TS 타입으로 강제하면 오타·누락을 컴파일 타임에 잡을 수 있어, 경량 사전의 고전적 약점(런타임 누락 발견)을 해소한다. (4) 날짜/숫자/상대시간은 `Intl.DateTimeFormat`/`NumberFormat`/`RelativeTimeFormat`이 브라우저·Electron 모두에 내장돼 있어 별도 라이브러리가 필요 없다.
  - 단점과 대응: ICU 고급 문법(성별 선택 등)이 필요해지면 대응이 어렵다 — 현재 UI 문장에는 필요 없으며, 필요 시 해당 문장에 한해 함수형 번역으로 격리한다. 작성 시 검사로 복수형 키 누락·플레이스홀더 불일치를 잡는다.
- **2안: `react-i18next`**. 번역자 도구·ICU·생태계가 필요한 경우. 현 규모에서는 과잉이고, 번들·학습 비용이 크다. 선택하지 않은 근거를 명시한다.

**아키텍처 요구사항**

1. **[필수] 키 구조**: 도메인 네임스페이스(`common`, `session`, `providers`, `settings`, `doctor`, `onboarding`, `hud`, `tray`, `errors`) + camelCase 키. 플레이스홀더는 `{name}` 방식, 복수형은 `Intl.PluralRules` 카테고리 키(`_one`, `_other` 등). 영어 원문을 키 기본값으로 삼지 않는다 — `en` 사전을 원본으로 두고 타입은 `en` 사전에서 도출한다.
2. **[필수] 로케일 결정 순서**: 저장된 사용자 선택 > Electron `app.getLocale()` > `navigator.languages` > `en`. 메인 프로세스에서 로케일을 결정해 렌더러에 초기 설정으로 전달한다(깜빡임 방지). `<html lang>`을 결정된 로케일로 설정한다.
3. **[필수] SettingsView에 `locale` 필드 추가**: 스키마에 `locale: 'auto' | 'en' | 'zh' | 'ja' | 'ko' | 'hi'`를 추가하고 Settings 화면에 셀렉트를 둔다. 변경 즉시(재시작 없이) UI 전체가 전환된다.
4. **[필수] 메인 프로세스 문자열**: 트레이 메뉴, doctor detail, controller 에러 메시지를 로케일 키로 옮긴다. 메인 프로세스는 `settings.locale`을 읽어 사전을 고른다. 에러 코드는 키로, 사용자 메시지는 번역으로 표시한다(현재는 영어 메시지 원문이 그대로 전달됨).
5. **[필수] 포맷팅**: `formatClock/formatDuration/formatElapsed/describeAction`류 표시 함수를 `Intl` 기반으로 교체한다. 숫자(프레임 수·토큰), 날짜(마지막 활동 시각), 상대시간("3분 전"), 목록 연결(`Intl.ListFormat`)을 로케일별로 테스트한다. 키 이름·단축키는 번역하지 않는다.
6. **[필수] 폰트**: `--aui-font` 스택에 플랫폼별 CJK/Devanagari 폴백을 명시한다(macOS: PingFang SC/Hiragino Sans/Devanagari MT, Windows: Microsoft YaHei/Yu Gothic/Nirmala UI, Linux: Noto Sans CJK/Noto Sans Devanagari). 웹폰트 다운로드 없이 시스템 폰트만 쓴다(오프라인 앱). `lang` 속성·`dir`은 5개 언어 모두 LTR이라 방향 처리는 필요 없으나, 향후 확장 여지를 남긴다.
7. **[필수] 마이그레이션 순서**: ① 타입 사전 골격 + `t()` 훅 + 로케일 컨텍스트 ② 렌더러 전 화면 문자열 추출(§2의 화면 순서대로) ③ 메인 프로세스 문자열 ④ 포맷 함수 교체 ⑤ 다섯 언어 번역 — `en`과 `ko`를 먼저 완성하고, `zh/ja/hi`는 키 패리티 검사를 통과한 뒤 공개한다. 번역 없는 키는 `en` 폴백하되 개발 빌드에서 경고를 남긴다.
8. **[필수] 테스트 전략**: ① 키 패리티 검사(다섯 사전의 키 집합 동일 + 플레이스홀더 일치)를 단위 테스트로 상시 실행 ② 스냅샷/스모크 e2e를 `ko`·`hi` 로케일로 최소 1회씩 실행해 레이아웃 깨짐(긴 단어·결합 문자)을 확인 ③ 날짜/숫자 포맷 단위 테스트(로케일별 고정 픽스처).

### 5.6 음성·결정 모델(dDecision model)·실시간 아키텍처 요구 관찰

**현황 [검증됨]**: 음성은 push-to-talk + 로컬 Whisper(STT) + 플랫폼 TTS 조합이고, 텍스트 턴과 음성 전사가 같은 `sendText` 경로로 합류한다. 실시간(Realtime) provider는 `openai-realtime` 하나뿐이며 turn 어댑터를 통해 동일 검증 파이프라인을 탄다. "의도 조기 착수", "말하는 도중 끼어들기(steer)", "행동 중 지속 관찰" 같은 Skydive식 실시간성은 구조적으로 없다 — 턴 단위 요청-응답 + 승인 게이트가 제품의 골격이다.

**[제안] v0.2 범위 판단**: 실시간 스트리밍 재설계는 엔진 재작성급 작업이라 v0.2의 코어 범위로 삼지 않는다. 대신 ① STT 언어 설정을 i18n에 묶어 다국어 발화를 가능하게 하고 ② 음성↔텍스트 혼합(청취 중 타이핑 끼어넣기, 컴포저 초안 보존)을 UX로 완성하며 ③ 결정 모델(decision model: "이 입력이 나에게 향한 것인가/위험한가"의 경량 판정)은 기존 `safety-policy` + provenance 위에 얹는 증분으로 설계한다. 실시간 provider의 상태 3층 분리(§5.2)는 이 관찰의 전제 조건이다.

### 5.7 접근성·반응형·문서 요구사항

1. **[필수] 포커스 링 토큰화**: `--aui-focus`를 `outline`이 아닌 box-shadow 링으로 통일하고 모든 인터랙티브 요소에 `:focus-visible`을 적용한다. 마우스 클릭 시 링이 남지 않게 `:focus:not(:focus-visible)`을 명시한다.
2. **[필수] 승인 카드 키보드 완성** (§5.3-1)과 HUD 대체 텍스트: 오버레이 캡슐에 `aria-live` 단계 고지, 주석은 스크린리더 전용 텍스트 대안을 제공한다.
3. **[필수] 반응형 Inspector** (§5.4-2)와 최소 창 크기에서의 핵심 동선(승인·정지·권한 배너)이 항상 도달 가능함을 e2e로 고정한다.
4. **[권장] 문서 동기화**: README·providers.md·validation.md가 주장하는 기능(예: "탭 백그라운드 중 애니메이션 정지")과 구현이 어긋나 있으면 v0.2에서 문서가 아니라 구현을 맞춘다. 위저드·i18n 도입 시 사용 문서에 권한/언어 섹션을 추가한다.

### 5.8 성능 목표와 측정

1. **[필수] 상태 체크 병렬화**: `providers.status`와 doctor를 `Promise.all`로 전환한다. 목표: init 시 상태 로딩이 CLI 1회 실행 시간 수준으로 수렴한다(현재 직렬 합산 제거).
2. **[필수] 캡처 썸네일 크기 최적화**: `thumbnailSize`를 `targetSize()` 결과(maxEdge 기준)로 제한해 `desktopCapturer` 생성 비용을 줄인다. 벤치마크에 캡처 1회 비용을 추가한다.
3. **[필수] 상시 애니메이션 정지 조건**: VoiceOrb rAF를 창이 가려졌을 때(`document.hidden`, 오버레이는 화면 전체라 제외) 멈추고, micLevel 구독은 `listening` 구간에서만 구독한다. 120ms 타이머는 숫자 정밀도에 맞춰 250ms 이상으로 낮춘다.
4. **[필수] 측정 게이트**: `docs/validation.md`의 벤치마크 표에 캡처·상태체크·렌더러 프레임 시간을 추가하고, CI에서 회귀 임계값(예: frame resize p95 +20% 초과 시 실패)을 둔다. 목표 수치는 벤치마크 재측정 후 확정한다(현재 수치를 임의로 목표화하지 않는다).

---

## 6. 우선순위 백로그와 체크포인트 계획

### 6.1 P0 — "동작이 안 된다"를 없애는 것 (v0.2의 성패를 결정)

| 항목 | 근거 (§) |
|---|---|
| 권한 온보딩 위저드 + 메인 지속 readiness 배너 + 재확인 동선 (§5.1) | §2.1, §4.2 |
| Provider 설정 재구조화: provider별 분리, 상태 3층, 검증 가능한 Check, CLI path 노출·브라우저 (§5.2) | §2.4, §4.1 |
| 기록된 거짓 표시 수정: 키 저장 실패 표면화, doctor 라벨·Warn 요약, activity 아이콘 (§5.4) | §2.6, §2.7 |
| STT 언어 설정 + 설정 화면 언어 항목의 골격 (§5.5-3, §5.4-2) | §2.5, §4.1 |

### 6.2 P1 — 제품 완성도 (Skydive급 UX의 표면)

| 항목 | 근거 (§) |
|---|---|
| i18n 아키텍처 본편: 사전·로케일 결정·메인 프로세스 문자열·포맷·폰트·5언어 (§5.5) | §3, §2.5 |
| 세션·승인·음성 UX: 키보드 승인, HUD 통일, 에러 복구 카드, 화면 전환 모션 (§5.3) | §2.2, §2.3, §3.3 |
| 설정 완성: 핫키 즉시 재등록, excludedApps 선택 UX, 숫자 범위 동기화 (§5.4) | §2.5 |
| Inspector 반응형 + Drive 전환 확인 (§5.4-2, §5.3-7) | §2.2 |
| 결정 모델 증분 설계와 음성↔텍스트 혼합 UX (§5.6) | §2.9 |

### 6.3 P2 — 성능·견고성

| 항목 | 근거 (§) |
|---|---|
| 성능 측정 게이트와 병렬화·캡처 최적화 (§5.8) | §3.4 |
| 접근성 e2e(axe) 고정과 포커스 링 토큰화 (§5.7) | §3.2 |
| 트레이 아이콘 부재 경고, Windows/Linux 전역 Esc 정지 (§2.8) | §2.8 |

### 6.4 체크포인트 커밋 계획 (Conventional Commits, 한국어 본문 스타일 유지)

각 체크포인트는 독립적으로 검증 가능하다(타입체크 + 해당 테스트 통과 + e2e 스모크). 커밋 메시지는 저장소의 기존 스타일(`feat(ui):`, `fix(app):`, `docs:` 등 한국어 서술)을 따른다.

1. `fix(providers): CLI 경로를 SettingsView에 노출하고 저장 실패를 표면화` — §2.4-3, §2.4-6 수정. 검증: 단위 테스트 + studio e2e.
2. `feat(settings): provider별 설정 분리(v1→v2 마이그레이션)` — §5.2-1. 검증: settings 테스트 확장.
3. `feat(providers): 상태 3층 분리(configured/connected/authenticated)와 검증 가능한 Check` — §5.2-2·3. 검증: fixture 기반 provider 테스트.
4. `feat(ui): 권한 온보딩 위저드와 메인 지속 readiness 배너` — §5.1. 검증: onboarding e2e + 권한 거부 시나리오.
5. `feat(i18n): 타입 사전 기반 로케일 인프라와 en/ko 추출` — §5.5-1~3·7(전반부). 검증: 키 패리티 테스트, `lang` 설정 확인.
6. `feat(i18n): zh/ja/hi 사전 완성, Intl 포맷·폰트 스택 적용` — §5.5-4~6. 검증: 로케일별 스모크 e2e.
7. `feat(ui): 승인 카드 키보드 조작·HUD 통일·에러 복구 카드` — §5.3. 검증: 컴포넌트 테스트 + studio e2e 키보드 시나리오.
8. `feat(audio): STT 언어 설정과 다국어 전사` — §5.5, §5.6. 검증: audio-controller 테스트 확장(픽스처 오디오).
9. `perf(app): 상태체크 병렬화·캡처 썸네일 최적화·애니메이션 정지 조건` — §5.8. 검증: bench 재측정 + validation 문서 갱신.
10. `docs: v0.2 권한·언어·provider 가이드 갱신` — §5.7-4.

각 단계 사이에는 "동작하는 제품" 상태가 유지돼야 한다. 특히 2→3은 설정 스키마 변경이므로 마이그레이션(구 단일 필드 폴백)을 같은 커밋에 포함하고, 5→6은 번역 없는 시간 공백 동안 `en` 폴백으로 안전하게 동작하게 한다.
