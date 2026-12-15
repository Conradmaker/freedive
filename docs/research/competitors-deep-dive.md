# Opensky · Freefall · Paseo 심층 분석과 Freedive 음성·decision 아키텍처 권고

조사일: 2026-12-15 · 방법: 공개 GitHub 저장소 3종을 `/tmp/freedive-v2/repos/`에 depth-1로 클론해 코드·문서·테스트를 직접 읽고, `gh` CLI로 이슈·PR·릴리스·스타를 조회했다. 라이선스 범위 내 설계 참고만 했으며 코드는 복사하지 않았다. 과금 호출은 하지 않았다.

근거 기준 커밋: Opensky `647fc0c`, Freefall `82671bd`, Paseo `3845729` (전부 2026-12-15자 HEAD). Freedive 현재 코드(`/Users/wongeun/Documents/project/freedive/src`)를 함께 확인했다. 기존 문서 `competitors.md`·`community-feedback.md`·`stack-decision.md`는 출발점이며, 이 문서는 코드 수준에서 검증·정정·확장한 것이다.

---

## 0. 결론 요약

1. **세 제품은 서로 다른 층을 잘한다.** Opensky는 제공자 다양성·구독 CLI(Codex app-server)·벤치마크 공개가 강하고, Freefall은 decision model·안전 게이트·계측이 깊으며, Paseo는 구독 CLI 오케스트레이션의 ToS 안전 패턴이 가장 완성돼 있다. Freedive v0.2는 셋을 합치는 것이 아니라, 각자의 강점을 자기 구조(Electron+TS, 단일 코드베이스)에 이식해야 한다.
2. **음성 기본 경로는 cascade를 유지하되 realtime은 "세션형"으로 승격해야 한다.** 현재 Freedive의 OpenAI Realtime은 턴 어댑터(`RealtimeTurnProvider`)로 감싸 텍스트+프레임 1턴만 보내고 끊는다. 진짜 실시간(연속 청취·barge-in·모델 음성 재생)은 `RealtimeSession`에 이미 있지만 호출자가 없다(`sendAudio`는 테스트 외 호출 없음). Gemini Live 제공자도 아직 없다.
3. **TTS 부재가 경쟁 대비 가장 큰 UX 격차다.** Opensky는 가청 TTS가 없고 Gemini 오디오를 과금만 하고 버리며, Freefall Swift는 on-device `AVSpeechSynthesizer` + OpenAI TTS 폴백을 갖췄다. Freedive는 플랫폼 TTS(`say`/SAPI/`spd-say`)만 있어 한국어 음성·속도 조절·스트리밍 재생이 약하다.
4. **decision model은 Freefall의 6질문 체계가 사실상 표준안이다.** `addressed_to_agent`, `intent_complete`, `target`, `step_done`, `risk`, `needs_replan`. Freedive에는 아직 이 층이 없고, `risk.ts` 규칙만 있다. v0.2에 로컬 휴리스틱 + 구조화 출력 폴백으로 도입하는 것을 권고한다.
5. **구독 CLI 브리지는 Paseo 원칙을 이미 상당 부분 따르고 있으나 Codex 경로는 교체가 필요하다.** 현재 Freedive는 세 CLI 모두 헤드리스 1회성(`codex exec`, `claude -p`, `agy -p`)인데, Opensky·Paseo·Freefall 셋 다 Codex는 `codex app-server` JSON-RPC를 쓴다. app-server는 도구 콜백을 실행 시점에 가로채 안전 게이트를 끼울 수 있어 컴퓨터 사용 에이전트에 더 적합하다.
6. **즉시 수정이 필요한 현재 코드 결함 4건**이 있다(§6): realtime 기본 모델 `gpt-realtime`/`whisper-1`가 2027-01-20/02-26 종료 예정, 로컬 STT 언어 하드코딩 `en`, CLI spawn env에 BYOK 키가 그대로 상속됨, Gemini Live 부재.

---

## 1. Opensky (`saadkamal/opensky`) — 코드 수준 분석

- **기본 정보**: MIT, stars 428, forks 60, 생성 2026-12-14, HEAD `647fc0c`. 릴리즈 7개가 이틀 안에 몰려 나왔고(v0.3.0→v0.6.3) 전부 이슈 OPEN·PR 머지 0건인 초신규 프로젝트다. README가 "GPT-6.3 Astra in Codex로 제작"이라고 공언한다 (`package.json` 버전 0.6.3, Node ≥22.13).
- **구조**: 평문 JS, `app/main.js`(935줄)가 사실상 전체 컨트롤러. `app/preload.js`는 `window.sky` 허용목록 브리지, 렌더러는 bar(`app/bar.js`)+설정UI(`app/setup.js`)+오버레이(`app/overlay.js`). 의존성은 `koffi`(FFI), `ws`, `electron-updater`, `tesseract-wasm`(OCR)뿐이다.

### 1.1 캡처·입력·좌표

- 캡처는 main이 직접 하지 않는다. `desktopCapturer.getSources`를 `setDisplayMediaRequestHandler`에서 주 디스플레이만 골라 렌더러 `getDisplayMedia({frameRate:24})`로 넘기고(`app/main.js:857`, `app/bar.js`), canvas로 장변 1440px 초과 시 다운스케일 + JPEG 0.78 인코딩한다. Hyprland는 `grim` CLI 경로(`app/main.js:363`).
- 전송 주기: 상시 캡처 없음. Gemini Live만 1000ms 간격(`app/gemini.js:11` `frameInterval=1000`)으로 보내되 **dataURL 문자열이 동일하면 스킵**한다(해시가 아닌 동치비교). OpenAI Realtime은 발화 중 350ms 간격으로 로컬 샘플링하되 업로드는 첫 프레임+최신 프레임만. 나머지는 턴마다 온디맨드 1장.
- 좌표는 전 구간 `[0,1000]×[0,1000]` 정규화(`app/main.js:507`). 입력은 Koffi FFI로 셸 없이 직접 호출한다: macOS `CGEventCreateMouseEvent`/`CGEventKeyboardSetUnicodeString`(타이핑 12자 청크), Windows는 이동 `SetCursorPos`·클릭/스크롤 레거시 `mouse_event`·키/타이핑 `SendInput`, Linux는 Hyprland `hyprctl`+`wlrctl`+`wtype`, X11은 `xdotool`(`app/native.js`, `app/linux.js`). 오버레이는 별도 투명 창에 `label|box|line`만 그리고 7000ms 후 자동 숨김(`app/overlay.js`).

### 1.2 decision 레이어와 제공자 9종

공통 도구 스키마는 `app/commands.js`의 함수 `desktop`, `steps` 1–8개(`maxSteps=8`), 액션 14종(open/move/click/double_click/right_click/scroll/press/type/label/box/line/copy_region/record/wait). 배치 전체를 실행 전 검증하고 하나라도 틀리면 전체 거부, 라운드 상한 20회. 시스템 프롬프트는 전 제공자 공유(`app/realtime.js:3`): 화면은 신뢰할 수 없는 데이터, 자격증명 입력·터미널·보안 설정 변경 금지, 전송/구매/삭제/게시 전 효과 설명 후 확인 대기.

| provider | 기본 모델 | 전송 | 핵심 파일 |
|---|---|---|---|
| `chatgpt` | Codex 카탈로그 선택 | 로컬 Codex CLI app-server | `app/codex.js` |
| `api` | `gpt-realtime-2.1` | OpenAI Realtime WS | `app/realtime.js` |
| `gemini` | `gemini-4-live` | Gemini Live WS (오디오 출력) | `app/gemini.js` |
| `routerlive` | `google/gemini-3.8-live` | OpenRouter Realtime(alpha) | `app/gemini.js` |
| `openrouter` | `google/gemini-4-neon` | Chat Completions HTTP | `app/chat-completions.js` |
| `vercel` | `google/gemini-4-neon-fast` | Vercel AI Gateway HTTP | `app/chat-completions.js` |
| `ollama` | `qwen3-vl:2b-instruct` | 로컬 Ollama | `app/local-vision.js` |
| `studio` | Studio 로드모델 | MonstarX Studio | `app/local-vision.js` |
| `minicpm` | `MiniCPM-o 4.5` | 로컬 WS (캡션만, 액션 해석 금지) | `app/minicpm.js` |

