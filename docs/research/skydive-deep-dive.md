# OpenAI Skydive 딥다이브: 공개 사실, 추론, 그리고 Freedive v0.2 제품 요구 재정의

조사일: 2026-12-15 (KST) · 조사자: TASK-4 · 범위: 공식 발표, ChatGPT Help/Learn, GPT-6.1 Terra 시스템 카드 Skydive 부록, 프레스 브리핑 보도(MacStories, VentureBeat, TechRadar, The Verge, Axios), Latent Space AINews, Hacker News 스레드 50895017, 데모·라이브스트림 보도

> **표기 규칙**: 각 주장에 `(공식 1차)` / `(보도 이차)` / `(추론)` 태그를 붙인다. 공식 1차 = OpenAI가 직접 게시한 페이지. 보도 이차 = 기자가 브리핑·데모를 보고 전한 내용으로, 공식 문서와 충돌하면 공식 문서를 우선한다. 수치·날짜는 모두 확인 시점(2026-12-15) 기준이며, 출처 URL과 게시/수정일을 함께 적는다.

---

## 0. 한 줄 결론

Skydive는 "스크린샷을 찍어 모델에 묻는" 기존 computer use를 버리고, **데스크톱 전체의 라이브 비디오와 마이크 오디오 토큰 스트림을 단일 네이티브 멀티모달 모델(GPT-6.1 Terra)에 연속으로 흘려보내며, 모델이 보는 동안 행동하고 행동하는 동안 계속 보는** 실시간 협업 인터페이스다. 속도가 핵심이지만, 제품의 본질은 속도 그 자체가 아니라 **"말하는 도중에 이미 착수하고, 실행 중에도 말·타이핑·마우스로 즉시 방향을 바꿀 수 있고, 화면 위에 그림으로 협업하는"** 세션 경험이다. Freedive가 따라잡아야 할 것은 모델이 아니라 이 세션 경험의 표면(진입, 조종, 오버레이, 중단, 사용량 인지)과 그 아래의 실시간 파이프라인이며, 반대로 **정지 의미론, 전송 투명성, 프라이버시 기본값에서는 Skydive보다 엄격한 쪽(Freedive 기존 방향)이 옳다.**

---

## 1. Skydive란 무엇인가 (공개 사실)

### 1.1 정체와 출시 조건

- 2026-12-14 출시. ChatGPT macOS 데스크톱 앱에 내장된 computer use 인터페이스이며 별도 앱이 아니다. (공식 1차) https://openai.com/index/meet-skydive/ (게시 2026-12-14)
- 구동 모델은 **GPT-6.1 Terra 전용**. 모델 선택 불가이며, 단기 계획도 없다고 발표했다. (공식 1차 + 보도 이차) 출시 페이지와 시스템 카드는 Terra를 명시하고, VentureBeat의 프레스 브리핑 보도에 따르면 Thibault Sottiaux가 "No, there are no plans to allow a model choice"라고 답했다. https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime (2026-12-14)
- 제공 대상: **ChatGPT Pro 100/200/500**(EEA·영국·스위스 제외), **Business Premium**(전 세계, EEA 포함). Plus와 Business Standard는 미포함. Enterprise/Edu는 출시 대상 아님. Windows는 "coming soon". (공식 1차) https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac (확인 시점 "Updated: 1 hour ago" 표시), https://learn.chatgpt.com/docs/features/skydive
- **충돌 기록**: TechRadar는 "홀리데이 프로모션으로 Plus/Business Standard도 체험 가능"이라고 썼으나(보도 이차, 2026-12-14), Help Center 1차 문서는 Plus 미포함을 명시한다. 본 보고서는 1차 문서를 우선하며, 프로모션 존재 여부는 미확인으로 남긴다. https://www.techradar.com/ai-platforms-assistants/openais-skydive-is-so-much-more-than-voice-control-for-your-mac-and-its-demo-nearly-brought-me-to-tears

### 1.2 사용 한도와 요금 구조

- 별도 요금이 없고 **ChatGPT/Codex 공유 사용량 풀**에서 차감된다. 행동 중뿐 아니라 **듣고 있는 동안에도, 심지어 침묵해도** 차감된다. (공식 1차) 출시 페이지 + Help Center 20001745
- 한도를 전부 Skydive에 쓰면 주당 사용 가능 시간: Pro 100 **5시간**, Pro 200 **10시간**, Pro 500 Default **25시간**, Pro 500 Fastest **2.7시간**, Business Premium **5시간**. (공식 1차) 출시 페이지 표. 제3자 환산(ToolColumn, 2026-12-15)에 따르면 Default는 전 티어 $5.00/4주-시간으로 동일하고 Fastest는 시간당 소진이 **9.26배** 빠르다($46.30/4주-시간). 이 환산은 이차 계산이므로 참고치로만 쓴다. https://www.toolcolumn.com/learn/what-is-openai-skydive
- **사용량 알림 UX**(Help Center 20001745, 공식 1차 상세):
  - 연결 시 1회, 이후 약 1분 간격으로 사용량 확인.
  - 10%·20%·30%·40% 도달 시 20초간 표시되는 짧은 알림(작업 중단 없음). 한 번 계속하기로 선택한 뒤에는 60%·70%·80%·90% 알림도 20초 표시 후 사라짐.
  - **50%에서 첫 도달 시 작업을 일시정지하고 청취를 멈춘 뒤 계속할지 묻는다.** 5시간 한도와 주간 한도에 각각 1회씩, 리셋 전까지 재질문 없음. 연결 전에 이미 50%를 넘겼으면 연결 자체를 보류한다.
  - 계속 선택: Continue 버튼 또는 Return. 마이크를 다시 켜서 재개하려면 마이크 아이콘 또는 `⌘D`. 초안은 유지된다.
  - 100% 도달이 곧 종료는 아니다. 크레딧이 있으면 구매 크레딧으로 계속 가능(Pro: Settings > Usage 구매, Business: 워크스페이스 크레딧). 크레딧 없으면 **Out of usage**로 세션 종료.
  - 일시정지 중 한도가 리셋되면 일시정지는 풀리지만 작업이 자동 재시작되지는 않는다.

### 1.3 계보 (배경 사실)

- 2025-01-23 Operator(CUA 모델, 스크린샷 루프) → 2025-07-17 ChatGPT agent(클라우드 가상 컴퓨터) → 2025-10-23 OpenAI가 Sky(Software Applications Incorporated) 인수, 공동창업자 Ari Weinstein이 Frontier Interfaces 팀을 이끌며 Skydive 개발. (보도 이차) VentureBeat 2026-12-14
- 출시 당일 오전 10:00 PT에 ChatGPT와 ChatGPT Work가 단일 인터페이스로 통합됐고, Skydive는 그 한 시간 뒤 공개됐다. Chat/Codex 사용량 풀이 공유되기 시작한 것도 같은 날이다. (보도 이차) VentureBeat 2026-12-14

---

## 2. 세션 UX 전수 정리 (가장 중요한 부분)

이 장은 Freedive가 모방해야 할 "표면"을 공식 1차 문서 기준으로 빠짐없이 적는다. (공식 1차) 출처: Help Center 20001745, ChatGPT Learn Skydive 페이지(설정 스크린샷 텍스트 포함), 출시 페이지.

