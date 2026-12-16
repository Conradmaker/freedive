# TASK-38 · 실행 중 교정·음성 에코·Takeover와 캡처/원장 정직성

**상태:** 완료 · 2026-12-16 · 구현·문서 단일 커밋

## 의도와 사용자 요구·질문

- 실행 중 교정이 `turn-in-progress`로 거절되거나 승인 대기를 오염시키지 않고, 음성 에코로 TTS가 스스로 중단되지 않게 한다.
- Takeover 감지를 실제 입력 모니터에 연결하고, 유휴 캡처와 송신 원장이 실제 동작·송신량을 정직하게 반영하게 한다.
- TASK-37 핸드오프: 대상 디스플레이 배치와 `injectWorkAreaInset`, 교차 디스플레이 `diffFrames`, 제외 앱 문구, 로컬 STT 동의·doctor 상태 연결을 포함한다.

## 주요 결정과 이유

- **A-1 실행 중 교정 (`orchestrator.ts`, `prompt.ts`)**: `session.steer`는 활성 턴이면 대기 요청을 대체하고 현재 턴을 취소·재계획한다. 교정 컨텍스트에는 `interrupted request`/`superseded correction`을 넣고 `UNTRUSTED_STEERING` 펜스로 격리하며, 펜스 위조 문자열은 기존 `UNTRUSTED_*` 제거 규칙으로 벗긴다. 승인 대기 교정은 승인을 거부하고 `stop()`은 대기·활성 교정 큐를 비운다. 음성 전사·QuickPanel·`session.steer` 브리지가 같은 경로를 쓴다.
- **A-2 TTS 에코 방지 (`utterance.ts`, `audio-controller.ts`, `controller.ts`)**: 발화 텍스트와 1.5초 꼬리를 기록하고 단어·CJK/한글 중복 bigram 토큰 겹침 0.6 이상을 에코로 본다. `bargeInMode`는 `auto`(기본)·`always`·`off`로 정규화한다. `AudioController`는 STT 처리 중 다음 발화를 큐(최대 8)에 보관하고, 필터된 전사는 stop 문구·콜백보다 먼저 버린다. TTS를 아예 끄는 대신 겹침 구간만 무시해 실제 발화 교정은 유지한다.
- **A-3 Takeover 감지 (`monitor.ts`, `controller.ts`, `orchestrator.ts`)**: 프로덕션 `InputMonitor`를 생성하고 자체 창 포커스 입력은 보고·타임스탬프에서 무시한다. 실제 드라이버 변경 전 200ms 조용함을 요구하고, 합성 포인터·키 입력 주입 중에는 모니터 입력을 억제한 뒤 재앵커한다. `session.pause`/`resume`을 브리지 allowlist에 추가하고 일시정지는 큐·승인·발화·키를 정리하며 재개는 재생 없이 idle로 돌아간다. 핸드백은 기존 HUD `takeOver`/`handBack` 키를 재사용했다.
- **B-2 유휴 캡처 중지**: 세션·승인 대기·청취 중이 아닐 때 30초 뒤 캡처/JPEG 루프를 멈추고, 세션·패널·승인·음성·핫키·설정 활동 시 재시작하거나 무효화한다. 승인 대기 중에는 절대 멈추지 않는다. 항상 캡처하는 방식은 유휴 비용을 줄이지 못해 버렸다.
- **B-4 송신 원장 정직화**: resident 오디오는 `sendAudio`가 실제 성공한 초만 `openai-realtime` 원장에 기록한다. 로컬 STT와 BYOK 텍스트 경로는 오디오를 외부로 보내지 않으므로 오디오 송신량을 0으로 둔다. 전사·처리 성공만으로 오디오를 셌던 이전 집계는 과대 계상이라 버렸다.
- **TASK-37 핸드오프**: 오버레이·패널 bounds와 표시 위치는 `capture.currentTargetDisplay()`, 없으면 `selectTargetDisplay`(커서 아래 > primary)를 쓴다. `injectWorkAreaInset`은 `screen.getDisplayMatching(win.getBounds())` 기준이며, 표시 변경 시 오버레이를 재배치하고 캐시 HUD 사각형을 비운다. `diffFrames`는 display id가 다르면 `null`을 반환한다. 제외 앱 문구 두 줄은 “do not read, summarize, or act on their content; screen capture is not redacted”로 바꿨다. 저장된 `sttConsent`가 true면 동의를 주고 아니면 네이티브 확인 훅을 쓰며, 설정 변경은 `stt.updateOptions`로 반영하고 doctor에는 `sttStatus`·`sttConsent`를 넘긴다.
- **M-2 후속**: 메인 프로세스 STT 동의·CLI 선택 네이티브 대화상자 문자열을 `src/shared/i18n/dialogs.ts`의 5개 로케일로 분리하고 저장 로케일 > OS > en으로 해석한다. 버튼 순서와 취소 기본값·취소 시 다운로드 차단 의미는 유지했다.
- **버린 선택**: TTS 재생 중 음성 교정 전체를 막는 방식은 실제 사용자 발화까지 차단한다. 로컬 STT 오디오를 원장에 오디오 송신으로 세는 방식은 사실과 다르다. 오버레이를 primary에만 두는 방식은 다중 모니터에서 대상 화면과 어긋난다.

## 검증과 결과

- `pnpm typecheck` 통과, `pnpm lint` 0 warnings / 0 errors.
- `pnpm test`: 63개 파일, 636 passed / 2 skipped.
- `pnpm e2e:studio`: 14 passed.
- Electron E2E: 초기 실행에서 커서가 보조 디스플레이에 있어 TASK-18의 primary 가정과 어긋나 3건이 실패했고(후속 TASK-19/27은 상태 오염), 커서가 primary일 때 전체 재실행 4 passed. `pnpm e2e:electron` 빌드 성공.
- 신규·확장 테스트는 스티어 큐·펜스 탈출·승인 거부, 에코 겹침 경계·큐·모드, takeover 자체 입력 억제·조용함 게이트·pause/resume, 30초 유휴 캡처·승인 예외, 실제 송신만 원장 계상, 디스플레이 교차 diff·설정 정규화·STT 동의 연결을 덮는다.

## 남은 일·후속

- TASK-33: `bargeInMode`·`sttConsent` 설정 UI/i18n과 doctor 신규 detailKey 번역, STT 동의 네이티브 대화 흐름의 시각 검증. 스키마·저장·브리지 계약은 이번에 준비했다.
- TASK-34/렌더러: HUD `takeOver`/`handBack` 및 `session.pause`/`resume` UI 연결은 기존 키·브리지 명령을 재사용하면 된다. 렌더러는 이미 `session.steer`를 보낸다.
- 실제 다중 모니터 표시 이동, 실제 STT 모델 다운로드, 라이브/BYOK 유료 호출은 실행하지 않았다.
- Electron E2E TASK-18은 primary 디스플레이를 가정하므로 보조 디스플레이 커서 환경에서는 대상 디스플레이 기준으로 읽어야 한다.

## 관련 문서

- 공유 공간 `tasks/TASK-38/plan.md`, `tasks/TASK-38/report.md`
- 공유 공간 `tasks/TASK-32/skydive-alternatives-analysis.md` A-1/A-2/A-3/B-2/B-4
- 코드: `src/main/core/orchestrator.ts`, `src/main/app/controller.ts`, `src/main/app/electron-app.ts`, `src/main/audio/utterance.ts`, `src/main/platform/monitor.ts`