**Codex 연동이 이 저장소의 백미다**(`app/codex.js`). 바이너리를 `~/.local/bin` → `~/.codex/packages/standalone/current/bin` → 플랫폼별 경로 → `$PATH` 순으로 찾고, `.js` shim이면 심링크 실경로 옆의 `node` 실행자로 치환한다. spawn 인자는 정확히:

```
codex app-server --stdio -c model_provider="openai" -c web_search="disabled" -c features.shell_tool=false -c features.apps=false
```

cwd는 `tmpdir()`, env에서 `OPENAI_API_KEY, CODEX_API_KEY, OPENROUTER_API_KEY, GEMINI_API_KEY, AI_GATEWAY_API_KEY`를 삭제한다. 프로토콜은 stdin/stdout NDJSON JSON-RPC 2.0, 타임아웃 30초: `initialize` → `account/read`(ChatGPT 로그인 확인) → `model/list`(image modality·!hidden 필터) → `thread/start {ephemeral:true, sandbox:"read-only", approvalPolicy:"never", dynamicTools:[desktop]}` → `turn/start {input:[image, audio|text], effort:"low"}`. 서버 발신 `item/tool/call`이 올 때만 도구를 실행하고, steps가 8개를 넘으면 부분 실행 없이 `success:false`로 재계획을 1회 허용한다. 실행 결과는 새 프레임으로 반환한다. 중단은 `turn/interrupt`, 늦은 응답은 generation 카운터로 폐기한다. 로그인은 `account/login/start {type:"chatgpt"}` 후 authUrl origin이 `https://auth.openai.com`인지 검증해 브라우저로 연다.

### 1.3 음성 파이프라인과 TTS 부재

- 마이크는 렌더러 `getUserMedia` → `AudioWorkletNode`가 20ms Int16 블록으로 IPC 전송(`app/audio.js`). 푸시투톡이 아니라 세션 토글형 상시 청취이며, Gemini/MiniCPM은 무음 구간도 계속 스트리밍한다(SECURITY.md가 명시).
- 로컬 Whisper는 바이너리를 동봉하지 않고 외부 `whisper-server`(`127.0.0.1:8178/inference`)에 POST한다. 구간 분절은 `app/speech.js`의 에너지 기반 VAD: 평균제곱전력 > 380²를 loud로 보고, 80ms 지속 시 발화 시작, 260~360ms 무음 시 종료 후 완결된 WAV를 일괄 제출한다.
- **가청 TTS가 없다.** OpenAI Realtime은 `output_modalities:["text"]`로 오디오 출력을 끄고, Gemini는 `responseModalities:["AUDIO"]`로 서버측 음성을 만들지만 앱은 `outputTranscription` 텍스트만 읽고 재생 코드가 전무하다(과금만 발생). MiniCPM도 `use_tts:false`. 모든 응답은 bar 텍스트 표시다.
- barge-in은 서버 VAD `speech_started` → generation 증가 + `response.cancel`(Realtime), Gemini `interrupted` → `barge()`로 턴 폐기. 로컬 명령은 완전일치 규칙만 존재한다(`scroll up/down`, `type <text>`, `open …`, `press <chord>`, 단축키표 ~25개, 74개 언어 phrasebook). Whisper 경로에서는 정확히 일치하는 built-in만 스크린샷 없이 즉시 실행한다.

### 1.4 안전·UX·한계

- dry-run 모드가 없고 위험 액션 확인 다이얼로그도 없다. 확인은 시스템 프롬프트 문장 1개뿐이며 SECURITY.md가 스스로 "운영체제가 그 요청을 강제하지 않는다"고 적는다.
- Esc는 1회=일시정지+epoch 무효화, 1.05초 내 2회=bar 숨김(`app/main.js watchEscape()`). 사용자 탈취 감지는 45ms 폴링 + 포인터 허용오차 3단계(5px/10px/16px+드리프트 추종 25px/s, 누적 64px)로, 아날로그 스틱 드리프트 이슈 #4의 재발 방지다. **이슈 #4는 현 HEAD에 controller 모드가 있는데도 여전히 OPEN**이라 해소 여부는 불명확하다.
- 공개 벤치마크(`docs/latency.md`): Gemini Live 발화 종료→첫 액션 0.91~1.58초(median 1.26초), Codex(GPT-6.3 Astra Fast) median 3.47초, 로컬 Whisper "scroll down" median 309~369ms(260ms 무음 대기 포함), 오버레이 갱신 median 7.7ms. 로컬 포인팅은 Qwen3-VL 2B 1,142ms·7/7 성공, Gemma3 4B 1/7 실패. 전부 개발자 자체 측정이며 합성 음성·시뮬레이션 데스크톱 위주라는 단서가 붙는다. 벤치마크 수치와 원본 로그의 정합성을 테스트로 고정하는 점(`test/benchmarks.test.js`)은 좋은 관행이다.
- 알려진 이슈: #2 macOS 마이크 활성화 불가, #4 아날로그 스틱 오탐, #8 런치 단축키 요청, #10 OpenAI 호환 커스텀 base URL 요청. PR 8건 전부 OPEN·머지 0건(한국어 로컬라이제이션 #3, Wayland 포털 #6, OpenCode/Gemini CLI 백엔드 #9 등).
- 컨텍스트: ChatCompletions는 history를 최근 4쌍으로 절단하고 매 라운드 마지막 user 메시지의 이미지를 텍스트로 교체한다. Codex는 스레드를 세션 내내 유지해 이미지 궤적이 서버측에 누적되고 앱측 토큰 관리는 없다. Gemini는 서버측 sliding-window 압축에만 의존하고 재개 핸들은 메모리에만 있어 앱 재시작 시 상실한다.
- 테스트는 `node --test` 16파일로 generation 폐기·barge-in·구독 스레드·takeover 임계값·74언어 무충돌 등을 mock으로 검증한다.

**Freedive 교훈**: Codex app-server 연동 패턴(§4 참조), generation/epoch로 늦은 응답 폐기, 배치 8개 캡+전체 검증, takeover 허용오차 3단계, 벤치마크-로그 정합성 테스트. 반대로 dry-run 부재와 TTS 부재(Gemini 오디오 과금 후 버림)는 반면교사다.

---

## 2. Freefall (`walidboulanouar/freefall`) — 코드 수준 분석

- **기본 정보**: MIT, stars 2,547, forks 451, HEAD `82671bd "fix(live): release disconnected sessions so Live can restart (#87)"`. 릴리스·태그 0건, 서명/공증 없음(ad-hoc 서명 기본, notarization 수동). macOS 14+ 완성본 + Rust 실험 클라이언트(Windows/Linux) 구조다.

### 2.1 구조와 캡처·입력