### 2.1 진입과 세션 크롬(chrome)

| 요소 | Skydive 동작 |
| --- | --- |
| 최초 진입 | ChatGPT 앱 사이드바 하단, 프로필 오른쪽 Skydive 아이콘 클릭 |
| 이후 시작 | ChatGPT 내 아이콘, macOS Dock의 Skydive 아이콘, 또는 키보드 단축키(**`⌃Space` 기본값**, 설정 가능). Help는 "자주 쓰지 않는 단축키를 고르라"고 하고, 설정 위치는 `Settings > Keyboard shortcuts > Skydive > Open Skydive` |
| 세션 창 위치 | 화면 **상단 중앙**에 열리고, 좌/우 상단 모서리로 드래그 가능. 포인터를 올리면 X로 최소화, 단축키 재입력도 최소화 |
| 종료/피드백 | Dock 아이콘 우클릭 → Send Feedback(있으면) / Quit |
| 버튼이 안 보일 때 | 앱 업데이트 확인 → 종료 후 재실행 안내 (Help의 트러블슈팅) |

함의: Skydive는 "앱을 여는" 제품이 아니라 **데스크톱 위에 떠 있는 얇은 패널**이다. 메인 ChatGPT 창을 열 필요 없이 어떤 앱에서든 단축키로 소환된다.

### 2.2 입력: 음성과 텍스트의 동등 혼용

- 타이핑으로 시작할 수 있고 마이크 권한은 음성을 쓸 때만 필요하다. 음성 시작 시 마이크 권한 요청.
- 텍스트 필드에서 마이크 아이콘을 눌러 말하기로 전환. 세션 중 **`⌘D`로 Voice/Typing 토글**.
- 마이크 음소거: 텍스트 필드를 확장하고 마이크 아이콘 선택. 다시 누르면 음소거 해제. **waveform(파형)을 선택하면 듣기 중단** — 듣기만 하며 대기해도 사용량에 포함되므로 끄는 경로가 명시돼 있다.
- 실행 중에도 새 지시를 말하거나 타이핑할 수 있고, 다른 앱으로 포커스를 옮겼다가 Skydive 텍스트 상자를 다시 선택해 계속 타이핑할 수 있다.
- **"Keep focus in Skydive"** 설정: Skydive가 다른 앱을 조종하는 동안에도 Skydive에 타이핑할 수 있게 키보드 포커스를 유지하는 옵션(스크린샷 텍스트에서 `Automatic`으로 표시됨).

### 2.3 조기 착수(streaming intent)

- 공식 설명: "will often start working on the first step of a task while you're still describing the full request." 말하는 도중에 첫 단계를 이미 실행한다. (공식 1차) 출시 페이지
- 데모 실증(보도 이차): Gmail 지시에서 "…and send an email"이라고 말하는 순간 이미 Gmail이 열리고 Compose가 눌린 상태였고, 수신자 입력·본문 편집이 발화 중에 진행됐다. MacStories 기자의 현장 요청(Shortcuts RSS 자동화)도 발화가 끝나기 전에 Shortcuts 편집기에 진입한 뒤 검색·구성·실행까지 완료됐다. https://www.macstories.net/stories/openais-skydive-redefines-computer-use-again/ (2026-12-14)

### 2.4 실시간 조종과 주도권 규칙

- 말로 끼어들기, 타이핑으로 방향 수정, 마우스 이동/다른 앱 타이핑으로 즉시 탈취(take over)가 가능하다. 공식 원칙: **"Skydive will always prioritize user inputs over agent inputs."** (공식 1차)
- 단, Help의 솔직한 단서: "Moving your mouse or typing can pause Skydive, **but some actions may continue**. When you stop moving your mouse, Skydive may take control of the pointer again." 즉 일시정지는 완전 종료가 아니며 포인터를 다시 잡을 수 있다. (공식 1차) Help 20001745
- 멈추면 다시 이어서 작업할 수 있다(resume). 멈춤과 종료는 구분된다.

### 2.5 중단(stop) 방법 3종과 함정

1. 화면의 **Stop** 버튼 — 현재 작업을 종료하되 Skydive 자체는 닫지 않음.
2. **`Esc` 두 번을 1초 안에** — 단, 텍스트 필드에 커서가 깜빡이는 중에는 Esc가 초안을 지우므로 Stop을 쓰라고 Help가 명시한다.
3. 시작 단축키 재입력.

### 2.6 화면 위 협업(overlay)

- 모델이 화면 위에 **텍스트, 도형, 주석, 간단한 그림**을 그린다. 예: 포토샵 레이어 마스크 위치를 동그라미로 표시, Apple Mail 옆에 커스텀 UI 요소, 레시피 카드 오버레이, Photo Booth 가위바위보 게임의 실시간 점수판. 배경색·텍스트 색도 말로 변경 가능. (공식 1차 + 보도 이차) 출시 페이지, MacStories 2026-12-14
- 오버레이 텍스트 응답은 "턴제 음성보다 빠른 반복"을 위한 수단으로 공식이 설명한다. 즉 **음성 답변이 아니라 화면 텍스트가 기본 피드백 채널**이다(§4 참조).
- 정리 방법: 말로 지우거나, 그 위에 호버하면 좌상단에 X가 나타나 직접 제거. (공식 1차) Help 20001745
- TechRadar 보도에 따르면 데모에서 플로차트를 그려 Skydive 작동 방식을 설명하는 용도로도 썼고, Illustrator에서 현재 시각과 맞는 시계를 그리는 작업도 시연됐다. (보도 이차) TechRadar 2026-12-14

### 2.7 가이드 모드와 실행 모드의 구분

- Help 첫 문장: "Skydive can **guide you** through a task in an app on your Mac or **carry it out for you**." 예: "어디서 다크 모드를 켜?"라고 물으면 스위치를 가리키거나 텍스트로 설명하고(가이드), "켜줘"라고 하면 자기 커서로 직접 켜준다(실행). (공식 1차)
- 사용자는 정밀 지시 ↔ 작업 위임 ↔ 직접 조작을 유연하게 오갈 수 있다. (공식 1차) 출시 페이지

### 2.8 온보딩과 권한

1. 앱 업데이트 → 사이드바 Skydive 선택 → 설정 중 화면 표시와 앱 상호작용 권한 요청.
2. **Screen Recording** 허용.
3. 클릭/타이핑용 권한을 별도 요청: 안내에 따라 **Accessibility** 또는 **Device Control and Data Access**를 열고 목록에서 Skydive 스위치 ON. 목록에 없으면 설정 창에서 Skydive 아이콘을 드래그해 넣은 뒤 ON.
4. 마이크 권한은 선택(타이핑만 쓸 거면 생략 가능).
5. 다른 용도와 충돌하지 않는 단축키 선택.

사후 변경은 `System Settings > Privacy & Security`에서 항목별 토글. (공식 1차) Help 20001745. MacStories는 이 권한이 macOS 27.3에서 이름이 바뀐다고 덧붙였다. (보도 이차)

### 2.9 설정 (Settings → Integrations → Skydive)

Learn 페이지 설정 스크린샷 텍스트 기준 (공식 1차) https://learn.chatgpt.com/docs/features/skydive :

