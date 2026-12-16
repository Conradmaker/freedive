# TASK-27 · FirstSuccess-231 동선과 세션 레이아웃·상태·문구 수정

**상태:** 완료 · 2026-12-16 · 커밋 `4fa6448`(본체), `58db7c1`(i18n 후속) · base `0d964c8`(TASK-25)

## 의도와 사용자 요구·질문

- TASK-22 감사 §6.1–§6.7과 A1–A12를 통과시키고 FirstSuccess-231 예산(2화면·입력 3회 이하·승인 1회 이하·첫 완료 5초 이내)을 실측으로 증명한다.
- Blocker: 완료/긴 타임라인에서 컴포저 잘림(D-01), studio 완료 후 Acting 고정(D-02), HUD 물리 잘림(D-03, TASK-24 기수정 확인). Major: 온보딩 모드 토글·권한 카운트 불일치(D-04/D-08), Drive 모달 포커스(D-05), provider 왕복 단계 리셋(D-06), 한국어 혼섞임(D-07), 헤더 제목 잘림·요약 배지(D-10).
- TASK-26 §6.2 P0/P1 중 세션 항목(verification enum, 오류·사유 코드, 승인 크롭 미리보기·전역 단축키, 공개 안내)을 TASK-27 범위로 채택한다.

## 주요 결정과 이유

- **온보딩 4→2단계(Permissions → Ready/Mode)**: provider 연결은 Providers 허브에 위임하고 인라인 `ProviderConnectCard` 재도입은 버렸다. TASK-25 계약은 유지했다 — `onboarding-provider-summary`(v2 활성 provider 라벨/상태), `onboarding-choose-provider`(Providers 위임 버튼), setup-store `onboardingStep` 영속(완료 시 0 리셋, 건너뛰기는 마지막 단계). 2단계 압축에 맞춰 clamp를 0..1로 좁혔고 건너뛰기는 `STEPS.length-1`(=1, TASK-25의 3을 clamp한 값과 동일)로 둔다.
- **v2 단일 상태원**: 온보딩·readiness가 `settingsV2`/`statusesV2`를 읽고 v1은 폴백으로만 쓴다. `setMode`/`setApprovalMode`는 v2 저장 후 v1·세션 상태를 함께 미러한다(D-04). 저장≠활성화는 TASK-25 소유로 보존했다.
- **권한 카운트 통일**: `lib/permissions.ts`의 `summarizePermissions`가 attention(denied|restricted)과 notDetermined를 분리하고, 온보딩·readiness·프리플라이트가 같은 요약을 공유한다(D-08). 모두 허용은 notDetermined 0일 때만 참이다.
- **완료 진실성**: `StudioBridge.finishTurn`이 `session.state done` 후 `session.done(verification)`을 emit한다. reducer는 busy→done 전이에서 Stop이 보낸 idle을 보존하고, 헤더 배지는 상태 라벨(완료/중지/오류)만 쓰며 요약은 보조 줄·타임라인으로 내렸다. `.screen-title`은 shrink 금지·nowrap(D-02/D-10).
- **레이아웃**: `.session` grid 행을 `minmax(0,1fr)`로 고정하고 `.main-with-readiness`/`.session-main`/Inspector에 `min-height:0`, Inspector 자체 `overflow-y:auto`를 적용해 긴 타임라인에서도 컴포저를 뷰포트 안에 둔다(D-01).
- **i18n 코드화**: risk 사유·미리보기(`reasonKey`/`previewKeys`), provider 상세(`detailKey`), 드라이런 상세, 데모 요약·스크롤 방향, Doctor 라벨을 렌더 시 번역하고 모델 생성 텍스트는 통과시킨다. 5개 언어(en/ko/zh/ja/hi) 키를 추가하고 패리티 테스트로 확인한다(D-07).
- **studio 테스트 가능성**: `?fresh=1`로 온보딩을 노출하고 seed 쿼리를 제거해 리로드 영속을 확인한다. 설정/언어/테마/모드/온보딩/권한을 localStorage에 저장하고 가짜 `permissions.request` 전이·시뮬레이션 토글·시나리오 픽커·초기화·정직한 steer를 제공한다. TASK-25 provider mock은 건드리지 않았다(D-11).
- **TASK-26 반영/보류**: verification enum(`verified|unverified|asked|stopped`), 오류·사유 코드와 안전 렌더, ApprovalCard 대상 크롭(≤240×108)·전역 CmdOrCtrl+Shift+Enter/Esc, 온보딩 공개 안내(상시 감지 정직 표기)를 반영했다. §6.3 큰 기능(perceptual change gate, repeat/post-check emission, destructive typing DENY, silence gate, local command expansion)과 P2-6 `formatUntrustedBlock`은 TASK-27 범위 밖이라 보류했다.
- **reducer 'Session finished' 실패**: TASK-25가 빈 summary fallback을 제거한 데 맞춰 `tests/ui/reducer.test.ts`가 빈 노트를 기대하도록 갱신했다. 화면의 localized fallback은 UI가 공급한다.

