# affectUI 전체 감사와 Freedive 디자인 청사진 (TASK-6)

조사일: 2026-12-15 · 방법: ego-browser로 affectui.com 공개 페이지를 직접 열고, computed style·DOM·문서를 계측하고 스크린샷을 남겼다. 로그인·결제 우회는 하지 않았다. Pro 소스는 보지 않았고, 공개 프리뷰·문서·토큰만 분석해 독자 구현 청사진을 만들었다.

기존 시작점: `docs/research/design-system.md` (2026-12-15 선행 조사). 이 문서는 그 얕은 요약을 전체 카탈로그·실측치·화면 매핑으로 확장한 것이다.

## 요약 (먼저 읽을 것)

1. **Style variant는 Clean이 맞다.** 전 페이지 사이드바와 상세 프리뷰 툴바에 `Style: Clean`이 기본으로 걸려 있고, 메뉴에서 Classic으로 바꿀 수 있다. Clean 실측: 컨트롤 radius 6px(토큰 7px에서 파생), classic은 12px·높이 40px·14px 글자. Freedive는 Clean 축을 채택하되, 아래 §3의 토큰 보정값을 쓴다.
2. **규모: 총 310개.** Components 190, Screens 62, Blocks 16, Illustrations 31, Motion 11. 홈 배지 문구 "75 free / 310 components, screens & blocks"와 일치한다. Pricing 기준 Free 75개, Pro Components 플랜 139개 Pro 컴포넌트($249), Complete $299(스크린·블록·일러스트·모션 포함), Team $699/10석.
3. **Pro 프리뷰는 공개로 다 열린다.** Chat Composer, Approval Card, Permission Request, Autonomy Dial, Voice Session, Computer Use, Model Picker, Agent Monitor 등 Pro 컴포넌트의 라이브 프리뷰·API 레퍼런스·키보드·모션 설명까지 로그인 없이 볼 수 있었다. 소스 설치만 막혀 있다("Get Pro to install", Usage/Examples 본문이 Pro 게이트). 즉 "Pro를 못 본다"가 아니라 "소스를 못 받는다"가 정확한 경계다. §6에 아이템별 게이트 상태를 적었다.
4. **Freedive 현재 UI의 진짜 문제는 토큰이 아니라 밀도·위계·상태 표현이다.** 현재 스크린샷(docs/screenshots)은 이미 토큰을 쓰고 있지만, 10~13.5px의 과세분화된 글자 크기, 전역 999px/50% 남용, azure(#0190fe) 과다 사용, 빈 우측 레일, 온보딩 하단 잘림 등으로 "저렴해" 보인다. affectUI Clean의 비결은 더 적은 크기 단계(11/12/13px), 0.5px 헤어라인 섀도, 무채색 기본+상태색 절약, 24/28/32px 컨트롤 높이 통일이다.
5. **클론 전략:** 무료 컴포넌트는 MIT 파일 이식(정확성 확보), Pro 패턴은 공개 스펙을 읽고 Freedive 소유 컴포넌트로 재구현한다. 소스 복제 금지 원칙은 §8에 명시했다.

## 1. 사이트 구조와 탐색 지도

최상위 내비게이션: Library(/components), Docs(/docs), Pricing(/pricing). 홈 히어로에는 라이브 Chat Composer와 Agent 카드 2개가 실시간 데모로 돈다.

- `/components` — 190개 카드 그리드. 상단 필터: New(38), Section(vs Categories), Style(Clean/Classic). 카드의 "2 styles" 배지는 Clean/Classic 쌍을 뜻하고, 핑크 볼트는 Pro를 뜻한다. 카드 클릭 → 상세.
- `/screens` — 62개 완결 앱 화면. App Shell Flat/Inset, AI Chat 계열 8종, Agent 계열 다수, Onboarding 5종, Settings 9종 등.
- `/blocks` — 16개 섹션 단위 블록. Settings 하위화면 6종이 블록으로 분류돼 있고, 나머지 10종은 대시보드·갤러리·미션 컨트롤 등.
- `/illustrations` — 31개 애니메이션 장면. Voice Orb, Voice Capture, Model Orbit 등 제품 내 임베드용.
- `/motion` — 11개 효과. WebGL 그라데이션 4종, Blur Crossfade, Number Ticker, Shimmer Loader, Text Reveal, Tilt Card 등.
- `/design-system` — Overview + Colors(28)·Typography(2)·Radius(3)·Shadows(2)·Spacing(7)·Motion(5)·Iconography(4)·Focus(1)·Layers(5) 하위 페이지.
- `/docs` — Introduction, Installation, Theming, Accessibility, Using with AI, Agent skills. 상세 페이지마다 When to use / Installation / Usage / Examples / API reference / Keyboard / Accessibility / Motion / Responsive / Related 순으로 같은 뼈대다.

상세 프리뷰 툴바에는 Preview/Code 탭, Style 선택, 라이트/다크 토글, 리셋, MCP, Copy가 있다. 프리뷰는 설치본과 동일한 소스를 실행하므로 키보드·모션을 그대로 시험할 수 있다(문서 명시).

## 2. 실측 토큰 (Clean 기본값)

출처: /design-system/colors·radius·shadows·spacing·motion·focus·layers, /docs/theming 토큰표, 컴포넌트 CSS fallback 값, computed style 교차 확인.

### 2.1 색상 (`--aui-*`, 36개)

| 토큰 | Clean | Classic | 용도 |
| --- | --- | --- | --- |
| --aui-font | Inter, InterVariable, ui-sans-serif, system-ui… | 동일 | 전체 글꼴 |
| --aui-font-mono | ui-monospace, SF Mono, Menlo… | 동일 | 코드·키·ID·숫자 |
| --aui-ink | rgba(0,0,0,.88) | #171717 | 본문·라벨·제목 |
| --aui-muted | rgba(0,0,0,.45) | #8f8f8f | 힌트·아이콘·보조 줄 |
| --aui-placeholder | rgba(0,0,0,.3) | #b5b5b5 | 플레이스홀더 |
| --aui-surface | #ffffff | #ffffff | 필드·카드 표면 |
| --aui-subtle | rgba(0,0,0,.03) | #f0f0f0 | 호버 워시·칩 채움 |
| --aui-overlay | #ffffff | #ffffff | 메뉴·팝오버·다이얼로그 |
| --aui-border | rgba(0,0,0,.08) | #e6e6e8 | 정지 헤어라인 |
| --aui-border-strong | rgba(0,0,0,.13) | #d4d4d8 | 호버·포커스·미체크 |
| --aui-primary | rgba(0,0,0,.88) | #171717 | 주 버튼·체크·스위치·전송 |
| --aui-on-primary | #ffffff | #ffffff | 주색 위 텍스트 |
| --aui-focus | rgba(0,96,226,.7) | 동일 | 포커스 링(3:1 이상 유지) |
| --aui-danger / soft | #c4320a / rgba(240,68,56,.1) | 동일 | 오류·파괴적 |
| --aui-warning / soft | #b25e00 / rgba(242,138,46,.12) | 동일 | 주의·대기 |
| --aui-success / soft | #1e8a4f / rgba(95,200,138,.14) | 동일 | 완료·연결·복사 |
| --aui-info / soft | #0070d6 / rgba(1,144,254,.1) | 동일 | 실행·라이브·정보 |
| --aui-blue | #0190fe | 동일 | 정보·실행·링크(차트) |
| --aui-green | #5fc88a | 동일 | 성공(차트) |
| --aui-amber | #e8b000 | 동일 | 대기·큐 |
| --aui-orange | #f28a2e | 동일 | 주의(차트) |
| --aui-red | #f04438 | 동일 | 위험(차트) |
| --aui-pink | #ee3e9e | 동일 | 카테고리 |
| --aui-purple | #a651f0 | 동일 | 종류(Beta 등) |
| --aui-teal | #13b3a0 | 동일 | 카테고리 |
| --aui-cyan | #14b3f0 | 동일 | 카테고리 |

다크 대응 fallback(컴포넌트 CSS에서 실측): surface #1c1c1e, overlay 계열 #171719~#1c1c1f, ink rgba(255,255,255,.9), muted .45~.62, placeholder .28~.30, border rgba(255,255,255,.08), blue #4fb0fe, focus rgba(77,141,255,.8), danger #ff8a7a, warning #ffb35c. 사이트 다크 토글 실측: body bg rgb(12,12,13), color rgb(237,237,237), `html.dark` 클래스.

### 2.2 Radius · Shadow · Spacing

| 토큰 | Clean | Classic |
| --- | --- | --- |
| --aui-radius-sm | 5px | 7px |
| --aui-radius | 7px | 10px |
| --aui-radius-lg | 10px | 16px |
| --aui-shadow-card | 0 0 0 .5px rgba(0,0,0,.06), 0 1px 1px -1px rgba(0,0,0,.1), 0 1px 2px rgba(0,0,0,.05) | 동일 |
| --aui-shadow-popover | 0 0 0 .5px rgba(0,0,0,.08), 0 8px 24px -6px rgba(0,0,0,.14), 0 2px 6px -2px rgba(0,0,0,.06) | 동일 |

실측 보정: 프리뷰 버튼 computed radius는 Clean 6px(`calc(var(--aui-radius,7px) - 1px)`), Classic 12px. 즉 토큰값과 렌더값이 1px 차이나는 파생 규칙이 곳곳에 있다(`calc(var(--aui-radius-sm,5px) + 1px)` 등). Freedive는 파생을 토큰에 흡수해 렌더 기준값으로 고정한다(§3).

Spacing은 2px 그리드: 2(짝) · 4(칩 아이콘-라벨, 메뉴 행) · 6(버튼 아이콘-라벨) · 8(기본 행 간격) · 12(행/필드 패딩) · 16(카드 패딩) · 24(섹션 간격). 컨트롤 높이는 Small 24 / Medium 28 / Large 32px로 통일하고, 터치(pointer: coarse)에서는 32~40px·16px 텍스트로 커진다. Freedive는 데스크톱 앱이라 터치 규칙은 HUD 태블릿 사용 시에만 적용한다.

### 2.3 Typography · Iconography · Focus · Layers

- 타이포: Inter 13px/20px가 본문 기준, 12px 메타, 11px 마이크로(Badge sm), 제목 600. 숫자·코드는 모노 + tabular-nums. 상세 H1 실측 32px/600/44px.
- 아이콘: HugeIcons Free, 1.5px 스트로크, 크기 12(캐럿)·14(미세)·16(기본)·20(빈 상태). 에이전트는 sparkles가 아니라 3x3 픽셀 마크로 고정. 색은 평소 muted, 호버/on에서 ink.
- Focus: `:focus-visible`에만 2px solid `--aui-focus`, 기본 offset 2px(밖), 스크롤 내 행·인테리어 셀은 -2px(안). 텍스트 필드는 링 대신 경계가 `--aui-border-strong`으로 굳는다.
- Layers: Dialog는 네이티브 `<dialog>` top layer + backdrop, 메뉴·팝오버·툴팁은 popover 속성 top layer, 토스트는 fixed, 컴포넌트 내부는 z 1~6, 페이지는 auto.

### 2.4 Motion 토큰

- `--aui-ease: cubic-bezier(0.22, 1, 0.36, 1)`, 팝 전용 스프링 `cubic-bezier(0.34, 1.56, 0.64, 1)`.
- 지속시간: Instant 120ms(호버·프레스) · Quick 160ms(페이드·툴팁·셰브론) · Standard 220ms(메뉴·팝오버·하이라이트 글라이드) · Calm 320ms(카드 모프·패널 리사이즈) · Slow 420ms(리스트 등장, 항목당 30~60ms 스태거).
- 패턴 5종: Rise(4px 아래서 페이드인), Pop(scale .86→1), Glide(하이라이트 이동), Sheen(로딩 빛 쓸기), Twinkle(에이전트 픽셀 대각선 웨이브). 컴포넌트당 눈길 끄는 모션은 최대 하나.
- `prefers-reduced-motion`에서는 이동을 끄고 페이드만 남긴다. 사이트는 탭 백그라운드에서 캔버스 애니메이션을 멈춘다.

## 3. Freedive 토큰 보정안 (tokens.css 개정 청사진)

현재 `src/renderer/src/styles/tokens.css`는 이미 --aui-* 별칭을 쓰지만 radius가 6/9/14로 affectUI와 어긋나고, app.css에 하드코딩 색·크기가 샌다. 아래로 고정한다. (이 문서는 청사진일 뿐, 코드 수정은 별도 작업이다.)

```css
/* Clean 렌더 기준값 (토큰 원값이 아닌 computed 결과에 맞춤) */
--aui-radius-sm: 5px;   /* 칩·태그·키·메뉴 행 */
--aui-radius: 7px;      /* 필드·버튼·셀렉트 (렌더 6px 파생 허용) */
--aui-radius-lg: 10px;  /* 카드·패널·메뉴·다이얼로그 (앱 카드는 12px까지 허용, §5) */
--fd-chip-h: 18px; --fd-control-sm: 24px; --fd-control-md: 28px; --fd-control-lg: 32px;
--fd-ease: cubic-bezier(0.22, 1, 0.36, 1);
--fd-ease-pop: cubic-bezier(0.34, 1.56, 0.64, 1);
--fd-dur-instant: 120ms; --fd-dur-quick: 160ms; --fd-dur-standard: 220ms;
--fd-dur-calm: 320ms; --fd-dur-slow: 420ms;
```

길칙:

- 상태색(accent azure)은 Orb·실행 중 링·포커스·링크에만. 기본 액션은 ink(#000 .88) 채움. 현재 UI의 `btn-azure` 남발을 줄인다.
- 글자 크기는 11/12/13/15/20만 쓴다. 10.5·11.5·12.5·13.5px를 전부 흡수한다(app.css에 10.5px 10회, 11.5px 25회, 12.5px 14회가 실측됐다).
- radius 999px는 배지·스위치·아바타·토글 트랙 전용으로 제한. 현재 999px 12회, 50% 12회를 감사한다.
- 다크는 토큰 단일 소스에서 파생. 하드코딩 #4cabff를 `--aui-blue` 다크값(#4fb0fe)으로 통일한다.

## 4. 전체 카탈로그 (310개)

분류 체계는 Introduction 문서의 Category표를 따랐다: Chat(10) · Agents(80+) · Cards · Text · Data display · Navigation · Buttons · Inputs · Feedback. 아래는 전수 목록이다. 무료/Pro 표기는 상세·카드 배지에서 확인한 것만 확정했고, 나머지는 "카드 배지 미확인"으로 뒀다(추정 금지).

#### Components (190)

- **AI Answer** `/components/ai-answer` — Streamed answer with source cards, citation chips that preview their source, copy, regenerate, feedback and follow-ups
- **Chat Composer** `/components/chat-composer` — Prompt composer with model picker, voice input, app connections and approval request
- **Thinking State** `/components/thinking-state` — AI working panel with a live timer, searched sources and thinking steps that appear one by one
- **Writing Assistant** `/components/writing-assistant` — AI chat card with a soft gradient glow, suggestions, streaming replies and live voice dictation
- **Thinking Loader** `/components/thinking-loader` — A small working pill for AI replies – an eight-ray spinner and a shimmering label that rolls through phases and settles on a check
- **Badge** `/components/badge` — A small status label that carries the color – six soft tones, a leading dot or icon, a live dot that pulses while something runs and a round count up to 99+
- **Avatar** `/components/avatar` — A person's picture or initials on a soft color of their own – rounded squares for workspaces, an agent's pixel mark, a status dot and an overlapping group ending in +N
- **Breadcrumb** `/components/breadcrumb` — Where a page sits and the way back up – links with quiet separators, the current page last, a long middle folded into a … menu, long names shortened with the full one on hover
- **Card** `/components/card` — The card every screen is built from – header with title, quiet line and an action, content and a footer, the whole card a click target and a gray fill when selected
- **Checkbox** `/components/checkbox` — A real checkbox with a label and a second line, a some-of-them state for Select all, an error and a card row – the check draws itself
- **Color Picker** `/components/color-picker` — A swatch button that opens a color card – saturation, brightness, hue and optional opacity, a hex field that also reads rgb(), and named presets
- **Date Picker** `/components/date-picker` — Pick one day in the Text Field's look – a month in a small card, today marked, days outside min and max or ruled out stay visible, full keyboard control and the locale's own week
- **Dropdown Menu** `/components/dropdown-menu` — Actions and choices behind any trigger – icons, shortcuts, checks, red items and submenus, a gliding highlight, type-ahead and the full menu keyboard
- **Pagination** `/components/pagination` — Pages of a long list – the range you see, previous and next, page numbers with … between them and rows per page, tabular numbers that keep the row still from 1 page to 10,000
- **Popover** `/components/popover` — A small floating card attached to its trigger – a title and quiet line, any content, flips to stay on screen, closes on a press outside or Escape and hands the focus back
- **Rating** `/components/rating` — Stars or thumbs up and down for an AI answer – hover previews, a press sets it and a second press clears it, arrows in one tab stop, read-only with halves ("4.5 out of 5")
- **Select** `/components/select` — Pick one option in the Text Field's look – icons and a second line per option, a gliding highlight, type-ahead and a list that never gets cut off
- **Switch** `/components/switch` — On or off for things that apply right away – label and second line, at the start or across a settings row, a thumb that stretches as you press it
- **Tag Input** `/components/tag-input` — Several values in one field as chips – paste a whole list, a check per value, duplicates flash, Backspace and arrow keys to edit
- **Text Area** `/components/text-area` — The multi-line twin of the Text Field – grows with the text, a character count, a button for more room and ⌘ Enter to send
- **Text Field** `/components/text-field` — One input for every form – label, hint and error in place, prefix and suffix, clear, show-password and copy buttons, a character count
- **Time Picker** `/components/time-picker` — A time of day you type or pick – a list every few minutes with a gliding highlight, 12 or 24 hours by locale, min and max, and typing that understands 930, 9:30 pm or 21.30
- **Combobox** `/components/combobox` — Pick one or many from a searchable, grouped list – chips with avatars, highlighted matches, create-on-the-fly and full keyboard support
- **Command Menu** `/components/command-menu` — Search and run anything from one field – tool actions with logos and ⌘1–⌘5, everyday commands with icons
- **Context Menu** `/components/context-menu` — The menu a right-click opens, right at the pointer – a long press on touch, Shift F10 from the keyboard, with icons, shortcuts, checks, red items and submenus
- **Date Range Picker** `/components/date-range-picker` — Presets and two calendars with a hover preview, comparison with the previous period or year, full keyboard control
- **Dropzone** `/components/dropzone` — Drag files in and watch them upload – fanning documents, colored type badges, progress with time left, errors with retry
- **Hover Card** `/components/hover-card` — A preview of what a link or name points to – opens after a short rest of the pointer or on keyboard focus, stays while you move into it, never on touch, flips to stay on screen
- **OTP Input** `/components/otp-input` — The verification code field done right – a gliding focus ring, paste and SMS autofill, a calm shake on errors and a morph into Verified
- **Segmented Control** `/components/segmented-control` — Switch between two to six options – a raised pill or underline that glides, stretches a little and can be dragged across, with icons, counts and badges
- **Stepper Form** `/components/stepper-form` — A multi-step flow for onboarding and setup – steps that fill and check off, sliding steps, a card that morphs to each step, inline validation and a success state
- **Toaster** `/components/toaster` — Calm toasts from anywhere – a stack that fans out on hover, promise toasts that morph from spinner to check, swipe to dismiss
- **Usage Meter** `/components/usage-meter` — Plan usage and AI credits – a stacked credits meter by category, daily sparkline, limits and a button that speaks up near the limit
- **Agent Activity Log** `/components/agent-activity-log` — Everything an agent did on a run as a log you read like a story – sub-agents branch off on their own lanes and merge back in, questions wait right in the log
- **Agent Board** `/components/agent-board` — Every agent you run, the projects they work on and what comes out of it on one board – a line for who worked where, and sign-offs waiting for you in red
- **Agent Branches** `/components/agent-branches` — One agent run that forks into sub-agents and joins back, drawn like a git graph – lanes curve out in their own colour, work runs in parallel, the lead waits at the join
- **Agent Checkpoints** `/components/agent-checkpoints` — An agent's run as a line of checkpoints, like git for agents – rewind to any of them and a new attempt branches out of it, while the one it left fades back but stays
- **Agent Consensus** `/components/agent-consensus` — Several agents answer the same question and you see where they agree – their lines swing over as they change their minds, and whoever still disagrees says why
- **Agent Crew** `/components/agent-crew` — A lead and its sub-agents as one live tree of cards – each card shows what the agent does right now, its context and tools, with handoffs running along the connectors
- **Agent Cursors** `/components/agent-cursors` — Agents working in a document like teammates in a multiplayer editor – live pointers with names, suggestions typed letter by letter and comments beside the page
- **Agent Finder** `/components/agent-finder` — A multi-agent run as a macOS Finder window – every agent a folder, every tool call a document, with Quick Look for what was sent and what came back
- **Agent Findings** `/components/agent-findings` — A swarm of agents checking something – one calm row per agent with its progress, and their findings sliding into a short feed as they're found
- **Agent Flame Graph** `/components/agent-flame-graph` — A multi-agent run's call stack as a flame graph – the orchestrator on top, then subagents and their LLM and tool calls, every block as wide as it took
- **Agent Fleet** `/components/agent-fleet` — Several agents side by side – each card sums up its sub-agents, and a click opens its tree to the right while the last one folds back into its card
- **Agent Graph** `/components/agent-graph` — Agents and the tools they call as a living network – a pulse along the link for every call and its answer, and agents that turn amber when they need you
- **Agent Handoff** `/components/agent-handoff` — A task passed from agent to agent like a relay – at every handoff what went along to the next one, and what got lost on the way
- **Agent Inbox** `/components/agent-inbox` — All your background agent tasks in one calm list – live status tags, filter tabs, and rows that unfold to the last steps with Approve, Reject, Retry or Open
- **Agent Issue Stack** `/components/agent-issue-stack` — Issues your agents found or are working on, one card at a time – kind, pull request, priority, users touched and the agent on it, as a stack or a cycling strip
- **Agent Lanes** `/components/agent-lanes` — Where every agent is right now – a live timeline with a lane per agent, tasks growing into “now”, hand-offs drawn between agents and approvals right on the block
- **Agent Ledger** `/components/agent-ledger` — Everything an agent changed in your systems, each change with an undo – pointing at Undo shows what builds on it and what can't be taken back
- **Agent Loop** `/components/agent-loop` — A run of agents working in steps – Plan, Build, QA, Review, Security – as a row of cards, with every time the run went back drawn as a counted arc underneath
- **Agent Mailroom** `/components/agent-mailroom` — Incoming mail, chats and tickets sort themselves – a dispatcher agent reads each one and sends it down a line to the team on your board that takes it, or to you when unsure
- **Agent Metro Map** `/components/agent-metro-map` — A multi-agent run drawn as a metro map – every agent a line, every step a station, lines meeting at an interchange where work is handed over, a train riding each one
- **Agent Monitor** `/components/agent-monitor` — One agent at work, as a card – its current step with a clock and the bill so far, the finished steps with each tool's logo, and the exact command when it needs your OK
- **Agent Org Chart** `/components/agent-org-chart` — An org chart of people and AI agents – people own agents, reporting lines run between them, and an escalation travels up to the person who owns the agent
- **Agent Overlap Map** `/components/agent-overlap-map` — Where the work of people's AI agents collides – every agent a chip, every open conflict a badge with a curve to each agent involved, ranked by how urgent it is
- **Agent Queue** `/components/agent-queue` — The work waiting for your agents, and how fast it moves – jobs glide into worker slots and land in Done or Failed, while a depth chart shows the backlog build up and drain
- **Agent Recap** `/components/agent-recap` — What the agents did while you were away – the night as a small chart with a peak per event, then a board of what needs you, what failed and what's done, acted on right on the card
- **Agent Roadmap** `/components/agent-roadmap` — What your agents work on over the coming weeks and months, as lanes on a calendar – progress in each bar and how much later work will land than planned
- **Agent Router** `/components/agent-router` — A router agent sorting incoming requests to the agents that handle them – a light runs to the chosen agent with a confidence, and unsure requests go to a person
- **Agent Sequence** `/components/agent-sequence` — One agent run as a sequence diagram – a lifeline for you, every agent and every tool, with calls solid, replies dashed and parallel or retried messages in frames
- **Agent State Machine** `/components/agent-state-machine` — One agent as a state diagram – every state a card, every transition a line with a count of how often the run took it, retries as loops and the current state glowing
- **Agent Steering** `/components/agent-steering` — Steer an agent while it works – queue a note for the next step and watch it glide into the plan when the agent picks it up, or interrupt right away
- **Agent Time Split** `/components/agent-time-split` — Where an agent's time went – working, tool calls, waiting on you and idle – as a strip of thin ticks under the total, with every part's time and share below
- **Agent Timing** `/components/agent-timing` — An agent run as a timing diagram – a signal line per agent that steps up when it thinks or calls a tool, with hand-offs drawn straight between rows
- **Agent Trail** `/components/agent-trail` — The steps an agent works through, as one quiet trail – done steps with their time, the current one branching into live sub-steps, approvals waiting with a dashed ring
- **Agent Tree** `/components/agent-tree` — Who started whom – an orchestrator and its sub-agents as a live tree, with status, cost and time on every card, costs rolling up each branch, and branches that fold to one line
- **Agent Workbench** `/components/agent-workbench` — One agent at work: the person who asked, the agent with a work area, the files it was given and its tools as cards, joined by soft connectors with a light on the one in use
- **Approval Gates** `/components/approval-gates` — The approval requests of an agent run as a stack of cards – the one to decide now on top with the diff or arguments, approve, reject or change it, then the next rises
- **Autonomy Dial** `/components/autonomy-dial` — How much an agent may do on its own – a three-stop dial, and its real actions gliding between “Runs on its own” and “Asks you first”, with a lock for what always asks
- **Away Summary** `/components/away-summary` — The “While you were away” card for a chat thread – how long you were gone, what needs you, what failed and what's done, with one action per row
- **Belief Trail** `/components/belief-trail` — Watch an agent change its mind source by source – every source it reads pulls a trail toward yes or no, until it lands on a verdict with how sure it is
- **Blocked on You** `/components/blocked-on-you` — Where your agents waited on you today – lanes of their work with every wait for your approval as a pink stretch that grows until you answer
- **Calendar** `/components/calendar` — Your meetings by day, week, month or year like a desktop calendar – soft tinted cards with the people and a join link, a line for now and a side panel for the day
- **Case Model** `/components/case-model` — An open case worked by agents and people as a CMMN case plan – stages, tasks that start once their entry criterion holds, optional tasks someone has to plan, milestones
- **Cited Answer** `/components/cited-answer` — An AI answer wired to its sources – point at a citation to light up its sentence and source, click to unfold the quoted passage with the matching words marked
- **Code Block** `/components/code-block` — Code to read and copy – a header with the file name or language and a copy button, line numbers, highlighted lines, long lines that scroll inside and a small built-in colorizer
- **Collaboration Stream** `/components/collaboration-stream` — What agents actually say to each other – a quiet chat showing who each message is from and for, handoffs and questions for you tagged, files as chips and a composer with @
- **Compact Breakdown** `/components/compact-breakdown` — A total split into its parts in one small card – numbers roll, the bar glides and the ranked rows trade places when the period changes
- **Computer Use** `/components/computer-use` — NewAn agent working in a browser while you watch – its cursor glides from field to field, the step it is on shimmers below, and Take over hands you the screen
- **Conflict Radar** `/components/conflict-radar` — Agents on their own branches at once, and where they collide – a row per file, a column per agent, each one's way in a sentence to pick from, and Merge once all are settled
- **Context Compaction** `/components/context-compaction` — An agent's context window filling up and being compacted – a bar of slices as wide as their tokens, folding into one summary row, or by hand with Compact now
- **Context Map** `/components/context-map` — What fills an agent's context window, as a living treemap – system prompt, tools, memory, files and chat as tiles that glide as it grows, and compaction squeezing old turns
- **Context Relay** `/components/context-relay` — NewAn agent working through its task queue until its context window runs full, then handing the rest to a fresh instance with a short handoff note
- **Context Window** `/components/context-window` — What fills the model's context, as a field of cells – hover a part to light it up, remove files, and compact the conversation while its cells shimmer and clear
- **Cost Waterfall** `/components/cost-waterfall` — Where the money and tokens of an agent run go – every LLM call, tool call and sub-agent as a waterfall step, the most expensive on top, with a switch between cost and tokens
- **Critical Path** `/components/critical-path` — An agent run's spans on a timeline, one lane per agent – the critical path that decides when the run ends in full tint, and drag a span to see a what-if
- **Decision Card** `/components/decision-card` — An agent's question, asked the way Claude asks one – its own card above the chat composer with numbered options, Approve / Decline, previews and a row for your own words
- **Decision Loop** `/components/decision-loop` — How an AI decision becomes an action – the event, the model's typed choice and score, plain-code rules that tick or cross, then the action or a person, and back to learn
- **Decision Pipeline** `/components/decision-pipeline` — One request through a chain of small, typed model calls – extract, check, infer, route – with each value travelling on the line to the next and what the run cost
- **Decision Table** `/components/decision-table` — An agent deciding by a DMN decision table – the request on top, rules below checked row by row until the matching rule lights up with its outputs
- **Decision Tree** `/components/decision-tree` — An agent stuck on a decision lays out its options as a tree – consequences of each branch, risky ones marked, its pick highlighted – and you choose a path or write your own
- **Deep Research Progress** `/components/deep-research-progress` — An agent researching a question – the sources it finds on the left, the report taking shape section by section on the right, a line running from each source to the section it feeds
- **Delegate Board** `/components/delegate-board` — Hand work to your agents by dragging it onto them – each agent previews its new “busy until” time, or switch to Auto and every new task goes to whoever is free first
- **Dialog** `/components/dialog` — A modal window on a dimmed backdrop – content that scrolls under a fixed header and footer, focus kept inside, a sheet on phones, and an AlertDialog to confirm with a red button
- **Experiment Card** `/components/experiment-card` — An A/B test in two lines that quietly unfolds on hover – variants linked to a tiny chart, a metric switch with rolling numbers, and a winner you pick with a click
- **Extraction Review** `/components/extraction-review` — Checking what an agent pulled out of documents – every field shows where it came from, and a wrong lookup becomes a failure case the agent learns from
- **Fallback Chain** `/components/fallback-chain` — One request finding a model that answers, as a flow diagram – it branches to each model in fallback order, failed branches break red, the one that answers runs on to the response
- **Fan-out Grid** `/components/fan-out-grid` — One agent hands a big job to many workers – every task a cell on a live grid that fills in as they get through it, with retries, failures, cost and the time left
- **Feedback Memory** `/components/feedback-memory` — See how an agent turns your corrections into rules it keeps – every piece of feedback joins the rule it became, and new rules wait for you to keep or forget them
- **Form Field** `/components/form-field` — The frame around any control – label with a required mark or Optional, a hint, an error in its place and a count, all wired up with ids and aria
- **Guardrail Funnel** `/components/guardrail-funnel` — The guardrails an agent's traffic passes through, as a funnel – input check, PII redaction, tool allowlist, output check – with how many each stage stopped and what it caught
- **Handoff Relay** `/components/handoff-relay` — One task passed from agent to agent like a baton, played back live – every agent a tile with its pixel mark that fills in as the baton travels, and a log of the run
- **Handoff Swimlanes** `/components/handoff-swimlanes` — Who does what in an agent run, and where work changes hands – a lane per person, agent and tool, handoffs as arrows, approvals as diamonds you can approve in place
- **Inference Trace** `/components/inference-trace` — NewOne request to a local model as a waterfall – loading, prefill, decode and streaming on one time axis, with time to first token and tokens per second
- **Integration Picker** `/components/integration-picker` — Integrations page of a command menu – search, a list of services and the picked one with its connection on two tiles
- **Integration Settings** `/components/integration-settings` — Settings card for a connected service – on/off switch, API key, validated site address, time zone and a save bar
- **Judge Bracket** `/components/judge-bracket` — How an LLM judge picks the best of several attempts, as a tournament – two answers at a time, the preferred one moves on, and every match opens both side by side with why
- **KPI Chart** `/components/kpi-chart` — Metric card with a multi-line chart and a tooltip that follows the pointer
- **Latency Range** `/components/latency-range` — How fast an agent answers, hour by hour, like a blood-pressure chart – every hour as a bar from p50 to p95, pink above the target, the latest large and in blue
- **Memory Graph** `/components/memory-graph` — An agent in the middle with what it remembers and the tools it can reach in a ring around it – every memory a card with its source, a light running to each tool it uses
- **Memory Panel** `/components/memory-panel` — What the assistant remembers about you, grouped and editable – a master switch, category filters, and on every memory edit in place, pause or forget with Undo on the tray
- **Message Actions** `/components/message-actions` — The quiet bar under an AI message – copy turns into a check, regenerate spins and unfolds a version switcher, thumbs pop and ask why, read aloud becomes a tiny equalizer
- **Metering Chart** `/components/metering-chart` — Usage per day as soft gradient bars drifting from blue to lilac, with a live bar for today that keeps growing, a Real-time badge and rolling totals
- **Model Fit** `/components/model-fit` — NewWhich local open-weight models run on your machine – how much memory each needs, and switching the quantization recolors which ones fit
- **Model Picker** `/components/model-picker` — The model menu of an AI chat – point at a model and its speed, quality and cost bars fill, switch on extended thinking and its effort unfolds, with first-token time and price
- **Model Pull** `/components/model-pull` — NewA local model downloading like ollama pull, only calmer – each layer fills its own bar with speed and time left, then the digests are checked and it loads until Ready
- **Model Router** `/components/model-router` — How a gateway splits its traffic across AI models – streaks of light into each model's line, as wide as its share; pick Cost, Balanced or Quality and the split and price change
- **Model Usage** `/components/model-usage` — How much each AI company's models were used – one stacked bar per company with a segment per model, switch between tokens, cost and requests, and see what it all went into
- **Number Input** `/components/number-input` — A field for one number – − and + that repeat while held, arrow keys and Page Up / Down, min, max and step, a unit like tokens or %, formatted for the locale
- **Parallel Attempts** `/components/parallel-attempts` — An agent tries the same task several ways at once and the best one wins – every attempt races as a row with its model and live bar, gets a score, and the best is picked
- **Permission Request** `/components/permission-request` — An agent asks for one specific right – who, why and exactly what will happen – and you allow it once, for an hour or always; then it folds into one line with Revoke
- **Petri Net** `/components/petri-net` — Agents working in parallel and waiting on each other, as a Petri net – tokens in places, steps that fire only when every input is ready, a person's step waiting for approval
- **Plan vs Actual** `/components/plan-vs-actual` — An agent's plan against what really happens – every step's bar grows over its dashed planned ghost, overruns turn amber, and the expected finish moves away from the planned one
- **Profile Menu** `/components/profile-menu` — Account card with the signed-in user, menu actions and profile setup progress
- **Project Card** `/components/project-card` — A two-line project summary that quietly unfolds on hover – a progress ring with one segment per subtask, a people filter and a status picker, all linked by hover
- **Prompt History** `/components/prompt-history` — A chat's prompts on a rail like git – edit any of them and a new version branches out right there, while the one you left fades back but stays
- **Prompt Library** `/components/prompt-library` — Saved prompt templates with variables – type straight into the sentence, watch the finished prompt assemble below, and use it once every variable is filled
- **Reasoning Summary** `/components/reasoning-summary` — How an agent spent its time on one answer, in one small card – a bar with a segment per step, the time per kind, the models that took part and the sources it searched
- **Repo Map** `/components/repo-map` — A codebase as a treemap with coding agents working on it – every file a tile as large as its lines, each agent hopping from file to file and coloring what it edits
- **Rerank List** `/components/rerank-list` — What a search found for a question and what a reranker kept – each chunk with its similarity and relevance, and a line that cuts off what goes into the prompt
- **Review Center** `/components/review-center` — A focused workspace for what your agents want to do – the queue sorted by risk, one item at a time with the shaky spans marked, and Approve, Edit, Reject and Skip on single keys
- **Rewind Branches** `/components/rewind-branches` — An agent run with checkpoints, drawn like a git graph – rewind to one and the run forks into a new attempt while the old future stays as a gray dashed line
- **Root Cause Tree** `/components/root-cause-tree` — How an agent finds out why a run failed, as a fault tree – it checks one hypothesis after another, rules some out, confirms the cause, and the way up to the failure lights up
- **Run Transit** `/components/run-transit` — An agent carrying a job from one place to another like a flight on its way – where it comes from, where it goes, the time left and a bar its pixel mark rides on
- **Run Window** `/components/run-window` — When an agent may run, as a block on a time ruler with its pixel mark and a thin line for now – drag the window or its grips to move it
- **Running Now** `/components/running-now` — A live status of background agent tasks for a header or sidebar – one quiet pill that opens into the tasks with their steps, Pause and Resume, and Open on the ones waiting for you
- **Scheduled Runs** `/components/scheduled-runs` — Agent tasks sorted into a week of sessions – each session has a usage limit, small tasks fill the gaps and big ones are split across sessions
- **Self-Review Loop** `/components/self-review-loop` — An agent that critiques and rewrites its own work until it passes – every round a turn of a spiral winding in, the score rising in the middle
- **Source Map** `/components/source-map` — What a model pulled out of a document, with a line from every typed field to the words it came from – and "Not in input" where it would otherwise have to guess
- **Stat Card** `/components/stat-card` — One number with its label, how it changed – green or red, lower can be better – and room for a chart below or beside it; numbers roll, the card can be a link
- **Taint Flow** `/components/taint-flow` — NewHow a prompt injection spreads through an agent run – a sequence diagram where everything touched by untrusted content turns red until a guardrail stops it
- **Threat Model** `/components/threat-model` — Where an agent's data goes, as a data-flow diagram with trust boundaries – every flow says what it carries, and personal data leaving unredacted turns red with its fix
- **Tips Panel** `/components/tips-panel` — Grid of short tips with one action each – taken tips turn into a done state
- **Token Budget** `/components/token-budget` — How many tokens an agent's runs take against a limit – the average per run large, every run as a bar in its model's color, the part above the limit in pink
- **Token Flow** `/components/token-flow` — Where an agent's tokens and cost go, as a Sankey diagram of cards – system prompt, tool results and memory flow into the models and on into answered, retried or cancelled
- **Token Forecast** `/components/token-forecast` — What your agents used week by week and where it's heading – the line turning pink once a model joined, and a fan of the likely and possible forecast
- **Tool Access Map** `/components/tool-access-map` — An agent in the middle with every tool it can reach around it – which ones it used, which failed and which it calls right now; open a tool for its calls and replay one on its own
- **Tool Activity** `/components/tool-activity` — Which tools an agent used, day by day, as a field of dots – each lights up in its tool's color, the stronger the busier, with today's calls and the total on top
- **Tool Call Card** `/components/tool-call-card` — An agent's tool call in one line – live timer, status and summary, folds open to highlighted arguments and result with copy, retry on errors and a group that sums them up
- **Tool Calls Network** `/components/tool-calls-network` — Every LLM and tool call of an agent run as rows, like the Network tab of DevTools – a waterfall per call, filters, sorting, and each call's request, response and retries as JSON
- **Tooltip** `/components/tooltip` — A small dark label for one control – shows on hover after a short wait and at once under keyboard focus, neighbours follow instantly, an optional shortcut inside, flips on screen
- **Trace Waterfall** `/components/trace-waterfall` — Where the time and money of an agent run go – every LLM call, tool call and sub-agent as a bar on a live timeline, with cost per step and the slowest call marked
- **Trend Chart** `/components/trend-chart` — The chart on its own for any card or layout – line, area, bars or a sparkline from the same data, with a tooltip and this period against the last
- **Voice Session** `/components/voice-session` — A live voice call with an agent – both voices as audio waves with the pause between them measured, the words as they are spoken, voice-to-voice latency split up against a budget
- **Workflow Run Timeline** `/components/workflow-run-timeline` — NewThe runs of an automation on a time axis – each run a track with its phases as colored segments, a now line, and the approvals still waiting on a person
- **Approval Card** `/components/approval-card` — An agent asks before it acts – risk badge, preview, Approve and Deny with shortcuts, a pausing countdown, and a smooth morph into a resolved row
- **Breakdown Chart** `/components/breakdown-chart` — Stacked bar chart with measure, slice and segment pickers, a hover breakdown and a linked table
- **Button** `/components/button` — Primary, secondary, ghost and destructive buttons with icons, sizes and a shimmering loading state
- **Data Table** `/components/data-table` — Spreadsheet-style table: select cells and ranges, edit in place, copy and paste, undo and sort
- **Filter Menu** `/components/filter-menu` — Grouped filters with removable chips, collapsible checkbox groups, Clear all and full keyboard control
- **Flow Builder** `/components/flow-builder` — An automation drawn as a top-down flow you build in place – a + on every line adds a step, If / else forks into named paths, and a test run sends a light down the line
- **Reaction Bar** `/components/reaction-bar` — Like, comment, repost and share in one pill – icons pop and fill, counts roll in digit by digit
- **Response Stream** `/components/response-stream` — One agent answer through every state – words streaming in, stopped and continued from the exact word, failed and retried from there, done – with steer and queued messages
- **Run Controls** `/components/run-controls` — Every control a running agent needs, in one composer – stop it, resume from the word it stopped at, retry, steer it mid-answer or queue what's next, with Chat or Act
- **Skeleton** `/components/skeleton` — Gray shapes in the exact size of the content they stand in for – a soft sheen sweeping across all of them, and a Loading wrapper that fades in late so fast loads never flash
- **Smart Recommendation** `/components/smart-recommendation` — Suggestion card with a confidence signal, alternatives to switch to and accept with undo
- **Spinner** `/components/spinner` — A small turning arc for work that runs right now – a faint ring in the text color, any size, inside a button or a status row, announced only when it has a label
- **Agent Plan** `/components/agent-plan` — An agent's step-by-step plan to review before it runs – rename, drag to reorder, remove or add steps, then watch each one run with live timers and retry from a failed step
- **Billing Schedule** `/components/billing-schedule` — Build a billing phase – start date, duration, products with repeats and timing, discount, minimum and live totals
- **Change Summary** `/components/change-summary` — What moved since last time – one metric per row with a colored trend
- **Comments Panel** `/components/comments-panel` — Comment feed with filters, runnable /edit commands, resolve and a composer
- **Commit Trail** `/components/commit-trail` — One line per commit on a blue trail – message, a colored tag for the kind of change and how long ago, open for who wrote it, and merges that fold the commits they brought in
- **Email Draft** `/components/email-draft` — Agent-written email for review – switch recipient and tone, edit inline, remove the attachment, send or discard with undo
- **Icon Button** `/components/icon-button` — A square button that is only an icon – ghost, outlined or solid, two sizes, a pressed state for toggles and its label as the tooltip
- **Progress Tracker** `/components/progress-tracker` — Onboarding checklist with an animated progress bar, ticks that draw themselves and auto play
- **Tree View** `/components/tree-view` — A nested list of folders and files or any hierarchy – branches that open with a chevron, indent guides, one selected row, and arrow keys and type-ahead as in a WAI-ARIA tree
- **Comment Thread** `/components/comment-thread` — One comment with replies – an assistant reports what it did, folds open details and answers @mentions
- **Inline Diff** `/components/inline-diff` — AI edits to prose shown inline – struck and added words you accept or reject one by one, with keys, a popover and undo
- **Separator** `/components/separator` — A thin line between groups – across or upright between tools, an optional word in its middle like "or" or "Earlier", decorative or a real separator for screen readers
- **Setup Guide** `/components/setup-guide` — Onboarding panel with a progress bar and collapsible task groups that strike through when done
- **Toggle Group** `/components/toggle-group` — A row of toggle buttons – several on at once or one that can be cleared, labels or icons, a tray or separate chips, one tab stop with arrow keys
- **Decision Inbox** `/components/decision-inbox` — Open decisions with two quick answers each – answered ones confirm and fold away
- **Kbd** `/components/kbd` — A key chip for shortcuts – one key or a combo in one chip, ⌘ on a Mac and Ctrl elsewhere from a single mod key, spelled out for screen readers
- **Scroll Area** `/components/scroll-area` — A box that scrolls the browser's own way with a slim scrollbar of its own – it shows on hover and while scrolling, with a draggable thumb, both directions and soft fades
- **Diff Timeline** `/components/diff-timeline` — What an agent changed in a pull request, edit by edit – lines added and removed as two lines laid over each other, a diff bar per file, and every edit's diff on hover
- **Notification Stack** `/components/notification-stack` — Notice cards stacked behind each other – dismiss the front one to reveal the next
- **Rate Limit Planner** `/components/rate-limit-planner` — Plan when your agents run so they stay under the API's rate limit – the day's load as a line chart, one row per run to drag; Spread out lowers the peak, overflow hatched red
- **Resizable** `/components/resizable` — Panes side by side or stacked with a line between them you can drag – sizes in percent, minimum and maximum sizes, panes that fold away, and full keyboard control on the handle
- **Empty State** `/components/empty-state` — What a list, table or panel shows while it has nothing yet – an icon on a soft tile, a title, one line and a button for the first step, framed or bare

#### Screens (62)

- **App Shell Flat** `/screens/app-shell-flat` — The App Shell laid flat – gray sidebar, an edge-to-edge page and the work area beside it, split by single hairlines
- **App Shell Inset** `/screens/app-shell` — Collapsible sidebar with workspace, menu, projects and account, and a resizable work area on the right – tools, browser and suggested sources – the frame every screen sits in
- **AI Chat / Start** `/screens/assistant-home` — AI assistant start page: greeting, prompt box with tools, connected apps and suggestions
- **AI Chat / Overview** `/screens/assistant-overview` — The AI workspace start page with your numbers under the composer – activity day by day, recent chats, usage, the files it made and this month against the last
- **AI Chat / Agents** `/screens/agent-chat` — Chat with an orchestrating agent, the agents at work, and a brief to fill in beside it
- **AI Chat / Double Sidebar** `/screens/agent-chat-rail` — A plain assistant chat with web search in a double sidebar, like Codex and ChatGPT – icons on the page, the chats with a project switcher, and what it found on the right
- **AI Chat / Progress** `/screens/agent-chat-progress` — A plain chat with what the assistant is doing beside it, part of the page – its progress step by step, what it made, and the uploads, apps, web search and skills it used
- **AI Chat / Run** `/screens/agent-run` — One autonomous agent run: the plan ticking through its steps, the tool calls, an approval it waits on and the draft it wrote
- **Folders / Overview** `/screens/files` — Folder overview with tabs, search, sort, grid/list toggle and file templates
- **Folders / Detail** `/screens/folder` — Inside one folder: breadcrumbs, file cards with previews, and an empty state
- **Integrations** `/screens/integrations` — Projects
- **AI Chat / Revenue Analyst** `/screens/ai-chat-revenue`
- **AI Chat / Spend Planner** `/screens/ai-chat-spend`
- **AI Chat / Agent Run** `/screens/ai-chat-agents`
- **AI Chat / Workflow Builder** `/screens/ai-chat-workflow`
- **AI Chat / Fix Connection** `/screens/ai-chat-connection`
- **CRM** `/screens/crm`
- **Kanban Board** `/screens/kanban` — Integrations
- **Workflow Builder** `/screens/workflow-builder` — Prompt Explorer
- **Agent / Orchestration** `/screens/agent-orchestration`
- **Agent / Thread** `/screens/agent-thread`
- **Agent / Tool Calls** `/screens/agent-tool-calls`
- **Agent / Inbox** `/screens/inbox`
- **AI Search / Prompt Explorer** `/screens/prompt-explorer`
- **Agent / Roadmap** `/screens/agents-roadmap`
- **Agent / Executions** `/screens/agent-executions`
- **Agent / Inbox Board** `/screens/agent-inbox-board`
- **AI Search / Regions** `/screens/brand-regions`
- **Agent / Step Inspector** `/screens/agent-step-inspector`
- **Agent / Guardrails** `/screens/agent-guardrails`
- **Agent / Model Usage** `/screens/agent-analytics`
- **Agent / Workload** `/screens/agent-workload`
- **Agent / Investigation** `/screens/agent-investigation`
- **Agent / Releases** `/screens/agent-releases`
- **Agent Run / Handoffs** `/screens/agent-handoffs`
- **Schedule** `/screens/schedule` — d maintenance
- **Agent / Agents** `/screens/agents`
- **Agent / HQ** `/screens/agent-hq`
- **Agent / Run Detail** `/screens/agent-run-detail`
- **Agent / Tasks** `/screens/agent-tasks`
- **Agent / Memory** `/screens/agent-memory`
- **Agent / Permissions** `/screens/agent-permissions`
- **Agent / Usage** `/screens/agent-usage`
- **Agent / Activity** `/screens/agent-activity`
- **Agent / Schedules** `/screens/agent-schedules`
- **Agent / Skills** `/screens/agent-skills`
- **Analytics** `/screens/analytics`
- **Onboarding** `/screens/onboarding` — panel with a progress bar and collapsible task groups that strike through when done
- **Onboarding / Website** `/screens/onboarding-website`
- **Onboarding / Brand** `/screens/onboarding-brand`
- **Onboarding / Tone** `/screens/onboarding-tone`
- **Onboarding / Ready** `/screens/onboarding-ready`
- **Evals** `/screens/evals`
- **Settings / Preferences** `/screens/settings-preferences`
- **Settings / Notifications** `/screens/settings-notifications`
- **Settings / Privacy** `/screens/settings-privacy`
- **Settings / Billing** `/screens/settings-subscription` — Billing in the settings: the plan with the upcoming bill and usage, plans with monthly or yearly pricing and an add-on, billing address and card, invoices and cancel
- **Settings / General** `/screens/settings-general` — Workspace settings with a settings sidebar: icon, name and address as rows, a company context for the assistant and a danger zone that asks for the name
- **Settings / Profile** `/screens/settings-profile` — Profile settings with a settings sidebar: picture, name, role and email as rows, time preferences, personal context for the assistant and the password
- **Settings / Teams** `/screens/settings-members` — Members and teams in the settings: seats at a glance, search, role filter, export and invite, members with role, plan and usage, bulk changes, and teams
- **Settings / Models** `/screens/settings-models` — Model settings with a settings sidebar: default chat and image models, every provider's models grouped by hosting region with a switch each, custom endpoints and your own API keys
- **Settings / Security** `/screens/settings-security` — Security settings with a settings sidebar: email domains to verify, sign-in rules with SSO and two-step verification, an IP allowlist and a danger zone that signs everyone out

#### Blocks (16)

- **Client Context** `/blocks/client-context` — A client workspace with live numbers and a shared context timeline – switch clients, search, filter and add notes or files
- **Invoice & Credit Note** `/blocks/invoice-credit` — An invoice and its credit note stacked like paper – switch between them, pick lines to credit, adjust amounts and issue
- **Logo Marquee** `/blocks/logo-marquee` — The endless “Trusted by” strip – a seamless loop that eases to a stop on hover, scrubs with inertia and lifts the hovered logo to colour
- **Metrics Dashboard** `/blocks/metrics-dashboard` — Sales overview – KPI cards pick the metric, one Trend Chart switches between area and bars, with top products and channels – built from Stat Card and Trend Chart
- **Pricing Plans** `/blocks/pricing-plans` — Pricing section with a monthly / yearly switch, three plan cards and collapsible details
- **Task Board** `/blocks/task-board` — Kanban board with drag and drop, quick add, a detail panel, search, label filters and a compact view
- **Testimonial Wall** `/blocks/testimonial-wall` — The landing-page wall of quotes – columns that scroll endlessly in opposite directions, ease to a stop on hover and scrub with inertia
- **Agent Overview** `/blocks/agent-overview` — One agent's dashboard from the six agent chart cards – what it did, what it costs, how fast it is, what it's doing now and when it runs next
- **App Directory** `/blocks/app-directory` — Browse, search and connect integrations – categories, filters and app cards with a connect flow
- **KPI Board** `/blocks/kpi-board` — The top of a dashboard – three trend cards, an overview chart that compares this period with the last, and a focus card; every number rolls when the range changes
- **Run Inspector** `/blocks/run-inspector` — One agent run on one screen – who started whom as a live tree, every agent's calls as small bars on its card, and a click opens a call with its error right under it
- **Revenue Chat** `/blocks/revenue-chat` — A chat that answers with charts, on its own – KPI cards, a trend against last year, a split by region or a forecast; drag across a line or click a bar to ask about just that part
- **Agent Gallery** `/blocks/agent-gallery` — Slim gradient panels with one open product screen in the middle – pick a panel and it glides open
- **Mission Control** `/blocks/mission-control` — All agents at a glance – what happened since you looked on top, who runs under whom in the middle and what needs you on the side, with one filter for all three
- **Mission Timeline** `/blocks/mission-timeline` — All agents at a glance on one clock – what happened since you looked, every agent on its own lane and what needs you on the side, with one filter for all three
- **Live Session** `/blocks/live-session` — Work with a team of agents while they work – their conversation in the middle, the team's plan ticking off beside it and the shared context under it

#### Illustrations (31)

- **Cover Flow** `/illustrations/cover-flow` — Browse covers in 3D – drag, flick or scrub the row, it springs to the nearest cover; images drift in their frames over a soft reflection
- **Frost Cloud** `/illustrations/frost-cloud` — A frosted white cloud with eyes cut out of it, on a blue or red-orange sky – it floats, turns to look around, blinks, follows the pointer and bounces with a wink when clicked
- **Glow Cloud** `/illustrations/glow-cloud` — A glowing cloud with eyes in red-orange or blue – it floats, turns to look around, blinks, follows the pointer and bounces with a wink when clicked
- **Glow Keyboard** `/illustrations/glow-keyboard` — AI chat input that types itself over a glass keyboard – every key press sends a wave up the gradient floor
- **Integration Beam** `/illustrations/integration-beam` — Your product between the tools it connects – light pulses flow along curved beams, hover to focus a tool, click to pause it
- **Logo Cluster** `/illustrations/logo-cluster` — Your mark on a white disc in the middle – company logos bounce out of it and settle around it
- **Model Orbit** `/illustrations/model-orbit` — AI model makers evenly around a slanted track – app tiles leaning back with it and blue beams arcing to a hub with the agent's pixel mark; point at a logo for its name
- **Model Wheel** `/illustrations/model-wheel` — AI model names on a turning drum – the rows bend away at the edges and each model lands on a soft gray fill
- **Project Flow** `/illustrations/project-flow` — Animated scene of a client task branching into subtasks, notes and assigned roles
- **Agent Mode** `/illustrations/agent-mode` — A close crop of a chat composer on a soft gradient, where a cursor comes over to switch on the Agent pill and the placeholder turns into a task
- **DACH Region** `/illustrations/region-dach` — DACH map with fading neighbours and a pastel band along the border, switchable to the US, China, India, Brazil or Japan
- **Empty Calendar** `/illustrations/empty-calendar` — Stack of calendar cards marked empty, fanning out on hover
- **Inspect Agent Card** `/illustrations/inspect-agent-card` — An agent card seen like a selection in a design tool –
- **Inspect Composer** `/illustrations/inspect-composer`
- **Integration Flow** `/illustrations/integration-flow`
- **Model Menu** `/illustrations/model-menu`
- **Progress Pill** `/illustrations/progress-pill`
- **Voice Capture** `/illustrations/voice-capture`
- **Voice Orb** `/illustrations/voice-orb`
- **Tab Overload** `/illustrations/tab-overload`
- **World Map Continental** `/illustrations/world-map`
- **Ghosted Chat** `/illustrations/ghosted-chat` — Unanswered chat messages marked as read, with a thumbs-down reply on hover
- **Lead Sourcing** `/illustrations/lead-sourcing` — ChatGPT tile linked to Gmail and Grok, with a shine running along the connection
- **Enrichment Orbit** `/illustrations/enrichment-orbit` — Grok tile inside two rings with comets and data nodes orbiting around it
- **Outreach Branches** `/illustrations/outreach-branches` — Lines branching out to Gmail, Slack and Notion with colored pulses flowing down
- **Glass Folder** `/illustrations/glass-folder` — Glassy blue folder with documents behind a frosted pocket that tips open on hover
- **Side Folder** `/illustrations/side-folder` — Glassy blue folder on its side, documents sliding out to the right as the pocket swings open on hover
- **Team Invite** `/illustrations/team-invite` — Connected teammates – a cursor drags a new one into the empty slot, the line turns solid and they go online
- **Layer Stack** `/illustrations/layer-stack` — Isometric stack of five layers with a list beside it – the chosen entry lifts its layer out in color
- **Agent Team** `/illustrations/agent-team` — A prompt types itself and branches out into three agents, each with a role and overlapping tool logos
- **Integration Grid** `/illustrations/integration-grid` — Honeycomb-like wall of integration logos around a bright centre tile with your product mark, fading out toward the edges

#### Motion (11)

- **Apricot Gradient** `/motion/apricot-gradient` — A warm, glowing backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Blur Crossfade** `/motion/blur-crossfade` — Swaps content with a soft blur while the box glides smoothly to the size of what comes next
- **Gradient Floor** `/motion/gradient-floor` — A blurred colour gradient that glows up from the bottom edge – two layers that drift and morph
- **Gradient Text** `/motion/gradient-text` — Letters cut from a liquid, ever-flowing gradient – the color sweeps across the word the first time it's seen
- **Grid Background** `/motion/grid-background` — A fine line grid that drifts slowly behind your content and fades out towards the edges
- **Iris Gradient** `/motion/iris-gradient` — A soft, dreamy backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Lagoon Gradient** `/motion/lagoon-gradient` — A calm, watery backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Number Ticker** `/motion/number-ticker` — Odometer-style numbers – every digit rolls to its new value and counts in from zero when it scrolls into view
- **Shimmer Loader** `/motion/shimmer-loader` — Skeleton blocks that share one soft light sweep, plus shimmering text for “Thinking…” states
- **Text Reveal** `/motion/text-reveal` — Text that arrives word by word or letter by letter – each piece rises out of a soft blur as it scrolls into view
- **Tilt Card** `/motion/tilt-card` — A card that tilts in 3D towards the pointer, with a soft glare that follows it and a smooth spring back

## 5. Freedive 화면별 1:1 매핑과 갭 분석

현재 Freedive 구조: `src/renderer/src/components/`(ApprovalCard, Composer, Inspector, Timeline, VoiceOrb, ui, shell), `screens/`(Session, Onboarding, Providers, Settings, Doctor, OverlayHud), `styles/tokens.css` + `app.css`(3,180줄). docs/screenshots에 light 1440·dark 1120 세트가 있다.

### 5.1 화면 매핑표

| Freedive 화면 | affectUI 참조 | 가져올 것 | 현재 갭 |
| --- | --- | --- | --- |
| 온보딩/권한 (OnboardingScreen) | Screens: Onboarding 5종, Components: Setup Guide, Empty State | 진행률 바 + 접이식 작업 그룹, 완료 시 취소선, 권한 행(아이콘·상태 배지·설명) | 현재는 권한 3종을 평면 카드로 나열, 하단 CTA가 잘림. 진행률·체크리스트 모프 없음 |
| 세션 메인 (SessionScreen) | Screens: AI Chat / Run, AI Chat / Agent Run, Agent Run Detail; Blocks: Run Inspector, Live Session | 좌측 레일 이력 + 중앙 타임라인 + 하단 Composer 골격, Run 헤더의 상태·비용·시간 | 현재 히어로는 예시 칩 5개가 주인공이고 실제 세션 콘텐츠가 없음. 첫 화면이 데모 페이지처럼 읽힘 |
| 승인 카드 (ApprovalCard, HUD) | Approval Card(Pro), Permission Request(Pro), Decision Inbox, Blocked on You | risk 배지, 미리보기 details, Approve ⌘↵ / Deny Esc, 카운트다운(호버 일시정지, 마지막 10초 amber), 해결 시 한 줄 모프, destructive는 Always 불가 | 현재 카드는 정보가 적고 카운트다운·모프·단축키 힌트 부재 |
| 음성 Orb + Composer (VoiceOrb, Composer) | Chat Composer(Pro), Model Picker(Pro), Voice Session(Pro), voice-orb 일러스트, Glow Keyboard | 560px 트레이형 Composer, 모델 피커(속도·품질·비용 바), 승인 모드 메뉴, 음성 입력·받아쓰기, Orb 상태 블렌딩 | 현재 Composer는 하단 바 형태, 피커·승인 모드 위계 약함. Orb는 파란 점 구체만 있고 상태별 형태 변화 약함 |
| 프로바이더 (ProvidersScreen) | Cards: Card, Project Card; Inputs: Integration Settings, Model Picker; Screens: Settings / Models | 카드 그리드(상태·태그·버전·Check), 선택 카드 파란 링, 상세 패널(Model·CLI path·Save) | 현재 구조는 이미 근접. 단, 카드 높이가 들쭉날쭉하고 하단 패널이 잘리며, 태그가 회색 텍스트 수준 |
| 설정 (SettingsScreen) | Blocks: Settings / General·Profile·Teams·Models·Security·Billing; Inputs: Switch, Segmented Control, Text Field | 설정 사이드바 + 행(라벨·설명·컨트롤) 패턴, danger zone의 이름 입력 확인 | 현재 설정은 단일 컬럼 폼. 사이드바 탐색·행 정렬 없음 |
| 활동 (Inspector, Timeline) | Agent Activity Log(Pro), Agent Monitor(Pro), Trace Waterfall, Tool Call Card, Tool Activity | 한 줄 요약 + 펼치면 인자/결과, 실패 시 자동 펼침+Retry, 스레드 레인, kind별 아이콘 | 현재 Timeline은 이벤트 나열. 펼침·복사·재시도·그룹 요약 없음 |
| Doctor (DoctorScreen) | Data display: Data Table, Usage Meter; Feedback: Skeleton, Empty State | 진단 행 + 상태 배지 + 재실행, 빈 상태 일러스트 | 현재는 목록 수준. 심각도·조치 CTA 위계 필요 |
| 오버레이 HUD (OverlayHud) | Computer Use(Pro), Agent Cursors, Approval Card(축소판) | 380px 캡슐, 에이전트 커서·주석 레이어, Take over/Hand back, 승인 시 펼침 | 현재 HUD는 주석 레이어만 있고 커서·Take over 개념 없음. 투명 창 위 가독성(밝은 배경 위 흰 카드) 대책 필요 |
| 빈/오류/로딩 상태 | Empty State, Skeleton, Spinner, Thinking Loader, Toaster, Notification Stack | 일러스트+제목+CTA 빈 상태, 8레이 스피너 라벨 롤링, 성공 체크 모프 | 현재 로딩은 Tabler 스피너 단일. Thinking Loader 패턴 미채택 |

### 5.2 컴포넌트별 핵심 스펙 (상세 페이지 실측)

- **Button (무료):** variant primary/secondary/ghost/destructive, size sm/md/lg=24/28/32px, loading이면 좌측 아이콘이 스피너로 바뀌고 라벨 shimmer + aria-busy + 클릭 무시. 실측 Clean: 13px/500, radius 6px, primary bg rgba(0,0,0,.88), transition 140~160ms.
- **Badge (무료):** tone neutral/info/success/warning/danger/purple, size sm 18px·md 20px, dot/live(pulse)/icon/count(max 99+, locale 포맷). 클릭 가능한 칩에는 쓰지 않는다.
- **Card (무료):** Header(title·description·icon·action) / Content / Footer(12px 메타). interactive면 전체 클릭+호버 리프트, selected는 회색 채움+굳은 경계(컬러 링 금지).
- **Thinking Loader (무료):** phases 배열을 interval 2200ms로 롤링, phase 제어 가능, done이면 체크+`Thought for Ns`. pill/plain, sm/md 26/32px.
- **Tool Call Card (무료):** mono 이름 + 한 줄 summary + status spinner/timer, 펼치면 하이라이트된 ARGUMENTS/RESULT + 복사, error면 자동 펼침(openOnError), onRetry 버튼, ToolCallGroup으로 묶어 요약.
- **Chat Composer (Pro):** placeholder, models 피커, dictation(회색 받아쓰기 미리보기), onSend/onModelChange/onAttach, approval ask/auto/full, folders/apps 행. 폭 560px, 트레이 배경 #f5f5f5 위 흰 카드(rgba .03 워시) 구조. <280px에서는 툴바 라벨이 무너짐(문서 경고).
- **Approval Card (Pro):** title·description·risk(low/medium/high)·details·preview, status pending/approved/denied 모프, onApprove({always}) promise면 스피너+잠금, expiresIn 카운트다운(호버/포커스 중 일시정지, 마지막 10초 amber), allowAlways 끄면 파괴적 액션용.
- **Permission Request (Pro):** agent·action·target·risk(safe/risky/destructive), "What will happen" 파일 목록 diff, once/1hour/always, destructive는 Allow가 빨갛고 always 불가, 해결 후 한 줄+Revoke로 접힘.
- **Autonomy Dial (Pro):** level 0 Always ask / 1 If risky / 2 Full auto, actions를 risk별로 Runs on its own/Asks you first 두 그룹에 배치, pinned 잠금은 레벨을 무시하고 항상 물음. 방향키 선택, Space 잠금, 라이브 리전 안내.
- **Voice Session (Pro):** status connecting/listening/thinking/speaking/ended, levels 90ms 샘플 레인, turns 트랜스크립트, budgetMs 800 기본값 대비 Endpoint/Transcribe/Model/Voice/Network 분해와 초과 시 빨간 배지, Pause/Barge in.
- **Computer Use (Pro):** agent·model·url·steps(kind open/click/type/select/scroll/wait/check), cursor % 좌표 글라이드, control agent/you(Take over/Hand back), children이 2:1(좁으면 16:10) 화면을 채움.
- **Model Picker (Pro):** models(speed/quality/cost 1~5, latencyMs, pricePerM), hover 시 바 채움, thinking 스위치→effort(low/medium/high) 전개, webSearch 스위치, 하단 첫 토큰 시간·가격.
- **Agent Activity Log (Pro):** entries(kind read/edit/tool/message/test/ask/done/error), chip(파일·툴·PR), thread/merges 레인 분기·합류, ask 행에 Approve/Not now, running 행 shimmer.
- **Agent Monitor (Pro):** state 7종, steps(queued/running/done/failed, 3행+스크롤), 현재 단계 well + 경과 시계 + 비용 shimmer, ask 시 정확한 명령 표시+키보드 Allow/Decline.
- **Segmented Control (무료):** 2~6 옵션, variant buttons/tray/underline, size 24/28/32, 드래그 가능한 글라이드 인디케이터, kind radio/tabs.
- **Text Field (무료):** label/hint/error(자리 공유), prefix/suffix, clearable(Esc), copyable(→초록 체크), counter, password 표시토글. 포커스 링 대신 경계 강화.
- **Dialog (무료):** native dialog, size sm/md/lg 400/480/720, closeOnBackdrop, AlertDialog는 sm+destructive, initialFocus 제어. Freedive의 설정 모달·확인 대화의 기준.

### 5.3 우선순위 (구현 순서 제안)

P0 토큰·프리미티브 통일: tokens.css 보정(§3), app.css 글자 크기 5단계 흡수, Button/Badge/Card/TextField/Switch/Segmented를 상세 스펙대로. 현재 ui.tsx의 Badge에 live/count가 없고 Button에 iconRight가 없는 것부터 채운다.

P1 핵심 경험: ApprovalCard(카운트다운·모프·단축키), PermissionRequest 합류(Autonomy Dial의 pinned와 연결), Composer 트레이형 재구성 + ModelPicker, ThinkingLoader로 대기 표현 교체, ToolCallCard 펼침/복사/Retry.

P2 화면 골격: App Shell(Inset형 사이드바+작업영역) 기준 Session 재구성, Onboarding을 Setup Guide 패턴으로, Providers 카드 높이 통일+상세 패널 스크롤 고정, Settings 사이드바 분리, HUD에 Computer Use 커서/Take over.

P3 디테일: VoiceOrb 상태 블렌딩(Canvas 점 구름), VoiceSession 지연 분해 패널(Inspector), Number Ticker·Shimmer 등 Motion 11종 중 필요한 것만, Illustrations 중 Voice Capture·Empty Calendar·Progress Pill 선별.

## 6. Pro 게이트 상태 (솔직한 기록)

- 확인함: Chat Composer, Approval Card, Permission Request, Autonomy Dial, Voice Session, Computer Use, Model Picker, Agent Activity Log, Agent Monitor, Metrics Dashboard — 전부 "Get Pro to install" + Usage/Examples 본문 게이트, 그러나 라이브 프리뷰와 API 레퍼런스는 공개. 프리뷰에서 상태·모션을 직접 조작해 볼 수 있다.
- 무료로 설치 CLI가 공개된 것: Button, Badge, Card, Thinking Loader, Tool Call Card, Switch, Segmented Control, Text Field, Dialog (`pnpm dlx shadcn@latest add https://www.affectui.com/r/<name>-clean.json`). Style suffix(-clean/-classic)로 스타일이 갈린다.
- Pricing: Components $249 once=139 Pro 컴포넌트+CLI/MCP 키, Complete $299=+62 스크린·16 블록·31 일러스트·11 모션+ZIP, Team $699=10석. Free 75개는 영구 무료.
- 한계: Pro 소스는 보지 않았다. §5.2 스펙은 프리뷰 화면과 공개 API 문서에서 읽은 것이며, 내부 구현(클래스명·알고리즘)은 독자 설계가 필요하다. 일러스트·모션의 정밀 디테일은 카드 썸네일과 상세 프리뷰로만 확인했다.


## 6.5 배포 모델: 무료(MIT) vs Pro (레지스트리 실측, 오케스트레이터 검증 포함)

GitHub `flohoeller/affectui`는 MIT이고, 공개 트리에 `.tsx` 128개 파일이 있다. Clean/Classic 쌍이므로 고유 아이템은 75개다(components 51 clean 파일 + blocks 2 + illustrations/motion 나머지). 각 아이템은 스타일을 내부에 담은 단일 .tsx 파일이다.

레지스트리 실측 (2026-12-15, `curl -o /dev/null -w "%{http_code}"`):

- 200 (공개 다운로드 가능): `button-clean`, `tool-call-card-clean`, `thinking-loader-clean` — 오케스트레이터가 본문 크기도 확인했다(button 16 KB, tool-call-card 36 KB, thinking-loader 15 KB).
- 401 (Pro, 키 필요): `chat-composer-clean`, `approval-gates-clean`, `agent-steering-clean`, `computer-use-clean`, `permission-request-clean`, `autonomy-dial-clean`, `model-picker-clean`, `approval-card-clean`, `voice-session-clean`, `agent-activity-log-clean`, `agent-monitor-clean`.

즉 경계는 정확히 이렇다:

- **(a) 무료로 바로 설치·개조 가능 (MIT):** 아래 75개. `pnpm dlx shadcn@latest add https://www.affectui.com/r/<slug>-clean.json` 또는 레포 파일 복사. Freedive는 Clean 파일을 가져와 `--fd-*` 별칭만 입히면 된다.
- **(b) Pro 프리뷰만 보고 독자 재구현:** Chat Composer, Approval Card, Permission Request, Autonomy Dial, Voice Session, Computer Use, Model Picker, Agent Activity Log, Agent Monitor 등. 프리뷰·API 문서·스크린샷은 공개라 동작을 그대로 관찰할 수 있지만, 소스 JSON은 401이다. 우회하지 않았다.

### 무료 75개 전수 (slug, Clean 파일 기준)

- **Agent Team** `agent-team` — repo `components/agent-team-clean.tsx` 등, registry `https://www.affectui.com/r/agent-team-clean.json` 200 (MIT)
- **Avatar** `avatar` — repo `components/avatar-clean.tsx` 등, registry `https://www.affectui.com/r/avatar-clean.json` 200 (MIT)
- **Badge** `badge` — repo `components/badge-clean.tsx` 등, registry `https://www.affectui.com/r/badge-clean.json` 200 (MIT)
- **Breadcrumb** `breadcrumb` — repo `components/breadcrumb-clean.tsx` 등, registry `https://www.affectui.com/r/breadcrumb-clean.json` 200 (MIT)
- **Button** `button` — repo `components/button-clean.tsx` 등, registry `https://www.affectui.com/r/button-clean.json` 200 (MIT)
- **Card** `card` — repo `components/card-clean.tsx` 등, registry `https://www.affectui.com/r/card-clean.json` 200 (MIT)
- **Change Summary** `change-summary` — repo `components/change-summary-clean.tsx` 등, registry `https://www.affectui.com/r/change-summary-clean.json` 200 (MIT)
- **Checkbox** `checkbox` — repo `components/checkbox-clean.tsx` 등, registry `https://www.affectui.com/r/checkbox-clean.json` 200 (MIT)
- **Code Block** `code-block` — repo `components/code-block-clean.tsx` 등, registry `https://www.affectui.com/r/code-block-clean.json` 200 (MIT)
- **Color Picker** `color-picker` — repo `components/color-picker-clean.tsx` 등, registry `https://www.affectui.com/r/color-picker-clean.json` 200 (MIT)
- **Comment Thread** `comment-thread` — repo `components/comment-thread-clean.tsx` 등, registry `https://www.affectui.com/r/comment-thread-clean.json` 200 (MIT)
- **Context Menu** `context-menu` — repo `components/context-menu-clean.tsx` 등, registry `https://www.affectui.com/r/context-menu-clean.json` 200 (MIT)
- **Cover Flow** `cover-flow` — repo `components/cover-flow-clean.tsx` 등, registry `https://www.affectui.com/r/cover-flow-clean.json` 200 (MIT)
- **Date Picker** `date-picker` — repo `components/date-picker-clean.tsx` 등, registry `https://www.affectui.com/r/date-picker-clean.json` 200 (MIT)
- **Decision Inbox** `decision-inbox` — repo `components/decision-inbox-clean.tsx` 등, registry `https://www.affectui.com/r/decision-inbox-clean.json` 200 (MIT)
- **Dialog** `dialog` — repo `components/dialog-clean.tsx` 등, registry `https://www.affectui.com/r/dialog-clean.json` 200 (MIT)
- **Dropdown Menu** `dropdown-menu` — repo `components/dropdown-menu-clean.tsx` 등, registry `https://www.affectui.com/r/dropdown-menu-clean.json` 200 (MIT)
- **Email Draft** `email-draft` — repo `components/email-draft-clean.tsx` 등, registry `https://www.affectui.com/r/email-draft-clean.json` 200 (MIT)
- **Empty Calendar** `empty-calendar` — repo `components/empty-calendar-clean.tsx` 등, registry `https://www.affectui.com/r/empty-calendar-clean.json` 200 (MIT)
- **Empty State** `empty-state` — repo `components/empty-state-clean.tsx` 등, registry `https://www.affectui.com/r/empty-state-clean.json` 200 (MIT)
- **Enrichment Orbit** `enrichment-orbit` — repo `components/enrichment-orbit-clean.tsx` 등, registry `https://www.affectui.com/r/enrichment-orbit-clean.json` 200 (MIT)
- **Filter Menu** `filter-menu` — repo `components/filter-menu-clean.tsx` 등, registry `https://www.affectui.com/r/filter-menu-clean.json` 200 (MIT)
- **Form Field** `form-field` — repo `components/form-field-clean.tsx` 등, registry `https://www.affectui.com/r/form-field-clean.json` 200 (MIT)
- **Frost Cloud** `frost-cloud` — repo `components/frost-cloud-clean.tsx` 등, registry `https://www.affectui.com/r/frost-cloud-clean.json` 200 (MIT)
- **Ghosted Chat** `ghosted-chat` — repo `components/ghosted-chat-clean.tsx` 등, registry `https://www.affectui.com/r/ghosted-chat-clean.json` 200 (MIT)
- **Glow Cloud** `glow-cloud` — repo `components/glow-cloud-clean.tsx` 등, registry `https://www.affectui.com/r/glow-cloud-clean.json` 200 (MIT)
- **Grid Background** `grid-background` — repo `components/grid-background-clean.tsx` 등, registry `https://www.affectui.com/r/grid-background-clean.json` 200 (MIT)
- **Hover Card** `hover-card` — repo `components/hover-card-clean.tsx` 등, registry `https://www.affectui.com/r/hover-card-clean.json` 200 (MIT)
- **Icon Button** `icon-button` — repo `components/icon-button-clean.tsx` 등, registry `https://www.affectui.com/r/icon-button-clean.json` 200 (MIT)
- **Integration Beam** `integration-beam` — repo `components/integration-beam-clean.tsx` 등, registry `https://www.affectui.com/r/integration-beam-clean.json` 200 (MIT)
- **Integration Grid** `integration-grid` — repo `components/integration-grid-clean.tsx` 등, registry `https://www.affectui.com/r/integration-grid-clean.json` 200 (MIT)
- **Kbd** `kbd` — repo `components/kbd-clean.tsx` 등, registry `https://www.affectui.com/r/kbd-clean.json` 200 (MIT)
- **Layer Stack** `layer-stack` — repo `components/layer-stack-clean.tsx` 등, registry `https://www.affectui.com/r/layer-stack-clean.json` 200 (MIT)
- **Lead Sourcing** `lead-sourcing` — repo `components/lead-sourcing-clean.tsx` 등, registry `https://www.affectui.com/r/lead-sourcing-clean.json` 200 (MIT)
- **Logo Cluster** `logo-cluster` — repo `components/logo-cluster-clean.tsx` 등, registry `https://www.affectui.com/r/logo-cluster-clean.json` 200 (MIT)
- **Logo Marquee** `logo-marquee` — repo `components/logo-marquee-clean.tsx` 등, registry `https://www.affectui.com/r/logo-marquee-clean.json` 200 (MIT)
- **Message Actions** `message-actions` — repo `components/message-actions-clean.tsx` 등, registry `https://www.affectui.com/r/message-actions-clean.json` 200 (MIT)
- **Model Orbit** `model-orbit` — repo `components/model-orbit-clean.tsx` 등, registry `https://www.affectui.com/r/model-orbit-clean.json` 200 (MIT)
- **Model Wheel** `model-wheel` — repo `components/model-wheel-clean.tsx` 등, registry `https://www.affectui.com/r/model-wheel-clean.json` 200 (MIT)
- **Notification Stack** `notification-stack` — repo `components/notification-stack-clean.tsx` 등, registry `https://www.affectui.com/r/notification-stack-clean.json` 200 (MIT)
- **Number Input** `number-input` — repo `components/number-input-clean.tsx` 등, registry `https://www.affectui.com/r/number-input-clean.json` 200 (MIT)
- **Number Ticker** `number-ticker` — repo `components/number-ticker-clean.tsx` 등, registry `https://www.affectui.com/r/number-ticker-clean.json` 200 (MIT)
- **OTP Input** `otp-input` — repo `components/otp-input-clean.tsx` 등, registry `https://www.affectui.com/r/otp-input-clean.json` 200 (MIT)
- **Pagination** `pagination` — repo `components/pagination-clean.tsx` 등, registry `https://www.affectui.com/r/pagination-clean.json` 200 (MIT)
- **Popover** `popover` — repo `components/popover-clean.tsx` 등, registry `https://www.affectui.com/r/popover-clean.json` 200 (MIT)
- **Profile Menu** `profile-menu` — repo `components/profile-menu-clean.tsx` 등, registry `https://www.affectui.com/r/profile-menu-clean.json` 200 (MIT)
- **Progress Tracker** `progress-tracker` — repo `components/progress-tracker-clean.tsx` 등, registry `https://www.affectui.com/r/progress-tracker-clean.json` 200 (MIT)
- **Rating** `rating` — repo `components/rating-clean.tsx` 등, registry `https://www.affectui.com/r/rating-clean.json` 200 (MIT)
- **Reaction Bar** `reaction-bar` — repo `components/reaction-bar-clean.tsx` 등, registry `https://www.affectui.com/r/reaction-bar-clean.json` 200 (MIT)
- **DACH Region** `region-dach` — repo `components/region-dach-clean.tsx` 등, registry `https://www.affectui.com/r/region-dach-clean.json` 200 (MIT)
- **Resizable** `resizable` — repo `components/resizable-clean.tsx` 등, registry `https://www.affectui.com/r/resizable-clean.json` 200 (MIT)
- **Scroll Area** `scroll-area` — repo `components/scroll-area-clean.tsx` 등, registry `https://www.affectui.com/r/scroll-area-clean.json` 200 (MIT)
- **Segmented Control** `segmented-control` — repo `components/segmented-control-clean.tsx` 등, registry `https://www.affectui.com/r/segmented-control-clean.json` 200 (MIT)
- **Select** `select` — repo `components/select-clean.tsx` 등, registry `https://www.affectui.com/r/select-clean.json` 200 (MIT)
- **Separator** `separator` — repo `components/separator-clean.tsx` 등, registry `https://www.affectui.com/r/separator-clean.json` 200 (MIT)
- **Shimmer Loader** `shimmer-loader` — repo `components/shimmer-loader-clean.tsx` 등, registry `https://www.affectui.com/r/shimmer-loader-clean.json` 200 (MIT)
- **Side Folder** `side-folder` — repo `components/side-folder-clean.tsx` 등, registry `https://www.affectui.com/r/side-folder-clean.json` 200 (MIT)
- **Skeleton** `skeleton` — repo `components/skeleton-clean.tsx` 등, registry `https://www.affectui.com/r/skeleton-clean.json` 200 (MIT)
- **Smart Recommendation** `smart-recommendation` — repo `components/smart-recommendation-clean.tsx` 등, registry `https://www.affectui.com/r/smart-recommendation-clean.json` 200 (MIT)
- **Spinner** `spinner` — repo `components/spinner-clean.tsx` 등, registry `https://www.affectui.com/r/spinner-clean.json` 200 (MIT)
- **Switch** `switch` — repo `components/switch-clean.tsx` 등, registry `https://www.affectui.com/r/switch-clean.json` 200 (MIT)
- **Tab Overload** `tab-overload` — repo `components/tab-overload-clean.tsx` 등, registry `https://www.affectui.com/r/tab-overload-clean.json` 200 (MIT)
- **Tag Input** `tag-input` — repo `components/tag-input-clean.tsx` 등, registry `https://www.affectui.com/r/tag-input-clean.json` 200 (MIT)
- **Team Invite** `team-invite` — repo `components/team-invite-clean.tsx` 등, registry `https://www.affectui.com/r/team-invite-clean.json` 200 (MIT)
- **Testimonial Wall** `testimonial-wall` — repo `components/testimonial-wall-clean.tsx` 등, registry `https://www.affectui.com/r/testimonial-wall-clean.json` 200 (MIT)
- **Text Area** `text-area` — repo `components/text-area-clean.tsx` 등, registry `https://www.affectui.com/r/text-area-clean.json` 200 (MIT)
- **Text Field** `text-field` — repo `components/text-field-clean.tsx` 등, registry `https://www.affectui.com/r/text-field-clean.json` 200 (MIT)
- **Text Reveal** `text-reveal` — repo `components/text-reveal-clean.tsx` 등, registry `https://www.affectui.com/r/text-reveal-clean.json` 200 (MIT)
- **Thinking Loader** `thinking-loader` — repo `components/thinking-loader-clean.tsx` 등, registry `https://www.affectui.com/r/thinking-loader-clean.json` 200 (MIT)
- **Time Picker** `time-picker` — repo `components/time-picker-clean.tsx` 등, registry `https://www.affectui.com/r/time-picker-clean.json` 200 (MIT)
- **Tips Panel** `tips-panel` — repo `components/tips-panel-clean.tsx` 등, registry `https://www.affectui.com/r/tips-panel-clean.json` 200 (MIT)
- **Toggle Group** `toggle-group` — repo `components/toggle-group-clean.tsx` 등, registry `https://www.affectui.com/r/toggle-group-clean.json` 200 (MIT)
- **Tool Call Card** `tool-call-card` — repo `components/tool-call-card-clean.tsx` 등, registry `https://www.affectui.com/r/tool-call-card-clean.json` 200 (MIT)
- **Tooltip** `tooltip` — repo `components/tooltip-clean.tsx` 등, registry `https://www.affectui.com/r/tooltip-clean.json` 200 (MIT)
- **Tree View** `tree-view` — repo `components/tree-view-clean.tsx` 등, registry `https://www.affectui.com/r/tree-view-clean.json` 200 (MIT)

### Clean vs Classic 차이 (프리뷰 토글 실측)

같은 Button 프리뷰에서 Style 메뉴로 전환해 computed style을 측정했다.

| 항목 | Clean 실측 | Classic 실측 |
| --- | --- | --- |
| 높이 | 32px (md) | 40px |
| radius | 6px | 12px |
| 글자 | 13px / 500 | 14px / 500 |
| 너비(Save changes) | 123px | 126px |
| primary 배경 | rgba(0,0,0,.88), shadow none | 투명 + 그림자 `rgb(13,13,13) 0 0 0 1px, rgba(0,0,0,.1) 0 2px 4px` (프리뷰 아티팩트 포함 가능) |

토큰 원값 차이: radius sm 5 vs 7, radius 7 vs 10, radius-lg 10 vs 16, ink rgba(0,0,0,.88) vs #171717, muted rgba(0,0,0,.45) vs #8f8f8f, border rgba(0,0,0,.08) vs #e6e6e8. 그림자 토큰 자체는 두 스타일이 동일하다(--aui-shadow-card/popover). 결론: Clean은 "단단하고 조밀", Classic은 "둥글고 여유". Freedive 기본값은 Clean이며, Classic은 설정에서 고를 수 있는 테마 옵션으로만 남긴다.

## 7. 모션·인터랙션 사양 (Freedive 적용)

- 기본 이징은 전부 `--aui-ease`, 팝만 스프링. 호버색 120~140ms, 메뉴 220ms, 모프 320ms, 리스트 등장 420ms+스태거.
- 규칙: 컴포넌트당 눈길 모션 최대 하나. 라벨 롤링(Thinking), 하이라이트 글라이드(Segmented), 높이 모프(승인 카드)는 서로 겹치지 않게 배치.
- 상태 전이는 블러+롤+모프 조합으로 "완성된 느낌"을 낸다. 숫자 티커(예산·지연)는 Number Ticker 패턴.
- Reduced motion: 이동·루프를 끄고 페이드만. Freedive 설정에 토글을 두어 OS 설정을 덮을 수 있게 한다.
- HUD 특례: 투명 오버레이 위에서는 blur가 비싼 편이다. backdrop blur는 캡슐 배경에만 쓰고, 주석 레이어는 transform/opacity만 움직인다. 프레임 드롭 시 애니메이션을 자동 정지(탭 백그라운드 규칙과 동일).

## 8. Electron/React/Tailwind v4 이식 전략과 라이선스

- 무료 컴포넌트: 단일 .tsx + 내부 `<style>` 주입 구조. Tailwind v4와 함께 쓸 때는 컴포넌트 CSS를 `@layer affectui`에 넣고 globals.css 맨 앞에 `@layer theme, base, affectui, components, utilities;`를 선언해 유틸리티가 이기게 한다(문서 권장).
- Pro 패턴: 소스를 복사하지 않는다. 공개 props·동작·화면만 참고해 Freedive 컴포넌트(ui.tsx, ApprovalCard.tsx 등)를 자체 CSS 변수(`--fd-*`)로 재구현한다. 아이콘은 현재 Tabler 유지하되, 에이전트 마크는 픽셀 패턴을 자체 제작한다.
- MIT 고지: 무료 파일을 이식하면 라이선스 고지를 유지한다. Pro를 나중에 구입하면 그때 소스 파일로 교체할 수 있도록 props 인터페이스를 §5.2 표대로 맞춘다.
- 오버레이 HUD: Electron 투명·무프레임 창, `skipTaskbar` 성격의 창. 토큰은 메인 창과 공유하되, 밝은 배경 위 가독성을 위해 카드에 `--aui-shadow-popover` + 흰 표면을 유지하고, 어두운 배경에서는 다크 토큰 자동 전환을 끈 채 라이트 카드를 고수하는 옵션을 둔다(화면 위 UI는 배경과 무관하게 읽혀야 함).
- 성능: Canvas(Orb·파형)는 90ms 샘플링, 보이지 않으면 정지. WebGL 그라데이션(Motion)은 온보딩 히어로 1곳에만, 나머지는 CSS 그라데이션으로 대체.

## 9. 접근성·레이아웃 체크리스트

- 모든 아이콘 버튼에 aria-label, 메뉴는 aria-expanded/controls, 상태 변경은 aria-live polite.
- 포커스 링은 :focus-visible 2px solid --aui-focus, 오프셋 2px(인테리어는 -2px). 텍스트 필드는 경계 강화로 대체.
- 키보드: Tab 이동, Enter/Space 활성화, Esc 닫기/중지, 방향키(Segmented·Autonomy·Model Picker), ⌘↵ 승인, ⌘K 검색.
- 닫힌 접이식 본문은 inert로 포커스를 빼앗지 않는다.
- 최소 창 960x640(권장 1120x760). 280px 이하 폭에서는 Composer 툴바 라벨을 아이콘만으로 접는다.
- 색 대비: muted 텍스트는 보조 정보에만, 본문은 ink. 포커스 링 3:1.

## 10. 스크린샷 증거

로컬 원본: /tmp/freedive-v2/affectui-shots/ (27장). 공유 공간 research/affectui-screenshots/ 에 대표 20장을 발행했다. 각 파일은 이 문서의 주장과 1:1로 연결된다.

- 00-home-clean: 홈 히어로(Clean 기본, 라이브 Composer)
- 01-design-system-clean: Design System 개요(Style: Clean 사이드바)
- 02-components-index: Components 190 그리드(Pro 배지·2 styles)
- 03-screens-index: Screens 62(App Shell Flat/Inset)
- 04-blocks-index / 05-illustrations-index / 06-motion-index: 섹션 인덱스
- 07-pricing: Free/Components/Complete/Team 가격표
- 09-style-menu: Style 메뉴(Classic/Clean 라디오)
- 10-button-classic / 11-button-clean / 12-button-dark: 동일 Button의 Classic·Clean·Dark 실측 비교
- 13-chat-composer-pro / 14-approval-card-pro / 15-permission-request-pro: Pro 프리뷰
- 16-tool-call-card / 17-voice-session-pro / 18-computer-use-pro / 19-autonomy-dial-pro: 핵심 Pro·무료 상세
- 20-screen-workflow-builder: 완결 스크린 프리뷰
- 21-ds-colors / 22-ds-motion / 23-ds-typography: 토큰 페이지
- 08-docs-theming-full: Theming 문서

## 11. 한계와 후속

- 상세 310개를 전부 연 것은 아니다. 인덱스 전수 + 핵심 20개 상세 + DS 10개 + 문서 5개를 깊게 봤다. 나머지 컴포넌트 스펙은 카드 설명과 Introduction 분류표로 갈음했다.
- Pro Usage/Examples 본문은 게이트라, API 표와 프리뷰 동작으로 역추론했다. 실제 props 기본값 일부는 문서 표 기준이다.
- 일러스트·모션의 WebGL 세부(프레임레이트, 셰이더)는 측정하지 않았다.
- 후속 권장: (1) P0 토큰·프리미티브부터 구현해 스크린샷으로 검증, (2) Pro 구입 여부 결정(Complete $299면 스크린·일러스트 소스까지 확보 가능), (3) HUD 투명 창 위 가독성 실측.

## 부록: 전체 카탈로그 310개

#### Components (190)

- **AI Answer** `/components/ai-answer` — Streamed answer with source cards, citation chips that preview their source, copy, regenerate, feedback and follow-ups
- **Chat Composer** `/components/chat-composer` — Prompt composer with model picker, voice input, app connections and approval request
- **Thinking State** `/components/thinking-state` — AI working panel with a live timer, searched sources and thinking steps that appear one by one
- **Writing Assistant** `/components/writing-assistant` — AI chat card with a soft gradient glow, suggestions, streaming replies and live voice dictation
- **Thinking Loader** `/components/thinking-loader` — A small working pill for AI replies – an eight-ray spinner and a shimmering label that rolls through phases and settles on a check
- **Badge** `/components/badge` — A small status label that carries the color – six soft tones, a leading dot or icon, a live dot that pulses while something runs and a round count up to 99+
- **Avatar** `/components/avatar` — A person's picture or initials on a soft color of their own – rounded squares for workspaces, an agent's pixel mark, a status dot and an overlapping group ending in +N
- **Breadcrumb** `/components/breadcrumb` — Where a page sits and the way back up – links with quiet separators, the current page last, a long middle folded into a … menu, long names shortened with the full one on hover
- **Card** `/components/card` — The card every screen is built from – header with title, quiet line and an action, content and a footer, the whole card a click target and a gray fill when selected
- **Checkbox** `/components/checkbox` — A real checkbox with a label and a second line, a some-of-them state for Select all, an error and a card row – the check draws itself
- **Color Picker** `/components/color-picker` — A swatch button that opens a color card – saturation, brightness, hue and optional opacity, a hex field that also reads rgb(), and named presets
- **Date Picker** `/components/date-picker` — Pick one day in the Text Field's look – a month in a small card, today marked, days outside min and max or ruled out stay visible, full keyboard control and the locale's own week
- **Dropdown Menu** `/components/dropdown-menu` — Actions and choices behind any trigger – icons, shortcuts, checks, red items and submenus, a gliding highlight, type-ahead and the full menu keyboard
- **Pagination** `/components/pagination` — Pages of a long list – the range you see, previous and next, page numbers with … between them and rows per page, tabular numbers that keep the row still from 1 page to 10,000
- **Popover** `/components/popover` — A small floating card attached to its trigger – a title and quiet line, any content, flips to stay on screen, closes on a press outside or Escape and hands the focus back
- **Rating** `/components/rating` — Stars or thumbs up and down for an AI answer – hover previews, a press sets it and a second press clears it, arrows in one tab stop, read-only with halves ("4.5 out of 5")
- **Select** `/components/select` — Pick one option in the Text Field's look – icons and a second line per option, a gliding highlight, type-ahead and a list that never gets cut off
- **Switch** `/components/switch` — On or off for things that apply right away – label and second line, at the start or across a settings row, a thumb that stretches as you press it
- **Tag Input** `/components/tag-input` — Several values in one field as chips – paste a whole list, a check per value, duplicates flash, Backspace and arrow keys to edit
- **Text Area** `/components/text-area` — The multi-line twin of the Text Field – grows with the text, a character count, a button for more room and ⌘ Enter to send
- **Text Field** `/components/text-field` — One input for every form – label, hint and error in place, prefix and suffix, clear, show-password and copy buttons, a character count
- **Time Picker** `/components/time-picker` — A time of day you type or pick – a list every few minutes with a gliding highlight, 12 or 24 hours by locale, min and max, and typing that understands 930, 9:30 pm or 21.30
- **Combobox** `/components/combobox` — Pick one or many from a searchable, grouped list – chips with avatars, highlighted matches, create-on-the-fly and full keyboard support
- **Command Menu** `/components/command-menu` — Search and run anything from one field – tool actions with logos and ⌘1–⌘5, everyday commands with icons
- **Context Menu** `/components/context-menu` — The menu a right-click opens, right at the pointer – a long press on touch, Shift F10 from the keyboard, with icons, shortcuts, checks, red items and submenus
- **Date Range Picker** `/components/date-range-picker` — Presets and two calendars with a hover preview, comparison with the previous period or year, full keyboard control
- **Dropzone** `/components/dropzone` — Drag files in and watch them upload – fanning documents, colored type badges, progress with time left, errors with retry
- **Hover Card** `/components/hover-card` — A preview of what a link or name points to – opens after a short rest of the pointer or on keyboard focus, stays while you move into it, never on touch, flips to stay on screen
- **OTP Input** `/components/otp-input` — The verification code field done right – a gliding focus ring, paste and SMS autofill, a calm shake on errors and a morph into Verified
- **Segmented Control** `/components/segmented-control` — Switch between two to six options – a raised pill or underline that glides, stretches a little and can be dragged across, with icons, counts and badges
- **Stepper Form** `/components/stepper-form` — A multi-step flow for onboarding and setup – steps that fill and check off, sliding steps, a card that morphs to each step, inline validation and a success state
- **Toaster** `/components/toaster` — Calm toasts from anywhere – a stack that fans out on hover, promise toasts that morph from spinner to check, swipe to dismiss
- **Usage Meter** `/components/usage-meter` — Plan usage and AI credits – a stacked credits meter by category, daily sparkline, limits and a button that speaks up near the limit
- **Agent Activity Log** `/components/agent-activity-log` — Everything an agent did on a run as a log you read like a story – sub-agents branch off on their own lanes and merge back in, questions wait right in the log
- **Agent Board** `/components/agent-board` — Every agent you run, the projects they work on and what comes out of it on one board – a line for who worked where, and sign-offs waiting for you in red
- **Agent Branches** `/components/agent-branches` — One agent run that forks into sub-agents and joins back, drawn like a git graph – lanes curve out in their own colour, work runs in parallel, the lead waits at the join
- **Agent Checkpoints** `/components/agent-checkpoints` — An agent's run as a line of checkpoints, like git for agents – rewind to any of them and a new attempt branches out of it, while the one it left fades back but stays
- **Agent Consensus** `/components/agent-consensus` — Several agents answer the same question and you see where they agree – their lines swing over as they change their minds, and whoever still disagrees says why
- **Agent Crew** `/components/agent-crew` — A lead and its sub-agents as one live tree of cards – each card shows what the agent does right now, its context and tools, with handoffs running along the connectors
- **Agent Cursors** `/components/agent-cursors` — Agents working in a document like teammates in a multiplayer editor – live pointers with names, suggestions typed letter by letter and comments beside the page
- **Agent Finder** `/components/agent-finder` — A multi-agent run as a macOS Finder window – every agent a folder, every tool call a document, with Quick Look for what was sent and what came back
- **Agent Findings** `/components/agent-findings` — A swarm of agents checking something – one calm row per agent with its progress, and their findings sliding into a short feed as they're found
- **Agent Flame Graph** `/components/agent-flame-graph` — A multi-agent run's call stack as a flame graph – the orchestrator on top, then subagents and their LLM and tool calls, every block as wide as it took
- **Agent Fleet** `/components/agent-fleet` — Several agents side by side – each card sums up its sub-agents, and a click opens its tree to the right while the last one folds back into its card
- **Agent Graph** `/components/agent-graph` — Agents and the tools they call as a living network – a pulse along the link for every call and its answer, and agents that turn amber when they need you
- **Agent Handoff** `/components/agent-handoff` — A task passed from agent to agent like a relay – at every handoff what went along to the next one, and what got lost on the way
- **Agent Inbox** `/components/agent-inbox` — All your background agent tasks in one calm list – live status tags, filter tabs, and rows that unfold to the last steps with Approve, Reject, Retry or Open
- **Agent Issue Stack** `/components/agent-issue-stack` — Issues your agents found or are working on, one card at a time – kind, pull request, priority, users touched and the agent on it, as a stack or a cycling strip
- **Agent Lanes** `/components/agent-lanes` — Where every agent is right now – a live timeline with a lane per agent, tasks growing into “now”, hand-offs drawn between agents and approvals right on the block
- **Agent Ledger** `/components/agent-ledger` — Everything an agent changed in your systems, each change with an undo – pointing at Undo shows what builds on it and what can't be taken back
- **Agent Loop** `/components/agent-loop` — A run of agents working in steps – Plan, Build, QA, Review, Security – as a row of cards, with every time the run went back drawn as a counted arc underneath
- **Agent Mailroom** `/components/agent-mailroom` — Incoming mail, chats and tickets sort themselves – a dispatcher agent reads each one and sends it down a line to the team on your board that takes it, or to you when unsure
- **Agent Metro Map** `/components/agent-metro-map` — A multi-agent run drawn as a metro map – every agent a line, every step a station, lines meeting at an interchange where work is handed over, a train riding each one
- **Agent Monitor** `/components/agent-monitor` — One agent at work, as a card – its current step with a clock and the bill so far, the finished steps with each tool's logo, and the exact command when it needs your OK
- **Agent Org Chart** `/components/agent-org-chart` — An org chart of people and AI agents – people own agents, reporting lines run between them, and an escalation travels up to the person who owns the agent
- **Agent Overlap Map** `/components/agent-overlap-map` — Where the work of people's AI agents collides – every agent a chip, every open conflict a badge with a curve to each agent involved, ranked by how urgent it is
- **Agent Queue** `/components/agent-queue` — The work waiting for your agents, and how fast it moves – jobs glide into worker slots and land in Done or Failed, while a depth chart shows the backlog build up and drain
- **Agent Recap** `/components/agent-recap` — What the agents did while you were away – the night as a small chart with a peak per event, then a board of what needs you, what failed and what's done, acted on right on the card
- **Agent Roadmap** `/components/agent-roadmap` — What your agents work on over the coming weeks and months, as lanes on a calendar – progress in each bar and how much later work will land than planned
- **Agent Router** `/components/agent-router` — A router agent sorting incoming requests to the agents that handle them – a light runs to the chosen agent with a confidence, and unsure requests go to a person
- **Agent Sequence** `/components/agent-sequence` — One agent run as a sequence diagram – a lifeline for you, every agent and every tool, with calls solid, replies dashed and parallel or retried messages in frames
- **Agent State Machine** `/components/agent-state-machine` — One agent as a state diagram – every state a card, every transition a line with a count of how often the run took it, retries as loops and the current state glowing
- **Agent Steering** `/components/agent-steering` — Steer an agent while it works – queue a note for the next step and watch it glide into the plan when the agent picks it up, or interrupt right away
- **Agent Time Split** `/components/agent-time-split` — Where an agent's time went – working, tool calls, waiting on you and idle – as a strip of thin ticks under the total, with every part's time and share below
- **Agent Timing** `/components/agent-timing` — An agent run as a timing diagram – a signal line per agent that steps up when it thinks or calls a tool, with hand-offs drawn straight between rows
- **Agent Trail** `/components/agent-trail` — The steps an agent works through, as one quiet trail – done steps with their time, the current one branching into live sub-steps, approvals waiting with a dashed ring
- **Agent Tree** `/components/agent-tree` — Who started whom – an orchestrator and its sub-agents as a live tree, with status, cost and time on every card, costs rolling up each branch, and branches that fold to one line
- **Agent Workbench** `/components/agent-workbench` — One agent at work: the person who asked, the agent with a work area, the files it was given and its tools as cards, joined by soft connectors with a light on the one in use
- **Approval Gates** `/components/approval-gates` — The approval requests of an agent run as a stack of cards – the one to decide now on top with the diff or arguments, approve, reject or change it, then the next rises
- **Autonomy Dial** `/components/autonomy-dial` — How much an agent may do on its own – a three-stop dial, and its real actions gliding between “Runs on its own” and “Asks you first”, with a lock for what always asks
- **Away Summary** `/components/away-summary` — The “While you were away” card for a chat thread – how long you were gone, what needs you, what failed and what's done, with one action per row
- **Belief Trail** `/components/belief-trail` — Watch an agent change its mind source by source – every source it reads pulls a trail toward yes or no, until it lands on a verdict with how sure it is
- **Blocked on You** `/components/blocked-on-you` — Where your agents waited on you today – lanes of their work with every wait for your approval as a pink stretch that grows until you answer
- **Calendar** `/components/calendar` — Your meetings by day, week, month or year like a desktop calendar – soft tinted cards with the people and a join link, a line for now and a side panel for the day
- **Case Model** `/components/case-model` — An open case worked by agents and people as a CMMN case plan – stages, tasks that start once their entry criterion holds, optional tasks someone has to plan, milestones
- **Cited Answer** `/components/cited-answer` — An AI answer wired to its sources – point at a citation to light up its sentence and source, click to unfold the quoted passage with the matching words marked
- **Code Block** `/components/code-block` — Code to read and copy – a header with the file name or language and a copy button, line numbers, highlighted lines, long lines that scroll inside and a small built-in colorizer
- **Collaboration Stream** `/components/collaboration-stream` — What agents actually say to each other – a quiet chat showing who each message is from and for, handoffs and questions for you tagged, files as chips and a composer with @
- **Compact Breakdown** `/components/compact-breakdown` — A total split into its parts in one small card – numbers roll, the bar glides and the ranked rows trade places when the period changes
- **Computer Use** `/components/computer-use` — NewAn agent working in a browser while you watch – its cursor glides from field to field, the step it is on shimmers below, and Take over hands you the screen
- **Conflict Radar** `/components/conflict-radar` — Agents on their own branches at once, and where they collide – a row per file, a column per agent, each one's way in a sentence to pick from, and Merge once all are settled
- **Context Compaction** `/components/context-compaction` — An agent's context window filling up and being compacted – a bar of slices as wide as their tokens, folding into one summary row, or by hand with Compact now
- **Context Map** `/components/context-map` — What fills an agent's context window, as a living treemap – system prompt, tools, memory, files and chat as tiles that glide as it grows, and compaction squeezing old turns
- **Context Relay** `/components/context-relay` — NewAn agent working through its task queue until its context window runs full, then handing the rest to a fresh instance with a short handoff note
- **Context Window** `/components/context-window` — What fills the model's context, as a field of cells – hover a part to light it up, remove files, and compact the conversation while its cells shimmer and clear
- **Cost Waterfall** `/components/cost-waterfall` — Where the money and tokens of an agent run go – every LLM call, tool call and sub-agent as a waterfall step, the most expensive on top, with a switch between cost and tokens
- **Critical Path** `/components/critical-path` — An agent run's spans on a timeline, one lane per agent – the critical path that decides when the run ends in full tint, and drag a span to see a what-if
- **Decision Card** `/components/decision-card` — An agent's question, asked the way Claude asks one – its own card above the chat composer with numbered options, Approve / Decline, previews and a row for your own words
- **Decision Loop** `/components/decision-loop` — How an AI decision becomes an action – the event, the model's typed choice and score, plain-code rules that tick or cross, then the action or a person, and back to learn
- **Decision Pipeline** `/components/decision-pipeline` — One request through a chain of small, typed model calls – extract, check, infer, route – with each value travelling on the line to the next and what the run cost
- **Decision Table** `/components/decision-table` — An agent deciding by a DMN decision table – the request on top, rules below checked row by row until the matching rule lights up with its outputs
- **Decision Tree** `/components/decision-tree` — An agent stuck on a decision lays out its options as a tree – consequences of each branch, risky ones marked, its pick highlighted – and you choose a path or write your own
- **Deep Research Progress** `/components/deep-research-progress` — An agent researching a question – the sources it finds on the left, the report taking shape section by section on the right, a line running from each source to the section it feeds
- **Delegate Board** `/components/delegate-board` — Hand work to your agents by dragging it onto them – each agent previews its new “busy until” time, or switch to Auto and every new task goes to whoever is free first
- **Dialog** `/components/dialog` — A modal window on a dimmed backdrop – content that scrolls under a fixed header and footer, focus kept inside, a sheet on phones, and an AlertDialog to confirm with a red button
- **Experiment Card** `/components/experiment-card` — An A/B test in two lines that quietly unfolds on hover – variants linked to a tiny chart, a metric switch with rolling numbers, and a winner you pick with a click
- **Extraction Review** `/components/extraction-review` — Checking what an agent pulled out of documents – every field shows where it came from, and a wrong lookup becomes a failure case the agent learns from
- **Fallback Chain** `/components/fallback-chain` — One request finding a model that answers, as a flow diagram – it branches to each model in fallback order, failed branches break red, the one that answers runs on to the response
- **Fan-out Grid** `/components/fan-out-grid` — One agent hands a big job to many workers – every task a cell on a live grid that fills in as they get through it, with retries, failures, cost and the time left
- **Feedback Memory** `/components/feedback-memory` — See how an agent turns your corrections into rules it keeps – every piece of feedback joins the rule it became, and new rules wait for you to keep or forget them
- **Form Field** `/components/form-field` — The frame around any control – label with a required mark or Optional, a hint, an error in its place and a count, all wired up with ids and aria
- **Guardrail Funnel** `/components/guardrail-funnel` — The guardrails an agent's traffic passes through, as a funnel – input check, PII redaction, tool allowlist, output check – with how many each stage stopped and what it caught
- **Handoff Relay** `/components/handoff-relay` — One task passed from agent to agent like a baton, played back live – every agent a tile with its pixel mark that fills in as the baton travels, and a log of the run
- **Handoff Swimlanes** `/components/handoff-swimlanes` — Who does what in an agent run, and where work changes hands – a lane per person, agent and tool, handoffs as arrows, approvals as diamonds you can approve in place
- **Inference Trace** `/components/inference-trace` — NewOne request to a local model as a waterfall – loading, prefill, decode and streaming on one time axis, with time to first token and tokens per second
- **Integration Picker** `/components/integration-picker` — Integrations page of a command menu – search, a list of services and the picked one with its connection on two tiles
- **Integration Settings** `/components/integration-settings` — Settings card for a connected service – on/off switch, API key, validated site address, time zone and a save bar
- **Judge Bracket** `/components/judge-bracket` — How an LLM judge picks the best of several attempts, as a tournament – two answers at a time, the preferred one moves on, and every match opens both side by side with why
- **KPI Chart** `/components/kpi-chart` — Metric card with a multi-line chart and a tooltip that follows the pointer
- **Latency Range** `/components/latency-range` — How fast an agent answers, hour by hour, like a blood-pressure chart – every hour as a bar from p50 to p95, pink above the target, the latest large and in blue
- **Memory Graph** `/components/memory-graph` — An agent in the middle with what it remembers and the tools it can reach in a ring around it – every memory a card with its source, a light running to each tool it uses
- **Memory Panel** `/components/memory-panel` — What the assistant remembers about you, grouped and editable – a master switch, category filters, and on every memory edit in place, pause or forget with Undo on the tray
- **Message Actions** `/components/message-actions` — The quiet bar under an AI message – copy turns into a check, regenerate spins and unfolds a version switcher, thumbs pop and ask why, read aloud becomes a tiny equalizer
- **Metering Chart** `/components/metering-chart` — Usage per day as soft gradient bars drifting from blue to lilac, with a live bar for today that keeps growing, a Real-time badge and rolling totals
- **Model Fit** `/components/model-fit` — NewWhich local open-weight models run on your machine – how much memory each needs, and switching the quantization recolors which ones fit
- **Model Picker** `/components/model-picker` — The model menu of an AI chat – point at a model and its speed, quality and cost bars fill, switch on extended thinking and its effort unfolds, with first-token time and price
- **Model Pull** `/components/model-pull` — NewA local model downloading like ollama pull, only calmer – each layer fills its own bar with speed and time left, then the digests are checked and it loads until Ready
- **Model Router** `/components/model-router` — How a gateway splits its traffic across AI models – streaks of light into each model's line, as wide as its share; pick Cost, Balanced or Quality and the split and price change
- **Model Usage** `/components/model-usage` — How much each AI company's models were used – one stacked bar per company with a segment per model, switch between tokens, cost and requests, and see what it all went into
- **Number Input** `/components/number-input` — A field for one number – − and + that repeat while held, arrow keys and Page Up / Down, min, max and step, a unit like tokens or %, formatted for the locale
- **Parallel Attempts** `/components/parallel-attempts` — An agent tries the same task several ways at once and the best one wins – every attempt races as a row with its model and live bar, gets a score, and the best is picked
- **Permission Request** `/components/permission-request` — An agent asks for one specific right – who, why and exactly what will happen – and you allow it once, for an hour or always; then it folds into one line with Revoke
- **Petri Net** `/components/petri-net` — Agents working in parallel and waiting on each other, as a Petri net – tokens in places, steps that fire only when every input is ready, a person's step waiting for approval
- **Plan vs Actual** `/components/plan-vs-actual` — An agent's plan against what really happens – every step's bar grows over its dashed planned ghost, overruns turn amber, and the expected finish moves away from the planned one
- **Profile Menu** `/components/profile-menu` — Account card with the signed-in user, menu actions and profile setup progress
- **Project Card** `/components/project-card` — A two-line project summary that quietly unfolds on hover – a progress ring with one segment per subtask, a people filter and a status picker, all linked by hover
- **Prompt History** `/components/prompt-history` — A chat's prompts on a rail like git – edit any of them and a new version branches out right there, while the one you left fades back but stays
- **Prompt Library** `/components/prompt-library` — Saved prompt templates with variables – type straight into the sentence, watch the finished prompt assemble below, and use it once every variable is filled
- **Reasoning Summary** `/components/reasoning-summary` — How an agent spent its time on one answer, in one small card – a bar with a segment per step, the time per kind, the models that took part and the sources it searched
- **Repo Map** `/components/repo-map` — A codebase as a treemap with coding agents working on it – every file a tile as large as its lines, each agent hopping from file to file and coloring what it edits
- **Rerank List** `/components/rerank-list` — What a search found for a question and what a reranker kept – each chunk with its similarity and relevance, and a line that cuts off what goes into the prompt
- **Review Center** `/components/review-center` — A focused workspace for what your agents want to do – the queue sorted by risk, one item at a time with the shaky spans marked, and Approve, Edit, Reject and Skip on single keys
- **Rewind Branches** `/components/rewind-branches` — An agent run with checkpoints, drawn like a git graph – rewind to one and the run forks into a new attempt while the old future stays as a gray dashed line
- **Root Cause Tree** `/components/root-cause-tree` — How an agent finds out why a run failed, as a fault tree – it checks one hypothesis after another, rules some out, confirms the cause, and the way up to the failure lights up
- **Run Transit** `/components/run-transit` — An agent carrying a job from one place to another like a flight on its way – where it comes from, where it goes, the time left and a bar its pixel mark rides on
- **Run Window** `/components/run-window` — When an agent may run, as a block on a time ruler with its pixel mark and a thin line for now – drag the window or its grips to move it
- **Running Now** `/components/running-now` — A live status of background agent tasks for a header or sidebar – one quiet pill that opens into the tasks with their steps, Pause and Resume, and Open on the ones waiting for you
- **Scheduled Runs** `/components/scheduled-runs` — Agent tasks sorted into a week of sessions – each session has a usage limit, small tasks fill the gaps and big ones are split across sessions
- **Self-Review Loop** `/components/self-review-loop` — An agent that critiques and rewrites its own work until it passes – every round a turn of a spiral winding in, the score rising in the middle
- **Source Map** `/components/source-map` — What a model pulled out of a document, with a line from every typed field to the words it came from – and "Not in input" where it would otherwise have to guess
- **Stat Card** `/components/stat-card` — One number with its label, how it changed – green or red, lower can be better – and room for a chart below or beside it; numbers roll, the card can be a link
- **Taint Flow** `/components/taint-flow` — NewHow a prompt injection spreads through an agent run – a sequence diagram where everything touched by untrusted content turns red until a guardrail stops it
- **Threat Model** `/components/threat-model` — Where an agent's data goes, as a data-flow diagram with trust boundaries – every flow says what it carries, and personal data leaving unredacted turns red with its fix
- **Tips Panel** `/components/tips-panel` — Grid of short tips with one action each – taken tips turn into a done state
- **Token Budget** `/components/token-budget` — How many tokens an agent's runs take against a limit – the average per run large, every run as a bar in its model's color, the part above the limit in pink
- **Token Flow** `/components/token-flow` — Where an agent's tokens and cost go, as a Sankey diagram of cards – system prompt, tool results and memory flow into the models and on into answered, retried or cancelled
- **Token Forecast** `/components/token-forecast` — What your agents used week by week and where it's heading – the line turning pink once a model joined, and a fan of the likely and possible forecast
- **Tool Access Map** `/components/tool-access-map` — An agent in the middle with every tool it can reach around it – which ones it used, which failed and which it calls right now; open a tool for its calls and replay one on its own
- **Tool Activity** `/components/tool-activity` — Which tools an agent used, day by day, as a field of dots – each lights up in its tool's color, the stronger the busier, with today's calls and the total on top
- **Tool Call Card** `/components/tool-call-card` — An agent's tool call in one line – live timer, status and summary, folds open to highlighted arguments and result with copy, retry on errors and a group that sums them up
- **Tool Calls Network** `/components/tool-calls-network` — Every LLM and tool call of an agent run as rows, like the Network tab of DevTools – a waterfall per call, filters, sorting, and each call's request, response and retries as JSON
- **Tooltip** `/components/tooltip` — A small dark label for one control – shows on hover after a short wait and at once under keyboard focus, neighbours follow instantly, an optional shortcut inside, flips on screen
- **Trace Waterfall** `/components/trace-waterfall` — Where the time and money of an agent run go – every LLM call, tool call and sub-agent as a bar on a live timeline, with cost per step and the slowest call marked
- **Trend Chart** `/components/trend-chart` — The chart on its own for any card or layout – line, area, bars or a sparkline from the same data, with a tooltip and this period against the last
- **Voice Session** `/components/voice-session` — A live voice call with an agent – both voices as audio waves with the pause between them measured, the words as they are spoken, voice-to-voice latency split up against a budget
- **Workflow Run Timeline** `/components/workflow-run-timeline` — NewThe runs of an automation on a time axis – each run a track with its phases as colored segments, a now line, and the approvals still waiting on a person
- **Approval Card** `/components/approval-card` — An agent asks before it acts – risk badge, preview, Approve and Deny with shortcuts, a pausing countdown, and a smooth morph into a resolved row
- **Breakdown Chart** `/components/breakdown-chart` — Stacked bar chart with measure, slice and segment pickers, a hover breakdown and a linked table
- **Button** `/components/button` — Primary, secondary, ghost and destructive buttons with icons, sizes and a shimmering loading state
- **Data Table** `/components/data-table` — Spreadsheet-style table: select cells and ranges, edit in place, copy and paste, undo and sort
- **Filter Menu** `/components/filter-menu` — Grouped filters with removable chips, collapsible checkbox groups, Clear all and full keyboard control
- **Flow Builder** `/components/flow-builder` — An automation drawn as a top-down flow you build in place – a + on every line adds a step, If / else forks into named paths, and a test run sends a light down the line
- **Reaction Bar** `/components/reaction-bar` — Like, comment, repost and share in one pill – icons pop and fill, counts roll in digit by digit
- **Response Stream** `/components/response-stream` — One agent answer through every state – words streaming in, stopped and continued from the exact word, failed and retried from there, done – with steer and queued messages
- **Run Controls** `/components/run-controls` — Every control a running agent needs, in one composer – stop it, resume from the word it stopped at, retry, steer it mid-answer or queue what's next, with Chat or Act
- **Skeleton** `/components/skeleton` — Gray shapes in the exact size of the content they stand in for – a soft sheen sweeping across all of them, and a Loading wrapper that fades in late so fast loads never flash
- **Smart Recommendation** `/components/smart-recommendation` — Suggestion card with a confidence signal, alternatives to switch to and accept with undo
- **Spinner** `/components/spinner` — A small turning arc for work that runs right now – a faint ring in the text color, any size, inside a button or a status row, announced only when it has a label
- **Agent Plan** `/components/agent-plan` — An agent's step-by-step plan to review before it runs – rename, drag to reorder, remove or add steps, then watch each one run with live timers and retry from a failed step
- **Billing Schedule** `/components/billing-schedule` — Build a billing phase – start date, duration, products with repeats and timing, discount, minimum and live totals
- **Change Summary** `/components/change-summary` — What moved since last time – one metric per row with a colored trend
- **Comments Panel** `/components/comments-panel` — Comment feed with filters, runnable /edit commands, resolve and a composer
- **Commit Trail** `/components/commit-trail` — One line per commit on a blue trail – message, a colored tag for the kind of change and how long ago, open for who wrote it, and merges that fold the commits they brought in
- **Email Draft** `/components/email-draft` — Agent-written email for review – switch recipient and tone, edit inline, remove the attachment, send or discard with undo
- **Icon Button** `/components/icon-button` — A square button that is only an icon – ghost, outlined or solid, two sizes, a pressed state for toggles and its label as the tooltip
- **Progress Tracker** `/components/progress-tracker` — Onboarding checklist with an animated progress bar, ticks that draw themselves and auto play
- **Tree View** `/components/tree-view` — A nested list of folders and files or any hierarchy – branches that open with a chevron, indent guides, one selected row, and arrow keys and type-ahead as in a WAI-ARIA tree
- **Comment Thread** `/components/comment-thread` — One comment with replies – an assistant reports what it did, folds open details and answers @mentions
- **Inline Diff** `/components/inline-diff` — AI edits to prose shown inline – struck and added words you accept or reject one by one, with keys, a popover and undo
- **Separator** `/components/separator` — A thin line between groups – across or upright between tools, an optional word in its middle like "or" or "Earlier", decorative or a real separator for screen readers
- **Setup Guide** `/components/setup-guide` — Onboarding panel with a progress bar and collapsible task groups that strike through when done
- **Toggle Group** `/components/toggle-group` — A row of toggle buttons – several on at once or one that can be cleared, labels or icons, a tray or separate chips, one tab stop with arrow keys
- **Decision Inbox** `/components/decision-inbox` — Open decisions with two quick answers each – answered ones confirm and fold away
- **Kbd** `/components/kbd` — A key chip for shortcuts – one key or a combo in one chip, ⌘ on a Mac and Ctrl elsewhere from a single mod key, spelled out for screen readers
- **Scroll Area** `/components/scroll-area` — A box that scrolls the browser's own way with a slim scrollbar of its own – it shows on hover and while scrolling, with a draggable thumb, both directions and soft fades
- **Diff Timeline** `/components/diff-timeline` — What an agent changed in a pull request, edit by edit – lines added and removed as two lines laid over each other, a diff bar per file, and every edit's diff on hover
- **Notification Stack** `/components/notification-stack` — Notice cards stacked behind each other – dismiss the front one to reveal the next
- **Rate Limit Planner** `/components/rate-limit-planner` — Plan when your agents run so they stay under the API's rate limit – the day's load as a line chart, one row per run to drag; Spread out lowers the peak, overflow hatched red
- **Resizable** `/components/resizable` — Panes side by side or stacked with a line between them you can drag – sizes in percent, minimum and maximum sizes, panes that fold away, and full keyboard control on the handle
- **Empty State** `/components/empty-state` — What a list, table or panel shows while it has nothing yet – an icon on a soft tile, a title, one line and a button for the first step, framed or bare

#### Screens (62)

- **App Shell Flat** `/screens/app-shell-flat` — The App Shell laid flat – gray sidebar, an edge-to-edge page and the work area beside it, split by single hairlines
- **App Shell Inset** `/screens/app-shell` — Collapsible sidebar with workspace, menu, projects and account, and a resizable work area on the right – tools, browser and suggested sources – the frame every screen sits in
- **AI Chat / Start** `/screens/assistant-home` — AI assistant start page: greeting, prompt box with tools, connected apps and suggestions
- **AI Chat / Overview** `/screens/assistant-overview` — The AI workspace start page with your numbers under the composer – activity day by day, recent chats, usage, the files it made and this month against the last
- **AI Chat / Agents** `/screens/agent-chat` — Chat with an orchestrating agent, the agents at work, and a brief to fill in beside it
- **AI Chat / Double Sidebar** `/screens/agent-chat-rail` — A plain assistant chat with web search in a double sidebar, like Codex and ChatGPT – icons on the page, the chats with a project switcher, and what it found on the right
- **AI Chat / Progress** `/screens/agent-chat-progress` — A plain chat with what the assistant is doing beside it, part of the page – its progress step by step, what it made, and the uploads, apps, web search and skills it used
- **AI Chat / Run** `/screens/agent-run` — One autonomous agent run: the plan ticking through its steps, the tool calls, an approval it waits on and the draft it wrote
- **Folders / Overview** `/screens/files` — Folder overview with tabs, search, sort, grid/list toggle and file templates
- **Folders / Detail** `/screens/folder` — Inside one folder: breadcrumbs, file cards with previews, and an empty state
- **Integrations** `/screens/integrations` — Projects
- **AI Chat / Revenue Analyst** `/screens/ai-chat-revenue`
- **AI Chat / Spend Planner** `/screens/ai-chat-spend`
- **AI Chat / Agent Run** `/screens/ai-chat-agents`
- **AI Chat / Workflow Builder** `/screens/ai-chat-workflow`
- **AI Chat / Fix Connection** `/screens/ai-chat-connection`
- **CRM** `/screens/crm`
- **Kanban Board** `/screens/kanban` — Integrations
- **Workflow Builder** `/screens/workflow-builder` — Prompt Explorer
- **Agent / Orchestration** `/screens/agent-orchestration`
- **Agent / Thread** `/screens/agent-thread`
- **Agent / Tool Calls** `/screens/agent-tool-calls`
- **Agent / Inbox** `/screens/inbox`
- **AI Search / Prompt Explorer** `/screens/prompt-explorer`
- **Agent / Roadmap** `/screens/agents-roadmap`
- **Agent / Executions** `/screens/agent-executions`
- **Agent / Inbox Board** `/screens/agent-inbox-board`
- **AI Search / Regions** `/screens/brand-regions`
- **Agent / Step Inspector** `/screens/agent-step-inspector`
- **Agent / Guardrails** `/screens/agent-guardrails`
- **Agent / Model Usage** `/screens/agent-analytics`
- **Agent / Workload** `/screens/agent-workload`
- **Agent / Investigation** `/screens/agent-investigation`
- **Agent / Releases** `/screens/agent-releases`
- **Agent Run / Handoffs** `/screens/agent-handoffs`
- **Schedule** `/screens/schedule` — d maintenance
- **Agent / Agents** `/screens/agents`
- **Agent / HQ** `/screens/agent-hq`
- **Agent / Run Detail** `/screens/agent-run-detail`
- **Agent / Tasks** `/screens/agent-tasks`
- **Agent / Memory** `/screens/agent-memory`
- **Agent / Permissions** `/screens/agent-permissions`
- **Agent / Usage** `/screens/agent-usage`
- **Agent / Activity** `/screens/agent-activity`
- **Agent / Schedules** `/screens/agent-schedules`
- **Agent / Skills** `/screens/agent-skills`
- **Analytics** `/screens/analytics`
- **Onboarding** `/screens/onboarding` — panel with a progress bar and collapsible task groups that strike through when done
- **Onboarding / Website** `/screens/onboarding-website`
- **Onboarding / Brand** `/screens/onboarding-brand`
- **Onboarding / Tone** `/screens/onboarding-tone`
- **Onboarding / Ready** `/screens/onboarding-ready`
- **Evals** `/screens/evals`
- **Settings / Preferences** `/screens/settings-preferences`
- **Settings / Notifications** `/screens/settings-notifications`
- **Settings / Privacy** `/screens/settings-privacy`
- **Settings / Billing** `/screens/settings-subscription` — Billing in the settings: the plan with the upcoming bill and usage, plans with monthly or yearly pricing and an add-on, billing address and card, invoices and cancel
- **Settings / General** `/screens/settings-general` — Workspace settings with a settings sidebar: icon, name and address as rows, a company context for the assistant and a danger zone that asks for the name
- **Settings / Profile** `/screens/settings-profile` — Profile settings with a settings sidebar: picture, name, role and email as rows, time preferences, personal context for the assistant and the password
- **Settings / Teams** `/screens/settings-members` — Members and teams in the settings: seats at a glance, search, role filter, export and invite, members with role, plan and usage, bulk changes, and teams
- **Settings / Models** `/screens/settings-models` — Model settings with a settings sidebar: default chat and image models, every provider's models grouped by hosting region with a switch each, custom endpoints and your own API keys
- **Settings / Security** `/screens/settings-security` — Security settings with a settings sidebar: email domains to verify, sign-in rules with SSO and two-step verification, an IP allowlist and a danger zone that signs everyone out

#### Blocks (16)

- **Client Context** `/blocks/client-context` — A client workspace with live numbers and a shared context timeline – switch clients, search, filter and add notes or files
- **Invoice & Credit Note** `/blocks/invoice-credit` — An invoice and its credit note stacked like paper – switch between them, pick lines to credit, adjust amounts and issue
- **Logo Marquee** `/blocks/logo-marquee` — The endless “Trusted by” strip – a seamless loop that eases to a stop on hover, scrubs with inertia and lifts the hovered logo to colour
- **Metrics Dashboard** `/blocks/metrics-dashboard` — Sales overview – KPI cards pick the metric, one Trend Chart switches between area and bars, with top products and channels – built from Stat Card and Trend Chart
- **Pricing Plans** `/blocks/pricing-plans` — Pricing section with a monthly / yearly switch, three plan cards and collapsible details
- **Task Board** `/blocks/task-board` — Kanban board with drag and drop, quick add, a detail panel, search, label filters and a compact view
- **Testimonial Wall** `/blocks/testimonial-wall` — The landing-page wall of quotes – columns that scroll endlessly in opposite directions, ease to a stop on hover and scrub with inertia
- **Agent Overview** `/blocks/agent-overview` — One agent's dashboard from the six agent chart cards – what it did, what it costs, how fast it is, what it's doing now and when it runs next
- **App Directory** `/blocks/app-directory` — Browse, search and connect integrations – categories, filters and app cards with a connect flow
- **KPI Board** `/blocks/kpi-board` — The top of a dashboard – three trend cards, an overview chart that compares this period with the last, and a focus card; every number rolls when the range changes
- **Run Inspector** `/blocks/run-inspector` — One agent run on one screen – who started whom as a live tree, every agent's calls as small bars on its card, and a click opens a call with its error right under it
- **Revenue Chat** `/blocks/revenue-chat` — A chat that answers with charts, on its own – KPI cards, a trend against last year, a split by region or a forecast; drag across a line or click a bar to ask about just that part
- **Agent Gallery** `/blocks/agent-gallery` — Slim gradient panels with one open product screen in the middle – pick a panel and it glides open
- **Mission Control** `/blocks/mission-control` — All agents at a glance – what happened since you looked on top, who runs under whom in the middle and what needs you on the side, with one filter for all three
- **Mission Timeline** `/blocks/mission-timeline` — All agents at a glance on one clock – what happened since you looked, every agent on its own lane and what needs you on the side, with one filter for all three
- **Live Session** `/blocks/live-session` — Work with a team of agents while they work – their conversation in the middle, the team's plan ticking off beside it and the shared context under it

#### Illustrations (31)

- **Cover Flow** `/illustrations/cover-flow` — Browse covers in 3D – drag, flick or scrub the row, it springs to the nearest cover; images drift in their frames over a soft reflection
- **Frost Cloud** `/illustrations/frost-cloud` — A frosted white cloud with eyes cut out of it, on a blue or red-orange sky – it floats, turns to look around, blinks, follows the pointer and bounces with a wink when clicked
- **Glow Cloud** `/illustrations/glow-cloud` — A glowing cloud with eyes in red-orange or blue – it floats, turns to look around, blinks, follows the pointer and bounces with a wink when clicked
- **Glow Keyboard** `/illustrations/glow-keyboard` — AI chat input that types itself over a glass keyboard – every key press sends a wave up the gradient floor
- **Integration Beam** `/illustrations/integration-beam` — Your product between the tools it connects – light pulses flow along curved beams, hover to focus a tool, click to pause it
- **Logo Cluster** `/illustrations/logo-cluster` — Your mark on a white disc in the middle – company logos bounce out of it and settle around it
- **Model Orbit** `/illustrations/model-orbit` — AI model makers evenly around a slanted track – app tiles leaning back with it and blue beams arcing to a hub with the agent's pixel mark; point at a logo for its name
- **Model Wheel** `/illustrations/model-wheel` — AI model names on a turning drum – the rows bend away at the edges and each model lands on a soft gray fill
- **Project Flow** `/illustrations/project-flow` — Animated scene of a client task branching into subtasks, notes and assigned roles
- **Agent Mode** `/illustrations/agent-mode` — A close crop of a chat composer on a soft gradient, where a cursor comes over to switch on the Agent pill and the placeholder turns into a task
- **DACH Region** `/illustrations/region-dach` — DACH map with fading neighbours and a pastel band along the border, switchable to the US, China, India, Brazil or Japan
- **Empty Calendar** `/illustrations/empty-calendar` — Stack of calendar cards marked empty, fanning out on hover
- **Inspect Agent Card** `/illustrations/inspect-agent-card` — An agent card seen like a selection in a design tool –
- **Inspect Composer** `/illustrations/inspect-composer`
- **Integration Flow** `/illustrations/integration-flow`
- **Model Menu** `/illustrations/model-menu`
- **Progress Pill** `/illustrations/progress-pill`
- **Voice Capture** `/illustrations/voice-capture`
- **Voice Orb** `/illustrations/voice-orb`
- **Tab Overload** `/illustrations/tab-overload`
- **World Map Continental** `/illustrations/world-map`
- **Ghosted Chat** `/illustrations/ghosted-chat` — Unanswered chat messages marked as read, with a thumbs-down reply on hover
- **Lead Sourcing** `/illustrations/lead-sourcing` — ChatGPT tile linked to Gmail and Grok, with a shine running along the connection
- **Enrichment Orbit** `/illustrations/enrichment-orbit` — Grok tile inside two rings with comets and data nodes orbiting around it
- **Outreach Branches** `/illustrations/outreach-branches` — Lines branching out to Gmail, Slack and Notion with colored pulses flowing down
- **Glass Folder** `/illustrations/glass-folder` — Glassy blue folder with documents behind a frosted pocket that tips open on hover
- **Side Folder** `/illustrations/side-folder` — Glassy blue folder on its side, documents sliding out to the right as the pocket swings open on hover
- **Team Invite** `/illustrations/team-invite` — Connected teammates – a cursor drags a new one into the empty slot, the line turns solid and they go online
- **Layer Stack** `/illustrations/layer-stack` — Isometric stack of five layers with a list beside it – the chosen entry lifts its layer out in color
- **Agent Team** `/illustrations/agent-team` — A prompt types itself and branches out into three agents, each with a role and overlapping tool logos
- **Integration Grid** `/illustrations/integration-grid` — Honeycomb-like wall of integration logos around a bright centre tile with your product mark, fading out toward the edges

#### Motion (11)

- **Apricot Gradient** `/motion/apricot-gradient` — A warm, glowing backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Blur Crossfade** `/motion/blur-crossfade` — Swaps content with a soft blur while the box glides smoothly to the size of what comes next
- **Gradient Floor** `/motion/gradient-floor` — A blurred colour gradient that glows up from the bottom edge – two layers that drift and morph
- **Gradient Text** `/motion/gradient-text` — Letters cut from a liquid, ever-flowing gradient – the color sweeps across the word the first time it's seen
- **Grid Background** `/motion/grid-background` — A fine line grid that drifts slowly behind your content and fades out towards the edges
- **Iris Gradient** `/motion/iris-gradient` — A soft, dreamy backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Lagoon Gradient** `/motion/lagoon-gradient` — A calm, watery backdrop of folded colour drawn live in WebGL that keeps its colour evenly spread, with its own dark-mode version
- **Number Ticker** `/motion/number-ticker` — Odometer-style numbers – every digit rolls to its new value and counts in from zero when it scrolls into view
- **Shimmer Loader** `/motion/shimmer-loader` — Skeleton blocks that share one soft light sweep, plus shimmering text for “Thinking…” states
- **Text Reveal** `/motion/text-reveal` — Text that arrives word by word or letter by letter – each piece rises out of a soft blur as it scrolls into view
- **Tilt Card** `/motion/tilt-card` — A card that tilts in 3D towards the pointer, with a soft glare that follows it and a smooth spring back

---

*조사: ego-browser 공개 페이지 실측 2026-12-15. Pro 소스 미사용. 토큰·스펙은 공개 문서와 computed style 기준.*

## 2026-12-18 illustrations follow-up (Loop 205)

- Read **Voice Orb** in full: a sphere of dots (idle breathes, listening pushes dots out with level, thinking collapses to a spinning ring, speaking ripples). Its own rule: not beside text and not below ~96px — use Thinking State / Thinking Loader there. Freedive's 26px glossy panel orb broke both, so the panel now leads with the Thinking State pixel mark (Agent Island's agent mark) and the orb component is gone.
- Relevant for later: **Voice Capture** (already the composer, Loop 196), **Model Menu** / **Model Wheel** (provider and model pickers), **Integration Beam** (providers screen hero). The rest are marketing scenes (folders, maps, CRM).
- **Model Picker** (Loop 206): opened the live preview and read its stylesheet (`.ui-mdpc*`): pop 320px r10 with popover shadow and a fade + 0.96 scale from the trigger corner, card padding 4px, head 28px 10/16 uppercase +0.5px, option ≥44px 6/8 padding r6 gap 10, 20px white glyph tile r5 with a 0.5px ring, title 13/500, desc 12/16, accent check, `[data-pointing]` dims other rows to 0.55, settings rows 32px with a 26×16 r5 switch, foot 36px with 12px caption and 20px kbd hints. Cloned all of it except the bars, thinking/effort and web-search rows (Freedive has no such per-message settings or real metrics).

