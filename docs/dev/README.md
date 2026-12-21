# 개발 기록 인덱스

다른 에이전트나 사람이 맥락을 빠르게 파악하기 위한 짧은 기록. **이 파일에는 인덱스만** 두고, 자세한 내용은 `records/`의 해당 문서만 연다.

- 작업 시작: 아래 표에서 관련 행을 확인 → 해당 세부 기록 1개를 읽기 → 필요하면 링크된 코드·문서만 확인.
- 작업 중: 세부 기록을 갱신하고 이 표의 한 줄 요약·상태만 바꾼다.
- 작업 완료: 임시 메모를 최종 요약으로 정리하고 상태를 바꾼다.

| 기록 | 상태 | 갱신 | 한 줄 요약 |
| --- | --- | --- | --- |
| [TASK-55](records/TASK-55.md) | 완료 | 2026-12-21 | 레퍼런스 3종 갭 표 재대조, 실시간 음성은 세 레퍼런스도 API 키 경로, 음성 전 구간 라이브 측정(마지막 소리→첫 동작: 로컬 말 끝 전, 단어 고르기 en·ko 0.26–0.28초, 모델 agy 2.1–2.6초·Claude 1.6–1.8초 vs Opensky Gemini Live 1.31초·구독 3.47초), 웨이브 10–21: 연 앱 앞 대기·끊긴 스트림 중단·대화 30분 만료, 재시도 중복 차단·값 표시, 워크플로 단계 위임·wait for·방금 한 일 학습, 요청 어미로 말 멈춤 계획, Claude interrupt로 프로세스 유지, 음성 모델 유지, 낡은 부분 전사 폐기 버그, 스크롤 방향 확인, 이름 번역을 말 멈춤 때, 웨이브 22: Opensky식 별도 브라우저 창(모델 없이 이름으로·손 승인, E2E 16/16), 웨이브 23: Codex 취소 뒤 같은 스레드(영어 모델 클릭 3.8→2.8초), 웨이브 24: Gemini CLI 개인 계정 종료 즉시 안내, 웨이브 25: Anthropic API 키 기본 Haiku 5.5, Claude 생각 끄기 실측 이득 없음, 웨이브 26: Codex 취소 뒤 준비된 예비 스레드 3개(영어 모델 클릭 2.8→1.8–1.9초), 구독·키 경로별 표(Claude 1.6–1.8·Codex 1.7–1.9·agy 2.1–2.7·Copilot `auto`만 4.9초+, 1,393테스트) |
| [TASK-54](records/TASK-54.md) | 완료 | 2026-12-21 | 레퍼런스 3종(opensky v0.9.9 `910c29d` 포함) 처음부터 재해부·구독 두뇌 실측(agy 4.1초/Claude 1.6초/Codex 2.4초) 후 9개 웨이브: 복합 요청·말한 브라우저·상주 두뇌 콜드 스타트, 일시 오류 재질의·계획 교정·실패 뒤 연쇄 차단, 워크플로 로컬 재생, AX 목록 경쟁·Help 메뉴 검색, 연 앱이 앞에 올 때까지 대기, 정체 기억, AX 도우미 앞 앱 고정 버그·현지화 이름 활성화, 배치 내 옛 좌표 차단, (disabled) 표시(1,349테스트·self-test 20/20·실창 12/12 통과) |
| [TASK-53](records/TASK-53.md) | 완료 | 2026-12-21 | 레퍼런스 3종(`open-skydive`·`freefall`·`opensky` v0.9.8 `c6f06e1`) 정밀 재해부 및 6개 웨이브 전면 개선(액션 우선 스트리밍·Realtime/TTS 드레인/프리워밍/이미지 정리·VAD 잡음 면역/첫 글자 프리워밍·지연 JPEG/Retina 줌/정착 후 AX/토글 검증·프로바이더 400 캐시/상주 CLI 프레임 중복 제거/턴 단위 이력·보안 붙여넣기/베어 도메인/TOCTOU/wordPick UX, 1,314테스트·self-test 20/20·E2E 16/16 통과) |
| [TASK-52](records/TASK-52.md) | 완료 | 2026-12-21 | 레퍼런스 3종(`open-skydive`·`freefall`·`opensky` PR #565 포함) 및 실런타임 포렌식 비교·6개 웨이브 전면 개선(Electron AX/포커스/오디오 배선 복구, 백그라운드 JPEG 생략·배치/정착/TTS/AXPress 최적화, Realtime 다단계 연속·지속 청취·비에코 바지인·음성 복구, 프로바이더 캐싱·전체 CLI textFirst·Claude 보호, 복합 사전실행·브라우저 검색·AXSearchField/cmd+l/민감 붙여넣기 안전, 1,291테스트·self-test 20/20·E2E 16/16 통과) |
| [TASK-51](records/TASK-51.md) | 완료 | 2026-12-20 | 레퍼런스 3종 재분석·구독 두뇌 실측(단계당 2–3.4초가 병목): 빠른 기본 모델·Codex Fast 옵트인, 모델 없는 단어 고르기·토글 상태, 속도 규칙·앞 앱 키, 완결 요청 260ms 끝점·권한 클릭 확인, 브라우저 웹 검색 지역 명령, 실제 창 AX(시스템 설정 3→52개)·제품 경로 실측, 실제 패널 전수 확인, Antigravity 사진 없는 첫 단계(클릭 2.7–3.0→2.2–2.3초, 실제 창 12/12·p50 2.0초), Apple 앱 6개 단어 고르기 오클릭 0, 레퍼런스 자체 테스트 문장으로 지역 명령·키 이름 교정(파서 예외·한국어 묻는 꼴 부탁), Codex도 사진 없는 첫 단계(클릭 1.7–2.0초) |
| [TASK-50](records/TASK-50.md) | 완료 | 2026-12-20 | 100회 반복 고도화 완료(inspect 줌·변화 bbox·워크플로·크로스플랫폼·프로바이더 복원력·음성/Realtime·프롬프트/안전·UX·CLI/E2E, 1,231테스트·self-test 20/20·E2E 16/16 통과) |
| [TASK-49](records/TASK-49.md) | 완료 | 2026-12-20 | Freefall·Open-Skydive·Opensky 정밀 비교 분석 및 56회 반복 전면 개선(속도·네이티브 AX·프로바이더 캐싱/Decisions·Realtime/Duplex·20ms 오디오·안전 정밀도, 1,167테스트·E2E 16/16 통과) |
| [TASK-48](records/TASK-48.md) | 완료 | 2026-12-20 | 대안 재분석 후 연결 범위 확대: Codex 상주 app-server(단계 7–18→1.8초), ACP 구독 6종(Gemini CLI·Copilot·OpenCode·Cursor·Kimi·Qwen), API 키 서비스 13곳, 음성 인식·합성 서버, 빠른 클릭 판단을 두뇌와 분리(Gemini·내 호환 모델), Copilot 모델 오류 수정, Gemini Live 세션 이어받기, Claude 상주(단계 3.7–4.6→1.3–1.4초), Antigravity 빠른 기본 모델(4.6–5.4→2.7–3.5초) |
| [TASK-47](records/TASK-47.md) | 완료 | 2026-12-20 | 판단 모델·음성·프로바이더 4회 분석, Apple 기기 내 음성 인식(말 끝→글자 0.26초, 한국어 4→11/14), VAD pre-roll, 사람 손 같은 포인터 이동(최소 저크·피츠), 동작 사이 대기 280→100ms, 말 끝→클릭 실측 중앙값 0.70초(판단 모델 연결 미리 열기, 쉼에서 미리 판단) |
| [TASK-46](records/TASK-46.md) | 완료 | 2026-12-20 | Freefall·open-skydive·Opensky 장점 조합 루프: 번호 붙은 화면 요소(`click{element:N}`, 25→28/32), 빠른 고르기(32/32·0.9초), 이름으로 클릭 맞추기(Live flash 3→8/14), 판단 모델 고르기(gemini-decision-2 0.36초·오클릭 0), 평가 세트(웹 5페이지·32요청) |
| [TASK-45](records/TASK-45.md) | 완료 | 2026-12-19 | 응답 속도: Antigravity 상주 `agy acp`(단계 11.4→약 2–3초), 사이트·앱·웹 검색 즉시 명령(음성 말 끝→실행 약 0.65초), 말 멈춤에서 미리 계획, 음성 모델 미리 불러오기, 가드·시간 한도·단계 표시·음성 기본값·아일랜드 정리 |
| [TASK-44](records/TASK-44.md) | 완료 | 2026-12-19 | TASK-43 이후 개선 루프(Loop 262–377): 승인·입력·창 보안·음성을 Opensky 규칙에 맞추고, 빠른 대화 조작(즉시 명령, MCP, 루틴, 가이드 모드, 이름으로 조작, 받아쓰기, 말로 표시 색·속도), Gemini Live 두뇌, 백그라운드 모드(실험), 속도 기준 모델 표. 실기기 검증 항목은 기록에 남김 |
| [TASK-43](records/TASK-43.md) | 완료 | 2026-12-18 | Loop 51–261: 음성·속도·승인·정직한 결과·제공자·기억·affectUI 클론·언어별 문구, 주제별 요약과 버린 선택 |
| [TASK-42](records/TASK-42.md) | 완료 | 2026-12-17 | 레퍼런스 교차 점검(opensky 목표 카드·즉시 명령·로컬 비전 모델)과 Skydive 가르치기·affectUI 설정 카드, Demo 리허설 가드·self-test CI 편입 |
| [TASK-41](records/TASK-41.md) | 완료 | 2026-12-17 | Skydive 재조사 후 상단 패널을 유일한 조작면으로 재구성(⌃Space 세션 토글·affectUI Agent Monitor 패널·오버레이는 커서/주석만) |
| [TASK-40](records/TASK-40.md) | 완료 | 2026-12-16 | Freedive 디자인(heyrico·acedesign·affectUI Clean)·기술(Skydive/로컬 차단/컴팩션/MCP/AX/드라이버)·문서·커밋 규격 18루프 전면 개편 |
| [TASK-32](records/TASK-32.md) | 완료 | 2026-12-16 | Skydive 대안 Altitude·localdive·opendive 분석과 P0 7건·P1 후보 채택, `THIRD_PARTY_NOTICES` 미추가 결정 |
| [TASK-28](records/TASK-28.md) | 완료 | 2026-12-16 | acedesign·heyrico 원칙과 affectUI 312개 항목 전수 분석, AI slop 진단과 D0–D11 청사진·토큰 델타 디자인 바이블 |
| [TASK-24](records/TASK-24.md) | 완료 | 2026-12-16 | affectUI 프리미티브 16종 실임포트·Inter 셀프호스트·병렬 CSS 삭제, 온보딩 EN/KO 900/900·HUD 물리 bounds 39px 보정 |
| [TASK-23](records/TASK-23.md) | 완료 | 2026-12-16 | v0.3 1단계 완료·독립 리뷰 TASK-39 2라운드 충족(M-1/M-2/N-1/N-2 해소, N-3 수치 정리), 최종 `pnpm verify` 65파일 656 passed(658), v0.3.0 태그·릴리스 게시 |
| [TASK-33](records/TASK-33.md) | 완료 | 2026-12-16 | Onboarding·Providers·Settings·Doctor·HUD·QuickPanel을 Part D1/D3–D7/D8–D11로 재구축, KO 누수 정리, 960–1920 EN/KO axe 0 |
| [TASK-38](records/TASK-38.md) | 완료 | 2026-12-16 | 실행 중 steer 교정·TTS 에코 방지·Takeover 감지·유휴 캡처/오디오 원장 정직화, TASK-37 디스플레이·동의 핸드오프 연결 |
| [TASK-34](records/TASK-34.md) | 완료 | 2026-12-16 | Part E 토큰·D0 셸·D2 Session(히어로·승인 모프·완료·에러)·D2.7 Inspector 도킹/드로어 재구축, 960–1920 light/dark axe 0 |
| [TASK-37](records/TASK-37.md) | 완료 | 2026-12-16 | 다중 모니터 캡처 display_id 매칭·실제 frame.display 반영·gate reset, STT 다운로드 동의·손상 캐시 복구·doctor 정직화 |
| [TASK-35](records/TASK-35.md) | 완료 | 2026-12-16 | Realtime 24kHz 리샘플·자기 UI 가드·단일 소켓 tool 왕복·실시간 지침·설치 앱 모호성·포인터 계약 구현, TASK-36 CLI 풀 훅 연결 |
| [TASK-36](records/TASK-36.md) | 완료 | 2026-12-16 | Claude CLI 웜 예비 프로세스(cli-pool, 60초 drain)와 `--strict-mcp-config` 추가, `drainCliPool()` 정리 훅 핸드오프 |
| [TASK-30](records/TASK-30.md) | 완료 | 2026-12-16 | Paseo·Opensky·Freefall 채택 `file:line` 재감사, 지각 캡처 게이트·실행 검증/신선도/반복 가드·파괴 입력·발화 게이트·로컬 명령·Realtime GA 적용 |
| [TASK-29](records/TASK-29.md) | 완료 | 2026-12-16 | 로고 SVG 기반 브랜드 마스터·앱/트레이/인앱 아이콘·파비콘 적용, Tabler 아이콘 크기·스트로크 통일과 누락 아이콘 보완 |
| [TASK-31](records/TASK-31.md) | 완료 | 2026-12-16 | Linux·Windows CI 단위 테스트 실패 해소: 절대경로 node shebang, 플랫폼 결정적 PATH 구분자, win32 테스트 계약 정리 |
| [TASK-27](records/TASK-27.md) | 완료 | 2026-12-16 | FirstSuccess-231 2단계 온보딩·컴포저 레이아웃·완료 상태 정직화·권한 카운트 통일·Drive 모달 포커스·i18n 코드화·TASK-26 P0/P1 세션 항목 |
| [TASK-25](records/TASK-25.md) | 완료 | 2026-12-16 | 구독 CLI 인증·모델·연결 허브 재구축: 셸 PATH·신뢰 경로, 실제 로그인 분류, 모델 카탈로그, Providers 허브·ModelPicker, TASK-26 보안 항목 |

새 기록은 표 맨 위에 행을 추가하고 `records/<TASK-ID>.md`를 만든다.

## 세부 기록 형식 (권장 40–70줄)

- 한 줄 요약 / 상태 / 관련 커밋·링크
- 의도와 사용자 요구·질문
- 주요 결정과 이유 (버린 선택 포함)
- 검증과 결과
- 남은 일·후속
- 관련 문서

## 관리 규칙

- 날짜는 `YYYY-MM-DD`, 상태는 `진행 중` / `완료` / `보류` / `대체됨` 중 하나만 쓴다.
- 긴 계획·diff·로그는 복사하지 않고 원문 링크나 커밋 해시로 대신한다.
- 뒤집힌 결정은 삭제하지 말고 이유와 함께 짧게 남긴다.
- 오래된 세부 기록은 완료 요약만 남기고, 후속 작업이 이어지면 새 기록에서 링크한다.
- 기존 프로젝트 맥락은 `README.md`, `docs/architecture.md`, `docs/providers.md`, `docs/validation.md`, `docs/research/`를 참고한다.
