# TASK-33 · Onboarding·Providers·Settings·Doctor·HUD·QuickPanel 재구축

**상태:** 완료 · 2026-12-16 · i18n `97ac190`, UI `de4bf0a`, 문서 커밋(이 기록 포함)

## 의도와 사용자 요구·질문

- TASK-28 디자인 바이블 Part D1/D3–D7·D8–D11을 Onboarding, Providers, Settings, Doctor, HUD, QuickPanel에 적용한다.
- TASK-34 토큰·셸·Session·Inspector 위에 나머지 설정면을 맞추고, 한국어 UI에 남은 영어 문장(누수)을 없앤다.
- TASK-38이 준비한 `bargeInMode`, `sttConsent`, 8개 STT doctor detailKey와 HUD takeover 계약을 실제 UI에 연결한다.

## 주요 결정과 이유

- **Onboarding (D1)**: 580/920 컬럼, 진행 행, 60h 모드 라디오 2개, 드라이브 차단 경고, 공개 범위 링크, 3열(≥1200)/2열 카드, 66h glass 액션 바를 구현했다. 제목은 단계 진입 시 프로그래밍 방식으로 포커스해 키보드·스크린리더 흐름을 유지했고, 이때 보이는 1.5px 포커스 링은 접근성 의도로 남겼다.
- **Providers (D3)**: 1240에서 3열이 되도록 `.providers-layout`을 `align-items: stretch`로 고쳐 기존 `@media (min-width:1120px)`의 `align-items:start`가 main을 카드 폭으로 줄이던 문제를 없앴다. ≥1440은 380px sticky 도킹, <1440은 400px 드로어(scrim/Esc/포커스 트랩/복귀)다. 상세 패널에서 제공자명과 같은 상태 제목이 중복되던 부분을 suppress했다.
- **Settings (D4)**: 176px(960–1119는 160px) 내비 + 플랫 섹션/행 구조로 바꾸고 카드는 파괴·그룹 패널에만 남겼다. 자동 저장 상태는 “저장됨” 페이드 후 idle로 돌아가고, 실패 시 재시도 오류 스트립을 보여준다. `bargeInMode` 세그먼트, `sttConsent` 스위치, 언어 선택을 settings v2와 연결했다.
- **Doctor (D5)**: 880px 컬럼, 요약 바, 메타 복사 행, 6개 그룹 18개 행을 재구성했다. 배지와 Fix 버튼은 warning/error에만 표시하고, TASK-38의 STT detailKey 8종을 ko/en ext에 반영했다.
- **HUD (D6)**: 캡슐 h56·r12, 승인 슬롯 456px, 불투명 `#17181c` 승인 카드 r16, 32h 버튼, 20h 위험 칩, 어노테이션 링/라벨을 맞췄다. 승인 카드가 열린 ≤600px 높이에서는 어노테이션을 숨기고, 480×360은 슬롯 높이를 `calc(100vh - 160px)`로 제한해 내부 스크롤한다. takeover/handBack은 TASK-38의 `session.pause`/`session.resume`에 연결했다.
- **QuickPanel (D7)**: 전체 ApprovalCard 대신 3행 패널로 바꿨다. 승인 대기 시 호박색 h18 배지와 Open, 입력/Talk 비활성, End 유지, Esc 숨김, Enter 전송이다. 테마는 URL 시드가 아니라 설정(`theme`)과 시스템 리스너를 따라 `data-theme`/`.dark`를 동기화해 다크 유리에서도 동작한다.
- **i18n·정리**: vendored TextField/TagInput에 라벨 props를 추가하고, store 토스트를 `activeLocale()` 기반 공통 키로 번역했다. 제공자 descriptor는 `providerLabel`/`providerDescription`으로 id별 번역을 쓴다. 사용하지 않는 `PermissionRow`, `Stepper`와 stepper CSS를 삭제했다.
- **버린 선택**: QuickPanel에 큰 승인 카드를 그대로 넣는 방식은 D7의 3행·배지+Open 사양과 어긋난다. 가짜 영어 descriptor/라벨을 화면에서 조합하는 방식 대신 i18n 키로 옮겼다. 토큰 `tokens.css`는 TASK-34 소유라 편집하지 않았다.

