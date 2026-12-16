# TASK-29 브랜드·아이콘 체계 구축

- 상태: 완료
- 커밋: `de41a9a` feat(brand): 로고 SVG 기반 브랜드·앱 아이콘 체계 구축 (TASK-29)
- 공유 문서: [브랜드·아이콘 가이드](document://tasks/TASK-29/brand-guide.md)

## 한 줄 요약

제공된 `logo1.svg`·`logo2.svg`를 48 그리드 마스터로 정규화해 앱 아이콘(ICNS/ICO/PNG)·트레이·인앱 로고·파비콘을 만들고, Tabler 아이콘 크기·스트로크·누락 아이콘을 정리했다.

## 의도와 사용자 요구

- 사용자는 현재 UI를 "AI 슬롭"으로 진단하고, acedesign.io / x.com/\\_heyrico 방향의 **클론급 디자인 완성도**를 요구했다.
- 제공된 로고 SVG를 브랜드 자산의 단일 원천으로 삼아 Electron 앱의 아이콘·트레이·인앱 로고를 하나의 체계로 묶는다.
- 로고 기하는 유지하되 그라디언트·필터·타일 규칙을 문서화하고, 기존 아이콘의 들쭉날쭉한 크기·스트로크·누락을 바로잡는다.
- 무거운 의존성 추가 없이 `pnpm icons`로 재생성 가능해야 한다.

## 주요 결정과 이유

1. **원본 곡선을 정확한 원호로 재작성** — `logo1`의 두 조각을 중심 `(24,24)`, `R19`/`r11`, `stroke 8`, 180° 대칭으로 다시 썼다. 외곽과 캡 위치는 같고 경로가 단순해져 작은 크기에서도 래스터가 깨끗하다.
2. **원본 필터 스택은 버리되 타일 깊이는 유지** — `filter0_ddiii`(내부 하이라이트·erode 스트로크·다중 그림자)와 `filter1_d`는 16–32px에서 뭉개지고 ICO/트레이에서 회색 테두리처럼 보여 제거했다. 대신 잉크 타일 시트, 1u 림, 심볼 그라디언트 `white 0.8→0.5`를 남겼고, macOS 1024 마스터에만 얕은 타일 그림자를 다시 넣었다. 원본 필터를 그대로 보존하는 선택은 작은 크기 가독성 때문에 버렸다.
3. **아이콘 생성기는 Playwright Chromium + `iconutil` + 자체 ICO 인코더** — 이미 설치된 Playwright Chromium을 SVG 래스터라이저로 쓰고 ICNS는 macOS `iconutil`에 맡겼다. `sharp`/`canvas` 같은 래스터 의존성을 추가하는 선택은 버렸다. 생성물을 커밋하므로 CI/배포는 `pnpm icons` 없이 동작한다.
4. **플랫폼별 트레이 분리** — macOS는 검정+알파 템플릿(`trayTemplate.png/@2x`, `setTemplateImage(true)`)과 메뉴 템플릿 글리프 4종을 쓰고, Windows/Linux는 컬러 타일(`trayIcon.png/@2x`)만 쓰며 메뉴 아이콘은 붙이지 않는다(비-macOS 네이티브 관례). 모든 OS에 같은 템플릿을 쓰던 이전 방식은 어두운 작업표시줄에서 마크가 사라져 버렸다.
5. **워드마크는 원본 외곽선 유지** — 브랜드 폰트가 없으므로 Inter로 다시 조판하지 않고 `logo1`의 워드마크 경로를 그대로 썼다.
6. **아이콘 시스템을 CSS 토큰으로 통일** — 허용 크기 12/14/16/18/20/24와 공통 스트로크 `--fd-icon-stroke: 1.8`을 `tokens.css`/`icons.css`에 두고, 23개 파일의 개별 `stroke` prop을 제거했다. 아이콘별 미세 조정을 유지하는 선택은 시각적 일관성과 유지보수성을 위해 버렸다. `BrandMark`는 `currentColor` 단색 SVG라 아이콘 스트로크 규칙의 영향을 받지 않는다.
7. **브랜드 타일은 컴포넌트에서도 생성** — `BrandTile`은 인스턴스마다 고유 그라디언트 ID를 생성하고, `BrandMark`/`BrandTile`/`BrandWordmark`/`BrandLockup`이 `resources/brand` 마스터와 같은 경로·색을 쓰도록 테스트로 고정했다.

## 적용 범위

- 마스터 SVG 18개(`resources/brand/`), 생성 아이콘(`build/icon.{png,icns,ico}`, `build/icons/`, `resources/tray*`, `resources/icon.png`, `src/renderer/public/favicon.svg`).
- `scripts/icons.ts` 재작성, `electron-builder.yml` 플랫폼별 아이콘 지정, `electron-app.ts` 트레이/메뉴 배선.
- 인앱: 사이드바 `BrandLockup`+버전, 부트 스플래시, 세션 히어로·온보딩 eyebrow, QuickPanel 링크, HUD 버튼, 설정 About, 설정 내비 7개·카드 제목 아이콘 보완, 세 HTML 파비콘.
- 아이콘 감사: 사이드바 내비 17→20, 설정 내비 16, 혼재하던 11–18px과 1.7–2.4 스트로크 정리, `ToolCallCard` 로컬 `size=15/stroke=1.8`도 16·토큰으로 통일.

## 검증

- `pnpm verify`: 통과. typecheck OK, oxlint 0 warnings/0 errors, vitest 52 files·488 passed·2 skipped, electron-vite build OK.
- `pnpm icons`: 통과. `iconutil -c iconset build/icon.icns`로 ICNS 내 1024 이미지 확인.
- Electron `nativeImage` 로드: 창·트레이 1x/2x·트레이 메뉴 1x/2x 모두 로드, `setTemplateImage(true)` 후 `isTemplateImage` true 확인.
- Playwright studio: 라이트/다크 세션 히어로, 설정, 온보딩, QuickPanel, HUD에서 axe serious/critical 0, 콘솔 오류 0.
- `tests/ui/brand-assets.test.ts` 8개 테스트로 마스터 기하·색, 컴포넌트/마스터 경로 일치, PNG/ICNS/ICO 헤더, 트레이 치수, 빌더·메인 배선을 검증.
- 전후 캡처 9개 표면과 앱 아이콘·마스터 시트는 공유 공간 `tasks/TASK-29/refs/`에 저장했다.

## 남은 일·후속

- TASK-28 디자인 바이블이 아직 저장소에 없어 브랜드 토큰과의 정합성은 추후 맞춘다.
- `pnpm icons`는 Playwright Chromium과 macOS `iconutil`이 필요하다(산출물 커밋으로 일반 빌드는 무관). Linux CI에서 재생성해야 하면 별도 래스터 경로가 필요하다.
- 패키징된 macOS/Windows/Linux 산출물의 아이콘 임베딩과 실제 OS 트레이 렌더링은 배포 빌드 단계에서 확인한다.

## 관련 문서

- [브랜드·아이콘 가이드](document://tasks/TASK-29/brand-guide.md)
- [작업 계획](document://tasks/TASK-29/plan.md)
- `resources/brand/`, `scripts/icons.ts`, `src/renderer/src/components/brand/BrandMark.tsx`, `tests/ui/brand-assets.test.ts`
