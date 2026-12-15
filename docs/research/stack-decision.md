# Freedive 기술 스택 결정 기록 (ADR) 및 저장소 규칙

날짜: 2026-12-15 · 상태: 확정 (사용자 선택: Electron + TypeScript 크로스 플랫폼)

## 1. 요구사항

1. **크로스 플랫폼**: macOS·Windows·Linux에서 동작. 이 개발 환경(macOS arm64)에서는 macOS를 실측 검증하고, Windows/Linux는 어댑터 구현 + GitHub Actions 매트릭스 빌드·테스트 + 수동 체크리스트로 검증 범위를 정직하게 구분.
2. **성능**: 연속 화면 캡처, 오디오 입력/재생, 입력 주입, 글로벌 단축키, 오버레이가 저지연이어야 한다(Skydive의 핵심 가치).
3. **구독 CLI 브리지**: `codex`, `claude`, `agy` 공식 CLI를 수정 없이 서브프로세스로 실행하고 JSON/NDJSON 스트림을 처리.
4. **디자인 완성도**: affectUI(React 19 + CSS tokens) 수준의 UI, 라이트/다크, 모션, 접근성.
5. **유지보수성**: 사용자의 기존 스택(React 19, TypeScript, Tailwind v4, Vite/Next, Zustand, Motion, Tabler Icons, Base UI/shadcn 패턴)을 최대한 재사용.
6. **검증 가능성**: 키 없이 오프라인 테스트/데모, UI 스크린샷, Electron E2E, 지연 벤치마크, 앱 번들 빌드, CI 매트릭스.
7. **패키징**: 사용자가 `Freedive.app`을 바로 열 수 있어야 하며, GitHub 공개 저장소·커밋으로 포트폴리오에 첨부 가능해야 한다.

## 2. 후보 비교

| 옵션 | 장점 | 단점 | 판단 |
| --- | --- | --- | --- |
| A. **Swift 네이티브 코어 + React/Vite/Tailwind UI (WKWebView)** | 최고 성능·최소 지연. 단일 `.app`, 작은 번들. | macOS 전용. Swift+TS 두 언어. 크로스 플랫폼 불가(ScreenCaptureKit·CGEvent·Speech·AppKit 의존). | 보류 (초기 제안, 사용자가 크로스 플랫폼 요구로 변경) |
| B. **Electron + TypeScript + React/Vite/Tailwind/affectUI** | 단일 TS 코드베이스로 macOS·Windows·Linux 지원. 사용자 스택 100% 재사용. Node `child_process`로 CLI 브리지 자연스러움. Opensky가 `desktopCapturer`+Koffi로 유사 구조를 검증(오버레이 갱신 중앙값 7.7ms). 투명 BrowserWindow로 affectUI 오버레이 구현. Electron `safeStorage`로 OS 키체인 추상화. | 번들 ~150–250MB, 메모리·전력 오버헤드. Electron 캡처/입력 홉. Windows/Linux 실실행 검증은 이 Mac에서 불가. | **채택** |
| C. Tauri v2 (Rust 코어 + React) | 작은 번들, Rust 성능, 크로스 플랫폼. | Rust 툴체인 미설치·새 언어 도입, OS별 캡처/입력 바인딩(xcap/enigo 등)과 디버깅 부담, Windows/Linux 실실행 검증 불가. | 보류 |
| D. 순수 SwiftUI | 최고 네이티브 성능, 단일 언어. | macOS 전용, affectUI 디자인/컴포넌트를 SwiftUI로 전면 재구현. | 제외 |
| E. Next.js/Fastify 웹+로컬 서버 | 사용자 백엔드 스택 재사용. | 데스크톱 제어를 위해 네이티브 헬퍼 필요, 오버레이/단축키/권한 경험 부자연, 크로스 플랫폼에도 별도 헬퍼. | 제외 |

### 왜 Electron + TypeScript인가

- 사용자가 크로스 플랫폼을 요구했다. Swift 네이티브 코어는 Apple 전용 프레임워크 의존으로 크로스 플랫폼이 불가하고, Tauri는 Rust라는 새 언어·툴체인과 OS별 네이티브 크레이트 리스크가 추가된다. Electron은 사용자의 기존 스택(TypeScript/React/Tailwind)을 그대로 쓰면서 세 OS를 단일 코드베이스로 커버한다.
- 성능 병목은 대부분 모델 추론(수백 ms~1초 이상)이며, Opensky는 같은 Electron 구조에서 오버레이 갱신 중앙값 7.7ms, 로컬 "scroll down" 명령 309–369ms(발화 종료→행동)를 달성했다. Freedive도 입력은 Koffi FFI로 OS API를 직접 호출하고(셸 스폰 제거), 캡처는 변경 감지 게이트·다운스케일·JPEG로 경량화하며, 로컬 명령 빠른 경로로 모델 호출을 우회하는 설계로 지연을 관리한다.
- CLI 구독 브리지는 Node 서브프로세스 관리가 가장 단순하고 안전하다(인자 배열, stdin/stdout 스트림, 타임아웃/취소, 환경변수 제어).
- 디자인은 affectUI가 React이므로 Electron renderer에서 그대로 사용 가능하고, 투명·클릭통과 BrowserWindow로 HUD/주석 오버레이를 CSS/SVG로 정교하게 그릴 수 있다.
- Electron `safeStorage`가 macOS Keychain/Windows DPAPI/Linux libsecret을 추상화하고, `desktopCapturer`가 OS 캡처를 추상화하며, 로컬 STT는 Transformers.js(Whisper ONNX)로 플랫폼별 바이너리 없이 동작한다.

