# TASK-23 · v0.3 인수 체크 재측정·문서·0.3.0 패키징·릴리스 (라운드 2)

**상태:** 완료 · 2026-12-16 · 기준 `56ec69c`, 릴리스 자산 `33faa11`, 문서 `57ae7b8`, 대화상자 i18n `5f753b4`(TASK-38), 리뷰 지적 문서 정정 `abe8e0e`, v0.3.0 태그 대상 커밋(이 기록)

## 의도와 사용자 요구·질문

- v0.3.0 출시 전 최종 검증(라운드 2)으로 전체 게이트 재실행, A1–A12 수용 체크와 FirstSuccess-231 재측정, 실 CLI 스모크, 문서·스크린샷 갱신, 앱 버전 0.3.0, 패키징·패키지 CLI/GUI 확인, 공유 문서 갱신, 커밋·푸시·CI 그린을 수행하고 독립 리뷰 뒤 태그·릴리스로 마무리한다.
- 초기에는 태그 `v0.3.0`과 GitHub 릴리스를 독립 리뷰 전까지 금지했고, 독립 리뷰(TASK-39) 2라운드 "충족" 판정 뒤 이 최종 커밋에 태그·릴리스를 게시한다. `promises/freedive/promise.md`와 `ledgers/`는 수정하지 않는다.
- 사용자 결정: `THIRD_PARTY_NOTICES.md`에 Altitude·localdive·opendive를 추가하지 않는다(기존 유지).
- 과장 금지: 측정값과 실제 코드·검증 범위를 일치시키고, 이전 라운드의 낡은 주장은 정직하게 정정한다.

## 주요 결정과 이유

- **커밋 2개로 분리**: `33faa11`은 버전 4개 지점(`package.json`, `platform-info.ts`, `studio.ts`, `app-store.ts`)과 v0.3.0 스크린샷 26개. 문서 커밋은 릴리스 커밋의 CI 실행(`49766871371`, 5개 잡 성공)을 인용하므로 문서에 푸시 후 생성되는 실행 ID를 미리 넣지 않아도 된다. 문서 커밋의 CI는 공유 증거에 별도 기록한다.
- **스크린샷 구성(26장)**: studio E2E 11장(Playwright 2×: 1440×900→2880×1800 8장, 1120×760→2240×1520 2장, 1280×800 `hud-approval-studio`→2560×1600), Electron E2E 3장(`scale:'css'` 1240×820 1×: `electron/approval`·`done`·`settings-ko`), Electron HUD 물리 디스플레이 검증 캡처 1장(`electron/hud-approval.png` 3600×2338), 패키지 GUI 1장(`electron/packaged-onboarding.png` 1240×820), 스튜디오 브리지 정적 10장(1440×900 1× 7장 + `hud-approval-light` 1280×800, `quickpanel-light` 520×360, `session-hero-light-960` 960×760). 모두 v0.3.0 배지가 보이도록 재캡처했고 README 경로는 그대로 유지했다.
- **독립 리뷰(TASK-39) 후속**: 1라운드 "지적 해소 후 충족" → 2라운드 최종 판정 **충족(`v03-review.md` v2, 남은 소재적 지적 없음)**. M-2(네이티브 STT 동의·CLI 선택 대화상자 5개 로케일)는 TASK-38이 `5f753b4`로 해소했다. M-1은 문서 정정 최소안으로 닫아 README·architecture의 예산 설명을 "세션 시간 예산만 설정·집행, 프레임/요청은 집계·표시만 하고 상한 미배선"으로 고쳤고 설정·오케스트레이터 배선은 하지 않았다. N-1은 design-system의 타입 래더·라운드 서술을 실제 CSS 잔여 raw 값(12.5px 25곳, 15px 9곳, 4/5px 11곳, 1–2px 4곳, 미참조 `--fd-fs-title-sm`)과 맞췄다. N-2는 스크린샷 26장 구성·해상도 메타데이터를 실제 파일·Electron `scale:'css'`·추가 HUD 캡처에 맞게 정정했다. 누락 개발 기록 TASK-24·TASK-28·TASK-32와 인덱스 행을 추가했다. N-3(테스트 수치 기준 커밋)은 최종 HEAD 실측 65파일 656 passed / 2 skipped(658)로 갱신하고 649는 `5f753b4` 이전(`56ec69c`/`33faa11`) 기준임을 명시했다.
- **정직한 문서 정정(버린 선택: v0.2 문구 유지)**:
  - Doctor v2 캐시는 앱 Doctor에만 연결(`electron-app.ts`)되고, CLI `freedive --cli doctor`는 여전히 v1 `checkProviderStatus`다.
  - `StructuredDecider`는 `decision.ts`에 있으나 컨트롤러가 주입하지 않아 현재 로컬 결정자만 동작한다.
  - 민감 창 제목 차단은 macOS 전용, `excludedApps`는 프롬프트 지침일 뿐 캡처를 가리지 않는다.
  - Claude 웜 스페어는 세션 시작·프로바이더/설정 변경 때 `cli-claude`에만 예열되고 첫 요청은 콜드, `smoke-cli`는 앱 밖 실행이라 콜드다(웜 경로는 fake CLI 테스트만).
  - STT 캐시는 체크섬 고정 없이 기능적 무결성만 확인한다.
  - `--json` stdout은 `[login-shell-env]` 로그 블록이 앞에 붙어 엄격한 단일 JSON이 아닐 수 있다(이번 스모크에서 관찰).
  - EN 온보딩 2단계는 900px 뷰포트에서 문서 높이 904px(CTA는 884.5px에 보임) — 4px 초과를 그대로 기록했다.
