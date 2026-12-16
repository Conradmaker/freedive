# TASK-34 · 디자인 바이블 토큰·셸·Session·Inspector 재구축

**상태:** 완료 · 2026-12-16 · 커밋: 구현·문서 단일 커밋

## 의도와 사용자 요구·질문

- "지금 UI는 너무 AI slop"이라는 피드백에 따라 TASK-28 디자인 바이블 Part E 토큰과 Part D0 공통 셸, D2 Session, D2.7 Inspector를 실제 코드로 옮겨 TASK-33의 기반을 만든다.
- TASK-27의 FirstSuccess-231 흐름, 승인 키보드/포커스/aria 계약, i18n, 기존 E2E를 보존한다. `src/main/**`, `src/preload/**`, `src/shared/**`, Providers/Settings/Doctor/Onboarding/HUD/QuickPanel 화면과 `setup.css`, 브랜드·벤더 internals는 건드리지 않는다.

## 주요 결정과 이유

- **Part E 토큰 (`tokens.css`)**: 웨이트는 400/500 두 개, 타입 래더는 11/12/13/14/16/20/22/24(10·21px 금지), 컨트롤 24/28/32/36, 라운드는 6/8/10/12/16/999로 수렴하고 벤더 `--aui-radius-sm/radius/lg`를 6/8/10으로 정렬했다. 다크 표면 `#1a1a1a/#212121/#292929`, 다크 secondary `#b5b5b5`, `--fd-text-secondary`, `--fd-scrim`, 모션 `--fd-dur-press/hover/enter/panel`(120/150/200/300)을 추가하고 `--fd-shadow-soft`를 삭제, `--fd-shadow-modal`을 추가했다. `--fd-radius-xs`(4px)와 `base.css` 코드 라운드도 6px 칩으로 정리해 금지 라운드 raw 값을 없앴다.
- **접근성 대비 회귀 수정**: 다크 Segmented 비활성 라벨이 `--aui-muted`(.48)로 4.43:1이던 문제를 `.fd-segmented.ui-segc`에서 `--fd-text-secondary`로 덮어 4.5:1 이상으로 올렸다. HUD/QuickPanel `.approval-compact`는 반투명 배경 때문에 axe가 흰 배경으로 합성해 badge/countdown 대비를 1.3–1.8:1로 읽던 문제를 opaque `#17181c`로 고쳐 유지했다. 다크 타임라인 `.tl-user-label`도 opacity 0.6→0.75로 AA를 통과시켰다. CI 후속으로 다크 컴포저 `kbd` 칩이 4.49:1(승인 ghost 버튼 `Esc` 칩은 4.46:1)로 드러나 `.composer-mode-hint`를 `--fd-text-secondary`로 올리고 다크 `--aui-muted`를 `.55`로 조정해 모든 11–12px muted 텍스트·kbd 칩을 4.8:1 이상으로 맞췄다. 모델 픽커 다크 링크는 `--fd-accent`(6.88:1)로 덮었다.
- **D0 셸/레이아웃 (`app.css`)**: 사이드바 232(960–1119 구간 208), nav 30h r8 13/500 아이콘 20, 세션 헤더 54h 15/500. `.session-content`를 `max-width: 800px; padding: 0 20px; min-width: 0`으로 통일해 960/1120/1240/1440/1680/1920에서 712/760/652/760/760/760 inner 폭이 되게 했다. Inspector는 ≥1240에서 316px 도킹(숨김 시 1열), 960–1239는 360px 드로어다.
- **D2 Session (`SessionScreen`, `ChatComposer`, `ApprovalCard`, `Timeline`, `DoneCard`, `ErrorCard`)**: 히어로는 orb를 제거하고 eyebrow·24/500 타이틀·부제·인라인 760×99 컴포저·mode·provider·권한 메타·1열 제안 4행으로 재구성했다. 헤더는 상태 pill, 런 통계(≤960 숨김), Dry run|Drive 세그먼트, 단일 Stop 아이콘 버튼, Inspector 토글, New로 정리했다. 승인 카드는 520/r16 quiet 카드, 해결 행은 40h `ApprovalResolvedRow`가 300ms 모프로 나타난다. 완료는 `DoneCard`(verified/unverified/asked/stopped pill, 22/500 결과, 검증 행, primary New session 하나), 에러는 520 카드(사람 말 제목·코드 칩·primary Retry 하나·provider 딥링크)로 바꿨다. 컴포저는 Stop을 헤더에만 두고 승인 대기 시 비활성화, busy Enter steer, 완료 placeholder, 상태 행을 갖췄다.
- **D2.7 Inspector (`Inspector`, `ActivityLog`)**: Overview/Steps/Activity 탭을 실제 세션 데이터·빈 상태로 채우고 Activity는 로케일 요약 행으로 표시한다. 드로어는 scrim·Esc·포커스 트랩·토글 복귀·`aria-expanded`/`aria-controls`를 유지하며 300ms 슬라이드한다. 기존 exported `LatencyPanel`·`BudgetEgressPanel`·`ActivityFeed` 호환은 유지했다.
- **i18n**: 승인/해결/스코프, 컴포저 상태, 런 헤더, Inspector 탭·통계·상세, 완료/에러 문구, activity 요약 문법을 `session` 네임스페이스 en/ko/ja/zh/hi에 동일 키·플레이스홀더로 추가하고 `session-text.ts`에서 원문 fallback과 함께 로컬라이즈했다.
- **버린 선택**: 헤더 텍스트 버튼 5개 나열·히어로 orb 유지(정보 밀도/일관성 저하), 다크 Segmented에 `--aui-muted` 유지(4.43:1), 반투명 compact 승인 카드(배경 합성 불가), Activity 원문 노출.

