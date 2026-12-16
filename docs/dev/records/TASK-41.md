# TASK-41 · Skydive 패널 중심 흐름으로 재구성

**상태:** 진행 중 · 2026-12-17
**커밋:** Loop 1 `3c0b006` (패널) · Loop 2 `b35bc5f` (기본 실행 모드) · Loop 3 `afa3931` (첫 실행) · Loop 4 `7787b6c` (README·용어) · Loop 5 `280d132` (세션 화면 중복 제거) · Loop 6 `de1dcc5` (제공자 카피) · Loop 7 `8b4132d` · Loop 8 `0fdba8d` · Loop 9 `3776aa8` · Loop 10 `b90db11` (커밋 규칙) · Loop 11 `9421b96` (패널 위치 기억) · Loop 12 `2d76e2a` (진단 화면) · Loop 13 `9e94867` (간헐 테스트) · Loop 14 `34cbe3f` (문서 동기화) · Loop 15 `8b489f6` (실행 모드 단일화) · Loop 16 `5f30403` (목표로 고르기) · Loop 17 `3e0a289`·`be25b11` (즉시 명령·Demo 가드) · Loop 18 `df923b1` (가르치기) · Loop 19 (설정 카드)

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
- **Loop 5 세션 화면**: 같은 정보(프로바이더·모드·단축키)가 상단 준비 바·사이드바 카드·입력창 하단에 세 번 보이던 것을 상단 준비 바 하나로. 히어로 부제를 "멈춰서 확인 + 예시/입력/패널" 한 문장으로. 옛 마법사 전용 onboarding 번역 키 83개×5언어 삭제. 승인 모드 다이얼은 설정에 대체 UI가 없어 유지.
- **Loop 6 제공자 화면 카피**: 카드 설명을 구현 용어(읽기 전용 샌드박스·JSON 스키마·generateContent)에서 "무엇을 쓰고, 얼마나 과금되나"로 교체(5개 언어). 페이지 부제·그룹 힌트 축약, 섹션과 겹치던 CLI/HTTP 보조 줄 삭제(검색에는 계속 사용). 버린 선택: Skydive식 모델 속도(기본/최고속) 설정 — 프로바이더별 effort 값(`minimal`, `thinkingLevel`)을 실키 없이 검증할 수 없어 보류.
- **Loop 7 설정 카피**: 설정 부제·작업 속도·안전 섹션(지시 출처 가드 → "화면 속 지시 무시", 로컬 빠른 명령 → "즉시 명령", 턴당 최대 단계 → "요청당 단계" 등)을 동작 결과 중심 문장으로(5개 언어). Loop 8에서 언어·음성·캡처·단축키 문구도 같은 기준으로(스트리밍 의도 → "말하는 동안 시작", 최대 캡처 변 → "스크린샷 크기").
- **Loop 9 레퍼런스 재점검**: opensky(바 아래 모델 표시·드래그 이동), freefall(온보딩에서 무엇이 어디로 가는지 명시·Guide 모드), opendive(Esc×2 미구현, Ctrl+Shift+Esc), localdive(로컬 전용) README를 다시 확인. 패널 하단에 대기 중 "두뇌 · 모델 · 리허설"을 표시(opensky식)하고, 실행 중에는 상태 줄이 대신함. 후보로 남김: Guide 모드(가리키기·주석만), 패널 드래그 위치 기억.
- **Loop 10 커밋 규칙**: 사용자 다른 저장소(readope·outerlane-web/server·f1-dashboard-back)는 `Add:/Update:/Refactor:/Fix:/Chore: 한국어 명사형 요약`. AGENTS.md가 Conventional Commits를 요구하므로 형식은 유지하고, 대응표(Add→feat 등)·명사형 어미·"및" 연결·커밋 단위 기준을 CONTRIBUTING에 문서화. 버린 선택: 이 저장소를 `Add:` 형식으로 전환 — AGENTS 규칙·기존 이력과 충돌.
- **Loop 11 패널 위치**: 바를 드래그해 옮긴 위치를 작업 영역 기준 오프셋으로 기억하고 다시 열 때 복원(작은 화면에선 안쪽으로 클램프). 계산은 `src/main/app/panel-position.ts` 순수 함수. 버린 선택: 설정 파일에 영구 저장 — 앱 재시작 시 상단 중앙으로 돌아가는 편이 예측 가능해 세션 메모리만 사용.
- **Loop 12 진단 화면**: 남아 있던 "드라이런/Dry-run/ドライラン" 표기(진단·도구 카드·Studio)를 리허설로 통일, 미사용 driveBlocked* 키 삭제. 목록 gap 16px + 행 패딩 + 구분선이 겹쳐 행이 ~75px이던 것을 gap 제거로 촘촘하게. 부제를 "보고·움직이고·생각할 준비" 한 문장으로.
- **Loop 13–14**: CLI 예열 테스트의 프로세스 대기 한도 3→10초(전체 병렬 실행 시 간헐 실패). architecture·design-system·providers·manual-test 문서에서 캡슐 HUD·2단계 마법사·Dry run 토글 설명을 패널·오버레이·첫 실행 카드 기준으로 교체. validation.md는 과거 증거 기록이라 그대로 둠.
- **Loop 15 커뮤니티·모드 정합**: HN 출시 스레드(item 50895017) 반응 — 속도(~20배)가 핵심, Windows/Linux 요구, QA·지루한 작업용, 숙련도 퇴화 우려. 점검 중 `DEFAULT_SETTINGS_V2.mode`가 아직 dry-run이던 것과, 준비 바·Inspector·패널·설정 스위치가 Demo의 실제 모드(리허설) 대신 원시 mode를 읽던 것을 발견 → `effectiveMode`를 shared로 옮기고 네 곳 모두 사용.
- **Loop 16 목표로 고르기**: opensky `docs/fast-voice.md`의 Settings → Connection → Help me choose(목표 → 추천 모델)를 차용. 제공자 화면 상단에 "요금제로 / 모두 이 컴퓨터에서 / 보면서 대화" 카드 3개(affectUI Smart Recommendation 실측: radius 10, 마이크로 그림자, 13/500 제목, muted 본문), 클릭 시 추천 두뇌(준비된 구독 CLI 우선 → 로컬 호환 → Realtime)의 설정 열기. 검색·필터 중에는 숨김. `icons.ts` 별칭에 IconChevronRight 추가(타입체크로는 못 잡는 런타임 오류 — Studio 실사로 발견). cli-pool 유휴 테스트도 부하 시 간헐 실패(재실행 2회 통과).
- **Loop 17 즉시 명령·Demo 가드**: opensky `docs/commands.md`의 "open a new tab / reset zoom" 류를 즉시 명령에 추가(새 탭·확대 초기화·새로고침·뒤로·앞으로, macOS/그 외 키 분기). 보기만 바꾸는 단축키(확대·축소·초기화·새 탭·탭 전환)는 Skydive처럼 멈추지 않음; 뒤로·새로고침·닫기는 입력을 잃을 수 있어 계속 확인. 오프라인 self-test가 Loop 2 이후 실패 중이었음을 발견(CI 미실행) — Demo 리허설 강제를 컨트롤러에서 오케스트레이터로 옮겨 모든 호출자에 적용하고 self-test를 Vitest에 편입.
- **Loop 18 가르치기**: Skydive 공식 소개(2026-12-14)·DataCamp 재조사 — "show me/teach me"는 별도 모드 없이 요청 문구로 가리키기만 함(원으로 표시, 대신 클릭 안 함), 마크는 X로 닫음, Cmd+D 음성·텍스트 전환, 동작 속도 3단계, 사용량 알림. Freedive에 이미 있는 것: X 닫기·6초 페이드·Cmd+D·속도 3단계·Esc×2. 없던 것: 모델에게 가르치기 규칙 → 액션 가이드에 1줄(TEACH_RULE, 실시간 지시에도 가이드로 1회만 포함). Demo도 "show me/where is/어디" 등을 annotate로 분류. "표시 지워줘" 명령은 페이드·X로 충분해 보류.
- **Loop 19 설정 카드**: affectUI screens/settings-preferences 실측(카드 radius 12·마이크로 그림자, 행 패딩 10/12/10/16·간격 24·구분선 없음, 섹션 제목 14/500, 설명 12/16 muted)으로 설정 화면을 맞춤. 설정에서만 쓰던 app.css의 옛 `.setting-*`·스위치 구분선 규칙(중복) 삭제. 1280 라이트·960 다크 실사.
- 커밋 제목에서 태스크 ID를 뺌(CONTRIBUTING 규칙). 로컬 미푸시 커밋 5개를 메시지만 다시 씀.