- 세 층으로 나뉜다. Swift 앱(`app/Sources/`, macOS 14+, ScreenCaptureKit 연속 `SCStream`, `AVAudioEngine`, AX/CGEvent)이 프론트엔드, Python brain(`src/freefall/`, 약 9,500줄)이 WebSocket `ws://127.0.0.1:8765/v1/session` 서버, Rust 클라이언트(`clients/`)가 실험적 Windows(UiA/Graphics.Capture)·Linux(AT-SPI/X11)다. 앱이 brain을 자식 프로세스로 띄우고(`BrainLaunch.swift:176`), `FREEFALL_EXIT_WITH_APP=1`이면 stdin EOF에 brain이 종료돼 stale 프로세스를 막는다.
- 캡처 기본값: `maxFPS=4`, `maxEdge=1280`, JPEG 0.7, heartbeat 1초. Swift는 GPU 스케일 + **256×160 luma grid** 변경 감지(임계 6), Python CLI는 96×60 gray thumbnail mean abs diff ≥1.5 또는 2초 경과 시 전송. 이전 32×20 게이트가 작은 타이핑 변화를 놓쳐 stale 프레임으로 검증하던 버그를 고친 이력이 주석에 남아 있다.
- 입력 모드 4종: **dry-run**(기본, 이벤트 계획만 기록), **background**(AX 우선 → 실패 시 `CGEventPostToPid`, 실제 커서는 안 움직임, 전역 단축키 거부), **drive**(HID 스트림, `session.create.drive_consent=true`일 때만 허용), **guide**(주석·포인터 표시 전용, 입력 주입 자체를 양쪽에서 거부). 모든 CGEvent에 `Freefall.eventTag`를 찍어 자기 이벤트와 사용자 이벤트를 구분한다. Private 모드는 타깃 앱 윈도우만 crop+마스킹하고, 타깃이 없으면 프레임을 아예 보내지 않으며(fail-closed), pid 재사용을 감지하면 캡처를 영구 정지한다.

### 2.2 planner 스트리밍과 decision model

플래너는 한 줄에 명령 하나를 쓰는 프로토콜(`src/freefall/commands.py`가 규격 원본)이며, **개행이 도착하는 즉시 실행**된다. 문법은 `click X Y`, `type "text"`, `press KEY`, `scroll X Y DX DY`, `say "…"`, `done "…"`, `point "설명"`, `open "App"` 등 20여 개 verb와 상한(`MAX_WAIT_MS=10000`, `MAX_TYPE_CHARS=2000` 등)이 고정돼 있다. 제공자는 `openai:`, `openai-realtime:`, `anthropic:`, `gemini:`, `gemini-live:`, `gemini-computer-use:`, `openrouter:`, `ollama:`, `lmstudio:`, `vllm:`, `openai-compatible:`, `chatgpt:`(Codex app-server, shell/tools off, ephemeral thread, history 미보관), `fake:`이며 기본값은 `openrouter:google/gemini-3.1-flash-lite`다. 좌표는 provider가 `pixels`인지 `norm1000`인지 자동 판정해 픽셀로 정규화한다.

이 저장소의 핵심은 **decision model 6질문 체계**(`src/freefall/decide/base.py`)다.

| 질문 | 종류 | 용도 |
|---|---|---|
| `addressed_to_agent` | predicate | 발화가 나를 향한 것인가 (배경 대화 차단) |
| `intent_complete` | predicate | 부분 전사가 이미 실행 가능한 완성 요청인가 |
| `target(options)` | choice | "이것/저것"이 가리키는 화면 요소 후보 선택 |
| `step_done` | predicate | 스크린샷에서 기대 효과가 일어났는가 (완료 검증) |
| `risk` | score 0..4 | 되돌릴 수 없는 고위험인가 |
| `needs_replan` | predicate | 계획이 낡았는가 (로그인 벽·다이얼로그) |

백엔드는 4종이다. ① `local` 오프라인 regex 휴리스틱(기본값 `openai:gpt-6-luna`이나 키가 없으면 자동 강등), ② OpenAI **Decisions API** `POST /v1/decisions`(`gpt-6-luna` 하드코딩 강제, 30초 타임아웃), ③ `structured:<provider>` 임의 제공자에 고정 JSON 프롬프트(`{"answers":[…]}`)를 묻고 엄격 검증, ④ `jev` TypeSafe System One(`POST /systemone` 또는 OpenRouter `/decisions`). 판정은 fail-closed가 기본이다: decider가 답하지 않으면 `None`을 반환해 "부정"과 구분하고, `step_done p<0.5`면 모델이 `done`을 말해도 계속 진행하며, verdict가 없으면 `unverified`로 종료한다. 액션 직후 화면 변화가 2% 미만이면 `needs_replan`을 질의해 stale 계획을 중단한다.

### 2.3 음성: 부분 전사 조기 실행과 Live 모드