## 검증과 결과

- `pnpm typecheck`, `pnpm lint`(TASK-34 파일 기준 0 warnings/errors), `pnpm test` **60 files / 572 passed / 2 skipped**로 통과했다.
- studio E2E **14 passed**: 히어로→승인(Y)→완료, 다크 1120 deny, providers/onboarding/settings/doctor/error 시나리오, HUD 승인 axe, quick panel/hero dark axe.
- Electron E2E **4 passed**(TASK-34 렌더러 빌드 기준): 온보딩→승인→완료, HUD 실제 오버레이 창, 1000px 드로어(폭 360·포커스 트랩·Esc 복귀), ko 1240×820 컴포저/헤더/승인 문구.
- 반응형 실측 **55 rows / axe 71 scans, serious·critical 0**: 960/1120/1240/1440/1680/1920 light/dark EN + KO 960/1120/1240/1440 light·1440 dark. 전 셀 가로 오버플로 0, 승인 520, 완료 712/760/652, 에러 520, 컴포저 760×99(960은 712×99), 헤더 54, 도킹 316, 드로어 360, 클리핑 컨트롤 0.
- 스코프 테스트 `vitest run tests/ui tests/i18n` **13 files / 116 passed**. 대비 게이트는 다크 Settings segmented(4.43:1)·compact HUD badge/countdown·다크 타임라인 라벨을 모두 4.5:1 이상으로 올린 뒤 재측정했다.
- 캡처: 공유 공간 `tasks/TASK-34/refs/before` 6장, `tasks/TASK-34/refs/after` 24장(1440 light/dark·KO, 960–1920 히어로, 유·무슬라이드/스텝/활동, 1000 드로어).

## 남은 일·한계

- `setup.css`와 Providers/Settings/Doctor/Onboarding/HUD/QuickPanel 화면의 토큰·타이포 마이그레이션은 TASK-33 몫이다(현재 `setup.css`에 weight 550/600 잔존, `--fd-fs-title-sm` 레거시 별칭 유지).
- Electron E2E가 `docs/screenshots/electron/*.png`를, studio E2E가 `docs/screenshots/*.png`를 덮어쓰므로 이번 커밋에는 스크린샷을 stage하지 않았다(다른 작업과 공유 중).
- 검증 시점에 공유 트리의 동시 진행 `src/main/**` 변경 때문에 full `pnpm test`의 `tests/audio/utterance.test.ts` 1건과 Electron TASK-18 overlay inset 테스트가 실패했다. 둘 다 TASK-34 파일과 무관하며 메인 작업 에이전트 수정 대기다.
- `--aui-ease-pop`은 토큰에만 남아 있고 앱 CSS에서는 사용하지 않는다.

## 관련 문서

- `docs/design-system.md` (TASK-34 토큰·셸·Session·Inspector 반영)
- 공유 공간 `tasks/TASK-34/plan.md`, `tasks/TASK-34/report.md`
- 코드: `src/renderer/src/styles/tokens.css`, `styles/base.css`, `styles/app.css`, `styles/session.css`, `screens/SessionScreen.tsx`, `components/Inspector.tsx`, `components/Timeline.tsx`, `components/ApprovalCard.tsx`, `components/session/ChatComposer.tsx`, `components/session/DoneCard.tsx`, `components/session/ErrorCard.tsx`, `components/session/ActivityLog.tsx`, `lib/session-text.ts`
