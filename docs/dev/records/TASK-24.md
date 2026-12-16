# TASK-24 · affectUI 적합 후보 확인과 클론급 전 화면 재구축 (v0.3 F1)

**상태:** 완료 · 2026-12-16 · 커밋 `7981e47` (부모 `8169f56`, v0.2.0)

## 의도와 사용자 요구·질문

- v0.3 F1: affectUI 무료 레지스트리와 Pro 프리뷰를 먼저 조사한 뒤 현재 화면을 클론급으로 재구축하고, 과한 라운드·병렬 CSS·잘림 같은 AI slop 요소를 걷어낸다.
- 제약: Pro 소스는 복사하지 않고 공개 프리뷰만 관찰하며, 기존 안전·승인·i18n·E2E 계약을 보존하고 TASK-25/27과 동시 작업 중인 파일 경계를 침범하지 않는다.

## 주요 결정과 이유

- **후보 조사**: 무료 레지스트리(기존 vendored 36종 유지, 신규 vendoring 없음)를 확인하고 Pro 프리뷰(Approval Card·Chat Composer·Running Now·Stepper Form 등)는 구현 참고로만 관찰했다. 조사 캡처 29장·전후 10/11장은 공유 `tasks/TASK-24/refs/{aui,before,after}`에 있다.
- **프리미티브 실임포트**: `components/ui.tsx`가 affectUI 프리미티브 16종(Badge·Button·Card·EmptyState·FormField·IconButton·Kbd·SegmentedControl·Select·Switch·TextField·TextArea·Checkbox·Spinner·ProgressTracker·ThinkingLoader)을 import/재수출하고 Button/Card/Switch/IconButton/Field/TextInput/Badge는 어댑터로 감쌌다. 병렬 CSS 클래스(`.badge`/`.btn`/`.card`/`.segmented`/`.switch`/`.kbd`/`.field`/`.text-input`/`.select`/`.thinking`/`.empty` 등)를 삭제해 단일 출처로 정리했다.
- **폰트·토큰·높이**: `@fontsource-variable/inter`로 Inter Variable을 셀프호스트(woff2 48.36 KB, 네트워크 요청 없음), `--aui-font` 최상단으로 올리고 `--fd-control-sm/md/lg` 32/36/40과 HUD 전용 색 토큰을 정리했다.
- **Select API 변경**: 커스텀 콤보박스 `Select`를 `options=[{value,label}]` + `onChange(value)`로 바꾸고, jsdom용 `tests/setup.ts` 스텁(ResizeObserver/scrollIntoView)과 스튜디오 `?locale=` 프리뷰 시드를 추가했다.
- **온보딩 잘림 해소**: 1440×900에서 내부 폭 580, EN/KO 모두 scrollHeight 900/900, 액션 bottom 771/751로 뷰포트 안에 넣었다(변경 전 scrollHeight 1086).
- **HUD 물리 bounds 수정**: macOS 메뉴 바만큼 창이 39px 아래(y=39)에서 시작해 CSS `bottom:22px`만으로는 캡슐이 디스플레이 밖 17px였다. 실제 창 초과분을 `--hud-workarea-bottom`/`--hud-bottom-overflow` 39px, `--hud-top-inset`으로 주입해 캡슐 물리 bottom 1147(디스플레이 1169 안 22px), orb·슬롯·카드·버튼 4개까지 모두 workArea/디스플레이 안에 들였다. `e2e/electron.spec.ts`가 DOM rect를 실제 창 bounds로 변환해 물리 좌표를 상시 검증한다.
- **의도적 편차**: Badge radius는 벤더 값(4/5px) 유지, Providers 선택 카드 azure ring 유지, QuickPanel 닫기 링크 유지, 온보딩 Ready 단계 ProgressTracker 채택.
- **버린 선택**: Pro 소스 복사(공개 프리뷰만 관찰), 벤더 컴포넌트 유지 + 병렬 CSS 공존(단일 출처 위반), HUD `bottom` 값만 키우기(workArea·다중 디스플레이에서 재발).
- **보류(P2)**: Timeline ToolCallCard 흡수, drive-confirm Dialog 치환, Tooltip·DropdownMenu·Skeleton·CodeBlock.

## 검증과 결과

- 커밋 스냅샷 `7981e47` 클린 트리: node/web typecheck, `electron-vite build`, vitest **43파일 386 passed / 1 skipped**, E2E **11/11**(studio 8 + Electron 3, axe serious/critical 0) 통과.
- 작업 트리에서는 **51파일 465 passed / 2 skipped**였고, lint는 TASK-24 파일 기준 0 경고였다(당시 전체 23건은 TASK-25 수정 파일 경고).
- CSS 감소: `app.css` 3161→2833줄(−328), `setup.css` 501→471줄(−30), `session.css` 409→374줄(−35).
- 잘림·기하 실측: 온보딩 EN 900/900·CTA bottom 771, KO 900/900·751; HUD 캡슐·orb·슬롯·카드·버튼 모두 디스플레이 `{0,0,1800,1169}` 안, 캡슐 bottom 1147.
- 당시 `pnpm verify` 전체는 TASK-25의 미완 파일 `tests/providers/http-baseurl.test.ts` 타입 오류 1건 때문에 끝까지 통과하지 못했으나, TASK-24 파일 오류는 0이었고 TASK-25 수정 뒤 전체 게이트가 통과했다.

## 남은 일·한계

- P2 4종은 후속 화면 재구축(TASK-33/34)에서 이어서 다룬다.
- 실제 TCC 캡처·입력·다중 모니터 이동은 검증하지 않았고, 물리 bounds 회귀는 개발 머신의 디스플레이 레이아웃 기준이다.
- `--fd-fs-title-sm` 별칭과 잔여 raw 타이포·라운드 정리는 후속 토큰화 과제로 남았다.

## 관련 문서

- 공유 공간 `tasks/TASK-24/evidence.md`, `tasks/TASK-24/plan.md`, `tasks/TASK-24/refs/`
- 사전 감사: `tasks/TASK-20/affectui-browser-audit.md`
- 코드: `src/renderer/src/components/ui.tsx`, `src/renderer/src/styles/{app,setup,session}.css`, `src/main/app/electron-app.ts`, `e2e/electron.spec.ts`
- 다음 단계: [TASK-28](TASK-28.md), [TASK-34](TASK-34.md), [TASK-33](TASK-33.md)