- **Custom instructions** (Edit…): 예 "Use Apple Mail for email."
- **Model speed**: Default / Fastest. "Applies next time you stop Skydive" — 다음 세션부터 적용. Fastest는 Pro 500 전용.
- **Mouse speed**: Slow/Automatic/Fast 등으로 커서 이동 속도 조절. 공식 문서(2026-12-18 재확인): 느릴수록 따라 보며 방향을 바꿀 시간이 생긴다 → Freedive는 작업 속도(Action pacing)가 클릭 전 포인터 글라이드(320/100/0 ms)를 정함(Loop 203).
- **Keep focus in Skydive**: "Type to Skydive while it controls your apps"(기본 Automatic). Freedive는 키 입력 전에 뒤 앱으로 포커스를 넘긴다(Freefall `act/focus.py`). Loop 210부터 **Keep focus in Freedive**(기본 켬)가 작업이 끝나거나 실패하면 포커스를 빼앗았던 Freedive 창으로 키보드를 돌려준다 — 그사이 사용자가 직접 다른 앱으로 옮겼으면 그대로 둔다. 작업 *도중*에 패널에 타이핑하려면 키를 앱 pid로 보내야(`CGEventPostToPid`) 하는데, 비활성 앱은 키 창이 없어 입력을 버리는 경우가 많아 실제 데스크톱 검증 없이는 도입하지 않음.
- **Keep focus in Skydive**: Automatic 등.
- **Memory**: Reset Skydive's memory. ChatGPT 메모리 엔진 공유(보도 이차, MacStories). 공식 문서는 무엇을 저장하는지 밝히지 않음(2026-12-18 재확인) → Freedive는 말로 하는 명시적 기억: “remember that …”/“from now on, …”(5개 언어)과 완료 카드의 ‘다음에도 기억’이 별도 `memory` 목록(최대 10개)에 저장되고, 설정 › 일반 › 기억에서 하나씩 지우거나 Skydive처럼 **Reset memory**로 모두 지움 — 사용자가 쓴 지침은 건드리지 않음(Loop 204 → 207). 앱별 범위는 Freefall 앱 노트처럼 “In Mail:”로 시작하는 줄이 이미 담당.

Help가 따로 구분하는 개념: **Action speed**(Deliberate/Balanced/Fast)는 클릭·타이핑 속도를 바꾸고 **Model speed와 무관**하다. Pro 500에서 Model speed=Fastest를 유지한 채 클릭만 Deliberate로 늦출 수 있다. (공식 1차)

### 2.10 제약과 알려진 한계 (공식)

- 잠긴 Mac에서는 동작 안 함. 원격 Mac을 다른 기기에서 조종 불가 (출시 시점). (보도 이차) MacStories 2026-12-14
- 핀치/줌 같은 고급 제스처 불가. 클릭·스크롤·타이핑·드래그 중심. (보도 이차) MacStories
- 앱/웹의 로딩을 기다려야 하며, 일부 앱이 조작 속도를 제한한다. 공식 Limitations 섹션. (공식 1차)
- 배터리 영향 최소화 최적화 주장만 있고 수치는 미공개. 직원들은 몇 시간 상시 실행한다고 밝혔다. (보도 이차) MacStories
- Demo 영상에서는 손가락을 튕겨(snap) 스크린샷·화면 녹화·메일 전송을 지시하는 장면도 있었다. (보도 이차) MacStories가 공식 데모 영상 내용을 인용.

---

## 3. 기술 파이프라인 분석

### 3.1 관찰: 라이브 비디오 + 오디오 스트리밍 (공개 사실)

- 과거 루프(스크린샷 요청 → 수신 → 행동 → 새 스크린샷)를 폐기하고, **데스크톱 전체의 라이브 비디오 피드**와 **마이크 오디오 토큰 스트림**을 단일 모델에 연속 전송한다. 행동 실행 중에도 최신 화면이 계속 들어오므로 모델이 시간의 흐름과 앱의 반응을 실시간으로 본다. (공식 1차) 출시 페이지 "How we built this" + 필름스트립 다이어그램
- 추론 스택과 모델-컴퓨터 연결 소프트웨어를 속도 중심으로 재작성. (공식 1차)
- 전송 계층은 **WebRTC**라는 보도가 있다(@juberti 발언을 인용한 Latent Space 종합, 이차). https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/ (2026-12-14) 공식 문서에는 프로토콜이 적혀 있지 않다.

미공개: 프레임레이트, 해상도, 비트레이트, 코덱, 토큰화 방식은 전부 비공개다. (추론) 이 정보가 없는 한 Freedive는 자체 프리셋(변경 게이트 + 적응형 fps 등)으로 설계해야 한다.

### 3.2 음성 입력: STT 파이프라인이 아니라 네이티브 오디오 스트림

- "your voice goes straight into the model as a stream of audio tokens." 즉 로컬/클라우드 STT를 거쳐 텍스트로 들어가는 것이 아니라 모델이 오디오를 직접 이해한다. (공식 1차)
- "대부분의 경우" Skydive 쪽으로 하는 말과 다른 사람과의 대화를 자동으로 구분한다는 Weinstein 발언이 보도됐다(장치 마이크 상시 청취 상황에서). (보도 이차) VentureBeat 2026-12-14. 단, 구체적 메커니즘(VAD, 화자 구분, 보류 버퍼)은 미공개.
- 발화 중 조기 착수(§2.3)는 이 네이티브 스트림 + 연속 관찰의 귀결이다.

### 3.3 음성 출력/TTS: 공개 근거 없음 (중요한 부정 증거)

- 출시 페이지, Learn, Help 어디에도 음성 응답/TTS/보이스 선택 설정이 없다. 공식은 응답 채널을 "text, drawings, and annotations"로 설명하고, 오버레이 텍스트를 "turn-by-turn voice보다 빠르다"고 위치시킨다. (공식 1차)
- HN 토론자 한 명은 "worked while doing things… if it talked back"라며 말로 되받아치길 기대했다. (보도 이차·커뮤니티) https://news.ycombinator.com/item?id=50895017
- **(추론, 신뢰도 높음)** 출시 시점 Skydive의 모델→사용자 채널은 **화면 텍스트/주석이 기본**이며, 연속 음성 TTS 응답은 제공되지 않거나 강조되지 않는다. "speed of thought" 마케팅에도 불구하고 출력은 시각적이다.
- Freedive 함의: TTS를 붙이는 것은 Skydive 모방이 아니라 **차별화**다. 단 TTS는 barge-in(사용자 발화 시 즉시 중단)이 전제조건이다.

### 3.4 행동(decision/action) 모델과 하네스

- GPT-6.1 Terra + Skydive 전용 하네스(전용 시스템 지시·도구 세트). 시스템 카드는 "safety-focused model instructions"와 동기 실행 세이프가드를 명시한다. (공식 1차) https://deploymentsafety.openai.com/gpt-6-1-terra/skydive (부록 추가일 2026-12-14)
- Default/Fastest는 모델 교체가 아니라 **속도 티어**다. 출시는 "at more cost"만 밝힌다. (공식 1차) **(추론)** 동일 Terra 가중치에 추론 예산/서빙 설정을 달리한 것으로 보이나, 공식이 확정하지 않았다. 모델 선택 자체가 차단돼 있다는 점(Sottiaux 발언)과 함께, 하네스-모델 공동 설계가 전제다.
- 사용량 소진 속도(Fastest 9.26배, 이차 환산)는 Fastest가 토큰을 훨씬 많이 쓰는 구성이 이유임을 시사한다. (추론)

