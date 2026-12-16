# TASK-31 · Linux·Windows CI 단위 테스트 실패 해소

**상태:** 완료 · 2026-12-16 · base `318339e`

## 의도와 사용자 요구·질문

- `origin/main`의 GitHub Actions에서 `ubuntu-latest · node 24` 단위 테스트(6파일 30테스트)와 `windows-latest (alpha) · node 24` 단위 테스트(4파일 18테스트)가 실패했다. macOS 로컬과 CI macOS 잡은 통과한다.
- v0.3.0 릴리스 전에 5개 CI 잡(OS 매트릭스 3개, Studio E2E, Electron E2E)을 모두 초록불로 만들고, 실제 제품 버그와 테스트의 플랫폼 가정을 구분해 수정한다.
- 제품 보안 계약(`sanitizeCliEnv` PATH 살균, POSIX 소유권/권한 검사)을 약화시키지 않는다.

## 원인

- **Ubuntu**: 테스트 픽스처가 `#!/usr/bin/env node` 스크립트를 만든다. `sanitizeCliEnv`가 자식 PATH를 신뢰 디렉터리로 재구성하면서 runner의 node 디렉터리가 빠지고, 커널이 `env`로 node를 찾지 못해 exit 127(`env: 'node': No such file or directory`)로 실패했다.
- **Windows — 제품 코드 결정성**: `login-shell-env.ts`의 `pathSeparator`가 non-win32에 호스트 `path.delimiter`를 써서, win32 호스트에서 `platform: 'darwin'`을 주입한 테스트가 PATH를 `;`로 잘랐다. `cli-runner.ts`·`executable-resolution.ts`의 non-win32 절대경로 판정도 호스트 `path.isAbsolute`에 의존했다.
- **Windows — 테스트 가정**: PATHEXT 확장자 대문자(`codex.CMD`) 때문에 경로 문자열 비교가 실패했고, `chmod` 실행 비트·world-writable·`getuid` 기반 소유권 검사 테스트는 POSIX 의미론을 전제했다.

## 주요 결정과 이유

- **Ubuntu 픽스처**: 6개 테스트 파일(`tests/providers/cli.test.ts`, `tests/providers-cli/{auth-status,executable-resolution,env-sanitize,model-catalog}.test.ts`, `tests/setup-v2/provider-status-v2.test.ts`)의 POSIX 가짜 CLI shebang을 `#!${process.execPath}`로 바꿨다. 살균된 PATH에 node 디렉터리를 다시 넣는 선택은 TASK-26 P0-2 보안 계약을 약화하므로 버렸다.
- **PATH 구분자**: `pathSeparator(platform)`을 `platform === 'win32' ? ';' : ':'`로 고쳐 플랫폼 인자만으로 결과가 결정되게 했다. 호스트가 win32여도 darwin 계약을 테스트할 수 있고, macOS/Linux 동작은 변하지 않는다.
- **절대경로 판정**: non-win32 분기를 `posix.isAbsolute`로 통일했다. win32 분기의 `win32.isAbsolute`와 대칭이며, 플랫폼 주입 시 호스트 의존성을 제거한다. 보안 검사 로직은 변경하지 않았다.
- **win32 테스트 계약**: PATHEXT 대문자 확장자는 기능상 동일 경로이므로 win32에서만 소문자로 비교하는 `normPath` 헬퍼를 추가했다. `chmod 0o644`/`0o777`·소유권 기반 신뢰 검사처럼 POSIX 권한 의미론 자체가 대상인 테스트만 `skipIf(win32)`로 제외했다. win32 전용 후보/`.cmd` shim 테스트와 명시적 절대경로 테스트는 유지·호스트 플랫폼으로 실행한다.
- **거부한 선택**: win32 호스트에서 주입된 darwin 플랫폼의 POSIX 신뢰 검사를 우회하는 제품 패치. 실제 Windows에서는 쓰이지 않는 경로지만 fail-closed 검사를 느슨하게 만들 수 있어 테스트를 POSIX 권한 시나리오에 한정하는 편을 택했다.

## 검증

- 변경 파일 한정 vitest: 8파일 105 passed / 2 skipped(win32 전용 테스트가 macOS에서 skip).
- `pnpm typecheck`: 통과.
- `pnpm lint`: 0 warnings, 0 errors.
- `pnpm test`(macOS): 52파일 488 passed / 2 skipped. skip 2건은 win32 전용 `.cmd` shim 테스트다.
- Linux·Windows는 로컬 재현이 불가능하므로 푸시 후 GitHub Actions 5개 잡 결과로 확인한다. 실패 로그의 각 실패 지점을 기준으로 수정했고, 상세 CI URL·잡 결과는 공유 공간 `tasks/TASK-31/report.md`에 남긴다.

## 남은 일·후속

- 없음. CI에서 예상 밖 실패가 나오면 해당 로그로 후속 수정한다.
- 후속으로 Windows CI 잡의 테스트 범위를 넓힐 때는 POSIX 전용 시나리오와 win32 계약을 테스트 이름/주석으로 계속 구분한다.

## 관련 문서

- `.github/workflows/ci.yml`
- `docs/dev/README.md`
- 공유 공간 `tasks/TASK-31/plan.md`, `tasks/TASK-31/report.md`