## 검증

- `pnpm typecheck`·`pnpm lint` 통과, Vitest 72파일 680 passed / 2 skipped.
- `pnpm e2e`: Studio 14/14(axe 포함) + Electron 4/4. 패널 480px 대기·실행·승인·다크 실사 확인.
- Loop 2: Vitest 681 passed, e2e 18/18.
- Loop 3: Vitest 681 passed, e2e 18/18(온보딩 axe 포함), 960px 다크 실사.
- Loop 4: typecheck·lint, Vitest 681 passed, studio axe smoke 통과.
- Loop 5: typecheck·lint, Vitest 681 passed, e2e 18/18.
- Loop 19: Vitest 689, e2e 18/18.
- Loop 18: Vitest 689 passed, e2e 18/18.
- Loop 17: Vitest 688 passed, self-test 전체 통과, e2e 18/18.
- Loop 16: Vitest 685 passed, e2e 18/18, 1280·960px 실사.
- Loop 12: Vitest 684 passed(CLI warm-spare 테스트는 부하 시 간헐 실패, 단독 통과), e2e 18/18.
- Loop 11: Vitest 684 passed(+위치 테스트 2), e2e 18/18. 실제 드래그는 Electron 수동 확인 필요.
- Loop 9: Vitest 682 passed(+패널 두뇌 테스트), e2e 18/18, 480px 실사.
- Loop 6–8: typecheck·lint, Vitest 681 passed, e2e 18/18.

## 남은 일

- 메인 창 정보구조 축소(세션 화면이 여전히 대시보드형), README에 패널 흐름 반영, 다크 secondary 버튼 경계 대비.
- 레퍼런스 5개 저장소의 패널/단축키/세션 흐름 재대조.