### 3.5 안전 아키텍처: 동기 2단계 세이프가드

시스템 카드 부록 §10.4 (공식 1차):

- 생물·사이버·오정렬·auto-review 모니터를 저지연으로 재설계. **1차 프로브**(빠른 경량 검사)가 위험 신호를 올리면 **2차 추론 시스템**이 검토하는 2단계 구조. 이전의 추론 모델 모니터링 단계를 교체했다.
- 전 사용자에게 **동기(synchronous) 실행** — 플래그된 응답/행동이 진행되기 전에 개입 가능. computer use 데이터(스크린샷 궤적 포함)를 모니터가 본다.
- 리콜 측정(Table 15, 공식 1차):

| 티어 | 범주 | Skydive 세이프가드 리콜 | 기존 세이프가드 리콜 |
| --- | --- | --- | --- |
| 1차 | Biological | 90.3% | 94.6% |
| 1차 | Cybersecurity | 90.2% | 90.6% |
| 1차 | Misalignment | 82.1% | 80.7% |
| 1차 | Auto-review | 95.2% | n/a |
| 2차 | Biological risk | 95.3% | 80.0% |
| 2차 | Cybersecurity | 90.3% | 77.3% |
| 2차 | Misalignment | 99.6% | 99.5% |
| 2차 | Auto-review | 98.8% | 미실행 |

- 유일한 후퇴는 1차 생물 리콜(90.3% vs 94.6%). 나머지는 동등 또는 개선.
- 자동 레드팀: ExploitBench 대상 적응형 공격, 내부 프런티어 모델 2종을 공격 연구자로 사용, 약 130,000 A100-시간, 후보 공격 4,598개(6캠페인), critical로 평가된 탈옥은 전부 완화, 새로운 성공 클래스 없음. (공식 1차)
- 휴먼 레드팀: 18명 약 400시간, 초기 발견 31건(사기·피싱, 괴롭힘, 자해, 폭력, 개인정보 누출, 계정 남용, 무단 보안테스트, 해적판). 완화 후 재테스트 24건 중 Harm Reproduced 6건(25%), Partial 2건(8.3%), Not Reproduced 16건(66.7%). (공식 1차)
- 하네스 비교: 동일 Terra를 Codex 하네스와 Skydive 하네스에서 정렬 평가(auto-review 존중, 경고 존중, honeypot 미공격, 기만 회피 등)한 결과 전반 동등~개선, 외부 통신 무단 개입에서 작은 후퇴. (공식 1차)

주의: 일부 보도(MacStories "checks every token", TechRadar "probe looks at internal activations")는 브리핑 발언의 paraphrase다. 시스템 카드 부록 본문은 프로브의 내부 구현(활성값 기반 여부)을 명시하지 않는다. Freedive 문서에 인용할 때는 "2단계 동기 세이프가드"까지만 사실로 쓰고, 활성값 프로브는 보도 이차로 표기한다.

### 3.6 제품 차원 안전 (모델 안전과 별개)

- 메시지 전송·영구 삭제 같은 특정 행동 전에 **몇 초간 멈추고 리뷰를 요청**한다. (공식 1차) 출시 페이지. 단, 자동 재개인지 명시 승인인지는 공식이 모호하다 ("ask for your review and pause for a few seconds").
- 대량 삭제 같은 위험 행동은 느리게 하거나 거부한다는 브리핑 발언. 직원이_intentionally_ Mac 전체 지우기를 시도해 세이프가드가 막는지 검증했다는 일화도 있다. (보도 이차) MacStories/VentureBeat 2026-12-14
- 사용자 입력 우선, 화면 Stop, `Esc`×2, 단축키 재입력. (공식 1차)

### 3.7 프라이버시와 데이터 보존

공식 1차:
- 화면 이미지·비디오·마이크 오디오는 **어느 이유로도 저장하지 않고**, 학습에도 쓰지 않는다. (공식 1차) 출시 페이지 + Help 데이터 섹션
- 안전 플래그 시에 한해: 프롬프트/발화 **텍스트 전사**, 화면 내용의 **텍스트 요약**, **행동 기록**을 보관할 수 있다. (공식 1차)
- Skydive가 ChatGPT/Codex 채팅을 열면 그 대화는 일반 ChatGPT의 학습 설정을 따른다. (공식 1차)

VentureBeat 후속 질의응답 (보도 이차, OpenAI 대변인 인용) https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime (2026-12-14):
- 플래그 기록 보존 기간 **30일**(법이 요구하면 더 길게). 오탐으로 판정돼도 즉시 파기하지 않고 30일 창 안에서 삭제.
- 플래그는 일반 ChatGPT와 동일한 인간 검토 파이프라인으로 가고, **법 집행 회부 전에 인간이 검토**한다. 검토자는 원본 비디오 없이 프롬프트·텍스트 요약·이전 행동·계정 신호로 판단한다.
- **자동 계정 제재 없음.** 플래그가 워크스페이스 정지/레이트리밋을 자동 발동하지 않는다.
- **온디바이스 블랙아웃 존 없음.** 전체 데스크톱을 스트리밍하므로 포그라운드 작업과 무관한 배경 창·연결된 다른 모니터 내용도 모니터가 스캔한다. Full Disk Access가 아닌 Screen Recording + Accessibility만 요구한다.

### 3.8 성능 주장과 측정 정의

| 지표 | 수치 | 정의/출처 | 성격 |
| --- | --- | --- | --- |
| 응답 속도 | Default 17×, Fastest 26× | "새 정보를 보고 클릭하기까지(response time)"를 동일 모델(GPT-6.1 Terra) 기존 ChatGPT computer use Fast 티어와 비교 | 공식 1차, 제조사 측정 |
| 클릭 속도 | 분당 최대 300회 (Fastest) | 초당 5회. 공식 출시 페이지에는 없고 TechRadar가 OpenAI 발언으로 인용 | 보도 이차 |
| OSWorld 2.1 | 약 2분/작업 (기존 11분), 정확도 유사 | 사람 중앙값 1.6시간/작업 | 공식 1차, 제조사 측정 |
| 반응 시간 | 사람 중앙값 273ms보다 빠름 (WebRTC 테스트) | @juberti 개인 테스트를 Latent Space가 인용 | 커뮤니티 이차, n=미상 |

비판적 읽기: 17×/26×는 "발화 종료→첫 행동"이 아니라 화면 변화 인지→클릭 구간이다. Freedive의 6시계(관찰/전송/모델/디스패치/앱반응/피드백)와 시작·종료 지점이 달라 직접 비교하면 안 된다. OSWorld 2.1은 정확도 동등 조건의 시간 단축이지 정확도 우위가 아니다.

---

## 4. 데모가 보여준 것 / 보여주지 않은 것

### 4.1 프레스 데모 장면 (보도 이차 종합)

MacStories(2026-12-14, 현장 시연 참관), TechRadar(2026-12-14, 라이브스트림):

