# OpenAI Skydive 조사 보고서

조사일: 2026-12-15 (KST) · 조사 범위: 공식 발표, ChatGPT Help Center, GPT-6.1 Terra 시스템 카드 Appendix: Skydive, 주요 언론 보도(MacStories, TechCrunch)

## 1. 한 줄 요약

Skydive는 ChatGPT macOS 데스크톱 앱에 내장된 **실시간 음성·화면 기반 컴퓨터 사용(computer use) 인터페이스**다. 사용자가 말하거나 타이핑하면, 모델이 **끊김 없는 라이브 스크린 영상과 마이크 오디오를 동시에 보며** 클릭·타이핑·스크롤을 수행하고, 화면 위에 텍스트·주석·그림을 그려 협업한다. 핵심 차별점은 정확도보다 **속도**다: 기존 ChatGPT computer use 대비 Default 17×, Fastest 26× 빠르고, Fastest에서는 분당 300회 클릭이 가능하다고 발표했다.

## 2. 출시 정보와 접근 조건

| 항목 | 내용 |
| --- | --- |
| 출시일 | 2026-12-14 |
| 형태 | ChatGPT macOS 데스크톱 앱 내 기능 (앱 사이드바 하단 아이콘, Dock 아이콘, 단축키 `⌃Space`) |
| 모델 | GPT-6.1 Terra (Skydive 전용 하네스로 구동, 모델 선택 불가) |
| 제공 지역/요금제 | Pro 100/200/500 (EEA·영국·스위스 제외), Business Premium 전 세계. Fastest는 Pro 500 전용 |
| 사용 한도 (Skydive에 전부 사용 시) | Pro 100: 주 5시간 · Pro 200: 주 10시간 · Pro 500 Default: 주 25시간 · Pro 500 Fastest: 주 2.7시간 · Business Premium: 주 5시간 |
| 과금 | ChatGPT/Codex 사용 한도에서 차감 |
| 플랫폼 | macOS 우선. Windows, EEA/영국/스위스 Pro, Enterprise는 추후 |
| 가격대 | Pro 요금제 $100~$500/월 (보도 기준) |

## 3. 사용자 경험 (공식 문서 + 시연 보도 종합)

1. **진입**: ChatGPT 앱에서 Skydive 아이콘 또는 `⌃Space`로 세션 시작. 별도 앱이 아니라 ChatGPT 안의 모드다.
2. **입력**: 음성과 텍스트를 한 세션에서 자유롭게 섞는다. 말하는 도중에 타이핑으로 지시를 바꿀 수도 있다.
3. **조기 착수(streaming intent)**: 요청을 끝까지 듣기 전에 첫 단계를 이미 실행한다. 예: "…이메일 보내줘"라고 말하는 순간 이미 Gmail을 열고 Compose를 누른 상태.
4. **지속적 관찰**: 스크린샷을 요청-응답 루프로 찍는 대신, 데스크톱 전체의 라이브 영상과 마이크 오디오를 모델에 스트리밍한다. 행동하는 동안에도 최신 화면이 계속 들어온다.
5. **실시간 조종**: 실행 중에도 말로 끼어들거나, 다른 앱에서 타이핑하거나, 마우스를 움직여 주도권을 가져올 수 있다. 사용자 입력이 항상 에이전트 입력보다 우선한다. Skydive는 사용자가 멈추면 다시 이어서 작업할 수 있다.
6. **화면 위 협업(overlay)**: 화면 위에 텍스트, 도형, 주석, 간단한 그림을 그려 설명하거나(예: 포토샵 레이어 마스크 위치를 동그라미로 표시), 결과를 화면에 직접 띄운다. 배경색·텍스트 색도 말로 바꿀 수 있다.
7. **중단**: 화면의 Stop 버튼, `Esc` 두 번(1초 내), 또는 시작 단축키 재입력. 음성 듣기(waveform)만 끌 수도 있고, 듣기만 하며 대기하는 시간도 사용량에 포함된다.
8. **설정** (`Settings → Integrations → Skydive`): 커스텀 지시사항, 마우스 속도(느리게/자동/빠르게), 모델 속도(Default/Fastest, 다음 세션 시작 시 적용), "Keep focus in Skydive"(Skydive가 다른 앱을 조종하는 동안 키보드 포커스 유지), 메모리 초기화.
9. **세션 중 안전**: 메시지 전송·영구 삭제 같은 행동 전에는 몇 초간 확인을 위해 멈춘다. 위험한 대량 삭제는 느리게 하거나 거부한다.

## 4. 기능 목록

