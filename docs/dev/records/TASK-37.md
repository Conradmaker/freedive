# TASK-37 · 다중 모니터 캡처 정합성과 STT 다운로드 동의·무결성

**상태:** 완료 · 2026-12-16 · 커밋 `97be341` `c8f605b`

## 의도와 사용자 요구·질문

- v0.3.0 P0 차단 항목 B-1(캡처 소스와 primary display 메타데이터 불일치)과 B-3(동의 없는 STT 모델 다운로드, 손상 캐시 복구, doctor의 "with consent" 문구)를 해결한다.
- 소유 범위는 `src/main/capture/**`, `src/main/audio/stt.ts`, `src/main/app/doctor.ts`, 신규 `src/main/platform/displays.ts`와 해당 테스트뿐이다. 오버레이·패널·오케스트레이터·프롬프트·컨트롤러·렌더러는 다른 태스크 소유이므로 수정하지 않고 정확한 핸드오프 계약을 공유 보고서에 남긴다.

## 주요 결정과 이유

- **캡처 소스 매칭 (`97be341`)**: 대상 디스플레이를 명시 지정 > 커서 아래 > primary 순으로 고르고, `display_id` 완전 일치를 우선한다. 모든 소스에 `display_id`가 없고 개수가 일치할 때만 위치 매핑을 쓰며, 다른 알려진 디스플레이 소스로 폴백하면 실제 메타데이터와 `fallback` 표시를 함께 남긴다. 매칭 실패 시 primary로 재라벨링하지 않고 `null`과 mismatch 통계를 기록한다.
- **전환·썸네일**: `thumbnailSize`는 선택한 디스플레이의 `bounds × scaleFactor`를 3840×2160 이내로 비례 축소해 요청한다. 실제 캡처 디스플레이가 바뀌면 change gate를 리셋하고, 서로 다른 display id 프레임의 `diffFrames`는 `null`을 반환한다.
- **순수 디스플레이 헬퍼 (`displays.ts`)**: Electron에 의존하지 않는 `selectTargetDisplay`, `nearestDisplayToPoint`, `thumbnailSizeForDisplay`, `toDisplaySnapshot`, `resolveCaptureSource`를 제공한다. TASK-38이 오버레이·패널 bounds와 `injectWorkAreaInset`에 재사용하도록 남겼고, 창 이동 자체는 이 태스크에서 하지 않았다.
- **음수 origin 회귀**: 보조 모니터가 primary 왼쪽·위에 있을 때의 음수 좌표 변환·역변환을 `coordinates.test.ts`에 추가했다.
- **STT 동의 (`c8f605b`)**: `LocalStt`는 `consent` 플래그 또는 훅(`{model, cacheDir, reason}` 전달) 없이는 첫 다운로드와 파이프라인 생성을 하지 않고 `SttConsentRequiredError`(`stt-consent-required`)를 던진다. 캐시가 없고 동의도 없으면 transformers 모듈을 호출하지 않는다.
- **오프라인 캐시와 복구**: 필수 파일·JSON 파싱·비어 있지 않은 encoder/decoder ONNX·`.tmp.` 잔여물을 검사한다. `complete` 캐시는 동의 없이 `local_files_only` 오프라인 로드하고, 손상/미완성 캐시는 정리한 뒤 동의를 요구한다. 구조상 완전하지만 오프라인 로드가 실패한 캐시도 손상으로 정리하고 `reason: 'recover'` 동의를 요구한다. 다운로드 실패 시 부분 캐시를 지우고 1회 재시도한다.
- **체크섬 한계**: transformers.js FileCache에는 파일별 해시·크기 메타데이터가 없어 고정 SHA-256 검증은 자체 다운로더 없이는 불가능하다. 고정 체크섬을 버린 대신 파일 완전성·JSON 파싱·`.tmp.` 잔여물·실제 오프라인 로드 검증으로 기능적 무결성을 확인하고 한계를 문서화했다.
- **doctor 정직화**: 고정 `doctor.sttOk` 대신 실제 캐시·동의·로드·오류 상태에 맞는 상세 키와 문구를 반환한다. 미다운로드 상태는 "explicit consent"를 명시하고, 캐시가 있으면 다운로드가 필요 없다고 표시한다.
- **버린 선택**: 매칭 실패 시 primary 프레임을 반환하는 방식은 메타데이터 거짓말과 잘못된 좌표 실행을 낳아 버렸다. 소스 순서(`sources[0]`)를 그대로 쓰는 방식도 보조 모니터에서 동일한 문제를 재현해 버렸다.
- **동의 UI 연결**: `controller.ts`를 수정할 수 없어 `LocalStt` 생성 시 `consent` 훅/플래그 주입 또는 `setConsent`/`updateOptions` 계약만 제공하고, 네이티브 dialog·설정·i18n 연결은 TASK-33/38에 인계했다.

## 검증과 결과

- 신규·확장 테스트: `tests/platform/capture-controller.test.ts` 11개, `tests/core/coordinates.test.ts` 음수 origin 1개 추가, `tests/audio/stt-tts.test.ts` 동의·캐시 복구 12개 추가, `tests/audio/stt-loader.test.ts` 4개, `tests/setup-v2/doctor-stt.test.ts` 6개.
- `pnpm test`: 63개 파일, 605 passed / 2 skipped.
- `pnpm typecheck` 통과, `pnpm lint` 0 warnings / 0 errors.
- E2E는 실행하지 않았다. 렌더러가 TASK-34에서 재작성 중이고 이번 변경은 메인 프로세스·테스트에 한정된다.
- 실제 다중 모니터와 실제 모델 다운로드는 로컬 검증하지 못했고, 주입한 백엔드·로더·가짜 transformers 모듈로 단위 검증했다.

## 남은 일·후속

- TASK-38: `electron-app.ts` 오버레이/패널을 대상 디스플레이 bounds로 이동하고 `injectWorkAreaInset`를 `getDisplayMatching` 기준으로 변경, `orchestrator.ts`의 display 불일치 처리 확인, `prompt.ts`의 `Excluded from observation` 문구 정직화. 함수 시그니처와 호출 위치는 공유 보고서에 정리했다.
- TASK-33: STT 동의 UI/설정·네이티브 dialog를 `LocalStt` `consent`/`setConsent`와 `SttConsentRequiredError` 코드에 연결, doctor 신규 `detailKey` 번역 추가, `DoctorContext.sttStatus`에 `() => stt.cacheStatus()` 전달.
- 한계: 매칭 소스가 전혀 없으면 해당 디스플레이 프레임을 만들지 않는다. Wayland/OS 캡처 제한은 그대로이며 `excludedSourceNames`는 desktopCapturer 소스 이름만 거른다. transformers.js 캐시 잠금·체크섬 검증은 없다.

## 관련 문서

- 공유 공간 `tasks/TASK-37/plan.md`, `tasks/TASK-37/report.md`
- 공유 공간 `tasks/TASK-32/skydive-alternatives-analysis.md`
- 코드: `src/main/platform/displays.ts`, `src/main/capture/capture-controller.ts`, `src/main/audio/stt.ts`, `src/main/app/doctor.ts`