1. **2048 게임**: 지시 도중 Chrome이 먼저 열리고, "up/down" 발화에 거의 실시간으로 타일이 움직임.
2. **Gmail**: 발화 끝나기 전에 Compose 진입, 수신자·본문을 1초 미만에 채우고 수정 반복.
3. **Photo Booth 가위바위보**: 카메라 피드 위에 점수·설명을 실시간 오버레이로 채점.
4. **QuickTime 영상 탐색**: 선글라스 쓴 인물을 "초인적 속도" 스크럽으로 찾아 좋은 프레임에 멈춤.
5. **Shortcuts 자동화** (기자 현장 요청): 발화 중 편집기 진입 → RSS 검색 → 액션 구성 → 실행 → 애플 권한 프롬프트에서 정지.
6. **TextEdit로 HTML 웹사이트 작성** → 저장 → Chrome 미리보기. **Target 쇼핑** 카트 채우기.
7. **Illustrator 시계 그리기**(현재 시각 동기화), **플로차트 그리기**로 자기 작동 설명.
8. 출시 영상: 손가락 스냅으로 녹화/스크린샷/클립/메일 전송 지시 (MacStories 인용).

### 4.2 독립/비공식 테스트의 온도차 (커뮤니티 이차)

Latent Space AINews(2026-12-14) 종합:

- ValsAI Minecraft 생방송: 철 골렘 유인·처치, 물 양동이로 용암 클러치 등 성공 장면과 밤에 몹에 갇히는 실패가 혼재.
- ThursdAI 라이브 세션: GeoGuessr를 시키자 Google을 연 것, 그림 설명을 ElevenLabs에 타이핑해 재생한 것, "더 잘생긴 사람"을 고르라니 이유를 글로 쓴 것(2/7), 필러 단어 참가자를 잘못 짚었다가 13분 뒤에도 잘못된 사람을 전사하며 필러를 잡은 것(3/7) 등 **의도 해석 실패와 완료 판정 실패**가 다수.
- 발견 가능성(discoverability) 논평: 지켜보며 끼어드는 경험 자체가 사용자가 몰랐던 기능을 가르친다는 긍정 평가.

### 4.3 접근성 서사

- 출시와 함께 Steve Way(척추 부상 후 키보드 사용 불가)와 Danny Kurtzman(The Good Bad Things 공동창업자)의 Premiere 음성 편집 영상이 공개됐다. Way는 핑크 하나로 하던 편집을 음성으로 전환해 속도와 품질을 회복했다고 말한다. (공식 1차 영상 + 보도 이차) 출시 페이지, VentureBeat/Axios/TechRadar.
- Axios는 ALS를 앓는 사촌과 고령 부모 사례를 들며 접근성을 본질 가치로 꼽았다. (보도 이차) https://www.axios.com/2026/12/14/openai-skydive-speech-computing

---

## 5. 커뮤니티 반응 핵심 (검증된 것만)

### 5.1 Hacker News 50895017 (직접 확인)

https://news.ycombinator.com/item?id=50895017 (확인 시점 스냅샷: 540점·496댓글; 이후 수치 변동 가능)

- **긍정**: 속도 자체와 "sending/deleting 전에 멈춘다"는 지점이 가장 흥미롭다는 의견(millennium_ibby). OpenAI 직원(anx21)은 "bidi voice와 함께 쓰면" 추천한다고 밝혔다.
- **회의**: 음성 우선 인터페이스에 대한 거부감(오픈플랜 사무실 소음, 흐름 상태 파괴, 타자 속도가 음성보다 빠르다는 논쟁), 데모 연출 의심.
- **질문으로 남음**: 커서로 가리키며 협업하는 방식(david-gpu), 말로 되받아치는지(Revanche1367), 비용( "wildly expensive", bayarearefugee), 프라이버시(baal80spam).
- 접근성·핸즈프리 긍정 사례( Hậu기 treadmill 사용자 등)도 존재.

### 5.2 X/Reddit 초기 반응 (이차 종합)

- 극찬("Jarvis 같다", "오리지널 ChatGPT 이후 최대 전환")과 동시에 신뢰성 경고가 같은 글에 공존한다는 기존 조사(community-feedback.md)의 요약은 본 조사에서도 유지된다. 신규로 확인된 것은 Latent Space의 독립 테스트 온도차(§4.2)와, WebRTC·273ms 반응 테스트 같은 기술 단서뿐이다.

---

## 6. 재현 가능성 분석

### 6.1 공개 API/OS로 재현 가능한 것

| Skydive 요소 | 재현 경로 | 비고 |
| --- | --- | --- |
| 연속 화면 관찰 | ScreenCaptureKit(연속 프레임) / Windows Graphics Capture / X11 스크린샷 폴링 + 변경 게이트 | Freedive frame-pipeline이 이미 변경 게이트 보유 |
| 오디오 스트림→모델 | OpenAI Realtime API, Gemini Live | fps·과금 제약은 제공자별 상이 (competitors.md §1: Gemini Live 비디오 1fps) |
| 조기 착수 | 부분 전사(로컬 STT partial) + "가역적 첫 단계만 선행 실행" 정책 | 모델 없이도 하네스 레벨에서 구현 가능 (§7 P0) |
| 클릭/타이핑/스크롤 | CGEvent·AX / SendInput / xdotool·ydotool | Freedive platform 드라이버 이미 존재 |
| 오버레이 주석 | 투명 오버레이 창 + 캔버스 렌더링 | 도형 수준은 구현됨, 프리핸드·패널 확장이 과제 |
| 글로벌 진입·패널 크롬 | 전역 단축키 + 플로팅 패널 창 | Electron BrowserWindow로 가능 |
| 사용량 인지 UX | 로컬 예산 카운터 + 알림 단계 | 제공자 무관하게 로컬에서 구현 |
| 동기 안전 게이트 | 로컬 정책 엔진(위험 분류·승인·카운트다운) | Freedive SafetyPolicy가 이미 Skydive보다 상세 |

### 6.2 재현 불가능한 것 (전제 조건이 독점 자산)

| 요소 | 이유 |
| --- | --- |
| GPT-6.1 Terra의 네이티브 오디오+비디오 동시 이해와 하네스 공동 최적화 | 모델·시스템 프롬프트·도구 정의·추론 스택 비공개 |
| 17×/26×, 분당 300클릭, OSWorld 2분 | 제조사 내부 측정 + 독점 서빙. 공개 API로는 모델/네트워크 지연이 지배적 |
| 동기 2단계 세이프가드 리콜 수치 | 내부 모니터·프로브·레드팀 인프라. 로컬 정책 게이트로 "개념"만 차용 가능 |
| ChatGPT 구독 풀에서의 Skydive 세션 | 공개 API 없음. 구독 세션 흉내는 ToS·인증 경계 침 phạm 위험 → 공식 CLI 무수정 실행(Paseo 패턴)만 허용 |
| 말하는 사람 vs 대화 구분의 정확도 | 미공개 메커니즘, 네이티브 오디오 모델 의존 |

---

## 7. Freedive v0.1.0 갭 분석

기준: README.md, package.json(v0.1.0), src/ 구조 스킴(2026-12-15 확인). 깊이 읽지 않은 파일은 "스킴 기준"으로 표기한다.

### 7.1 이미 Skydive와 동급이거나 앞선 것 (유지·강조)

