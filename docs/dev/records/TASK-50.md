# TASK-50 · 100회 반복 고도화 (그라운딩·루프 속도·크로스플랫폼·프로바이더·음성·안전·UX)

**상태:** 진행 중 · 2026-12-20

## 요구

- 사용자(12-20): TASK-49(56회 개선)에 이어 100회 반복 루프를 추가 수행해 Freedive를 Skydive급 속도·정확도·음성 대화 완성도로 끌어올리기.

## 10개 웨이브 계획 (Iter 01–100)

- **W1 (01–10)**: `inspect` 영역 확대, `triple-click`, 변화 영역 bbox, 시크릿 AX 라벨 제거, 사각형 히트·공간 중의성 해소, 즉시 가리키기(`point to`)
- **W2 (11–20)**: `ADOPT_NEVER` 인증 대화상자 가드, 거부 턴 회로차단, Background 힌트, 포커스 추적, 빠른 settle, 매개변수 워크플로, 지시어 커서 요소 주입
- **W3 (21–30)**: macOS 커서 대여·포커스 필드 AX, Windows/Linux `modifiers`·`triple-click`·그래핌 타이핑·활성창·클립보드 붙여넣기, `Visibility` 패널 파킹
- **W4 (31–40)**: HTTP 재시도·호스트 예열, 프로바이더별 400 자동 폴백·캐시 토큰 집계·Ollama `keep_alive`, `model-advisor`, VLM JSON 복구, `ActionStream` `onSay`
- **W5 (41–50)**: 8ms 페이드아웃 PCM 재생, 다국어 환각 필터, 지속 발화 바지인, 중복 발화 디바운스, 세션 범위 음성 승인, 즉시 명령 확장
- **W6 (51–60)**: Realtime 다단계 툴 연속·`toolCallCancellation`·usage 집계·Duplex 프레임 병합·음성 스코프 전달·실시간 파형 미터링
- **W7 (61–70)**: OS별 단축키 프롬프트, 밀집 화면 AX 우선순위 랭킹, 토큰 컴팩션, 음성 기억 삭제/조회, 별칭 `forApp`, BiDi 스푸핑 제거
- **W8 (71–80)**: 퓨니코드/IP/자격증명 URL 가드, 금융/초기화 클릭 라벨, JWT/클라우드 키 마스킹, 다국어 `LocalDecider`, 캐시 절감 원장, 인증 오류 회로차단
- **W9 (81–90)**: 렌더러 링버퍼 최적화, 6-clock·캐시율 Inspector, 음성 승인 배지, Doctor 네이티브 헬퍼 점검, ModelPicker 배지, CLI bench/self-test 확장
- **W10 (91–100)**: 다단계 E2E 통합·스트레스 테스트, 네이티브 3종 재빌드·실측, `pnpm verify` + `e2e:studio`, 기록 마감
