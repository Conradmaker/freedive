# AGENTS.md

Freedive 작업 에이전트용 짧은 규칙. 사람용 안내는 `README.md`, `CONTRIBUTING.md`를 본다.

## 먼저 읽기

- `docs/dev/README.md`: 개발 기록 인덱스. 작업 전에는 인덱스만 훑고, 관련된 세부 기록 1–2개만 연다.
- 관련 코드·문서만 읽는다. 전체 히스토리나 무관한 기록을 반복해서 읽지 않는다.

## 개발 기록 (필수)

- 작업 중 계속 짧게 기록한다: 의도, 사용자 질문·요구, 결정과 이유(버린 선택 포함), 검증 결과, 남은 일.
- 인덱스 `docs/dev/README.md`에는 **한 줄 행만** 추가·갱신하고, 세부 내용은 `docs/dev/records/<TASK-ID>.md`에 쓴다.
- 세부 기록은 40–70줄 안팎으로 유지한다. 코드 diff·긴 로그·전체 계획은 복사하지 말고 파일·커밋·공유 문서 링크로 대신한다.
- 완료 시 임시 메모를 최종 요약으로 다듬는다. 뒤집힌 결정은 지우지 말고 이유와 함께 짧게 남긴다.
- 비밀·토큰·개인정보(이메일 등)는 기록하지 않는다.
- 세부 기록 형식과 관리 규칙은 `docs/dev/README.md`를 따른다.

## 검증과 커밋

- 변경 범위에 맞춰 검증한다: 보통 `pnpm typecheck`, `pnpm lint`, `pnpm test`, UI 변경 시 studio E2E. `CONTRIBUTING.md`의 체크 목록 참고.
- Conventional Commits(한국어 가능), 본문에 변경과 검증 요약. 커밋 끝에 `Co-authored-by: factory-droid[bot] <138933558+factory-droid[bot]@users.noreply.github.com>`.
- `git add -A` 금지: 다른 에이전트/작업 중 변경이 섞일 수 있으니 내 파일만 stage한다.
- `.agents/`, `skills-lock.json`, `tasks/`는 커밋하지 않는다.
- 비밀 값·프레임·오디오·키를 로그나 문서에 남기지 않는다.