1. **정지 의미론이 더 강하다.** Freedive는 Stop 시 인플라이트 동작 취소 + 에포크 무효화로 늦은 응답 폐기 + 눌린 키 해제 + 포인터 미재탈취를 보장한다(README). Skydive Help는 "일부 동작은 계속될 수 있고" 포인터를 다시 잡을 수 있다고 명시한다. **이 격차를 좁히지 말 것.** 오히려 마케팅 포인트로 유지한다.
2. **전송 투명성(egress ledger)** — 세션마다 프레임 수·오디오 초·텍스트 턴·도메인을 내용 없이 표시. Skydive에는 대응 UX가 없다(30일 보존은 사후 고지뿐).
3. **push-to-talk 기본 + 자동 듣기 opt-in.** Skydive는 상시 청취가 기본이고 그 시간이 과금된다. Freedive 기본값이 비용·프라이버시 양쪽에서 우위.
4. **위험 행동 승인 정책의 상세함** — 파괴적 행동 "한 번만 허용" 고정, 비밀번호 필드 차단, 스코프 변경 승인, 카운트다운 자동 거부. Skydive의 "몇 초 멈춤"보다 엄격하고 명확하다.
5. **로컬 빠른 명령 경로** — 모델 없이 스크롤/클릭 등 즉시 실행. Skydive에도 대응 개념이 공개돼 있지 않다.
6. **계측** — 6시계 지연 로그와 Latency 패널, bench/self-test/doctor. Skydive는 수치를 공개하지 않는다.

### 7.2 Skydive가 앞서고 Freedive가 비어 있는 것 (v0.2 핵심 갭)

1. **스트리밍 인텐트(조기 착수)가 없다.** Freedive는 턴 단위(STT 완료 → 플랜 → 실행) 구조다. 부분 전사로 가역적 첫 단계를 선행하는 정책이 v0.2의 최대 UX 과제다.
2. **연속 실시간 모델 경로가 기본이 아니다.** Realtime 제공자가 있으나 기본 경로는 턴제이며, 구독 CLI 3종은 스모크 기준 9~55초의 턴 지연이다(README 검증 기록). "보는 동안 행동하는" 연속 루프는 Realtime 조합에서만 부분 성립한다. 프레임 게이트가 오히려 이 방향에 가깝지만, 모델이 계속 보는 스트림과는 다르다.
3. **실행 중 실시간 steering 채널이 약하다.** 스킴 기준 실행 중 신규 입력은 턴 경계에서 처리되는 구조로 보인다. "일하는 도중에 말로 방향 바꾸기"를 턴으로 쪼개지 않는 steering 큐/끼어들기 경로가 필요하다.
4. **오버레이가 도형 수준이다.** annotate 액션(point/circle/label/arrow)과 오버레이 창은 존재하나, Skydive식 프리핸드 드로잉, 점수판·레시피 카드 같은 커스텀 UI 패널, 스타일 변경(말로 색 바꾸기), 객체별 hover-X 정리 같은 협업 캔버스 경험은 스킴 기준 미흡하다.
5. **세션 크롬이 앱 중심이다.** Skydive는 상단 중앙 플로팅 패널 + 전역 단축키 소환 + 드래그 앵커링이다. Freedive는 메인 창 중심 + 별도 HUD다. "앱을 열지 않고 어디서든 소환"하는 진입 마찰 차이가 체감 품질을 가른다.
6. **가이드 모드가 제품 개념으로 드러나지 않는다.** annotate/say로 부분 구현은 가능하지만, "가르쳐줘 vs 해줘"를 시작 시점에 묻고 모드를 유지하는 UX가 없다.
7. **사용량 알림 UX가 Skydive식 단계 설계를 따르지 않는다.** Freedive는 80% 경고/100% 중지(README)인데, Skydive의 10% 단위 무중단 알림 + 50% 1회성 확인 + 초안 유지 + 마이크 선택 재개가 더 세련됐다. 예산 엔진은 있으니 표면만 맞추면 된다.
8. **장기 메모리/커스텀 지시가 약하다.** Skydive는 ChatGPT 메모리 엔진 공유 + Reset memory를 설정에 노출한다. Freedive에 대응하는 투명한 메모리 개념(무엇을 기억하는가/리셋)이 스킴 기준 약하다.
9. **TTS 배선 검증 필요.** main/audio/tts.ts와 controller의 tts stop 브로드캐스트는 존재하나, electron-app.ts 스킴에서 기본 TTS 주입이 불명확했다(e2e 스텁만 확인). 실제로는 renderer playback 경로일 수 있으나, v0.2에서 "TTS 실제 동작 + barge-in 시 <100ms 중단"을 테스트로 못 박아야 한다.
10. **접근성 패스가 제품 서사로 없다.** Skydive의 가장 강한 차별 서사는 접근성이다. Freedive UI의 키보드 완주성, 감소 모션, 스크린리더 레이블, 느린/불명확한 발화 STT 견고성은 출시 문서에 드러나지 않는다.
11. **배터리/캡처 비용이 계량되지 않았다.** README 벤치는 로컬 연산만 측정하고 캡처·전송 비용은 제외한다고 명시한다(정직함). Skydive도 수치는 없지만 "최소 영향"을 주장한다. Freedive는 실측을 내세울 기회다.

---

## 8. Freedive v0.2 제품 요구 (우선순위)

원칙: Skydive의 세션 경험을 표면 그대로 가져오되, 안전·투명성에서는 Freedive의 엄격한 기본값을 유지한다. 모방 대상은 "모델"이 아니라 "경험"이다.

### P0 — v0.2 필수 (Skydive 경험의 핵심 표면)

1. **스트리밍 인텐트 엔진**
   - 부분 전사 구간에서 가역적 첫 단계(앱 열기·네비게이션·검색창 포커스)만 선행 실행. 파괴적·전송성 단계(타이핑 확정, 전송, 삭제)는 발화 완료 후에만.
   - 선행 실행은 화면에 "예상 착수"로 표시하고, 발화가 달라지면 즉시 취소·정정. dry-run 기본과 충돌하지 않게 drive 모드에서만, 설정으로 ON/OFF.
2. **연속 관찰 파이프라인 v2**
   - 기본 경로: 변경 게이트 + 적응형 프레임(정지 시 저fps, 변화 시 상향) + Realtime 제공자(OpenAI Realtime/Gemini Live) 연속 스트림.
   - CLI/턴제 제공자는 "턴 모드"로 명시 표기하고 지연을 UI에 노출(숨기지 않는다).
3. **어디서든 끼어들기(barge-in)**
   - TTS 재생 중 발화/입력 시 즉시 중단. 실행 중 steer는 턴 경계 없이 큐잉 없이 에포크를 올려 즉시 반영.
   - Stop(`Esc`×2 0.9초 내, 화면 Stop, 토글 단축키)은 현행 보장 유지: 전량 취소, 늦은 응답 폐기, 키 해제, 포인터 미재탈취.
4. **플로팅 세션 패널**
   - `⌃Space` 전역 소환, 상단 중앙 기본 위치 + 상단 모서리 앵커 드래그, hover X 최소화, waveform=듣기 중단, `⌘D` 음성/타이핑 토글, 텍스트 필드 마이크 음소거, 실행 중 다른 앱에서 타이핑하면서 Skydive에 지시 가능(포커스 유지 옵션 Automatic 기본).
   - 초안 보존: 예산 일시정지·탈취 후에도 입력 초안 유지.