- **실측값은 최종 재실행 결과 파일 기준**으로 기재했다. A1–A12 스크립트는 작업 중 자체 하네스 버그(A9에서 2단계 라디오를 읽음)를 수정한 뒤 재실행한 결과다.

## 검증과 결과

- `pnpm verify`(최종 HEAD, `5f753b4` 이후): typecheck·lint(0 warnings/0 errors)·vitest **65파일 656 passed / 2 skipped(658)**·build 통과. 스킵 2건은 플랫폼별(Windows 전용 1, 비Windows POSIX 권한 1). 최초 기준 `56ec69c`(`33faa11` 빌드, TASK-38 테스트 추가 전) 실행은 64파일 649 passed / 2 skipped(651)이었다.
- `pnpm exec electron . --cli self-test --json`: **17/17**, `ok: true`.
- Playwright E2E: studio **14** + Electron **4** = **18/18**, axe serious/critical 0 게이트 포함. 버전 범프 후에도 studio 14·Electron 4 재실행 통과.
- A1–A12: studio(1440×900 ko, HUD 640×400, `?permissions=needed`, `?scenario=error`)와 실제 Electron(1240×820 ko, 임시 `FREEDIVE_HOME`) 모두 통과. FirstSuccess 스튜디오 로드→첫 완료 **2206ms**(온보딩 403 + 히어로 944 + 완료 837, 2화면·포인터 3회·승인 0), Electron 온보딩→히어로 462ms→완료 343ms.
- 실 CLI 스모크(합성 640×400, 읽기 전용, BYOK·과금 없음): Codex 0.172.0 **10189ms** `["done"]`, Claude 2.1.332 **3666ms** `["annotate","done"]`, Antigravity 1.5.32 **37086ms** `["done"]`. 문서의 1.5.31을 1.5.32로 갱신.
- 벤치마크(`--no-write`): 로컬 경로 모두 1ms 미만. `eventlog.append-and-read` 0.216ms(v0.2 0.064), orchestrator dry-run 0.019/0.046ms(v0.2 0.014/0.028)로 단일 실행 기준 상승을 숨기지 않고 기재.
- 패키징(`pnpm package:mac`): `dist/mac-arm64/Freedive.app` **637MB**, unsigned(`identity: null`), CFBundleShortVersionString 0.3.0. 패키지 CLI `freedive 0.3.0`·self-test **17/17**, 패키지 GUI는 Playwright로 실행해 `app.isPackaged: true`, 한국어 온보딩, `v0.3.0` 배지, 오류 0 확인.
- CI: 릴리스 커밋 `33faa11`([run 49766871371](https://github.com/Conradmaker/freedive/actions/runs/49766871371)), 문서 커밋 `57ae7b8`([run 49767904076](https://github.com/Conradmaker/freedive/actions/runs/49767904076)), 리뷰 정정 커밋 `abe8e0e`([run 49775665459](https://github.com/Conradmaker/freedive/actions/runs/49775665459), `5f753b4` 포함) 모두 5개 잡 성공. 이 v0.3.0 태그 대상 커밋의 CI 실행은 공유 증거에 기록한다.

## 남은 일·한계

- **2단계 완료**: 독립 리뷰(TASK-39) 2라운드 최종 판정 "충족"(`v03-review.md` v2) 뒤 이 커밋을 대상으로 태그 `v0.3.0`과 GitHub 릴리스를 게시한다. 태그 커밋 CI·릴리스 URL·게시 시각은 공유 공간 `promises/freedive/evidence/v03-validation.md`, `promises/freedive/validation-strategy.md`, `tasks/TASK-23/release-notes-v0.3.0.md`에 기록한다.
- 미실행: 실 Whisper 다운로드·실마이크, 실 TTS 재생, Realtime 실소켓, 과금 API 호출, macOS TCC 프롬프트와 실제 입력 주입, Windows/Linux 실기기, 실제 다중 모니터 이동, STT 동의 네이티브 대화, `⌃Space`·`⌘⇧↵` 전역 단축키 E2E, 실제 다중 턴/웜 Claude 유료 호출.
- 구조적 한계: `path`/`hold`/`open-url` 액션 없음, `verifiedAt` 없음, 3회 무변화 강제 중지 없음, 포인터 비콘 렌더러·HUD 드래그·문맥 압축 미구현, 비밀 창 제목 macOS 전용, STT 체크섬 미고정, 승인 별도 창 없음.

## 관련 문서

- 코드/버전: `package.json`, `src/main/app/platform-info.ts`, `src/renderer/src/bridge/studio.ts`, `src/renderer/src/store/app-store.ts`
- 문서: `README.md`, `docs/validation.md`, `docs/providers.md`, `docs/design-system.md`, `docs/architecture.md`, `docs/screenshots/`
- 공유 공간: `promises/freedive/evidence/v03-validation.md`, `promises/freedive/validation-strategy.md`, `tasks/TASK-23/release-notes-v0.3.0.md`, 리뷰 `promises/freedive/evidence/v03-review.md`
- 이전 기록: [TASK-24](TASK-24.md), [TASK-28](TASK-28.md), [TASK-32](TASK-32.md), [TASK-33](TASK-33.md), [TASK-34](TASK-34.md), [TASK-38](TASK-38.md)