| 영역 | 기능 |
| --- | --- |
| 입력 | 음성(연속 스트리밍 오디오), 타이핑, 세션 중 음성↔텍스트 전환, 중간 끼어들기(interrupt/steer) |
| 관찰 | 전체 데스크톱 라이브 비디오 스트림, 오디오 스트림, 시간 흐름 인지 |
| 제어 | 클릭, 더블클릭, 드래그, 스크롤, 타이핑, 키 입력, 앱 열기/전환, 탐색 (핀치/줌 같은 고급 제스처는 불가) |
| 오버레이 | 화면 위 텍스트, 도형, 주석, 그림 그리기, 스타일 변경 |
| 안전 | 실시간 세이프가드(1차 프로브 + 2차 추론 모델), 위험 행동 전 일시정지 확인, 사용자 입력 우선, Stop 버튼/`Esc`×2/단축키, 대량 삭제 제한, 화면/오디오 비저장 |
| 제어권 | 실행 중 방향 수정, 마우스로 즉시 탈취, 일시정지 후 재개 |
| 설정 | 커스텀 지시, 마우스 속도, 모델 속도, 포커스 유지, 메모리 리셋 |
| 프라이버시 | 화면 이미지·비디오·마이크 오디오는 저장/보관하지 않음. 안전 플래그 시 텍스트 프롬프트 기록, 화면 텍스트 요약, 행동 기록 일부 보관 가능 |
| 제약 | 잠긴 Mac에서는 동작 안 함, 원격 Mac 제어 없음(출시 시점), Windows 미지원, 일부 앱의 속도 제한에 영향받음 |

## 5. 기술 아키텍처 (공식 설명과 시스템 카드 기반)

### 5.1 공식적으로 밝힌 설계

- **단일 모델에 라이브 비디오 + 오디오 스트림**: 이전 computer use는 "스크린샷 요청 → 수신 → 행동 → 새 스크린샷" 루프였다. Skydive는 데스크톱 전체의 라이브 영상을 계속 보내고, 음성은 오디오 토큰 스트림으로 모델에 직접 넣는다. 행동이 실행되는 동안에도 최신 화면이 흐른다.
- **추론 스택 최적화**: 실시간 오디오·이미지를 최대한 빨리 스트리밍하도록 추론 스택을 최적화했고, 모델-컴퓨터 연결 소프트웨어를 속도·실시간 제어 중심으로 재작성했다. 엔지니어 인터뷰: "모델, 네트워크, 클라이언트가 모두 빠르지 않으면 전체가 느려진다."
- **모델**: GPT-6.1 Terra. 이미지 분석·computer use에 강하고 빠른 모델. Skydive 하네스 전용 시스템 지시·도구 세트를 사용한다.
- **안전 스택**: 실시간으로 응답과 행동 직전을 검사하는 2단계 구조. 1차 프로브(모델 내부 활성값을 보는 가벼운 모니터)가 위험 신호를 올리면 2차 추론 시스템이 검토한다. 행동이 실행되기 전에 동기적으로 차단할 수 있어야 하므로 지연 예산 안에서 동작하도록 최적화했다. 시스템 카드에 따르면 1차 프로브 recall은 생물 90.3%, 사이버 90.2%, 오정렬 82.1%, auto-review 95.2%, 2차는 각각 95.3%, 90.3%, 99.6%, 98.8% 수준이다.
- **시스템 카드 공개 내용**: Skydive 하네스에서의 정렬·모니터링 평가(자동 리뷰 존중, 경고 존중, 허니팟 미공격, 기만 회피 등)가 Codex 하네스와 비교되어 공개되어 있다. 즉 제품 안전은 모델 자체 안전 + 실시간 시스템 세이프가드의 결합이다.

### 5.2 성능 주장과 측정 정의

| 지표 | 수치 | 정의/비고 |
| --- | --- | --- |
| 응답 속도 | Default 17×, Fastest 26× | "새 정보를 보고 클릭하기까지"를 기존 ChatGPT computer use(GPT-6.1 Terra Fast)와 비교 |
| 클릭 속도 | Fastest에서 분당 300회 | 초당 5회 수준 |
| OSWorld 2.1 | 약 2분/작업 (기존 11분) | 정확도는 GPT-6.1 Terra 기존 computer use와 유사, 시간은 5× 이상 단축. 참고로 사람 중앙값은 1.6시간/작업 |
| 한도 소진 속도 | Pro 500 Fastest 주 2.7시간 | Fastest가 기본보다 훨씬 비싼 토큰을 사용함을 시사 |

주의: 이 수치들은 OpenAI의 자체 측정이며, Opensky 등 오픈소스 프로젝트가 측정한 "발화 종료→첫 행동 요청" 지연과는 시작·종료 시점이 달라 직접 비교할 수 없다.

### 5.3 아키텍처에서 재현 가능한 부분과 불가능한 부분

