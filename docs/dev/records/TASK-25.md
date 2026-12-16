# TASK-25 · 구독 CLI 인증·모델·연결 허브 재구축

**상태:** 완료 · 2026-12-16 · 커밋 `bea8cfa`(본체), `0d964c8`(라이선스 헤더 표기 정정) · base `7981e47`

## 의도와 사용자 요구·질문

- 로그인 셸 PATH 상속과 구독 CLI 인증·모델·연결 허브를 재구축한다. 품질 기준은 **"1순위는 완성도"**.
- 사용자 결정: 합성 이미지 + 짧은 읽기 전용 프롬프트를 CLI당 1회만 라이브 스모크, 유료 BYOK 호출 금지, 구독 CLI 우선, BYOK 참고는 Paseo·OpenCode, 감사 §7 권장안과 TASK-26 Opensky/Freefall 분석 채택.
- TASK-22 §6.1 2-step 온보딩이 TASK-25 인라인 허브를 대체 — 인라인 허브는 복원하지 않는다. Ready 단계는 v2 활성 provider 요약, Providers 위임 경로, 단계 유지를 갖춘다.
- 커밋은 TASK-25 소유 파일/hunk만(공유 파일은 index 수준으로 선택), peer TASK-27 변경은 작업 트리에 보존.
- 이 문서화 요청: 다른 에이전트가 의도·질문·이유를 빠르게 파악하도록 개발 기록을 인덱스와 세부 문서로 나눠 짧게 관리한다.

## 주요 결정과 이유

- **로그인 셸 env 상속은 PATH·로케일만**: GUI 실행 Electron은 최소 PATH를 받아 CLI를 못 찾는다(C-01). `login-shell-env.ts`가 사용자 로그인 셸에서 PATH·로케일만 읽고, 자식 프로세스는 `sanitizeCliEnv` 허용목록으로 재구성해 BYOK 키·임의 시크릿을 차단한다. 실행 파일은 후보 순서·소유권/쓰기권한 검사 후 실제 절대경로만 노출한다.
- **인증은 fail-closed·PII 제거**: `codex login status`, `claude auth status`, `agy login --status`(Google OAuth)를 실제 프로브하고, 실패·타임아웃·미상은 `unverified`로 둔다. 기존 agy를 `unknown`으로 고정한 테스트는 거짓 가정이라 교체했고, 이메일·조직 ID는 남기지 않는다(C-02/C-03/C-08).
- **CLI 모델을 단일 출처로**: `cli-providers.ts`·`model-catalog.ts`에 `agy models` 캐시, Claude 큐레이션 매니페스트, Codex 기본+커스텀을 두고 `--model`을 실제 인자로 전달한다. ModelPicker는 준비된 provider와 실제 모델만 보여주며 가짜 SPEED/QUALITY/COST 막대를 제거했다(C-04/C-10).
- **저장과 활성화 분리**: 키·모델·baseUrl·CLI path 저장은 해당 provider 항목만 바꾸고, 명시적 **Use**만 활성 provider를 바꾼다. 미검증 provider는 확인 후 활성화한다(C-06). 상태는 30초 TTL·single-flight·동시성 4·진행률 이벤트를 쓰고 Doctor는 캐시를 재사용한다(C-07).
- **BYOK와 보안 항목**: keyless 호환 서버는 "No key required"로 표시하고 version을 모델 ID로 오염시키지 않는다(C-09). 키 저장 결과는 구조화된 warning code로 처리하고 인라인 오류·키 출처 칩을 보여준다(C-12). baseUrl은 scheme/자격증명/query/fragment를 검증하고 호스트 변경 시 저장 키를 지운다(TASK-26 P1-7).
- **TASK-26 매핑**: P0-1 실행 파일 신뢰 해석, P0-2 env 허용목록, P0-3 로그인 분류(agy는 실제 프로브로 대체), P0-4 Linux `basic_text` 저장 거부·키 접두사 경고, P1-5 공개 카탈로그(`modelsSource:'catalog'`까지 실제 배선), P1-6 `maskSecrets` 확장, P1-7 baseUrl 검증 완료. P2-8 Codex app-server 승격은 후속 태스크로 연기.
- **라이선스 고지**: `THIRD_PARTY_NOTICES.md`에 Opensky·Freefall MIT 전문과 Paseo Apache-2.0 전문·attribution을 넣고, `electron-builder.yml` `extraResources`에 notices·LICENSE를 추가했다. 후속 커밋 `0d964c8`에서 Paseo 관련 헤더 3곳의 잘못된 MIT 표기를 Apache-2.0으로 정정.
- **온보딩 스냅샷 범위**: peer 코드를 섞지 않기 위해 커밋은 HEAD 4단계(Permissions→Provider→Safety→Ready)에 TASK-25 위임 패치만 얹었다. 단계는 setup-store에 저장돼 Providers 이탈/복귀에도 유지되고, Provider/Ready는 v2 활성 provider 라벨만 표시하며 `Choose provider`로 Providers에 위임한다. 최종 2-step은 TASK-27 소유이며 `docs/providers.md`는 그 흐름을 서술한다.
- **검증 중 조정**: CPU 경합에서 짧은 프로브 테스트 한도(2–3초)가 간헐 실패해 vitest 30초·프로브 15초로 올렸다. error 카드 axe 대비 4.48:1 실패는 `.error-card-main p`를 `var(--aui-ink)`로 바꿔 해결했다.

## 검증

- 클린 worktree(`/tmp/freedive-t25-ship`, `bea8cfa` + `0d964c8` 주석 3줄): `pnpm typecheck` 통과, `pnpm lint` 0 warnings/0 errors, `pnpm test` 51 files·480 passed·2 skipped, `pnpm build` 성공(비차단 INEFFECTIVE_DYNAMIC_IMPORT 1건), studio E2E **14/14** 통과(임시 4174 포트).
- 라이브 스모크(이전 검증 단계, 이 Mac, 유료 BYOK 없음): Codex 0.172.0 로그인 확인·6.1s, Claude 2.1.332 `loggedIn:true/claude.ai/pro`·3.5s, agy 1.5.31 Google OAuth 확인·`agy models` 정상·30.1s.
- E2E 온보딩 경로: Step1 Continue → Choose provider → Providers Codex 카드 → Use → nav-session → Continue ×2 → Start = 8클릭/2화면, 단계 유지·Ready 요약·readiness bar 일치.

## 남은 일·후속

- P2-8 Codex app-server 승격은 별도 후속 태스크 제안(기본 exec 유지).
- TASK-27 2-step 온보딩·세션 레이아웃·reducer 'Session finished'는 peer 소유이며 이 기록 범위 밖.
- `docs/providers.md`의 2-step 문구와 당시 4단계 스냅샷 차이는 TASK-27 반영으로 해소된다.
- studio는 결정적 시나리오 목이며 실제 프로브가 아니다(Studio mock 배지로 명시). electron-builder 패키징 산출물 검사는 미실행.

## 관련 문서

- `docs/providers.md`, `docs/validation.md`, `THIRD_PARTY_NOTICES.md`, `CONTRIBUTING.md`
- 작업 계획·감사 원문(workstream 공유 문서): `tasks/TASK-25/plan.md`, `tasks/TASK-21/provider-connection-audit.md`, `tasks/TASK-26/opensky-freefall-analysis.md`, `tasks/TASK-22/session-first-run-audit.md`