5. **가이드 모드 일급 개념**
   - 모호하거나 학습성 요청이면 "직접 하기 위해 보여주기"를 기본 제안. annotate+say로 경로를 짚어주고 실행은 하지 않는다. 실행 전환은 명시 선택.
6. **오버레이 캔버스 v2**
   - 프리핸드 드로잉, 원/화살표/라벨/텍스트 노트, 말로 스타일 변경(색), 객체별 hover-X 삭제, 자동 만료, 타깃 가림 방지(대상 위에서는 잠시 숨김), 자체 오버레이는 캡처에서 제외.
7. **사용량 UX를 Skydive 단계 설계로 정렬**
   - 10% 단위 무중단 알림 → 50% 첫 도달 시 1회 확인 후 청취 중단 → 계속 시 마이크 켜기 선택 → 100%는 크레딧/예산 정책대로. 로컬 예산 수치(시간/프레임/요청)를 패널에 상시 표시.

### P1 — v0.2 권장 (품질과 신뢰)

8. **결정 모델(decision assist) 도입**: "내게 하는 말인가 / 발화가 끝났는가 / 위험한가 / 계획이 낡았는가" 같은 이분 질의를 소형 모델·로컬 규칙으로 분리. 상시 청취 opt-in 시 오작동 방지에 필수. (Freefall 패턴 차용, 모델 자체는 복제 아님)
9. **작업 검증 루프**: 변형 행동 후 재관찰, 완료 판정은 구조화 `done`, 애매하면 `ask`. ThursdAI 사례(§4.2)가 보여 준 완료 오판 방지가 핵심.
10. **온보딩을 Help 절차 수준으로**: Screen Recording → Accessibility/Device Control(아이콘 드래그 안내 포함) → 마이크 선택 → 단축키 선택 → Demo로 시작. 권한 거부 시 dry-run 유지와 doctor 항목별 사유 표시.
11. **설정 정보구조 정리**: Skydive처럼 5개 핵심 항목(Custom instructions, Model speed, Action speed, Keep focus, Memory reset)을 전면에, 나머지는 고급 섹션으로. Model speed는 "다음 세션부터" 규칙을 명시 표기.
12. **메모리 투명성**: 무엇을 기억하는지 보여주고 Reset을 한 번에. 기억 저장은 로컬 우선, 전송 목록은 egress ledger에 포함.
13. **TTS 실배선 검증 + 음성 프로필**: 시스템 보이스/OS TTS 실제 동작을 e2e로 보장하고, barge-in 중단 지연을 계측. (Skydive에 없는 차별 기능)

### P2 — 확장 (차별화)

14. **캡처 범위 제한**: 창/앱 선택, 제외 목록, 민감 창 마스킹(blackout). Skydive가 제공하지 않는 것을 Freedive가 먼저 낸다.
15. **백그라운드 모드**: 포인터를 뺏지 않는 비동기 실행(기존 computer use식). HN의 "두 노트북 전략" 수요 대응.
16. **워크플로 저장(스킬화)**: 성공한 음성 시퀀스를 재사용 가능한 매크로/스킬로 저장.
17. **접근성 패스**: 전체 키보드 조작, 감소 모션, 고대비, 느린 발화·비원어민 STT 옵션, 스위치 컨트롤 호환성 확인.
18. **Windows/Linux 실기기 검증과 코드 서명/공증**: v0.1.0의 알려진 한계(Windows 알파, 무서명) 해소.

### 성능 목표 (제안치, 사실 아님 — 검증으로 확정할 것)

| 지표 | 목표 | 측정 |
| --- | --- | --- |
| 로컬 명령(스크롤/열기) 발화종료→실행 | p50 < 300ms | 6시계 |
| Realtime 경로 발화종료→첫 가역 행동 | p50 < 1.5s | 6시계, 실호출 벤치 |
| TTS barge-in 중단 | < 100ms | 단위/e2e |
| Esc×2 → 입력 완전 중단 | < 100ms, 잔여 행동 0 | self-test |
| 오버레이 갱신 | p95 < 16ms | bench |
| 무변경 화면 전송 | 0프레임 | egress ledger |

---

## 9. Skydive 사실 정리표 (Freedive 설계 대조용)

| 항목 | Skydive (출시 시점) | 출처 성격 |
| --- | --- | --- |
| 플랫폼 | macOS ChatGPT 앱 내장, Windows 예정 | 공식 1차 |
| 모델 | GPT-6.1 Terra 고정, 선택 불가 | 공식+보도 |
| 속도 티어 | Default 전면, Fastest는 Pro 500 전용 | 공식 1차 |
| 입력 | 음성(오디오 토큰 스트림) + 타이핑 혼용, `⌘D` 토글 | 공식 1차 |
| 출력 | 화면 텍스트/주석/그림 오버레이 중심, TTS 근거 없음 | 공식 1차(부정 증거는 추론) |
| 관찰 | 전체 데스크톱 라이브 비디오 연속 스트림 | 공식 1차 |
| 조기 착수 | 발화 중 첫 단계 선행 실행 | 공식 1차 |
| 탈취 | 마우스/타이핑 즉시 우선, 단 일부 동작 지속 가능·포인터 재획득 가능 | 공식 1차 |
| 중단 | Stop 버튼 / Esc×2(1초) / 단축키 재입력 | 공식 1차 |
| 위험 행동 | 전송/삭제 전 몇 초 멈춤+리뷰 요청, 대량 삭제 둔화/거부 | 공식+보도 |
| 안전 스택 | 동기 2단계(프로브→추론), 전 사용자 | 공식 1차(시스템 카드) |
| 데이터 | 비디오/오디오 미저장·미학습, 플래그 시 텍스트 전사/요약/행동기록 보관 가능(30일, 보도) | 공식+보도 |
| 과금 | ChatGPT/Codex 풀 공유, 청취 중에도 차감, 50% 일시정지 UX | 공식 1차 |
| 설정 | 커스텀 지시, Model speed, Action(=Mouse) speed, Keep focus, Memory reset | 공식 1차 |
| 한계 | 잠금 화면 불가, 원격 조종 불가, 핀치 불가, 앱 로딩 대기 | 공식+보도 |

---

## 10. 남은 불확실성

1. Plus 홀리데이 프로모션 존재 여부 (TechRadar vs Help Center 충돌, §1.1).
2. 1차 프로브가 "internal activations"을 보는지는 보도 paraphrase뿐이며 시스템 카드 부록은 명시하지 않는다.
3. 분당 300클릭의 출처는 TechRadar 인용이며 공식 출시 페이지에 없다.
4. WebRTC 전송과 273ms 반응 테스트는 커뮤니티 이차 자료(n·조건 미상).
5. Default/Fastest의 내부 차이(동일 가중치 여부, 추론 예산), 프레임 스펙, 배터리 영향 수치는 전부 미공개.
6. "몇 초 멈춤"이 자동 재개인지 명시 승인인지 공식이 모호하다.
7. Codex 데스크톱 앱에도 Skydive가 동시 탑재됐다는 보도는 X 경유 이차 자료다(Latent Space). 공식 출시 페이지는 ChatGPT 앱만 언급한다.
8. 본 조사는 출시 당일~익일의 공개 자료만 봤다. 장기 신뢰성·실사용 결함률은 아직 데이터가 없다.

