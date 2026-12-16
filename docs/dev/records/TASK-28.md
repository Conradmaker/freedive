# TASK-28 · acedesign·heyrico 원칙과 affectUI 전수 분석 (디자인 바이블)

**상태:** 완료 · 2026-12-16 · 코드 커밋 없음(리서치 산출물은 공유 공간)

## 의도와 사용자 요구·질문

- 사용자 지시: x.com/_heyrico의 글·작업과 acedesign.io 최신 works를 꼼꼼히 분석해 레이아웃·디자인 원칙에 "빙의"된 수준으로 진행하고, affectui.com의 components·screens·blocks를 전수 훑어 유사 케이스마다 거의 클론해 시스템화한다. "지금 UI는 너무 AI slop"이라는 진단에서 출발했다.
- 읽기 전용 리서치다. 저장소 코드는 바꾸지 않고, 후속 구현 에이전트가 추가 조사 없이 실행할 수 있는 디자인 바이블과 화면별 청사진을 남긴다.
- 핵심 질문: 현재 화면이 왜 AI slop처럼 보이는지, 어떤 원칙을 어떤 화면·토큰으로 옮길지, 960–1920·EN/KO에서 깨지지 않게 반복 적용할 기준은 무엇인지 정한다.

## 주요 결정과 이유

- **수집·보관**: 기준 HEAD `bba2d2b`. acedesign 45·heyrico 46·affectUI 302·현재 Freedive 89 파일을 `refs/archives/*.zip`과 `refs/<source>/`에 보관하고 baseline 화면 캡처 47장을 남겼다. 모든 주장에 `[M]` computed style/rect, `[C]` 캡처, `[A]` heyrico 인용, `[R]` acedesign 실측 태그를 붙였다.
- **affectUI 카탈로그**: 312개 항목을 Components 190 · Screens 63 · Blocks 17 · Illustrations 31 · Motion 11로 분류해 `refs/affectui-catalog.md`(479줄, 58 KB)로 정리했다.
- **acedesign·heyrico 관찰**: acedesign 최신 works 9개(lightbound·conduit·twin·langdock·marketer·alpaca·aster·scout·teamloom)와 heyrico 아티클 2편·게시글 원문(타임라인 118개 중 원칙 관련 12개)을 캡처·실측해 `refs/acedesign/`, `refs/heyrico/`에 보관했다.
- **원칙과 진단**: Part A에 heyrico·acedesign 원칙 12개(R1 weight 400/500, R2 11–24 타입 래더, R3 6/8/10/12/16/999 라운드, R4 화면당 accent 1회, R5 상태색은 의미 있을 때만, R6 primary 하나, R7 상태 배지 상시 노출, R8 4단계 회색 표면, R9 760/948 컬럼, R10 로딩/빈/에러/완료 상태, R11 실제와 맞는 상태 문구, R12 보이고 되돌릴 수 있는 액션)을 정리했고, Part C에 AI slop 원인 C1–C15(10개 weight, 13개 라운드, 3개 알파 체계, accent 6회 등)를 실측으로 진단했다.
- **실행 청사진**: Part D0 공통 셸, D1 온보딩 2단계, D2 Session(D2.1–D2.7 히어로·컴포저·실행·승인·완료·에러·Inspector), D3 Providers, D4 Settings, D5 Doctor, D6 HUD, D7 QuickPanel, D8 상태 매트릭스, D9 모션, D10 카피/i18n, D11 반응형(960/1120/1240/1440/1680/1920)을 명세화했다.
- **토큰 델타(E)**: 타입·간격/컨트롤·라운드·컬러·그림자·모션·아이콘·`tokens.css` 스케치와 우선순위 P0-1–P2-2를 제시했다.
- **한계 처리**: x.com 로그인 벽은 한국어 토글·공개 게시물·아티클로 보완했고 일부 타임라인은 잘려 있다. acedesign 제품 이미지는 2560/4320px 평면 이미지라 내부 픽셀 실측이 불가능했고, affectUI Pro 소스는 401로 접근할 수 없어 공개 프리뷰와 computed style만 사용하며 Freedive 구현은 네이티브로 다시 작성한다는 한계를 Part G에 명시했다.
- **버린 선택**: "AI slop"을 추상 지적만으로 남기지 않고 computed style 실측 수치(C1–C15)로 고정했다. Pro 소스 확보 시도는 라이선스·접근 한계로 중단했다.

## 검증과 결과

- 산출물: `tasks/TASK-28/design-bible.md`(약 103 KB, 1000+줄), `refs/affectui-catalog.md`, `refs/README.md`(출처·URL·한계), `refs/archives/{acedesign,heyrico,affectui,freedive}.zip`, `refs/{acedesign,heyrico,affectui,freedive}/`, `refs/baseline` 47장.
- 후속 구현이 이 바이블을 실제로 소비했는지는 독립 리뷰 R17에서 아카이브 파일 수(45/302/46/89)·카탈로그(58 KB)·TASK-34 before 6/after 24장·TASK-33/34 보고서로 확인됐다.
- 코드 변경이 없는 리서치 태스크라 자체 테스트·커밋은 없다.
- 캡처 기준 주의: 일부 before 캡처는 clean worktree `bba2d2b`(온보딩 수정 전)에서 찍었고, 수정 적용 후 수치(EN/KO 900/900 등)는 오케스트레이터 전달값과 design-bible에 함께 기록했다.

## 남은 일·한계

- 구현은 후속 태스크 몫이다: 브랜드 [TASK-29], 토큰·셸·Session·Inspector [TASK-34], 온보딩·Providers·Settings·Doctor·HUD·QuickPanel [TASK-33].
- 리서치 시점 실측은 기준 `bba2d2b` 화면이며 이후 TASK-29/34/33 재구축으로 대부분 대체됐다.
- x.com 수집은 로그인 후 진행해 일부 게시물이 잘려 있고, Pro 컴포넌트 내부 구현은 비공개다.
- Part G에 모든 출처 URL과 라이선스·접근 한계·재현 방법을 남겼다.

## 관련 문서

- 공유 공간 `tasks/TASK-28/design-bible.md`, `tasks/TASK-28/refs/affectui-catalog.md`, `tasks/TASK-28/refs/README.md`, `tasks/TASK-28/plan.md`
- 구현: [TASK-34](TASK-34.md), [TASK-33](TASK-33.md), [TASK-29](TASK-29.md)
- 저장소: `docs/design-system.md`
