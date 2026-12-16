# TASK-32 · Skydive 대안 3종(Altitude·localdive·opendive) 분석과 고가치 기능 채택

**상태:** 완료 · 2026-12-16 · 분석만 수행(구현 커밋은 후속 TASK-35–38)

## 의도와 사용자 요구·질문

- 사용자가 공유한 Skydive 대안 세 저장소 — Altitude(`carbongotfound/altitude`, Apache-2.0, Swift ~3.7k줄), localdive(`EschatiaLabs/localdive`, Apache-2.0, Python ~21.5k줄), opendive(`BOT-HARI-01/opendive`, MIT, TS+Electron ~9.4–11k줄) — 의 소스·문서를 분석해 Freedive에 없는 고가치 기능을 추려 채택한다.
- 사용자 결정: 저장소를 포크하지 않고 아이디어·알고리즘만 Freedive 코드로 차용한다. `THIRD_PARTY_NOTICES.md`에 세 저장소 고지를 추가하지 않으며 기존 Paseo·Opensky·Freefall·affectUI 고지는 유지한다.
- 비교 기준: 각 저장소의 실제 코드에서 Freedive가 이미 가진 것 / 지금 채택 / 나중 / 버림을 분류하고, macOS/Swift/Python 전용 구현을 Electron+TS 크로스 플랫폼으로 옮길 때의 위험을 함께 적는다.

## 주요 결정과 이유

- **클론·대조**: 세 저장소를 `/tmp/freedive-v2/upstream/{altitude,localdive,opendive}`에 클론하고 각각 `altitude-analysis.md`(56 KB), `localdive-analysis.md`(54 KB), `opendive-analysis.md`(47 KB)로 아키텍처·모델/CLI·캡처·입력·음성·오버레이·안전·설정·기록·업데이트를 Freedive의 `file:line`과 대조했다.
- **분석 기준**: Altitude `357fb65`, localdive `004045d`, opendive `b258e48` 클론 시점. 동시 진행 작업(TASK-33/34/35) 때문에 Freedive 기준선은 문서마다 조금 다르며 인용 `file:line`에 기준 커밋을 함께 적었다.
- **통합 계획**: 겹치는 개념을 묶어 `skydive-alternatives-analysis.md`(45 KB)로 통합하고 가치·노력·위험 순으로 우선순위를 정했다.
- **v0.3.0 P0 채택**: A-1 실행 중 steer 교정, A-2 TTS 에코 방지와 전사 큐, A-3 실제 Takeover 감지와 hand-back/yield, B-1 다중 모니터 캡처 일관성과 excludedApps 정직화, B-3 STT 다운로드 동의·무결성·doctor 문구, B-4 실제 송신만 세는 egress 원장, OD-1 Realtime 24kHz 리샘플, OD-2 단일 소켓 tool-result 왕복, OD-3 자기 UI 가드, OD-4 실시간 지침, 설치 앱 인벤토리·모호성 차단, 포인터 이벤트 계약.
- **P1 후보**: 유휴 캡처 중지(B-2), 3회 무변화 강제 중지(C-2), Claude 웜 CLI 풀과 `--strict-mcp-config`(D-1, v0.3에 구현), 포인터 비콘 렌더러(E-1). B-6(프레임/요청 예산 설정·문서 정합)은 "최소안은 README 수정"을 권고했으나 v0.3 문서 커밋에서 빠져 독립 리뷰 M-1로 지적됐고, 후속 문서 정정으로 해소했다.
- **후속 분배**: realtime 24kHz 리샘플·단일 소켓 툴 왕복·자기 UI 가드·실시간 지침·설치 앱 모호성·포인터 이벤트 계약은 TASK-35, TTS 에코/steer/takeover는 TASK-38, 다중 모니터 캡처·STT 동의는 TASK-37, 웜 CLI 풀은 TASK-36이 맡아 구현했다.
- **보류(P2/P3)**: B-5 조기 시작 중복 가드, C-1 path/hold/open-url, C-3 신뢰도 게이트, C-4 StructuredDecider 배선, C-5 macOS AX, D-2 문맥 압축, D-3 스트리밍/자율 루프/토큰 원장, D-4 모델 유휴 언로드, E-2/E-3 포인터 콜아웃/HUD 드래그, Gemini Live, Wayland XDG 포털, 자동 업데이트, 로컬 모델, whisper.cpp 사이드카 등.
- **한계 기록**: opendive 문서와 실제 보안 동작의 불일치, OpenRouter realtime 미동작, Altitude의 40스텝 루프·6000토큰 컨텍스트·웜 CLI 스페어 같은 비교 결과를 분석 문서에 남겼다.
- **문서별 결론**: Altitude는 웜 CLI 스페어·단계 루프·컨텍스트 예산, localdive는 로컬 지향 4파트·포인터/청취 설계, opendive는 다이내믹 아일랜드·비콘 커서·XDG 포털을 참고하되 문서와 실제 동작의 불일치를 표시했다.
- **버린 선택**: 저장소 포크·복사(유지보수 비용과 라이선스 고지 범위), 세 저장소 고지 추가(사용자 지시로 제외).

## 검증과 결과

- 분석 산출물 5개 문서가 공유 공간에 공개됐고, 독립 리뷰 R14/R18에서 Paseo·Opensky·Freefall 감사와 함께 후속 구현의 근거로 확인됐다.
- 코드 변경이 없는 분석 태스크라 자체 테스트·커밋은 없다. 채택된 P0/P1은 TASK-35–38이 구현·테스트했고 TASK-23이 v0.3 출시 검증을 수행했다.
- 세 저장소 코드는 수정·포크하지 않았고 저장소 작업 트리에도 포함되지 않았다. 실기기·실호출 동작은 재현하지 않았고 소스·문서 정적 검토에 한정한다.

## 남은 일·후속

- v0.3 구현: [TASK-35](TASK-35.md), [TASK-36](TASK-36.md), [TASK-37](TASK-37.md), [TASK-38](TASK-38.md).
- 미구현·보류 항목은 README Known limitations와 릴리스 노트에 남아 있다. B-6 예산 정합은 독립 리뷰 M-1 지적 뒤 README·architecture 문서 정정(문서 전용, 프레임/요청 상한 배선은 후속)으로 닫았다.
- 보류 항목은 별도 태스크로 만들지 않았고, 이후 구현을 결정할 때는 각 분석 문서의 설계·엣지 케이스·테스트 제안을 다시 확인한다.

## 관련 문서

- 공유 공간 `tasks/TASK-32/plan.md`, `altitude-analysis.md`, `localdive-analysis.md`, `opendive-analysis.md`, `skydive-alternatives-analysis.md`
- 구현 기록: [TASK-35](TASK-35.md), [TASK-36](TASK-36.md), [TASK-37](TASK-37.md), [TASK-38](TASK-38.md), [TASK-23](TASK-23.md)
- 관련 고지: `THIRD_PARTY_NOTICES.md` (변경 없음)
