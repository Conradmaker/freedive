# affectUI 디자인 시스템 분석 및 Freedive 적용 계획

조사일: 2026-12-15 · 대상: affectui.com/components, /docs/theming, GitHub `flohoeller/affectui`, 배포 컴포넌트 레지스트리

## 1. affectUI란

- React 19용 AI 에이전트·AI 제품 UI 라이브러리. 컴포넌트/블록/일러스트/모션으로 구성.
- 각 아이템은 **스타일이 내부에 들어 있는 단일 `.tsx` 파일**(Tailwind 불필요, 애니메이션 라이브러리 불필요). shadcn CLI 레지스트리(`https://www.affectui.com/r/<name>.json`) 또는 복사로 설치.
- MIT 라이선스. 저장소에는 무료 75개 아이템이 있고, Pro(232개)는 소스 비공개(문서·미리보기·API만 공개).
- 다크 모드는 `.dark` 클래스 또는 `data-theme="dark"`가 있는 상위 요소에서 자동 전환.
- 접근성: 실제 버튼/라벨, 키보드 조작, aria-expanded/controls, aria-live, 닫힌 본문 inert 등.
- 모션: 상태 변화는 블러/롤/모프, `prefers-reduced-motion`에서 즉시 전환, 캔버스/탭 백그라운드에서 애니메이션 중지.
- 반응형: 컨테이너 쿼리 기반으로 주어진 공간에 적응.

## 2. 디자인 토큰 (`--aui-*`, 36개)

소스: affectui.com/docs/theming, `affectui-theme.json`. unset 토큰은 기본값 유지. clean 스타일 / classic 스타일 두 가지 축.

| 토큰 | 용도 | clean 기본값 | classic |
| --- | --- | --- | --- |
| `--aui-font` | 전체 글꼴 | Inter, system-ui | 동일 |
| `--aui-font-mono` | 코드/키/ID/숫자 | ui-monospace, SF Mono, Menlo | 동일 |
| `--aui-radius` | 컨트롤(필드/버튼/셀렉트) | 7px | 10px |
| `--aui-radius-sm` | 칩/태그/키/메뉴 행 | 5px | 7px |
| `--aui-radius-lg` | 카드/패널/메뉴/다이얼로그 | 10px | 16px |
| `--aui-ink` | 본문/라벨/제목 | rgba(0,0,0,.88) | #171717 |
| `--aui-muted` | 힌트/아이콘/보조 줄 | rgba(0,0,0,.45) | #8f8f8f |
| `--aui-placeholder` | 플레이스홀더 | rgba(0,0,0,.3) | #b5b5b5 |
| `--aui-surface` | 필드/카드 표면 | #ffffff | #ffffff |
| `--aui-subtle` | 회색 레이어/호버/칩 | rgba(0,0,0,.03) | #f0f0f0 |
| `--aui-overlay` | 메뉴/팝오버/다이얼로그 | #ffffff | #ffffff |
| `--aui-border` | 정지 상태 헤어라인 | rgba(0,0,0,.08) | #e6e6e8 |
| `--aui-border-strong` | 호버/포커스/미체크 | rgba(0,0,0,.13) | #d4d4d8 |
| `--aui-primary` | 주 버튼/체크/스위치/전송 | rgba(0,0,0,.88) | #171717 |
| `--aui-on-primary` | 주 색 위 텍스트 | #ffffff | #ffffff |
| `--aui-focus` | 포커스 링 | rgba(0,96,226,.7) | 동일 |
| `--aui-danger` / `--aui-danger-soft` | 오류/파괴적 | #c4320a / rgba(240,68,56,.1) | 동일 |
| `--aui-warning` / `--aui-warning-soft` | 주의/대기 | #b25e00 / rgba(242,138,46,.12) | 동일 |
| `--aui-success` / `--aui-success-soft` | 완료/연결/복사 | #1e8a4f / rgba(95,200,138,.14) | 동일 |
| `--aui-info` / `--aui-info-soft` | 실행/라이브/정보 | #0070d6 / rgba(1,144,254,.1) | 동일 |
| `--aui-blue/green/amber/orange/red/pink/purple/teal/cyan` | 차트·카테고리 | #0190fe · #5fc88a · #e8b000 · #f28a2e · #f04438 · #ee3e9e · #a651f0 · #13b3a0 · #14b3f0 | 동일 |
| `--aui-shadow-card` | 카드/필드 엣지·리프트 | layered shadow (0 0 0 .5px hairline + 0 1px 2px) | 동일 |
| `--aui-shadow-popover` | 메뉴/팝오버/다이얼로그 | layered shadow | 동일 |
| `--aui-ease` | 등장/글라이드/모프 이징 | cubic-bezier(0.22,1,0.36,1) | 동일 |