## 검증과 결과

- `pnpm typecheck` 통과, `pnpm lint` 0 warnings / 0 errors.
- `pnpm test`: 64개 파일, **649 passed / 2 skipped**. 신규·확장 테스트는 설정면 26, QuickPanel 5(테마 동기화 포함), HUD 9, KO 비밀번호/키 교체/태그/시간 단위, 승인·진단·온보딩 흐름을 덮는다.
- `pnpm e2e:studio`: **14 passed**. `pnpm e2e:electron`: **4 passed**(빌드 포함, 오버레이 기하는 창/커서 기준 디스플레이 사용).
- 브라우저 감사: 960/1120/1240/1440/1680/1920 × EN/KO light + 1440 dark, HUD 3종, QuickPanel 5종 = **axe 21회 serious/critical 0**, console/page error 0.
- 실측 요약: 온보딩 1440 900/900·CTA bottom 885·inner bottom 876, 960/1120/1240 카드 2/2/3열·가로 오버플로 0. Providers main 704/824/944, 카드 346/406/307, ≥1440 main 724 + 도킹 380, 960 search 200. Settings 셸 160+20(960)/176+24(≥1120), 920 컬럼. Doctor 704/824/880 컬럼. HUD 1280·680 겹침/이탈 0, 480×360 슬롯 456×200 내부 스크롤. QuickPanel 420px@520·388px@420, 여백 50/16px, 오버플로 0.
- KO 누수 감사: 화면 문장 단위 영어 0(수정 전 Show/Hide password, replace key, Remove/Add more, s/min, Realtime 누수 해소). 남은 라틴 문자는 고유명·기술 식별자와 단위(`fps`, `px`), 플랫폼/스튜디오 메타(`macos`, `dry-run-studio`, `desktopCapturer`), CLI/모델/URL(`freedive --cli doctor`, `self-test`, `scripted-v1`, `sk-…`), 스튜디오 목 액션 내용(`Thanks, I will take a look today.`, `Confirm`)뿐이다.

## 남은 일·후속

- `fps`/`px` 단위와 플랫폼·CLI·모델 식별자는 D10 허용 범위로 남겼다. HUD 스튜디오 목의 영어 액션 텍스트/`Confirm`은 `bridge/studio.ts` 데모 픽스처(앱 크롬 아님)라 번역하지 않았다.
- `tokens.css`의 `--fd-fs-title-sm`은 이제 `setup.css`에서 쓰지 않지만 TASK-34 소유 파일이라 남겨 두었다. 토큰 정리는 TASK-34 후속 권장.
- “저장됨” 상태는 1.6초 후 idle로 페이드된다. 프로그래밍 포커스 제목 링과 hover 유무는 실제 데스크톱 키보드 탐색에서 한 번 더 확인하면 좋다.
- Electron E2E 4건이 커버하지 않는 실제 다중 모니터 오버레이·QuickPanel 위치와 라이브 STT 다운로드 동의 대화는 수동 확인이 필요하다. 브리지 이벤트 오류 토스트는 main이 보낸 `event.message`를 그대로 쓴다.
- 공유 공간 보고서: `tasks/TASK-33/report.md`(수용 기준 체크리스트·측정·누수 감사·캡처·커밋).

## 관련 문서

- 설계 기준: [docs/design-system.md](../../design-system.md) (TASK-33 Setup screens 절)
- 코드: `src/renderer/src/screens/{Onboarding,Providers,Settings,Doctor,OverlayHud,QuickPanel}.tsx`, `src/renderer/src/styles/setup.css`, `src/renderer/src/i18n/locales/`
- 테스트: `tests/ui/{setup-screens,quick-panel,overlay-hud}.test.tsx`, `e2e/{studio,electron}.spec.ts`
- 선행 기록: [TASK-34](TASK-34.md), [TASK-38](TASK-38.md), 계획 `tasks/TASK-33/plan.md`