## 3. 아키텍처

```
┌──────────────────────────────────────────────────────────────────────┐
│ Freedive (Electron)                                                  │
│  main (Node/TypeScript)                                              │
│   app/         windows(main·overlay·tray), hotkeys, IPC, contentProt │
│   core/        SessionOrchestrator, SafetyPolicy, Actions, Coords,   │
│                EventLog(6-clock JSONL), Settings, DemoProvider       │
│   capture/     desktopCapturer polling, change-hash gate, JPEG       │
│   platform/    macos/(Koffi CGEvent·AX·TCC), windows/(SendInput),    │
│                linux/(xdotool/ydotool), dry-run/mock, input monitor  │
│   audio/       STT worker(Transformers.js Whisper ONNX), TTS adapter │
│   providers/   turn(BYOK 4), realtime(OpenAI Realtime WS), cli(3)    │
│  preload/      contextBridge — typed `window.freedive` API           │
│  renderer/     React 19 + Vite + Tailwind v4 + affectUI              │
│                main session UI + overlay HUD + studio mock           │
│  cli/          doctor · self-test · bench (headless Electron mode)   │
└──────────────────────────────────────────────────────────────────────┘
```

### 디렉터리 초안

```
freedive/
  package.json  electron.vite.config.ts  electron-builder.yml  tsconfig*.json
  README.md  LICENSE  SECURITY.md  CONTRIBUTING.md
  docs/            research, design-system, architecture, providers, validation
  src/
    shared/        계약(EngineEvent, Action, Bridge, Provider) · 토큰 상수
    main/          index.ts, app/, core/, capture/, platform/, audio/, providers/, settings/, cli/
    preload/       index.ts
    renderer/      app/, components/, lib/bridge, styles, fixtures
    cli/           doctor/self-test/bench 진입점
  tests/           vitest (core, platform, providers, cli, settings)
  e2e/             playwright (studio screenshots, electron smoke)
  fixtures/        합성 화면, WAV, 제공자 응답, 액션 스크립트
  scripts/         build/package/bench/icon
  .github/workflows/ci.yml
```

## 4. 핵심 설계 결정

1. **정규화 좌표계**: 모든 모델/액션 좌표는 `[0,1000]×[0,1000]`(좌상단 원점). 활성 디스플레이 DIP bounds/scaleFactor로 매핑하고 각 입력 드라이버가 OS 좌표로 변환(Retina/멀티 디스플레이).
2. **이벤트 기반 엔진**: 엔진은 UI와 무관한 순수 TS로 `EngineEvent`를 발행(상태, 전사, thinking, action, toolCall, annotation, approvalRequest, latency, error). UI는 이벤트만 렌더하며 mock 브리지로 브라우저 스튜디오에서 동작.
3. **안전 기본값**: 첫 실행 Dry-run, Drive는 온보딩/권한 후 명시적 활성화. 포인터/키 상태 폴링으로 사용자 입력 감지 시 즉시 중단, `Esc`×2/`⌃Space`/Stop 버튼, 눌린 키 해제, 위험 행동 승인/카운트다운/고정 always-ask. CLI 제공자는 도구 비활성·읽기 전용/계획 모드로 실행해 부작용 방지.
4. **ToS 안전 CLI 브리지**: 공식 CLI를 수정 없이 서브프로세스로 실행, 기존 로그인 그대로 사용, 자격증명 파일 읽지 않음, API 폴백 없음. 설치된 CLI 도움말에서 확인한 안전 플래그 사용:
   - Codex: `codex exec --json --output-schema <file> --skip-git-repo-check --sandbox read-only --ephemeral --ignore-user-config -i <temp.jpg> <prompt>`
   - Claude: `claude -p --bare --output-format json --json-schema <schema> --tools ""` + stream-json 입력 이미지(구현 시 확인)
   - Antigravity: `agy -p --output-format json --json-schema <schema> --mode plan --disable-slash-commands` (+ `--sandbox`), 이미지 입력은 stream-json/ACP 중 확인되는 방식