컴포넌트는 자체 CSS 변수도 갖는다(예: Chat Composer `--ui-cc-*`, Thinking Loader `--ui-tlc-*`). 스타일은 `<style>`로 head에 주입되며 cascade layer 밖에 있다. Tailwind v4와 함께 쓸 때는 컴포넌트 CSS를 `@layer affectui`로 감싸고 `globals.css` 첫 줄에 `@layer theme, base, affectui, components, utilities;`를 선언해 유틸리티가 이기게 한다.

## 3. 시각 언어 분석

- **표면**: 흰 카드/필드 + 아주 옅은 회색 레이어(rgba(0,0,0,.03)), 0.5px 헤어라인 + 1~2px 소프트 섀도. 그림자보다 경계선으로 구조를 만든다.
- **타이포**: Inter 계열, 12~14px 중심의 조밀한 UI, 제목은 600 가중치, 보조 정보는 muted(#8f8f8f 상당), 숫자/코드는 모노.
- **라운드**: clean은 5/7/10px로 단단하고 실용적, classic은 7/10/16px로 더 부드럽다. Freedive는 두 스타일의 중간(칩 6px, 컨트롤 9px, 카드 14px)로 정의하되 토큰으로 교체 가능하게 한다.
- **컬러**: 기본은 무채색(검정 잉크 + 회색 표면)이고, 상태/액션에만 컬러를 아낀다. 액센트 블루(#0190fe 계열)는 실행/라이브/포커스에, 성공 green, 경고 amber/orange, 위험 red. Soft tint 배경 + 동일 색 텍스트 조합.
- **모션**: 상태 전환은 300~460ms 이징 `cubic-bezier(.22,1,.36,1)`, 라벨은 위로 롤+블러, 칩은 폭으로 모프, 스피너는 8가닥 레이가 순차 페이드, 체크는 SVG 스트로크 드로잉. 과장 없이 "완성된 느낌".
- **컴포넌트 감각**: Voice Orb는 점 구름 구체가 숨쉬고, 듣기에서 밖으로 튀고, 생각하기에서 회전 링으로 붕괴, 말하기에서 파도. Voice Session은 90ms 샘플 파형 레인, 턴별 지연 분해(Endpoint/Transcribe/Model/Voice/Network)와 예산 대비 초과 표시. Tool Call Card는 한 줄 요약 + 펼치면 하이라이트된 인자/결과, 실패 시 자동 펼침과 Retry.

## 4. Freedive에 필요한 컴포넌트 매핑

### 4.1 무료(MIT)로 직접 활용/이식할 것
| affectUI 아이템 | Freedive 사용처 |
| --- | --- |
| Badge | 상태(연결됨/듣는 중/생각 중/승인 대기/오류), 제공자 태그, 모델 속도 |
| Button / Icon Button | 주/보조 액션, HUD 컨트롤 |
| Card | 제공자 카드, 세션 카드, 활동 카드 |
| Thinking Loader | CLI/HTTP 제공자 대기 상태(단계 라벨 롤링) |
| Tool Call Card | 엔진이 수행한 컴퓨터 행동(click/type/scroll/open_app) 로그 |
| Kbd | 단축키 표시(`⌃Space`, `Esc Esc`) |
| Switch | 설정 토글 |
| Segmented Control | 자율성/모드 전환(Dry-run/Drive), 테마 |
| Text Field / Text Area | API 키 입력(마스킹), 커스텀 지시 |
| Select / Dialog / Tooltip / Skeleton / Spinner | 설정/피커/로딩 |
| Empty State | 세션 없음/제공자 없음 |
| Scroll Area | 타임라인 |

### 4.2 Pro 패턴 — 문서화된 API·동작 스펙을 참고해 독자 구현 (Pro 소스 복사 없음)
| affectUI Pro 아이템 | 참고할 공개 스펙 | Freedive 구현 |
| --- | --- | --- |
| Voice Orb | state(idle/listening/thinking/speaking), level, size, dots, accent, label, onPress; 상태 블렌딩·리듀스드 모션 | Canvas 기반 `VoiceOrb`: 점 구름 구체, 레벨 반응, 상태 모프, 마이크 레벨 연결 |
| Chat Composer | 프롬프트 + 모델 피커 + 음성 입력 + 승인 모드 + 첨부 메뉴, 560px 폭 | `Composer`: 텍스트/음성 토글, 모델 피커, 승인 모드(Ask/Approve for me/Full access), 전송/중지 |
| Voice Session | 상태 배지, 사람/에이전트 레인, 90ms 레벨 샘플, 턴별 지연(Endpoint/Transcribe/Model/Voice/Network), 예산 800ms | `SessionTimeline`/`LatencyPanel`: 최근 턴 지연 분해, 파형 레인, P50 |
| Permission Request | 누가/무엇을/왜/무엇이 일어나는지 미리보기, once/timed/always, destructive는 always 불가, 접으면 한 줄+Revoke | `ApprovalCard`: 위험 행동 확인, 30초 카운트다운, 허용/거부/항상 허용(파괴적 제외) |
| Autonomy Dial | 0 Always ask / 1 If risky / 2 Full auto, pinned actions always ask, 액션별 risk 태그 | `AutonomyControl`: 안전 모드와 고정 승인 액션 |
| Agent Activity Log / Monitor | 한 줄 요약·툴 로고·시간·비용, 승인 대기 강조 | `ActivityFeed`: 엔진 이벤트(관찰→추론→행동→검증) 타임라인, 각 행동 지연 |
| Setup Guide / Onboarding | 진행률 + 체크리스트, 각 항목 완료 시 취소선 | `Onboarding`: 손쉬운 사용/화면 기록/마이크 권한, CLI 감지, 제공자 선택, 첫 Dry-run |

## 5. Freedive 디자인 방향

- **브랜드 무드**: "공중에 떠 있는 듯 가볍고 빠른" — 순백/웜그레이 표면, 짙은 잉크, 단 하나의 액센트(하늘빛 azure #0A84FF 또는 affectUI blue #0190FE 계열), Orb의 은은한 글로우. 장식보다 위계·여백·모션 품질.
- **타이포**: Inter Variable(UI) + Geist Mono/ SF Mono(숫자·코드·액션 로그). 13px 본문 기준, 11~12px 메타, 20~28px 세션 타이틀, tabular-nums.
- **레이아웃**: 좌측 232px 사이드바(세션/제공자/활동/설정 + 하단 상태), 중앙 세션 캔버스(상단 상태 헤더, Orb/대화/타임라인, 하단 Composer), 우측 선택 패널(세션 요약/지연/승인). 창 1120×760 최소 960×640. HUD 오버레이는 380×64 캡슐 + 펼침 패널.
- **라이트/다크**: 두 모드 모두 수동 검증, 토큰 단일 소스.
- **접근성**: 키보드만으로 모든 흐름(Composer 포커스, Enter 전송, Esc 중지, 화살표 메뉴), 포커스 링 3:1 이상, 라이브 리전으로 상태/행동 안내, reduced motion.
- **고급감 장치**: 1) Orb의 물리 기반 점 구름(상태 블렌딩), 2) 헤어라인 카드와 레이어드 섀도, 3) 숫자 티커/롤링 라벨, 4) 화면 위 주석 레이저/도형, 5) 세션 타임라인의 부드러운 삽입 애니메이션, 6) 승인 카드의 모프·카운트다운, 7) 빈 상태/온보딩의 일러스트리스 정제미.

## 6. 라이선스·구현 원칙

- affectUI 무료 컴포넌트는 MIT 라이선스 고지 유지, 필요 시 소스 수정 가능.
- Pro 컴포넌트 소스는 사용하지 않는다. 공개 문서의 props/동작 설명과 시각적 컨셉만 참고해 Freedive 자체 컴포넌트를 구현한다.
- 모든 컴포넌트는 자체 CSS 변수(`--fd-*`)와 affectUI 토큰 별칭을 사용해 테마 교체가 쉽도록 한다.
