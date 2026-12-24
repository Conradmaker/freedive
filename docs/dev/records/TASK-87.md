# TASK-87: 언어에 맞는 작은 음성 모델과, 이미 쓰는 서비스로 받아쓰기

**상태:** 완료 · **날짜:** 2026-12-25 · **앞선 기록:** [TASK-85](TASK-85.md)

## 의도와 요구

- "STT모델을 좀 더 다양화": Whisper보다 언어에 특화되거나 크기에 비해 나은 모델, 그리고 키나 구독이 연결되어 있으면 그 서비스의 받아쓰기.
- "너무 큰건 내 맥북 용량이 없어서 안돼. whisper보다 작고 16gb램 맥북에서 돌려도 무리가 없어야 함."

## 이 컴퓨터의 모델

- `sttModel` 기본값이 `auto`: 한국어·영어·중국어는 SenseVoice Small(240 MB), 일본어는 ReazonSpeech(169 MB), 힌디어는 IndicWav2Vec(197 MB), 나머지는 Whisper Base(280 MB). 목록과 해시는 `src/shared/stt-models.ts`.
- 실행은 `small-speech.ts`와 `fbank.ts`. `onnxruntime-node`는 transformers.js가 이미 가져오던 것이라 앱이 커지지 않는다. 직접 의존성으로만 적었다.
- macOS 26에서는 여전히 Apple이 먼저다. 이 모델들은 이전 macOS, Windows, Linux, *아래 모델만*에서 쓰인다.
- 예전 기본값 `Xenova/whisper-base`로 저장된 설정은 `auto`가 된다. 이미 받은 Whisper Base는 새 모델이 올 때까지 쓰고, 새 모델은 다운로드를 허용한 사람만 뒤에서 받는다(`moveUp`).
- 말하는 언어가 *자동*이면 SenseVoice가 언어를 스스로 알아낸다. 컴퓨터의 언어도 영어도 아니라고 하면 컴퓨터의 언어로 다시 읽는다. 짧은 한국어 명령을 다른 언어로 듣는 일이 있었다.

## 서비스

- OpenAI, Groq, OpenRouter, Mistral, xAI, Z.ai, Step Plan, 내 서버(`src/shared/stt-services.ts`). 키는 모델 화면에 저장한 것을 그대로 쓴다.
- 맥이 먼저 읽고, 확신이 낮은 끝난 문장만 보낸다. 1.5초 안에 답이 없으면 맥의 글자를 쓴다. 전부 보내는 것은 스위치로 고른다. 전부 보내면 문장마다 0.6초쯤 늦어져서 기본값으로 하지 않았다.
- ChatGPT, Claude, Ollama 구독에는 다른 앱이 쓸 수 있는 받아쓰기가 없다.
- 고친 잘못: 저장한 Groq 키를 쓰지 않던 것, 서비스를 고르면 실시간 글자가 꺼지고 모든 말을 보내던 것, 2027-02-26에 끝나는 OpenAI 모델 이름.

## 힌디어

- Apple은 힌디어를 로마자로 쓴다("band karo"). 멈춤 말과 승인·거절 말에 로마자를 더했다. 한 낱말짜리 말은 합성 목소리에서 자주 잘못 들려서 다 풀리지는 않았다.

## 측정과 버린 것

- 표는 [benchmarks.md](../../benchmarks.md#hearing-the-words). 사람이 읽은 문장(FLEURS) 언어마다 20개, 조용할 때와 다른 사람이 말할 때.
- 처음에는 macOS의 합성 목소리로 비교했는데 모델 순위가 사람 목소리와 달라서 판단에 쓰지 않았다.
- **한국어 Zipformer(85 MB):** 25.6%로 Whisper Base보다도 나빴다. **Moonshine(영어):** SenseVoice보다 나빴다. **SenseVoice q4(135 MB):** 더 느리고 조금 나빴다. **Nemotron 3.5(793 MB):** 너무 크다. **whisper-large-v3-turbo:** 메모리가 모자라 재지 못하고 멈췄다.
- **Apple이 자신 없는 문장을 SenseVoice로 다시 읽기:** 나아진 만큼 나빠져서 넣지 않았다.
- 쓴 구독: Step Plan 짧은 문장 50개. 다른 구독은 쓰지 않았다.

## 공개

- 0.6.0(2026-12-24T18:28Z)에 들어갔다. 설치 파일(macOS·Windows·Linux), 업데이트 파일, `SHA256SUMS`, 변경 내용까지 릴리스 페이지에서 확인했다.

## 남은 일

- Step 말고 다른 서비스는 키가 없어 실제 답을 받아 보지 못했다. 요청 형식은 각 회사 문서와 가짜 서버로만 확인했다.
- 실제 마이크와 방, Windows·Linux에서의 속도, 짧은 명령을 사람 목소리로 재는 일.
- 힌디어 모델은 옆에서 다른 사람이 말하면 약하다(22.9%).
- 푸시 뒤 CI의 Studio E2E가 실패: 음성 설정의 "Automatic · SenseVoice Small"이 영어·힌디어에서 잘렸다(글자 182px, 칸 158px). 표시 이름을 "SenseVoice"로 줄이고 칸을 200→220px로 넓혔다. 다섯 언어 × 일곱 크기와 studio 28개 통과. 화면 글을 바꾸면 `desktop-sizes`도 꼭 돌린다.
