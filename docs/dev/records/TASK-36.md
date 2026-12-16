# TASK-36 · 웜 Claude CLI 예비 프로세스와 MCP 격리 강화

**상태:** 완료 · 2026-12-16 · base `cc87103`

## 의도와 사용자 요구·질문

- TASK-32 통합 채택 계획의 D-1: Claude 구독 CLI 사용자의 턴 시작 지연을 줄이기 위해 Altitude의 웜 예비 프로세스 개념을 Freedive one-shot 브리지에 맞게 구현한다.
- 같은 태스크에서 Claude CLI 인자에 `--strict-mcp-config`를 추가해 사용자/프로젝트 MCP 설정 로드를 차단한다.
- TASK-35·TASK-34가 메인 오케스트레이터/렌더러를 수정 중이므로 `src/main/providers/cli/**`와 관련 테스트만 건드리고, 종료 시 풀 정리는 `drainCliPool()` export와 연결 지점 문서화로 넘긴다.
- 라이브 유료 호출 금지: fake node 스크립트로만 검증한다.

## 주요 결정과 이유

- **warm spare = 미리 spawn한 one-shot 프로세스**: Altitude `CLIModels.swift`의 `Pool`/`Spare`처럼 프로세스를 미리 띄워 stdin을 열어 둔 뒤, 요청 때 `stream-json` 사용자 메시지 1줄을 쓰고 stdin을 닫아 결과를 받는다. Freedive `ClaudeCliProvider.plan()`은 요청마다 1 plan 계약이라 영속 다중 턴 stdin 재사용은 하지 않았다. 세션 간 문맥 혼합·중단/오류 복구·`--no-session-persistence` 의미를 검증할 근거가 없고, 현재 계약에서는 one-shot이 안전하다.
- **키 = 실행 파일 + 인자 + cwd + 살균 env**: `buildCliProcessKey`가 `sanitizeCliEnv`와 `buildSpawnInvocation`을 재사용해 계산한다. BYOK 키는 살균 단계에서 빠지므로 키를 바꾸지 않는다. 모델·`--strict-mcp-config` 등 인자가 바뀌거나 cwd/env가 다르면 이전 예비 프로세스를 SIGTERM(2초 후 SIGKILL)하고 새로 spawn한다.
- **한 번에 예비 1개, 60초 유휴 drain**: 요청을 시작할 때(예비 프로세스를 쓰든 새로 spawn하든) 다음 요청용 예비를 즉시 시작해 요청 처리 시간 동안 기동을 숨긴다. 첫 요청은 콜드 스타트다. 60초 타이머는 unref해 유휴 프로세스가 앱 이벤트 루프를 붙잡지 않게 했다.
- **fallback은 안전한 경우만**: 예비 프로세스가 이미 종료/오류/입력 불가이면 버리고 새로 spawn한다. 프롬프트를 쓴 뒤의 실패·abort·timeout은 중복 과금 위험 때문에 재시도하지 않고 죽인다.
- **cli-runner 재사용**: spawn/환경 살균/Windows shim/신뢰 PATH/taskkill 트리 정리 로직을 `createCliProcess()`로 분리해 `runCli`와 풀이 같은 경로를 쓴다. EPIPE는 close 코드로 보고한다.
- **`--strict-mcp-config`**: `--mcp-config`를 넘기지 않으므로 MCP 서버는 0개가 된다. `--tools ''`·`--setting-sources ''`·`--disable-slash-commands`·`--no-session-persistence`는 이미 있어 유지했다. `--bare`는 구독 로그인을 깨고, `--restricted`는 minVersion 1.5.1과 호환성을 확인하지 못해 추가하지 않았다.
- **버린 선택**: Altitude처럼 영속 프로세스에서 여러 턴을 처리하는 방식, Codex/Antigravity까지 풀 확대, 예비 프로세스를 provider 생성 시 즉시 띄우는 방식(provider가 턴마다 새로 생성돼 이득이 없고 불필요한 프로세스가 생김).

## 검증

- 변경 파일 한정: `tests/providers/cli.test.ts`(31), `tests/providers-cli/cli-pool.test.ts`(7) 통과. `drainCliPool` afterAll 정리 포함.
- `pnpm exec tsc --noEmit -p tsconfig.node.json`: 통과.
- `pnpm lint`: 0 warnings, 0 errors.
- `pnpm test`: 57파일 545 passed / 2 skipped.
- 합성 fake CLI(기동 350ms)로 콜드 384~737ms vs 예열 후 요청 ~1ms 측정. 실제 Claude CLI의 `-p` 초기화 시간은 유료 호출 없이 측정하지 않았고, Altitude 분석의 ~1.3s는 참고값이다.
- `pnpm typecheck` 전체는 검증 시점에 TASK-34가 수정 중인 미커밋 `src/renderer/src/components/ApprovalCard.tsx:138`의 i18n 키 타입 오류로 web 프로젝트가 실패했다(내 변경과 무관). 내 파일은 node 타입체크를 통과했고, 해당 파일은 건드리지 않았다.
- UI/렌더러 변경이 없어 studio/electron E2E는 실행하지 않았다.

## 남은 일·후속

- **TASK-35 이후 연결 필요**: `drainCliPool()`을 `src/main/app/controller.ts`의 `dispose()` 끝에 추가한다(검증 시점 695–706행). `electron-app.ts`의 `before-quit` 핸들러(검증 시점 744–748행)가 `controllerRef?.dispose()`를 호출하므로 그것으로 앱 종료 시 정리된다. 필요하면 `before-quit`에도 `drainCliPool()`을 직접 추가한다(멱등).
- 원하면 `prewarmClaudeCli()`를 세션 시작/프로바이더 선택 시 호출해 첫 요청도 예열할 수 있지만, 현재는 첫 요청 콜드 스타트 후 자동 refill한다.
- 영속 다중 턴 stdin 재사용은 별도 아키텍처 과제로 보류.

## 관련 문서

- 공유 공간 `tasks/TASK-36/plan.md`, `tasks/TASK-36/report.md`
- 공유 공간 `tasks/TASK-32/skydive-alternatives-analysis.md` §4 D-1
- `src/main/providers/cli/cli-pool.ts`, `src/main/providers/cli/cli-runner.ts`, `src/main/providers/cli/claude.ts`