**재현 가능 (공개 API/OS 기능으로 구현 가능)**
- ScreenCaptureKit 기반 연속 화면 캡처(변경 감지, 다운스케일, 다중 디스플레이/Retina 처리)
- AVAudioEngine 기반 마이크 캡처 + VAD/발화 종료 감지 + 로컬 STT/TTS
- CGEvent/Accessibility API 기반 입력 주입, 앱 제어, 포커스/윈도우 정보
- 투명 오버레이 창(주석/오브/텍스트), 글로벌 단축키, 메뉴바 앱
- 실시간 양방향 모델 API(OpenAI Realtime, Gemini Live)로 오디오+프레임 스트리밍 및 도구 호출
- 로컬 안전 게이트(위험 행동 분류/확인, 사용자 입력 우선, `Esc`×2, 속도 제한)
- 지연 계측(관찰·전송·추론·디스패치·앱 반응·피드백 시계)

**재현 불가/제약**
- GPT-6.1 Terra 모델 자체와 Skydive 전용 시스템 프롬프트·도구 정의(비공개)
- OpenAI 내부 추론 스택(오디오/비디오 스트림 최적화), 활성값 프로브 기반 1차 세이프가드
- ChatGPT 구독 한도에 포함된 Skydive 세션을 제3자 앱에서 그대로 쓰는 것 — 공개 API가 없고, 공식 ChatGPT 앱 밖에서 구독 세션을 흉내 내는 것은 ToS·인증 경계를 침범할 위험이 있음
- OSWorld 2.1 수준의 모델 성능/속도 동시 달성 (오픈 모델·공개 API로는 모델·네트워크 지연이 지배적)

## 6. Skydive가 강조하는 프라이버시·안전

- 화면 이미지·비디오·마이크 오디오는 어떤 이유로도 저장하지 않는다고 발표.
- 안전 검사에 걸린 경우에 한해 프롬프트/발화 텍스트, 화면의 텍스트 요약, 행동 기록을 보관할 수 있다.
- 사용자 제어가 최우선: 마우스 이동/타이핑으로 즉시 탈취, `Esc`×2, 화면 Stop 버튼, 시작 단축키 재입력, 위험 행동 전 확인 정지.
- 속도가 빠르므로 세이프가드를 "행동 전 동기 차단"이 가능하도록 재설계했다고 강조.

## 7. Skydive vs Freedive 포지셔닝

Freedive가 그대로 베낄 수 없는 것은 모델·독점 하네스·구독 세션이다. 대신 다음을 정면으로 가져간다.

1. **macOS 네이티브 성능**: Swift 코어(ScreenCaptureKit, AVAudioEngine, CGEvent/AX, Speech)로 캡처·오디오·입력 지연 최소화, React UI는 WKWebView에서 affectUI 디자인으로 구현.
2. **프라이버시 로컬 우선**: 프레임/오디오 비저장, 텔레메트리 없음, 로컬 JSONL 지연 로그만 사용자 소유.
3. **BYOK + 구독 CLI 브리지**: 사용자가 이미 가진 OpenAI/Anthropic/Gemini API 키 또는 로그인된 공식 CLI(Codex, Claude Code, Antigravity)를 **CLI를 수정하지 않고 서브프로세스로 실행**해 구독 한도 안에서 사용. Paseo와 같은 ToS 안전한 접근.
4. **실시간성**: BYOK Realtime 계열로 연속 화면+오디오 스트리밍을 지원하고, CLI/턴 기반 제공자에서도 로컬 STT/TTS + 변경 감지 화면 스트림으로 체감 지연 최소화.
5. **안전 기본값**: Dry-run 기본, `Esc`×2, 사용자 입력 우선, 위험 행동 승인 게이트, 비밀번호 필드 보호, 키는 Keychain.
6. **디자인 완성도**: affectUI 토큰·컴포넌트 언어를 기반으로 Voice Orb, Chat Composer, Tool Call Card, Permission Request, Autonomy Dial, Voice Session을 재해석한 고급 UI.
7. **오픈소스(MIT)와 검증**: 오프라인 데모/픽스처 모드, 테스트, 지연 벤치마크, 아키텍처·보안 문서, 체크포인트 커밋을 갖춘 포트폴리오 품질 저장소.

## 8. 출처

- OpenAI, [Meet Skydive](https://openai.com/index/meet-skydive/) (2026-12-14)
- ChatGPT Learn, [Skydive](https://learn.chatgpt.com/docs/features/skydive)
- OpenAI Deployment Safety Hub, [Addendum to GPT-6 Astra System Card: GPT-6.1 Terra — Appendix: Skydive](https://deploymentsafety.openai.com/gpt-6-1-terra/skydive)
- TechCrunch, [OpenAI's Skydive offers high-speed voice-controlled computer use](https://techcrunch.com/2026/12/14/openais-skydive-offers-high-speed-voice-controlled-computer-use/)
- MacStories, [OpenAI's Skydive Redefines Computer Use, Again](https://www.macstories.net/stories/openais-skydive-redefines-computer-use-again/)
- CNBC, Fast Company, VentureBeat, Bloomberg, MacRumors 보도 (2026-12-14)
