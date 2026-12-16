# TASK-35 · Realtime 음성·resident 세션·자기 UI 보호 구현

**상태:** 완료 · 2026-12-16 · 커밋 `db09bb9` `403bf54` `6492446` `e776a9b` `f34bda1` `1357bda`

## 의도와 사용자 요구·질문

- TASK-32 분석에서 확인된 Realtime 경로 결함(마이크 샘플레이트 불일치, 죽은 resident plan 경로·턴마다 소켓 2개)을 v0.3 출시 전에 고치고, 안전·문맥 항목(자기 UI 클릭 차단, 실시간 지침, 설치 앱 모호성, 포인터 비콘 계약)을 순서대로 구현한다.
- 렌더러 UI/CSS/locale은 TASK-34 소유이므로 건드리지 않는다. `src/shared/events.ts`에는 additive 타입만 추가한다.
- BYOK 과금 호출·라이브 테스트 금지. 오프라인 단위/통합 테스트로 검증하고, E2E는 렌더러 무변경이라 스크린샷을 덮지 않도록 실행하지 않는다.

## 주요 결정과 이유

- **마이크 PCM 24kHz 정규화 (`db09bb9`)**: `resident-session.ts`와 `openai-realtime.ts` `sendAudio`에서 PCM16 홀수 바이트를 정렬하고 입력 레이트가 24kHz가 아니면 기존 `resamplePcm`을 재사용해 모노 24kHz로 리샘플한 뒤 append한다. egress 초는 원본 샘플 수·레이트로 계산한다.
- **자기 UI 가드 (`403bf54`)**: `own-ui.ts`의 사각형 변환(overlay 창 bounds + CSS rect)과 8px 여유 판정을 오케스트레이터가 승인·반복·stale 가드보다 먼저 적용한다. click/move/scroll 지점과 drag 시작·끝 지점이 Freedive 캡슐·승인 슬롯·QuickPanel·메인 창에 닿으면 `skipped: own-ui`로 차단하고 피드백을 남긴다. 승인 모드나 세션 승인으로 우회할 수 없다. E2E에서는 결정적 dry-run을 위해 메인 창 rect를 제외한다.
- **resident 단일 소켓 (`6492446`)**: `RealtimeSession.sendToolResult`/`Provider.submitToolResult`/`ProviderResponse.callId`를 추가하고, `RealtimeResidentSession.requestActions`가 턴 대기자·타임아웃·취소를 소유한다. `RealtimeResidentProviderAdapter.plan`은 항상 resident를 쓰고, 연결 실패 시에만 `planOneShot`으로 정직하게 폴백한다. 라운드/호출 ID 가드는 `audio_committed`뿐 아니라 `requestActions` 시작과 `response_started`에서도 리셋한다. 오케스트레이터는 턴 종료 시 마스킹된 결과 요약과 새 프레임을 같은 소켓으로 보낸다.
- **실시간 지침 (`e776a9b`)**: `buildRealtimeInstructions`가 `prompt.ts`의 행동 안내·프로비넌스 가드 문구를 재사용하고 활성 앱·제외 앱·모드·승인 모드와 8개 행동 규칙을 붙인다. 외부 앱 제목·이름은 마커 제거·개행 축소·길이 제한(`sanitizePromptValue`)을 거친다. 지침 관련 설정이나 활성 프로바이더가 바뀌면 resident를 재연결한다.
- **설치 앱 인벤토리 (`f34bda1`)**: `apps.ts`가 macOS `.app`(2단계), Windows 시작 메뉴 `.lnk`, Linux `.desktop`(`Name`/`GenericName`/`Keywords`/`Exec`, NoDisplay/Hidden/non-Application 제외)을 스캔하고 5분 TTL·300개 상한으로 캐시한다. 점수(정확>접두>단어>부분) 동점은 모호, 미발견은 편집거리 유사 후보 5개를 반환한다. URL·도메인은 조회를 건너뛰고, 인벤토리 부재·예외는 기존 실행으로 fail-open한다. 오케스트레이터는 `open-app` 승인·실행 전에 해석해 모호/미발견이면 실행하지 않고 후보를 결과·피드백에 남긴다.
- **에이전트 포인터 계약 (`1357bda`)**: `EngineEvent`에 `pointer`(정규화 0..1000, kind move/click/drag/scroll, click?, ok?)를 append-only로 추가하고, 드라이브 모드에서 좌표 액션 실행 직전 정확히 1회 emit한다. 드라이런·차단·자기 UI·stale 스킵·승인 대기에서는 emit하지 않는다. 렌더러 비콘 표시는 후속 UI 작업 몫이다.
- **TASK-36 후속 연결 (`e776a9b`)**: `controller.dispose()`가 `drainCliPool()`을 호출하고, `cli-claude` 활성 시 설정 적용·세션 시작에 `prewarmClaudeCli`를 비차단 호출하며, 프로바이더 이탈 시 풀을 drain한다. 모두 실패해도 설정·세션을 깨지 않는다.

