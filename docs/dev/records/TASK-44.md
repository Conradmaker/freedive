# TASK-44 · Skydive 대체 개선 루프 (이어서)

**상태:** 진행 중 · 2026-12-18
**이전:** [TASK-43](TASK-43.md) Loop 51–261 (주제별 요약, 버린 선택, 남은 일)

## 의도

- TASK-43의 루프를 이어 간다: Skydive처럼 대화만으로 컴퓨터를 빠르고 부드럽게 다루는 경험, 1순위 디자인·사용성(affectUI Clean), 2순위 기술 완성도.
- 기록은 이 파일 40–70줄 안에서 유지한다. 넘으면 주제별로 줄이고, 루프별 원문은 커밋 해시로 남긴다.

## 루프

- **Loop 262 개발 기록 정리**: 오버레이(스튜디오 장면의 ‘Confirm’ 고리는 모델이 그린 주석이라 정상)와 README(앱과 일치)를 점검. 문제는 기록: TASK-43이 Loop 51–261을 한 파일(236줄, 167 KB)에 쌓아 AGENTS.md의 40–70줄을 세 배 넘김 → 다른 에이전트가 처음 읽기엔 너무 김. TASK-43을 주제별 결과·버린 선택(이유와 함께)·검증·남은 일로 줄여 완료 처리하고(원문은 `git show 4622a6d:…`), 새 루프는 여기서. 인덱스 두 행 갱신. 검증: 문서만 바뀜, 링크 확인.
- **Loop 263 안 쓰는 코드 다시 정리**: Loop 158–161 뒤 100루프 만에 같은 검사(export를 src 전체와 대조, `tsc --noUnusedLocals --noUnusedParameters`). 지움: ① 구조화(BYOK) 결정 백엔드 `StructuredDecider`·`parseStructuredAnswers`·`buildDecisionPrompt` 등 약 190줄과 그 테스트 — 컨트롤러가 `LocalDecider`만 만들고 어떤 설정도 닿지 않는데 architecture.md는 쓸 수 있는 것처럼 적음. 6질문 결정 층(Freefall 개념)은 로컬로 유지, 모델 호출을 넣으면 발화마다 지연이 늘어 속도 우선과 어긋남. 되살리려면 `git show 16f4472:src/main/core/decision.ts` ② 테스트만 부르던 운영 코드: `PerceptualChangeGate`(캡처의 `FrameGate`와 중복, 그쪽은 frames-store 테스트가 있음), `drivePreflightIssues`와 그 문구 5개×5개 언어, `rmsDbfs`(테스트는 실제 판정 `heardSpeech`로 유지), `isSttConsentRequiredError`(테스트는 instanceof) ③ 어디서도 안 쓰는 이름 10개(`isPanelRoute`, `BrandLockup`과 CSS, `getMessages`, `ProviderFactory` 등) ④ 안 쓰는 매개변수 2개. 남긴 것: `ActionReasonCode`(단계 detail 코드의 유일한 설명), CLI 신뢰 확인·좌표 왕복 등 실제 코드를 검증하는 테스트용 헬퍼, `checkCliHealth`(실제 스크립트로 버전·로그인 확인을 잇는 유일한 테스트), affectUI에서 복사한 `CardFooter`. 596줄 삭제·20줄 추가. 검증: typecheck·lint·엄격한 unused 검사 0건, vitest 885(지운 테스트 11개), e2e 20/20.
- **Loop 264 안 쓰는 문구·CSS 다시 정리**: Loop 160–161 검사를 다시 돌림. 문구: en 915개 중 안 쓰는 5개(`minutesAgo` 두 형태, `providerUnauthenticated`·`cliNotLoggedIn` — 오류는 `providerAuth`·`keyRejected`로 바뀜, `holdToTalk` — `holdToTalkHotkey`로 바뀜)를 5개 언어에서 삭제. 그것을 가짜 detailKey로 쓰던 테스트는 실제로 나오는 `errors.keyRejected`로, 번역 테스트는 살아 있는 키로(복수형은 `stepsDone` 5개도 확인). CSS: 클래스 선택자를 컴포넌트·테스트 토큰(동적 `prefix-${}` 포함)과 대조 → 안 쓰는 3개(`.hero-eyebrow`, `.quick-panel-open`, `.memory-note`) 삭제, `tabler-icon`은 런타임 클래스라 유지. 함께 찾음: `.about-brand*` 규칙이 brand.css와 setup.css에 두 벌(뒤에 불리는 setup.css가 일부 덮음) → 계산된 스타일을 고치기 전후로 재서 같은 값으로 brand.css 한 벌만. 검증: typecheck·lint, vitest 885, e2e 20/20, 설정 › 고급 계산 스타일 전후 동일.
- **Loop 265 아무것도 바꾸지 않던 설정 두 개**: Skydive 새 소식 검색 → 출시 주간 기사뿐, 새 리뷰 두 편(Kompozy 3.3/5, MyClaw)은 OpenAI 자료 정리라 새 갭 없음(Esc 두 번 중지·마우스 우선은 이미 있음, community-feedback §9.5). 조기 시작 설정을 따라가다 찾음: 설정 › 고급의 ‘말하는 동안 초당 화면 확인’·‘말하는 동안 스크린샷 크기’는 저장만 되고 어디서도 읽지 않음(실제 캡처는 개인정보 › 캡처의 `captureFps`·`captureMaxEdge`). 두 칸과 번역 문구 3개×5언어, 저장 필드 2개를 지우고 고급 설명을 ‘Freedive 정보와 온보딩’으로. 예전 설정 파일의 두 값은 읽을 때 무시됨(경고는 어디에도 표시 안 됨). 조기 시작 기본값(꺼짐)은 그대로 — Freefall도 기본 꺼짐(`early: bool = False`). 검증: typecheck·lint, vitest 885, e2e 20/20, 스튜디오 ko 다크 고급 화면.
- **Loop 266 꺼도 아무 일 없던 ‘로컬 음성 인식’ 스위치**: Loop 265처럼 저장 필드 42개를 전부 훑어 설정 코드 밖에서 읽는 곳을 셈 → `sttEnabled`만 0곳. 음성 › 음성 인식의 ‘로컬 음성 인식’을 꺼도 듣기·받아쓰기가 그대로였고, 설명 ‘오디오는 다른 곳으로 보내지 않음’은 OpenAI Realtime 제공자에선 틀림. 연결(끄면 음성 입력 막기) 대신 삭제: 마이크는 원래 단축키를 누르거나 듣기를 켤 때만 열려서 같은 일을 하는 스위치가 둘이 됨. 스위치·번역 2개×5언어·저장 필드 삭제, 설정 화면의 대체 기본값을 공용 `DEFAULT_SETTINGS_V2.stt`로(화면만 tiny, 앱은 base였음). 예전 파일의 은퇴 필드 3개가 읽을 때 빠지는 테스트 추가. 검증: typecheck·lint, vitest 886, e2e 20/20, 스튜디오 음성 화면.

## 남은 일

- TASK-43 ‘남은 일’의 실기기 확인 항목 그대로.