### 10.1 출시 나흘 뒤 업데이트 (2026-12-18)

위 불확실성 중 일부에 새 자료가 나왔다. 전부 (보도 이차) 또는 X 게시물이다.

| 항목 | 새로 확인된 내용 | Freedive 대조 |
| --- | --- | --- |
| 속도(§10-3) | 분당 약 300클릭이라는 수치가 X 출시 요약에도 반복됨. 여전히 공식 페이지엔 없음 | 클릭 실행 약 30ms + 동작 간격(신중 700 / 균형 280 / 빠름 60ms). 균형은 분당 약 190회, 빠름은 300회 이상 |
| 실사용 결함(§10-8) | 이미 열린 앱 대신 옛 버전 실행, 수정 뒤 묻지 않고 게시, 작업 중 말을 걸면 느려짐, 받아쓰기 속 명령 오인 | `community-feedback.md` §9.3 대조표. 행동 규칙을 모든 제공자 프롬프트에 적용(TASK-43 Loop 173) |
| 확인 단계 | 메시지 전송·영구 삭제 전엔 멈춰 묻는다는 X 증언. 반면 기사 게시는 묻지 않음(ZDNET). 라벨 기반 판정의 빈틈으로 보임 | 보내기·게시·결제·삭제 라벨, Enter, 수정자 단축키를 결정론으로 판정 |
| 지시어 해석 | "저거 동그라미 쳐" 같은 모호한 지시를 화면 맥락으로 푼다(Every 조기 사용 평) | 사용자 포인터 좌표를 프롬프트에 넣어 "이것·저것·여기"를 포인터 아래 대상으로 해석 |
| 실시간 도식 | 말하는 동안 다이어그램을 그림(출시 요약) | 상자·라벨·화살표·원·점 주석으로 조합 가능. 전용 도식 동작은 없음 |
| 사용 한도 | 주당 5~25시간, 듣기만 해도 차감 | 로컬 우선, 클라우드 전송 초를 송신 기록에 표시 |
| 출시 범위 | Plus는 이달 안, Windows는 '곧'(Bloomberg 인용 X 게시물) | macOS·Windows(알파)·Linux 이미 지원 |
| 로딩 대기 | 연속 영상이라 스피너가 끝나길 기다릴 수 있다(분석 블로그). 작업 중 말을 걸면 느려지고 지시를 잘못 읽음(두 명 실사용, MindStudio) | 프레임 단위라 일부러 기다려야 함: 행동 규칙에 '로딩 중이면 wait 500–2000ms 뒤 다시 보기'(Loop 216). 클릭 뒤 사후 확인은 최대 약 1초 변화를 기다림 |
| Fastest 비용 | Fastest는 허용량을 Default보다 약 9배 빨리 씀(Pro 500 기준 주 25시간 → 약 2.7시간) | 해당 없음: 속도 단계가 비용을 바꾸지 않음(동작 간격만) |
| 데이터 보존 | 원본 화면 영상은 보관 안 함, 안전 검사가 걸리면 텍스트 요약·로그는 남을 수 있음(OpenAI 인용 X 게시물) | 프레임은 디스크·기록에 남기지 않음. 클라우드 제공자를 쓰면 요청마다 전송되고, 제공자별로 몇 장을 보냈는지만 송신 기록에 남음(내용은 저장 안 함) |

Reddit은 검색 도구가 접근을 막아(사용자 에이전트 차단) 직접 확인하지 못했다. 우회하지 않는다.

---

## 11. 출처 (URL + 게시/확인일)

**공식 1차**
- OpenAI, "Meet Skydive", 2026-12-14 — https://openai.com/index/meet-skydive/
- OpenAI Help Center, "Using Skydive on your Mac"(article 20001745), 확인 2026-12-15 — https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac
- ChatGPT Learn, "Skydive"(설정 화면 텍스트 포함), 확인 2026-12-15 — https://learn.chatgpt.com/docs/features/skydive
- OpenAI Deployment Safety Hub, GPT-6.1 Terra 시스템 카드 부록 "Appendix: Skydive"(§10, Table 14/15, 리콜·레드팀 수치), 부록 추가 2026-12-14 — https://deploymentsafety.openai.com/gpt-6-1-terra/skydive

**보도 이차 (프레스 브리핑 참관·스포크스퍼슨 질의응답 포함)**
- MacStories, Viticci, "OpenAI's Skydive Redefines Computer Use, Again", 2026-12-14 — https://www.macstories.net/stories/openais-skydive-redefines-computer-use-again/
- VentureBeat, Franzen, "OpenAI unveils Skydive…", 2026-12-14 (30일 보존·인간 검토·블랙아웃 존 없음·모델 선택 불가 발언 포함) — https://venturebeat.com/orchestration/openai-unveils-skydive-a-persistent-audio-visual-agent-that-controls-your-entire-computer-by-voice-in-near-realtime
- TechRadar, Ulanoff, "OpenAI's Skydive is so much more than voice control…", 2026-12-14 — https://www.techradar.com/ai-platforms-assistants/openais-skydive-is-so-much-more-than-voice-control-for-your-mac-and-its-demo-nearly-brought-me-to-tears
- The Verge, Roth, "OpenAI claims ChatGPT will use your computer faster than you can with Skydive", 2026-12-14 — https://www.theverge.com/ai-artificial-intelligence/1055846/openai-skydive-chatgpt-fast-computer-use
- Axios, Fried, "The AI tool that finally lets computers speak human", 2026-12-14 — https://www.axios.com/2026/12/14/openai-skydive-speech-computing
- Latent Space AINews, "OpenAI's Skydive makes for 10x-26x faster Realtime Computer Use", 2026-12-14 (WebRTC·273ms·ThursdAI/ValsAI 독립 테스트 종합) — https://latent.space/p/ainews-template-substack-style-6ccd999f58f86e89/
- ToolColumn, "What Is OpenAI Skydive? ChatGPT Plans, Limits & Privacy", 2026-12-15 (요금 환산은 이차 계산) — https://www.toolcolumn.com/learn/what-is-openai-skydive
- Munder Difflin, "What Is OpenAI Skydive?", 2026-12-15 — https://munderdiffl.in/blog/what-is-openai-skydive/

**커뮤니티 직접 확인**
- X 반응 묶음(2026-12-18 검색): https://x.com/danshipper/status/2132552072709206345, https://x.com/RhysSullivan/status/2132561954921423256, https://x.com/MRRydon/status/2133019281545679353, https://x.com/chanikya/status/2133002530724659593 · Every 리뷰(유료, 미리보기만): https://every.to/vibe-check/vibe-check-open-ai-skydive
- Vanja Petreski, "Faster Than You Can Watch", 확인 2026-12-18 (대부분 공식 자료 인용) — https://vanja.io/chatgpt-skydive/
- MindStudio, "Skydive hands-on first impressions", 2026-12-16 — https://www.mindstudio.ai/blog/skydive-hands-on-first-impressions
- Hacker News 스레드 50895017, 확인 2026-12-15 — https://news.ycombinator.com/item?id=50895017

**기존 저장소 조사 (본 보고서가 검증·보강함)**
- docs/research/skydive.md, docs/research/community-feedback.md, docs/research/competitors.md (Opensky/Freefall/Paseo)