## 검증과 결과

- `pnpm verify`: typecheck 통과, lint 0 warnings/0 errors, vitest **51 files · 480 passed · 2 skipped**, build 성공.
- Studio E2E **14/14**(axe serious/critical 0), Electron E2E **4/4**(TASK-27 A5 한국어 1240×820 회귀 추가). A1–A12 측정 스크립트 2종 모두 exit 0.
- studio: A1 온보딩 1단계 515ms · A2 Skip→Start 2클릭·라벨 "드라이런으로 시작" · A3 첫 추천 안전 데모 승인 0회/856ms/배지 "완료"/요약 "완료 — 검증됨 · 아래로 스크롤했습니다."/Stop 0/컴포저 포커스/두 번째 턴 실행 · A4 email 승인 2회 한국어 사유·미리보기, 컴포저 bottom 791.4≤900, `elementFromPoint`가 `composer-input` · A7 HUD 640×400 슬롯 12–302·카드 50–300·`overflow-y:auto`·캡슐 top 316 겹침 없음 · A8/A9 카운트 동일("권한 1개 확인 필요 · 아직 요청하지 않은 권한 1개"), Tab 순회·Esc Dry run 복귀·포커스 복귀, Drive 즉시 선택/차단, `?permissions=needed`는 프리플라이트로 차단 · A10 단계 2 유지·OpenAI saved·활성 Demo·readiness 일치 · A11 ko/dark/Drive/온보딩 영속·Doctor 한국어 · A12 "해결됨"+사용자 말투 "다시 시도해 주세요" 후 완료.
- Electron: 실행→온보딩 1951ms, Skip→Start 2클릭·히어로 618ms, 첫 완료 401ms·승인 0회·"완료", A5 `inner 1240×820`·컴포저 703–733≤820·`elementFromPoint` 컴포저·헤더 "세션" 25/25 전체 표시·한국어 승인 사유/미리보기.
- FirstSuccess-231 전→후: 4단계(6클릭/4.2s, 완료 후 컴포저 410px 아래·studio 107px 잘림·Acting 고정·승인 2회) → 2단계(2클릭/0.62s 히어로, 안전 데모 승인 0회/0.40s, 컴포저 보임·포커스, 두 번째 작업 즉시 가능). 전/후 캡처는 `tasks/TASK-27/refs/`에 있다.
- 참고: 로컬 작업 트리에 TASK-25의 미커밋 timeout/config 정리 9파일이 남아 있어 병렬 vitest 첫 실행에서 간헐 실패가 있었으나 재실행과 `pnpm verify`는 통과했다. 커밋 트리에는 TASK-25가 커밋한 30초 timeout 설정이 그대로 있다.

## 남은 일·후속

- TASK-26 §6.3/P2-6 보류 항목과 repeat/stale/post-check/stuck **emission**은 후속 태스크로 제안한다(코드·키·안전 렌더는 마련됨).
- Activity 피드 요약 일부는 영어로 남고, 빈 히어로 VoiceStrip(D-14), 승인 resolved scope 라벨의 짧은 원문 노출, studio 시나리오 라벨 일부가 후속 정리 대상이다.
- 작업 트리의 TASK-25 잔여 미커밋 9파일은 TASK-27 커밋에서 제외했으며 TASK-25/오케스트레이터가 정리한다.

## 관련 문서

- `docs/dev/README.md`, `docs/providers.md`, `docs/validation.md`
- workstream 공유 문서: `tasks/TASK-27/plan.md`, `tasks/TASK-22/session-first-run-audit.md`, `tasks/TASK-26/opensky-freefall-analysis.md`
- 증거: `tasks/TASK-27/refs/`(로컬 untracked), 측정 스크립트 `tasks/TASK-27/measure-studio.mjs`·`measure-electron.mjs`