## 검증과 결과

- 신규/확장 테스트: `tests/platform/apps.test.ts`(10), `tests/core/realtime-prompt.test.ts`(5), `tests/app/realtime-resident.test.ts`(3), `tests/core/own-ui.test.ts`(2), `tests/realtime/resident-session.test.ts`(17), `tests/providers/realtime.test.ts`(12), `tests/core/orchestrator-guards.test.ts`(19), `tests/platform/vad.test.ts`(10).
- 샘플레이트: 48k→24k·16k→24k 리샘플과 홀수 바이트 정렬을 단위 테스트로 확인했고, resident 왕복은 턴 1회 소켓·같은 소켓 tool 결과(호출 ID·프레임 포함)·중복 호출/라운드 리셋·연결 실패 시 one-shot 폴백을 가짜 소켓으로 검증했다.
- 가드 순서: 자기 UI 스킵은 승인 요청 전에 일어나고, open-app 모호성은 실행·승인 전에 차단되며, 포인터는 드라이브 좌표 실행 직전 1회만 emit됨을 오케스트레이터 이벤트 순서로 확인했다.
- `pnpm test` 전체: **60파일 572 passed / 2 skipped**.
- `pnpm typecheck` 전체 통과, `pnpm lint` 0 warnings / 0 errors.
- studio/electron E2E는 실행하지 않았다. 변경은 메인·공유 타입·테스트에 한정되고 렌더러 UI 변경이 없으며, E2E가 `docs/screenshots/**`를 덮어써 TASK-34의 진행 중 UI 작업과 충돌할 수 있기 때문이다.

## 남은 일·한계

- Linux `.desktop` 실행은 `Exec` 인자 배열을 셸 없이 spawn하므로 `gtk-launch` 데스크톱 ID 해석·Flatpak/Snap 내부 메타데이터는 포함하지 않는다. Windows는 시작 메뉴 `.lnk`와 App Paths 미조회, macOS는 번들 디렉터리명만 사용한다(Info.plist·AppImage 미지원).
- Realtime 서버 VAD가 직접 응답을 만들지 않고(`create_response:false`), 음성 턴도 현재 오케스트레이터 텍스트 경로를 거친다. 라이브 서버 검증은 하지 않았다.
- 포인터 `ok` 후속 갱신과 렌더러 비콘·세션 정지 시 숨김은 후속 UI 계약이다.
- `controller.ts` 수정으로 다른 작업과 파일이 겹칠 수 있어 TASK-36 연결을 같은 커밋에 포함했다.

## 관련 문서

- 공유 공간 `tasks/TASK-35/plan.md`, `tasks/TASK-35/report.md`
- 공유 공간 `tasks/TASK-32/opendive-analysis.md` §5.1–5.5
- 코드: `src/main/audio/vad.ts`, `src/main/core/own-ui.ts`, `src/main/providers/realtime/resident-session.ts`, `src/main/core/prompt.ts`, `src/main/platform/apps.ts`, `src/shared/events.ts`
