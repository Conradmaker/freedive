# TASK-41 · Skydive 패널 중심 흐름으로 재구성

**상태:** 진행 중 · 2026-12-17
**커밋:** Loop 1 `e8d63b7` (패널) · Loop 2 `593a7e6` (기본 실행 모드) · Loop 3 `7905b2b` (첫 실행) · Loop 4 `docs` (README·용어)

## 의도와 사용자 요구

- 사용자 지적: 현재 Freedive가 Skydive가 어떤 제품인지 이해하지 못하고 방향이 다르며 개선이 멈춰 있다. Skydive를 먼저 정확히 이해하고 기능을 재구성할 것. 1순위 디자인·사용성, 2순위 기술 완성도. 토큰이 남는 한 개선 루프를 계속한다.

## Skydive 재조사 결론 (2026-12-17)

- 출처: OpenAI "Meet Skydive", DataCamp 해설, SiliconANGLE. 기존 [skydive.md](../../research/skydive.md)와 사실관계는 일치.
- 핵심 UX: **⌃Space로 화면 상단 중앙의 작은 패널**을 연다(메인 ChatGPT 창 없이). 패널에는 입력란, 마이크(⌘D로 음성↔타이핑), Stop. 같은 단축키·`Esc`×2·Stop으로 종료.
- 화면 위 오버레이는 별개: 에이전트 커서와 주석(원·화살표·메모, 모서리 X로 닫기)만 그린다.
- 위험 행동(전송·영구 삭제) 전 몇 초 멈추고 검토를 요청. 마우스를 움직이면 제어권을 가져온다.
- 진단: Freedive는 사이드바·Dry run/Drive·자율성 3단계·모델 피커가 있는 **대시보드형 채팅 창이 주인공**이었고, 퀵패널은 Idle/Talk/End 보조 위젯이었다. ⌃Space는 패널을 열지 않고 음성만 토글했고, 패널은 포커스를 잃으면 숨어서(에이전트가 다른 앱을 조작하는 순간) 사라졌다. 상태는 상단 패널과 하단 HUD 캡슐로 쪼개져 있었다.

## 결정과 이유

- **상단 패널 = 유일한 조작면.** affectUI Clean `Command Menu`(48px 검색행, radius 12, 3중 그림자)와 `Agent Monitor`(카드 radius 14·패딩 14/14/10, 현재 단계 well 36px/radius 8, 6px 단계 strip, 26px 단계 행, 11px 상태 배지)를 브라우저에서 실측해 [QuickPanel.tsx](../../../src/renderer/src/screens/QuickPanel.tsx)·[panel.css](../../../src/renderer/src/styles/panel.css)로 재작성.
  - 대기: 오브 · 입력 · 마이크(⌘D) · 열기/닫기만. "대기 중" 배지는 정보가 없어 숨김.
  - 실행: 입력은 열려 있어 Enter가 곧 steer(교정). 현재 단계+시계, 단계 strip, 최근 3단계, Stop(esc esc).
  - 승인: 같은 카드가 ApprovalCard(compact)로 바뀜. 압축 카드의 다크 HUD 강제 색을 걷어 패널 테마를 따르게 하고, 480px에서 버튼을 한 줄로 유지.
  - 일시정지(사용자가 제어권 가져감): "제어권 돌려주기" 버튼.
- **⌃Space**: 세션이 없으면 패널 열기+음성 세션 시작, 있으면 중지+패널 닫기. 세션 중엔 blur로 숨기지 않음. 메인 창에서 시작한 세션도 패널을 비활성 표시.
- **패널 높이 자동**: `panel.resize` IPC(64–560px 클램프)로 내용에 맞춤.
- **오버레이 축소**: 하단 캡슐·승인 슬롯·드래그·Take over 버튼 제거, 커서·주석만. own-UI 가드는 메인/패널 창 bounds만 사용(`hudDomRectToBounds`·DOM 측정 스크립트 삭제).
- Studio `#overlay` 미리보기에 패널을 상단 중앙에 함께 렌더해 실제 구성으로 검증.
- 버린 선택(Loop 1): 기본 모드 Drive 전환은 Demo가 실제 화면을 스크롤하게 되어 보류 → Loop 2에서 해결.
- **Loop 2 기본 실행**: Skydive는 Dry run 토글 없이 바로 실행하고 위험 행동 전에만 멈춘다. `effectiveMode()` 한 곳에 규칙을 둠: 기본 `drive`, Demo 프로바이더는 항상 리허설, 사용자가 설정 › 안전 "리허설만"으로 끌 수 있음. 설정 뷰·앱 상태·오케스트레이터가 모두 이 값을 씀. 세션 헤더의 Dry run/Drive 토글·Drive 경고 배너·사전점검/확인 모달과 그 테스트를 삭제(-~200줄). 기존 사용자가 저장한 `dry-run`은 유지.
- **Loop 3 첫 실행**: 2단계 마법사(모드 선택·Drive 사전점검/확인 모달·요약 그리드·고지·Studio 권한 시뮬레이터)를 단일 카드로 교체. affectUI Clean Progress Tracker 실측(radius 10, 패딩 14/6/6, 4px 바, n/3, 링 체크)을 따른 3행: ① 화면 권한(미허용 항목 이름·허용/시스템 설정) ② 두뇌 연결(Demo는 "리허설만" 안내, 연결 → Providers) ③ ⌃Space 시험(패널 열기). 하단에 프라이버시 한 줄·언어·시작. 버린 선택: affectUI `ProgressTracker` 그대로 사용 — 사용자 토글형이라 실제 상태 연동·행별 액션에 맞지 않아 시각 언어만 차용. 옛 온보딩 CSS ~18KB와 `onboardingStep` 상태 삭제.
- **Loop 4 README·용어**: README를 "⌃Space → 말하기 → 지켜보기" 한 문장과 패널 스크린샷 중심으로 재작성(기능 나열·내부 플래그 제거, 표는 '필요한 것' 기준). 화면 표기 "Dry run/드라이런"을 "Rehearsal/리허설/リハーサル/演练/अभ्यास"로 통일 — 설정 스위치 "Rehearse only"와 같은 말로 맞춤(내부 값 `dry-run`은 유지). 패널 스크린샷은 studio e2e가 480px로 다시 찍음.

## 검증

- `pnpm typecheck`·`pnpm lint` 통과, Vitest 72파일 680 passed / 2 skipped.
- `pnpm e2e`: Studio 14/14(axe 포함) + Electron 4/4. 패널 480px 대기·실행·승인·다크 실사 확인.
- Loop 2: Vitest 681 passed, e2e 18/18.
- Loop 3: Vitest 681 passed, e2e 18/18(온보딩 axe 포함), 960px 다크 실사.
- Loop 4: typecheck·lint, Vitest 681 passed, studio axe smoke 통과.

## 남은 일

- 메인 창 정보구조 축소(세션 화면이 여전히 대시보드형), README에 패널 흐름 반영, 다크 secondary 버튼 경계 대비.
- 레퍼런스 5개 저장소의 패널/단축키/세션 흐름 재대조.