5. **키 보관**: BYOK API 키는 Electron `safeStorage` 암호화 저장(또는 환경변수), 평문 파일/로그/리포 금지. CLI 자격증명은 CLI가 관리.
6. **프레임 처리**: `desktopCapturer` 폴링 → 변경 해시 게이트 → 1280px 장변 다운스케일 → JPEG → 메모리 전용. HUD/오버레이는 `setContentProtection`으로 캡처에서 제외. 디스크 저장 없음(Codex CLI 이미지 입력용 0600 임시 파일은 호출 직후 삭제).
7. **로컬 STT/TTS**: 로컬 STT는 Transformers.js Whisper ONNX(모델 첫 사용 동의 후 다운로드·캐시). TTS는 플랫폼 어댑터(macOS `say`, Windows SAPI, Linux `spd-say`/`espeak`, 폴백 Web Speech)로 끼어들기 시 중단. Realtime 제공자는 오디오를 모델로 직접 스트리밍.
8. **계측**: `observeMs`, `encodeMs`, `transportMs`, `inferenceMs`, `dispatchMs`, `appResponseMs`, `feedbackMs`를 이벤트별 JSONL로 기록(이미지/오디오/키 없음). `bench`/`self-test`로 재현 가능한 수치 산출.
9. **빌드/CI**: `electron-vite`(main/preload/renderer), TypeScript strict, Tailwind v4 + affectUI, Vitest, Playwright, electron-builder. GitHub Actions 매트릭스(macos-14, windows-latest, ubuntu-latest)에서 install·typecheck·lint·test·build.

## 5. 위험과 완화

| 위험 | 영향 | 완화 |
| --- | --- | --- |
| Windows/Linux 실실행 검증 불가 | 크로스 플랫폼 주장 과장 위험 | 플랫폼 추상화 경계 고정, CI에서 빌드·단위 테스트, 수동 체크리스트와 한계 명시 |
| macOS 권한(화면 기록/손쉬운 사용/마이크) | 자동 E2E 제약 | Dry-run/Demo/fixture/self-test + `doctor`, 사용자 동의 하 실제 self-test |
| CLI별 이미지 입력/스키마 방식 차이 | 구독 브리지 실패 | 승인된 1회 스모크로 실제 확인, capability 협상/명확한 오류, 픽스처 테스트 |
| Electron 번들/메모리 | 성능 이미지 | 캡처 경량화, 입력 FFI 직접 호출, 오버레이 최소 윈도우, 실측 벤치마크 공개 |
| Electron 보안(렌더러 권한) | 임의 명령 실행 위험 | contextIsolation, nodeIntegration off, sandbox, preload 최소 API, IPC 입력 검증 |
| 로컬 STT 모델 다운로드/용량 | 첫 사용 마찰 | 동의 후 다운로드·캐시, 텍스트 입력/Realtime 대안, 테스트 주입 |
| 범위 과대 | 미완성 | P0/P1 분리: P0는 크로스 플랫폼 코어+제공자+UI+문서+CI, Gemini Live/Background AX는 P1 |

## 6. 기존 사용자 스택·커밋 스타일 분석

- 주요 저장소: `outerlane`(Next.js 16.4, React 19.3, Tailwind v4, Base UI, shadcn, TanStack Query, Zustand, Fastify 5+Prisma), `news-app`(Next.js 15.5, React 19.1, Tailwind v4, shadcn/Radix, Motion 12, Zustand, Fastify 5+TypeBox), `corsaverse`(Next.js 16.1, React 19.2, Base UI, Tailwind v4, Motion 12, Kibo UI).
- 디자인 토큰 성향: 무채색 헤어라인 카드/사이드바(`--background: #fff`, `--sidebar: #fafbfc`, `--border: #ececec`, `--foreground: #181818`), 포인트 블루(#064cff), 16px 카드 라운드/12px 내부 라운드, layered shadow — affectUI의 clean/classic과 결이 같다.
- 패키지: TypeScript strict, ESLint, Prettier + prettier-plugin-tailwindcss, pnpm/npm 혼용.
- **커밋 스타일**: Conventional Commits. 예: `feat: update dependencies and add new SVG logo`, `feat(readme): 작업 강도 모드·Coordinator Council 문서화 및 사이트 타이포그래피 보정`, `refactor(agent-system): ...`, `docs: ...`. 요약은 한국어 또는 영어, 본문은 `- ` 불릿으로 변경점을 구체적으로 나열. 이모지 없음.
- Freedive 커밋 규칙: `<type>(<scope>): <한국어 또는 영어 요약>` + 불릿 본문(변경점/이유/검증). type: feat, fix, docs, refactor, test, chore, design, perf, ci. scope: research, core, capture, audio, input, providers, cli, ui, design, safety, app, docs, release, ci. 체크포인트마다 논리 단위 커밋. Co-authored-by 트레일러 포함.

## 7. 저장소/릴리스 규칙

- 위치: `/Users/wongeun/Documents/project/freedive`, 초기화 후 GitHub `Conradmaker/freedive` 공개 저장소 푸시(사용자 확인 완료).
- 라이선스: MIT.
- 브랜치: `main`. 체크포인트 태그: `v0.1.0` (릴리스).
- CI: GitHub Actions 매트릭스(macos-14, windows-latest, ubuntu-latest) — install, typecheck, lint, Vitest, build. 패키징 빌드는 macOS/CI에서 가능한 범위까지.
- 언어: UI 카피는 영어(글로벌 OSS/포트폴리오), README는 영어 본문 + 한국어 요약. 연구/설계 문서는 한국어.