- Python 경로는 16kHz 30ms 청크 + 에너지 VAD(`margin_db=12`, `hangover_ms=500`, 최대 20초). 타이밍은 chunk 수가 아닌 **PCM 샘플 수로 셈**해 22.05kHz 같은 분수 샘플레이트에서 드리프트를 막는다(PR #53, 코드는 현재 이 방식). 부분 전사는 1초마다 누적 오디오를 STT하고, `min(P(addressed), P(intent_complete)) ≥ 0.7`이면 말이 끝나기도 전에 태스크를 시작한다. 최종 판정은 fail-closed(판정 없이는 시작 안 함).
- Swift 앱은 Ctrl+Space 홀드 push-to-talk로, 누르는 동안만 마이크를 켜고 해제 시 `input.audio.end`를 보낸다. 권장 청크는 24kHz 40ms(960샘플)다.
- Live 모드는 상시 WS 하나로 mic+screen을 흘리고 도구 5개(`act`, `find`, `check`, `say`, `task`)로 동작한다. 백엔드는 Gemini Live(≤1fps 강제, `silence_ms=300`, session resumption), OpenAI Realtime(`max_fps=0.5` — 이미지 과금 때문, server VAD), Qwen Omni Realtime(실험적)이다. 프레임은 160px gray diff로 변화 영역만 crop해 보내고, 무음 구간은 RMS 스킵한다. barge-in은 Gemini `interrupted`/취소 API, OpenAI `interrupt_response`로 처리한다.
- **TTS는 Swift에만 있다.** 기본은 on-device `AVSpeechSynthesizer`(네트워크·키 불요), 선택은 OpenAI `POST /v1/audio/speech`(`gpt-4o-mini-tts`, PCM 스트리밍, 100ms 청크부터 재생, 키 없으면 on-device 폴백)이며 `stop()`은 talk/Esc에서 generation 카운터로 즉시 침묵한다. Python CLI에서는 `say`가 텍스트 출력만 하고, Windows/Linux Rust 클라이언트는 TTS 미구현(issue #161 OPEN)이다.

### 2.4 안전·계측·MCP

- **킬 스위치**: Esc 2회/1.0초, listen-only 이벤트 탭으로 자기 이벤트(`OUR_TAG`)를 제외하고 사용자 입력만 감지한다.
- **SafetyGate 순서**(`safety/gate.py`): ① hard deny(`rm -rf`, `sudo`, `curl|sh` 등 + `$IFS` 우회 정규화) → ② always-confirm(`cmd+delete` 등, 여러 줄 `type` 포함) → ③ decider risk score(임계 0.6, 2.5초 타임아웃 시 로컬 휴리스틱 폴백). 낮은 점수가 ①②를 덮지 않는다. 확인 타임아웃은 60초, 무응답=거부. 비밀번호 필드는 요소 목록에서 제외하고 값을 읽지 않으며, Private 모드 마스킹은 brain의 `FrameGuard`가 프레임 밖 점등 픽셀 0.5% 초과 시 trip한다.
- 작업 디렉터리의 `./freefall.toml`은 untrusted로 취급해 `base_urls`, `keys`, `decider`, `risk_check`, `confirmations` 같은 보안 필드 설정을 금지한다(PR #112 merged). 설정 파일의 키는 값 자체가 아니라 환경변수 이름만 저장한다.
- **6시계 계측**: `observation`(프레임→요청) → `transport`(요청→헤더) → `inference`(헤더→첫 토큰) → `dispatch`(줄 완성→OS 주입, 안전검사 포함) → `app_response`(주입→첫 변화 프레임) → `feedback`(변화 프레임→다음 플래너 요청). JSONL은 디렉터리 0700·파일 0600·매 이벤트 flush이며, `freefall replay`는 끝줄이 잘린 로그도 complete record만 표시하고 exit 1로 실패를 알려준다.
- MCP 서버 도구 9개(`observe`, `run_task`, `task_status`, `tasks`, `act`, `point`, `decide`, `stop`, `set_mode`)를 stdio 기본, HTTP는 `127.0.0.1:8766` + 32자 이상 Bearer 토큰 + `hmac.compare_digest` 비교로 제공한다.
- 테스트 규모가 크다: Python 405개 테스트 + Swift 30파일 + Rust 36개, 프로토콜 스펙(`protocol/freefall-protocol.v1.json`)을 3개 언어가 공통 검증한다. 여전히 OPEN인 이슈: #166 전사 중단 오보, #113 doctor 오판, #96 검증 없는 실패 종료, #95 반복 액션 가드 부재, #85 Live 동시 액션·카운트다운 무시, #80 keyless STT 키 요구, #82 짧은 발화 언어 오탐지.

**Freedive 교훈**: decision 6질문과 fail-closed 판정, 부분 전사 조기 실행 임계값, 샘플 수 기준 VAD, 작업 디렉터리 설정 untrusted 취급, 6시계+부분 라인 복구 replay, 프로토콜 스펙 단일 소스화. 약점은 Swift+Python+ Rust 3언어 유지비와 미서명 배포, Live 벤치마크 미완(#72, PR #167 OPEN)이다.

---

## 3. Paseo (`getpaseo/paseo`) — 구독 CLI 오케스트레이션 분석

- **기본 정보**: Apache-2.0, stars 28,125, forks 3,499, HEAD `3845729`, 버전 v0.21.4, 거의 매일 패치 릴리스. 모노레포는 daemon(`packages/server`), Expo 클라이언트(`packages/app`), Electron 데스크톱(`packages/desktop`), CLI(`packages/cli`), SDK(`packages/client`), 프로토콜(`packages/protocol`) 등으로 나뉜다. daemon이 `127.0.0.1:6767` WebSocket API를 열고, 원격은 직접 TCP/Tailscale, E2EE relay(Noise, URL fragment에 공개키), SSH 중 하나로 붙는다.

### 3.1 제공자 레지스트리와 호출 방식

제공자 정의는 `packages/protocol/src/provider-manifest.ts`(`AGENT_PROVIDER_DEFINITIONS`), 팩토리는 `packages/server/src/server/agent/provider-registry.ts`에 있다. 빌트인은 `claude`, `codex`, `copilot`, `opencode`, `pi`, `omp`(기본 비활성)이고, `antigravity`·`muse`·`goose` 등은 플러그인이다. 사용자 설정은 `~/.paseo/config.json`의 `agents.providers.<id>`(`command`, `env`, `options`, `models`, `disallowedTools`, `enabled`, `extends`)로 병합되며 바이너리 override가 1급 시민이다.

**핵심은 전 제공자가 "공식 CLI의 기계 인터페이스만 구동"한다는 점이다.**

| 제공자 | 실행 명령 | 전송 계층 | 근거 파일 |
|---|---|---|---|
| Claude Code | (SDK 내부가 `claude` 구동) | Claude Agent SDK `query()` + `spawnClaudeCodeProcess` 가로채기 | `providers/claude/query.ts` |
| Codex | `codex app-server` | stdio NDJSON JSON-RPC 2.0 | `providers/codex/app-server-transport.ts` |
| Antigravity | `agy acp` | ACP over stdio (플러그인) | `plugins/antigravity-provider/server/provider.ts:248` |
| Copilot | `copilot --acp` | ACP over stdio | `providers/copilot-acp-agent.ts` |
| Generic ACP | 사용자가 지정한 명령 | ACP over stdio | `providers/generic-acp-agent.ts` |
| Pi | `pi --mode rpc` | JSONL RPC | `providers/pi/agent.ts` |
| OpenCode | `opencode serve --port <n>` | HTTP 서버를 띄우고 클라이언트 접속 | `opencode/server-manager.ts` |

- **Claude Code**: `@anthropic-ai/claude-agent-sdk`의 `query()`를 래핑하되 `spawnClaudeCodeProcess` 콜백으로 실제 spawn을 가로챈다. `pathToClaudeCodeExecutable`에 해석된 바이너리를, `settingSources`에 로드할 설정 소스를, `canUseTool`에 권한 콜백을 넘긴다. 모드는 `plan/default/acceptEdits/auto/bypassPermissions` 5종. bypass여도 Claude 자체 체크와 사용자의 `permissions.ask` 규칙은 여전히 사용자 대기를 유지한다(`providers/claude/bypass-approval.ts`). 최근 PR #13427에서 내장 도구를 argv MCP 대신 in-process SDK MCP(`type:"sdk"`)로 주입해 구버전 호환과 argv 자격증명 노출을 동시에 해결했다.
- **Codex**: `codex exec`는 쓰지 않고 `codex app-server`만 쓴다. `thread/start|resume|fork|rollback`, `turn/start|steer|interrupt` API를 쓰며 `approval_policy`+`sandbox_mode`(`read-only|workspace-write|danger-full-access`)로 모드를 매핑한다. 로그인은 CLI가 소유한다.
- **Antigravity**: 플러그인이 `runAcpProvider({command:["agy","acp"]})`로 등록하고, `agy --version`이 1.5.1 미만이면 spawn 없이 거부한다. 사용량 조회는 `agy -p "/usage" --output-format json`으로 하되 모델 턴을 만들지 않으므로 수동 Refresh일 때만 실행하고 스케줄 실행을 금지한다.
- **Generic ACP**: 설정에 `extends:"acp"` + `command`만 주면 Gemini CLI 등 30여 개 ACP 에이전트를 연결한다. 핸드셰이크는 `initialize` → `newSession`/`loadSession` → `session/prompt`이며, 서버 발신 `session/request_permission`을 그대로 중계한다.

### 3.2 프로세스 생명주기와 파싱

- spawn은 전부 `packages/server/src/utils/spawn.ts` 한 곳으로 수렴한다(`shell:false`, 해석된 절대경로, Windows `.cmd` shim 처리 포함). env는 daemon 내부 제어 키(`PASEO_NODE_ENV`, `ELECTRON_RUN_AS_NODE` 등)와 AppImage 런타임 변수를 제거하고, 사용자 provider env와 자격증명 키는 통과시킨다(`paseo-env.ts`).
- 종료는 stdin 종료 → SIGTERM(2초) → SIGKILL(1초) 트리킬 에스컬레이션이다. Codex는 먼저 `turn/interrupt` RPC로 협조하고 두 번째 Stop에서만 강제한다(테스트로 고정). idle 1시간 + provider veto 없으면 런타임을 회수한다 — 단 이 규칙이 Antigravity 스케줄·Pi 확장을 죽인다는 이슈가 반복됐다(#13423, #13410, #13409).
- NDJSON 프레임에는 **64MiB byte 상한**이 있다(`provider-line-reader.ts`). malformed JSON 줄은 경고 후 skip하지만, 크기 초과 줄은 skip하면 세션 상태가 유실되므로 프로세스를 종료한다(`jsonl-frame-decoder.ts`). stderr는 마지막 8KB만 ring으로 유지해 에러에 첨부한다.
- 권한 요청은 provider가 서버 발신으로 보내면 그대로 UI에 중계하고 사용자가 답하면 응답을 돌려준다. `preapproved[]` + `unmatched:"ask"|"deny"` 정책이 먼저 판정해 정책이 답하면 클라이언트 요청 자체가 발생하지 않는다.

### 3.3 ToS 안전 원칙 (Freedive가 그대로 따라야 할 것)

`public-docs/security.md`는 이렇게 못 박는다: *"Paseo wraps agent CLIs but does not manage their authentication... Paseo never stores or transmits provider API keys. Agents run in your user context with your existing credentials."* Antigravity 문서(`public-docs/supported-providers/antigravity.md`)는 "The Antigravity Terms and FAQ permit running the unmodified harness through its supported interfaces. This includes the `agy acp` connection"이며, Google 엔드포인트를 직접 호출하지 않는다고 명시한다.

코드 동작도 일치한다. 코어 제공자는 토큰을 읽지 않고, `isAvailable()`은 바이너리 존재만 확인한다. API 키 폴백은 자동이 아니다 — env에 키가 *있으면* CLI가 그 키를 쓰는 것이고, Paseo가 자체적으로 API 키를 주입하거나 전송하지 않는다. 논란 지점은 부가 기능이었다: 번들 플러그인 `plugins/claude-usage-source/`가 macOS Keychain/`~/.claude/.credentials.json`에서 OAuth 토큰을 추출해 Anthropic API를 직접 호출했고, issue #12595가 이를 정책 충돌로 지적했다. 즉 **usage 조회 같은 부가 기능조차 토큰 재사용은 위반 소지**가 되며, 메인 추론 경로의 원칙은 깨끗하다는 것이 전제였다.

**Freedive CLI 브리지에 대한 원칙 8개:**

1. 추론 API를 직접 호출하지 말고 공식 CLI의 기계 인터페이스(app-server JSON-RPC / ACP / Agent SDK)만 구동한다. 구독 인증은 CLI가 소유한다.
2. 자격증명을 읽거나 저장하거나 중계하지 않는다. env passthrough만 허용하고, usage 조회조차 토큰 재사용으로 하지 않는다(CLI 공식 명령으로만).
3. spawn은 단일 유틸로 수렴해 Windows shim·PATH·env 살균을 한곳에서 처리한다. `shell:false` + 해석된 절대경로.
4. NDJSON 프레임에 byte 상한을 두고, 초과 시에는 skip이 아니라 종료로 상태 유실을 명시적으로 처리한다.
5. 종료는 협조 중단 → SIGTERM → SIGKILL 에스컬레이션, Stop은 멱등하게 두 번째에서만 강제한다.
6. 권한은 provider가 발신한 요청을 그대로 중계하고, 자동수락은 명시 모드에서만, bypass여도 사용자 `ask` 규칙은 우회하지 않는다.
7. 세션은 네이티브 handle(sessionId/threadId/session file)에 위임하고 resume/fork를 provider API로 한다. idle 회수에는 provider veto를 허용해 백그라운드 작업을 보호한다.
8. 제공자 추가는 플러그인 경계로 분리한다: 전송·카탈로그·변환기는 provider가 소유하고, daemon은 실행·권한·타임라인 정규화만 공통화한다.

---

## 4. Freedive 현재 코드 진단 (v0.1.0 기준)

`src/main/providers/`에 demo, turn 4종(OpenAI/Anthropic/Gemini/OpenAI-compatible), realtime(OpenAI), CLI 3종(Codex/Claude/Antigravity)이 있다. `src/main/core/orchestrator.ts`(1,012줄)가 세션을 이끌고 `src/main/audio/`(VAD·STT·TTS·AudioController)가 음성을 담당한다. 기존 설계 문서(`stack-decision.md`)의 Electron+TS 결정, `[0,1000]` 정규화, dry-run 기본, 6시계 JSONL, egress·예산은 구현돼 있다. 그러나 심층 분석과 대조하면 간극이 여덟 가지다.

| # | 간극 | 현재 코드 근거 | 영향 |
|---|---|---|---|
| G1 | Realtime이 "턴 어댑터"에 갇혀 있다 | `providers/realtime/turn-adapter.ts`가 접속→프레임 1장+텍스트 전송→`actions` 이벤트 대기→종료. `sendAudio`는 테스트 외 호출자 없음 | 연속 청취·barge-in·모델 음성 재생이 동작하지 않음. realtime의 존재 이유(저지연 대화)가 없음 |
| G2 | Realtime 기본 모델이 종료 예정 | 기본 `gpt-realtime`/`gpt-realtime-mini`(`openai-realtime.ts:12-13`), 전사 모델 `whisper-1`(:52). OpenAI는 `gpt-realtime`·미니를 **2027-01-20**, `whisper-1`·`gpt-4o-transcribe` 계열을 **2027-02-26** 종료 발표 | 2027년 초 기본값이 깨짐. `Whisper`→`gpt-realtime-whisper`/`gpt-live-transcribe($0.017/min)`, 모델은 `gpt-realtime-2.1` 계열로 교체 필요 |
| G3 | Gemini Live 제공자 부재 | `providers/`에 turn `gemini.ts`만 있고 Live WS 없음 | Opensky·Freefall 모두 Gemini Live가 기본 실시간 경로인데 Freedive만 없음. 가격도 가장 저렴(§5) |
| G4 | 로컬 STT 언어 하드코딩 | `audio/stt.ts:43` `language:'en'` 고정, 기본 모델 `Xenova/whisper-tiny`(:23) | 한국어(주 사용자)·한국어 UI 포트폴리오인데 한국어 전사가 사실상 안 됨. tiny는 정확도도 낮음 |
| G5 | TTS가 플랫폼 기본 음성뿐 | `audio/tts.ts`가 macOS `say` / Windows PowerShell `System.Speech` / Linux `spd-say`·`espeak` 체인, 스트리밍·속도·보이스 선택 없음 | 한국어 품질 저하, 문장 단위 끊김 재생 불가, 끼어들기 중단 외 제어 없음 |
| G6 | CLI spawn env에 BYOK 키 상속 | `cli-runner.ts`가 `env:{...(options.env ?? process.env)}`로 전체 상속. Opensky는 5개 키를 명시 삭제, Paseo는 내부 키 살균 | 사용자가 설정한 OpenAI/Anthropic 키가 구독 CLI 프로세스 env로 흘러가 구독 대신 API 과금 경로를 탈 수 있음(Claude Code는 env 키가 OAuth보다 우선하는 동작이 알려짐) |
| G7 | Codex 경로가 `codex exec` 1회성 | `cli/codex.ts`가 `exec --json --output-schema --sandbox read-only --ephemeral --ignore-user-config -i` | 도구 콜백을 가로챌 수 없어 안전 게이트가 사후 검증에만 머묾. Opensky·Paseo·Freefall 셋 다 app-server를 쓴다 |
| G8 | decision 층 부재, 부분 전사 없음 | `audio-controller.ts`가 VAD 종료 후 일괄 전사만 수행. `core/risk.ts` 규칙만 존재 | "나에게 한 말인가"·"완료인가"·"위험한가"를 매 발화 모델 전체 호출로 판정해야 함. Freefall 대비 지연·비용·오작동에 취약 |

이미 잘 된 점도 분명하다. VAD는 샘플 수 기준 + 프리롤을 갖추고(`audio/vad.ts`, commit `8a1fb8f`), takeover는 3px 허용오차+히스테리시스(`core/takeover.ts`), 설정은 TypeBox 스키마 검증+기본값 폴백(`core/settings.ts`), CLI는 `--bare`를 쓰지 않아 구독 로그인이 깨지지 않고(`cli/claude.ts:38-41`), Windows shim 해석(`cli-runner.ts`)과 트리킬 종료를 이미 구현했다. 로컬 명령 빠른 경로(`core/local-commands.ts`)도 있다.

---

## 5. 2026년 기준 음성·모델 옵션 비교 (웹 검증)

### 5.1 실시간 음성 모델

| 모델 | 가격 (2026-11 재확인) | 분당 체감 비용 | 지연 | 비디오 | 비고 |
|---|---|---|---|---|---|
| OpenAI `gpt-realtime-2.1` | 오디오 in $32 / out $64 per 1M (캐시 in $0.40), 텍스트 out $24 | $0.06~0.11/분 | ~300ms급 | 이미지 입력 가능 (fps 제한, 프레임당 과금) | 2027-01-20에 구모델 종료, 2.1이 대체. reasoning effort 조절 가능 |
| OpenAI `gpt-realtime-2.1-mini` | 오디오 in $10 / out $20 per 1M | $0.02~0.05/분 | 동급 | 동일 | 기본값 후보 |
| OpenAI GPT-Live 1 | $0.05/분(세션 시간) + 백엔드 모델 토큰 | $0.05~0.07/분 | 저지연 | 백엔드 모델이 결정 | 분당 과금이라 대화가 길수록 유리. `v1/live/sessions` 별도 엔드포인트 |
| Gemini 3.8 Live / 3.1 Flash Live | 오디오 in $3 / out $12 per 1M (Google 표기: in 약 $0.005/분, out 약 $0.018/분) | $0.01~0.03/분 (추정) | 저지연 | **최대 1fps** (공식 문서) | Native audio 전용 모델은 AUDIO 응답만. 세션 15분(오디오)/2분(+video) 기본 상한, resumption으로 연장 |
| Gemini 4 Live | 연장 음성 라이브러리 + thinkingLevel | (위와 유사 행) | 저지연 | 1fps, proactive video 지원 | Opensky 기본값 `gemini-4-live`. thinkingLevel `MINIMAL` 기본 |
| Qwen Omni Realtime | (DashScope) | - | - | 1fps | Freefall은 실험적·미검증으로 표기 |

출처: OpenAI 공식 가격 페이지(2026-11-08 재확인, Fora Soft 정리), Google AI Studio Live API capabilities 문서(2026-12-15 조회, 비디오 max 1fps·오디오 입력 16kHz PCM·출력 24kHz·VAD 파라미터·세션 상한 확인).

핵심 함정 두 가지. 첫째, OpenAI Realtime은 **매 턴 전체 대화를 다시 읽어 과금**하므로 캐시가 깨지면 후반 턴 비용이 10배까지 뛴다. 시스템 프롬프트+도구 정의를 고정 prefix로 유지하고, `token_limits.post_instructions`와 `retention_ratio`로 오래된 오디오를 잘라야 한다. 둘째, Gemini Live는 비디오가 1fps라 빠른 화면 변화를 놓치므로, 프레임 변경 게이트(직전 프레임과 동일하면 스킵)와 변화 영역 crop으로 보완해야 한다.

### 5.2 cascade (STT → decision LLM → TTS)

| 구성 | 비용 | 지연 | 통제권 |
|---|---|---|---|
| 로컬 Whisper(ONNX) + BYOK/CLI decision + 플랫폼 TTS | $0 (기기 내) | VAD 종료 대기 + 전사 + 추론 + TTS 첫 바이트 | 전부 앱이 소유, 오프라인 가능 |
| 스트리밍 STT(Deepgram Nova-3 $0.0077/분 등) + decision LLM + 스트리밍 TTS(ElevenLabs Flash $0.04/1K자, Deepgram Aura-2 $0.03/1K자 등) | $0.02~0.04/분 | 600~1,100ms (홉 3개 직렬) | 모델·보이스 교체 자유, barge-in·endpointing 직접 구현 |
| OpenAI 전사 단독 (`gpt-realtime-whisper` $0.017/분, 배치 `gpt-transcribe` $0.0045/분) | 저렴 | STT만 스트리밍 | 전사 정확도·언어 제어에 유리 |

cascade는 싸고 교체가 자유롭지만 VAD·endpointing·barge-in을 전부 직접 구현해야 한다. realtime 모델은 이걸 모델이 대신해 주는 대가로 분당 과금과 컨텍스트 재과금을 안는다.

### 5.3 decision 모델 옵션

| 경로 | 지연 | 비용 | 정확도·제어 |
|---|---|---|---|
| 로컬 규칙/휴리스틱 (Freefall `local`) | ~0ms | $0 | addressed/risk 같은 좁은 질문엔 충분, 모호하면 abstain |
| 소형 구조화 모델 (예: `gpt-6-luna`류, Decisions API류) | 수백 ms | 매우 저렴 | predicate/choice/score 고정 스키마, fail-closed 판정과 조합 |
| 메인 planner에게 위임 | 1~3.5초 | 비쌈 | 정확하지만 느리고, "이 말 나한테 한 거야?" 같은 메타 질문엔 과잉 |

---

## 6. Freedive v0.2 권장 아키텍처

원칙은 단순하다. **기본 경로는 cascade, realtime은 선택 경로, 구독 CLI는 app-server/ACP로 승격, decision 층을 신설**한다. 기존 `Provider` 계약(`plan()` 턴 단위)과 `RealtimeProvider` 계약이 이미 있으므로, 계약을 바꾸지 않고 구현을 채우는 방향이다.

### 6.1 전체 구성

```
입력 층 (항상 병행)
  mic (getUserMedia/AudioWorklet, 20ms PCM16)
    → PtT 게이트 (기본) / 자동 듣기 (명시 옵션)
    → 샘플 수 기준 VAD + 프리롤 (기존 vad.ts 재사용)
    → 로컬 명령 빠른 경로 (기존 local-commands.ts)
    → 부분 전사 (1초 간격 누적 STT) ──→ decision: intent_complete/addressed
  텍스트 Composer (항상 동등 경로)

판단 층
  decision (신설, §6.4): addressed / intent_complete / risk / step_done / needs_replan
  planner (택1): turn BYOK | CLI (codex app-server / claude SDK·stream-json / agy acp) | realtime 세션

출력 층
  TTS: 플랫폼 기본 (기존) ← 스트리밍 클라우드 TTS (신설, §6.3)
  액션 실행: SafetyPolicy + 승인 (기존 orchestrator) + step_done 검증 (신설)
```

### 6.2 음성 입력: push-to-talk 기본, 자동 듣기는 명시 옵션

- **기본값은 push-to-talk**을 유지한다. 근거가 셋 다 있다: Opensky 보안 문서는 상시 스트리밍이 무음 구간에도 마이크·화면을 전송한다고 명시하고, Skydive는 배경 청취도 사용량에 포함되며, 비용은 §5.1처럼 분당으로 나간다. 현재 설정(`pushToTalk:true, autoListen:false`)이 이미 이 방향이다.
- 자동 듣기 옵션은 realtime 세션 경로에서만 허용하고, 듣는 동안에는 Voice Orb에 녹음 중 표시 + egress 카운터를 실시간으로 보여준다. 비청취 시에는 어떤 오디오도 모델로 보내지 않는다(현 `AudioController.canCapture()` 게이트 재사용).
- 부분 전사 조기 실행을 추가한다: 누적 오디오를 1초 간격으로 로컬 STT해 부분 텍스트를 만들고, decision이 `intent_complete`와 `addressed_to_agent`를 모두 0.7 이상으로 판정하면 **발화가 끝나기 전에** planner를 시작한다(Freefall `VoicePipeline` 패턴). 최종 전사가 도착하면 planner 컨텍스트를 교정하고, 발화가 취소되면 대기 중인 부분 태스크를 취소한다.
- 로컬 STT 개선(G4): 언어를 설정값으로 분리하고 기본 모델을 한국어에 강한 `whisper-small`/`base` 이상으로 올린다. `language:'en'` 하드코딩 제거가 1순위다. 로컬 STT가 없을 때의 폴백은 클라우드 전사(`gpt-realtime-whisper` 스트리밍 또는 배치)이며, 이 경우에도 PtT 게이트는 그대로 적용한다.

### 6.3 TTS: 3단 폴백

1. **플랫폼 TTS (기본, 기존 유지)**: macOS `say`, Windows SAPI, Linux `spd-say`→`espeak` 체인. 키·네트워크 불요, `stop()`으로 즉시 중단. 한국어 품질 한계는 문서에 명시한다.
2. **스트리밍 클라우드 TTS (신설, BYOK)**: OpenAI `POST /v1/audio/speech`(PCM 스트리밍, 100ms 청크부터 재생) 또는 ElevenLabs Flash류. 문장 단위로 쪼개 첫 청크를 빨리 재생하고, generation 카운터로 끼어들기 시 큐를 폐기한다(Freefall `Speech.swift` 패턴). CLI·로컬 STT와 조합해도 음성 출력만 클라우드로 분리할 수 있다.
3. **realtime 모델 음성**: realtime 세션 경로에서는 모델이 직접 음성을 만든다. 재생 전에 `response.cancel`/오디오 폐기로 barge-in을 처리한다.

어느 경로든 **say 텍스트는 짧게 유지**한다(모델 음성 비용이 가장 비싼 행이므로). 현재 프롬프트의 `say` 필드 운용을 그대로 쓴다.

### 6.4 decision 층 신설 (Freefall 6질문 이식)

`src/main/core/decision.ts`에 질문 계약을 정의하고 백엔드를 2개로 시작한다.

- `local` 휴리스틱: regex/규칙 기반(명령 패턴 매칭 시 addressed 0.85, 위험 동사 매칭 시 risk 4 등). 네트워크 없음, 0ms. 키가 없어도 동작하므로 기본값으로 둔다.
- `structured` 폴백: BYOK 소형 모델에 고정 JSON(`{"answers":[…]}`)을 묻고 엄격 검증한다. 현재 BYOK 키가 있으면 사용하고, 없으면 `local`로 강등한다(자동 과금 없음).
- 질문과 임계값: `addressed_to_agent`(≥0.5 통과, 조기 실행은 둘 다 ≥0.7), `intent_complete`(부분 전사 전용), `risk`(0..4, 임계 0.6, 2.5초 타임아웃 시 로컬 폴백), `step_done`(≥0.5 완료, ≥0.8 조기 완료), `needs_replan`(화면 변화율 2% 미만일 때 질의), `target`(모호한 지시어).
- 판정은 fail-closed 원칙을 따른다: **무응답은 부정이 아니다.** `step_done` verdict가 없으면 `unverified`로 종료하고, risk가 없으면 로컬 규칙으로 판정한다. 단 hard deny·always-confirm 규칙은 decider 점수와 무관하게 이긴다(Freefall `SafetyGate` 순서와 동일).
- `step_done`은 기존 6시계 `feedback` 시점과 결합한다: 액션 후 첫 변화 프레임에서 질의하고, `done` 액션과 충돌하면 계속 진행한다.

### 6.5 planner 라우팅: BYOK + 구독 CLI 하이브리드

라우팅은 사용자가 제공자를 고르는 현재 모델을 유지하되, 경로별 가입 형태를 명확히 나눈다.

| 경로 | 언제 쓰나 | 구현 방향 |
|---|---|---|
| 로컬 명령 | `scroll`, `click` 좌표, `open <app>`, `type <text>` 등 완전일치 | 기존 `local-commands.ts` (모델 호출 0) |
| turn BYOK (OpenAI/Anthropic/Gemini/호환) | 프레임+텍스트 구조화 계획이 필요하고 키가 있을 때 | 기존 유지. 스키마 위반 시 1회 재요청 |
| Codex 구독 (app-server) | ChatGPT 구독만으로 계획할 때 | **`codex exec` → `codex app-server` JSON-RPC로 교체(G7)**. `thread/start`에 `sandbox:"read-only"`, `ephemeral:true`, `dynamicTools`로 액션 스키마 주입. 서버 발신 도구 콜백에서 SafetyPolicy를 거친 뒤 실행 |
| Claude 구독 | Claude Pro/Max 구독으로 계획할 때 | 현행 stream-json 유지하되 env 키 상속 제거(G6). 가능하면 Agent SDK 경유로 승격(Paseo 패턴) |
| Antigravity 구독 | Google 구독으로 계획할 때 | 현행 `agy -p` 유지 또는 `agy acp` ACP로 승격 검토. 버전 게이트(≥1.5.1) 추가 |
| Realtime 세션 (OpenAI 2.1-mini 또는 Gemini Live) | 연속 대화형·barge-in·모델 음성 재생이 필요할 때 | **턴 어댑터가 아닌 상주 세션으로 승격(G1, G3)**. §6.6 참조 |

**폴백 규칙 (중요: 자동 과금 폴백 금지)**

1. 구독 CLI 인증 실패 → API 키 과금으로 자동 폴백하지 않는다. 사용자에게 "CLI 재로그인"을 안내하고 세션을 멈춘다(Paseo 원칙).
2. BYOK 키 없음 → 로컬 STT/TTS + 로컬 명령 경로만 제공하고, planner는 demo/미설정 상태를 명시한다. 키를 몰래 만들거나 다른 제공자 키를 빌려 쓰지 않는다.
3. realtime 세션 단절 → 같은 턴을 cascade로 재시도하되, 사용자에게 모델이 교체됐음을 알린다. 조용히 교체하지 않는다.
4. CLI 미설치 → `checkProviderStatus`의 기존 진단 문구로 설치·로그인 안내. 바이너리를 다운로드하거나 동봉하지 않는다.

**env 살균(G6)**: `cli-runner.ts`의 spawn env에서 `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`를 기본 삭제 목록으로 두고, 사용자가 설정에서 명시한 경우에만 통과시킨다. Paseo가 daemon 내부 키를 제거하는 방식과 동일하다. 더불어 구독 인증 상태를 확인하는 경로(`--version`만으로 부합 판정)는 `codex login status` / `claude auth status`류 공식 상태 명령으로 보강한다.

### 6.6 realtime 세션 승격안 (G1·G2·G3 수정)

현재 `RealtimeTurnProvider`는 realtime을 턴 계약에 억지로 맞춘 어댑터다. 진짜 실시간은 계약이 이미 마련돼 있다(`RealtimeSession.sendAudio/sendFrame/interrupt`). v0.2에서는 세션형 경로를 별도로 연다.

- **OpenAI**: 기본 모델을 `gpt-realtime-2.1-mini`로 교체(G2). `input_audio_transcription`은 `gpt-realtime-whisper`로 교체. 세션 업데이트는 `modalities:["audio","text"]`, 서버 VAD `silence_duration_ms:500` 유지, 도구 `act`는 기존 `ACTION_PLAN_JSON_SCHEMA` 재사용. **프롬프트 prefix를 고정**해 캐시를 살리고(§5.1 함정), `token_limits`/`retention_ratio`로 컨텍스트를 자른다. 프레임은 발화 시작 시 최신 1장만 보내고(기존 prefetch 패턴), 동일 프레임이면 스킵한다.
- **Gemini Live (신설)**: `gemini-3.8-live` 또는 `gemini-4-live`로 `BidiGenerateContent` WS 구현. 오디오 입력 16kHz PCM, 출력 24kHz. 서버 VAD `silenceDurationMs:260~300` + 클라이언트 VAD 하이브리드(발화 종료를 클라이언트가 감지해 `audioStreamEnd`로 즉시 확정 — Google 공식 권장 패턴), 도구 `behavior:"NON_BLOCKING"`, `contextWindowCompression:{slidingWindow:{}}`, session resumption 핸들 보관. 비디오는 **1fps 상한**을 전제로 변경 게이트와 함께 보낸다. native audio 모델은 AUDIO 응답만 지원하므로 텍스트 transcript를 함께 요청한다.
- **세션 수명**: realtime 세션은 사용자 토글로 시작/종료한다. 자동 듣기와 결합할 때만 상주하고, PtT 기본값에서는 푸시투톡 홀드 구간만 스트리밍한다. 세션 중에도 로컬 명령 빠른 경로와 SafetyPolicy는 그대로 끼운다(barge-in이 나와도 액션은 게이트를 거친다).
- **barge-in**: 서버 `speech_started`/`interrupted` 수신 시 진행 중 응답을 취소하고 재생 큐를 폐기한 뒤, epoch를 올려 늦게 도착한 액션을 폐기한다(기존 orchestrator 패턴 재사용).

### 6.7 CLI 브리지 승격안 (G6·G7 수정)

1. **Codex app-server 이식** (Opensky `app/codex.js`·Paseo `app-server-transport.ts` 패턴): 바이너리 탐색 순서와 `.js` shim 해석은 이미 `cli-runner.ts`에 있으니 재사용한다. `initialize` → `account/read`로 ChatGPT 로그인 확인 → `model/list`로 image+audio 모델 필터 → `thread/start {ephemeral:true, sandbox:"read-only", approvalPolicy:"never", dynamicTools:[액션 스키마]}` → 턴마다 프레임+텍스트 전송, `item/tool/call` 콜백에서 검증·승인 후 실행하고 결과 프레임 반환. 타임아웃 30초, NDJSON 64MiB 상한, malformed 줄 skip·과대 줄 종료(Paseo 규칙).
2. **Claude**: 현행 stream-json + `--setting-sources ''` + `--tools ''` 조합은 유지하되 env 키 상속 제거가 필수다. 여력이 되면 Agent SDK(`spawnClaudeCodeProcess` 가로채기) 경유로 승격해 권한 콜백을 SafetyPolicy에 직접 연결한다.
3. **Antigravity**: `agy acp` 승격 시 ACP `session/request_permission`을 기존 승인 카드에 연결한다. 버전 게이트(1.5.1 미만 거부)와 usage 조회 시 수동 실행 전용 규칙을 Paseo 플러그인에서 그대로 가져온다.
4. 공통: spawn/env 살균(G6), 프레임 상한, SIGTERM→SIGKILL 트리킬(기존), 1 CLI = 1 프로세스 격리, 작업 디렉터리 설정 untrusted 취급(Freefall `CWD_CONFIG_UNTRUSTED` 패턴)은 Freedive 설정이 앱 디렉터리 고정이라 해당 없음으로 기록한다.

### 6.8 안전·계측과의 연결

- decision `risk`는 기존 `SafetyPolicy`의 규칙 판정 **뒤**에 끼운다. 규칙이 deny/confirm이면 decider가 뒤집지 못한다. 승인 카드는 기존대로 대상·효과·되돌림 여부를 표시하고, 파괴적 행동은 "항상 허용"을 막는다.
- `step_done` 검증 결과를 6시계 JSONL에 `decision` 이벤트로 남긴다(질문·확신도·백엔드·지연만, 내용 없음).
- egress ledger에 realtime 세션의 오디오 시간·프레임 수를 제공자별로 누적한다(기존 `egress.ts` 확장).
- 예산: realtime 경로에는 분당 비용 추산을 표시한다(OpenAI mini $0.02~0.05/분, Gemini Live $0.01~0.03/분). 기존 세션 예산(30분 기본, 80% 경고)과 결합한다.

### 6.9 지연 예산 (목표치)

| 구간 | 목표 | 근거 |
|---|---|---|
| 로컬 명령 (scroll 등) | 발화 종료 후 400ms 이내 | Opensky Whisper median 309~369ms (260ms 무음 대기 포함) |
| 부분 전사 조기 실행 | 말 끝나기 전 시작 (intent_complete 0.7) | Freefall `partial_every_s=1.0` |
| cascade planner 첫 액션 | 발화 종료 후 1.5초 이내 | Opensky Gemini Live median 1.26초, Codex 3.47초 |
| realtime 첫 액션 | 발화 종료 후 1.2초 이내 | Opensky Gemini 0.91~1.58초 |
| barge-in 중단 | 200ms 이내 재생 중단 | generation 폐기 패턴 |
| 오버레이 갱신 | median 10ms 이내 | Opensky 7.7ms |

### 6.10 구현 우선순위 (v0.2)

| 순위 | 항목 | 근거 셀 | 난이도 |
|---|---|---|---|
| P0-1 | realtime 기본 모델·전사 모델 교체 (`gpt-realtime-2.1*`, `gpt-realtime-whisper`) | G2 (2027년 종료) | 낮음 |
| P0-2 | CLI spawn env 키 살균 | G6 (구독이 API로 빠지는 사고 방지) | 낮음 |
| P0-3 | 로컬 STT 언어 설정 + 기본 모델 상향 (`en` 하드코딩 제거) | G4 (한국어 사용자) | 낮음 |
| P0-4 | Codex app-server 이식 | G7 (세 경쟁자 공통 패턴) | 중간 |
| P0-5 | decision 층 신설 (local + structured, `step_done`/`risk` 우선) | G8 | 중간 |
| P0-6 | 부분 전사 조기 실행 | G8 | 중간 |
| P1-1 | realtime 세션 승격 (OpenAI 상주 세션) | G1 | 중간 |
| P1-2 | Gemini Live 제공자 신설 | G3 | 중간~높음 |
| P1-3 | 스트리밍 클라우드 TTS (문장 분할 재생 + barge-in 폐기) | G5 | 중간 |
| P1-4 | Antigravity ACP 승격 검토 | §6.7 | 중간 |

---

## 7. 남은 불확실성과 한계

- 세 저장소 모두 2026-12-14~15에 생성된 초신규라 장기 안정성 데이터가 없다. Opensky는 이슈 종결 0건, Freefall은 릴리스 0건·미서명, Paseo만 성숙(28k stars, 매일 패치)하다.
- 벤치마크 수치(특히 Opensky)는 개발자 자체 측정이며 합성 음성·시뮬레이션 환경 위주다. §6.9 목표치는 이 수치들을 상한 참고로 삼아 보수적으로 잡았다.
- 모델명(`gpt-realtime-2.1`, `gemini-4-live` 등)과 종료 일정은 2026-11~12월 웹 재확인 기준이며, 구현 시점에 공식 가격 페이지를 다시 확인할 것.
- Freefall의 CLOSED PR(#48/#49 ISO 키보드, #51 TOML 검증, #53 VAD 샘플 수) 코드는 HEAD에 반영돼 있으나 머지 경로가 불명확하고, Swift push-to-talk 이후 brain의 STT 경로 세부, 앱 카운트다운(3초)과 brain 전송값(60초)의 연결은 코드 범위에서 확정하지 못했다.
- Paseo의 Claude 연동은 Agent SDK 내부 동작이라 stream-json 플래그를 코드에서 직접 확인하지 못했다. Antigravity ACP의 정확한 와이어는 플러그인 어댑터 기준이다.
- Freedive의 Windows/Linux 실기기 검증은 여전히 CI+수동 체크리스트 범위이며, 이 문서의 권고는 macOS 실측 + 코드 리뷰 근거다.

## 8. 출처

- Opensky: https://github.com/saadkamal/opensky (HEAD `647fc0c`) — `app/main.js`, `app/codex.js`, `app/gemini.js`, `app/realtime.js`, `app/commands.js`, `app/speech.js`, `app/input-guard.js`, `docs/latency.md`, `docs/costs.md`, `SECURITY.md`; 이슈 #2 #4 #8 #10, PR #1 #3 #5 #6 #7 #9 #11 #12
- Freefall: https://github.com/walidboulanouar/freefall (HEAD `82671bd`) — `src/freefall/decide/*`, `src/freefall/commands.py`, `src/freefall/audio/*`, `src/freefall/live/*`, `src/freefall/safety/gate.py`, `src/freefall/clock.py`, `protocol/freefall-protocol.v1.json`; 이슈 #80 #82 #85 #95 #96 #113 #161 #166, PR #53 #87 #112
- Paseo: https://github.com/getpaseo/paseo (HEAD `3845729`, v0.21.4) — `packages/protocol/src/provider-manifest.ts`, `packages/server/src/server/agent/provider-registry.ts`, `providers/claude/*`, `providers/codex/app-server-transport.ts`, `providers/acp-agent.ts`, `plugins/antigravity-provider/server/provider.ts`, `public-docs/security.md`, `public-docs/supported-providers/*`; 이슈 #12595, PR #13415 #13427
- OpenAI: 공식 가격 페이지 및 Realtime 비용 가이드(2026-11-08 재확인 정리), 모델 종료 일정(2026-07-20 발표: 2027-01-20/02-26)
- Google: Live API capabilities 문서 https://ai.google.dev/gemini-api/docs/live-api/capabilities (2026-12-15 조회)
- 기존 조사: `docs/research/competitors.md`, `docs/research/community-feedback.md`, `docs/research/stack-decision.md`
- Freedive 현재 코드: `src/main/audio/*`, `src/main/providers/*`, `src/main/core/*`, `src/main/app/controller.ts`
