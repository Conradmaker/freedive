# Design system

Freedive's renderer is built on the **affectUI Clean** design system paired with neutral chrome / inset canvas craft (`_heyrico` / `acedesign.io` layout discipline): measured Clean tokens as a single source, **19 active MIT-licensed affectUI components** vendored in `src/renderer/src/affectui/` (17 unused ones pruned), direct Tabler icon subpaths in `src/renderer/src/icons.ts` (~623 modules / ~213 ms Vite build), and Freedive-owned components for Pro patterns (referenced from public previews, never copied). All 5 locales (`en`, `ko`, `zh`, `ja`, `hi`) have full translation parity, including `html[lang="ko"] { word-break: keep-all; }`. The earlier audits live in [docs/research/affectui-full-audit.md](research/affectui-full-audit.md) and [docs/research/design-system.md](research/design-system.md).

## Tokens (TASK-34 Part E)

Single source: `src/renderer/src/styles/tokens.css`. App UI uses only **400 / 500** weights and the sizes **11 / 12 / 13 / 14 / 16 / 20 / 24px**, plus one 28px hero title; `tests/ui/type-scale.test.ts` fails on any other size or weight in app CSS (TASK-64). The `--aui-*` names remain for vendored affectUI components; their radius values are aligned to the Freedive ladder (6 / 8 / 10). Contrast deviations from measured Clean are called out explicitly below instead of hidden behind "measured":

| Token | Light | Dark |
| --- | --- | --- |
| `--fd-radius-chip` / `--fd-radius-control` / `--fd-radius-card` / `--fd-radius-panel` / `--fd-radius-composer` / `--fd-radius-pill` | 6 / 8 / 10 / 12 / 16 / 999px | same |
| `--aui-radius-sm` / `--aui-radius` / `--aui-radius-lg` | 6px / 8px / 10px | same |
| `--fd-weight-regular` / `--fd-weight-medium` | 400 / 500 | same |
| `--aui-ink` | `rgba(0,0,0,.88)` | `#eeeeee` |
| `--fd-text-secondary` | `rgba(0,0,0,.61)` | `#b5b5b5` |
| `--aui-muted` | `rgba(0,0,0,.60)`¹ | `rgba(255,255,255,.55)` |
| `--aui-placeholder` | `rgba(0,0,0,.3)` | `rgba(255,255,255,.3)` |
| `--aui-surface` / `--fd-surface` | `#ffffff` | `#212121` |
| `--fd-bg` / `--fd-canvas` | `#ffffff` / `#f6f7f9` | `#1a1a1a` / `#141415` |
| `--fd-sidebar` / `--fd-inspector` / `--fd-selected` | `#fafafa` / `#fbfcfd` / `rgba(0,0,0,.055)` | `#151516` / `#151516` / `#292929` |
| `--aui-border` / `--aui-border-strong` | `rgba(0,0,0,.08)` / `.13` | `rgba(255,255,255,.08)` / `.12` |
| `--aui-primary` / `--aui-on-primary` | `rgba(0,0,0,.88)` / `#fff` | `rgba(255,255,255,.92)` / `#1a1a1a` |
| `--aui-focus` | `rgba(0,96,226,.7)` | `rgba(77,141,255,.8)` |
| `--fd-accent` / `--fd-accent-strong` | `#0190fe` / `#0068bd`² | `#4fb0fe` / `#0068bd`² |
| `--aui-danger` / `--aui-warning` / `--aui-success` / `--aui-info` | `#c4320a` / `#8f4a00`² / `#146b3a`² / `#005bb0`² | `#ff8a7a` / `#ffb35c` / `#63c98d` / `#4fb0fe` |
| `--aui-blue/green/amber/orange/red/pink/purple/teal/cyan` | `#0190fe` `#5fc88a` `#e8b000` `#f28a2e` `#f04438` `#ee3e9e` `#a651f0` `#13b3a0` `#14b3f0` | blue raised to `#4fb0fe`, rest shared |

¹ **Adjusted (TASK-17, TASK-34 follow-up):** the measured light muted was `rgba(0,0,0,.45)` (~3.4:1 on white, fails WCAG AA 4.5:1). It is raised to `.60` (~5.7:1 on white). Dark muted is raised from `.48` to `.55` so 11–12px muted labels and `<Kbd>` chips clear 4.8:1 on raised dark surfaces (`#212121` 5.8:1, `--fd-code-bg` 5.1:1, composer `#202021` 5.8:1; kbd chips 5.3:1). Dark secondary ink `#b5b5b5` stays reserved for labels needing >7:1 (hero subtitle, `.composer-mode-hint`).
² **Adjusted (TASK-17 follow-up):** the measured light status text colors fail AA on their own soft tints; they are darkened to `#146b3a` / `#8f4a00` / `#005bb0` (≈6:1 on their soft backgrounds). The azure allow-button variant on white is deepened `#0190fe` → `#0068bd` (≈5.7:1). Vendored Segmented labels use `--fd-text-secondary` (not dark `--aui-muted`), which clears 4.5:1 on raised dark surfaces.

- **Shadows**: `--aui-shadow-card` / `--aui-shadow-popover` keep the measured Clean multi-layer values; `--fd-shadow-modal` is the single modal/drawer elevation (light `0 18px 48px rgba(0,0,0,.18)`, dark `0 18px 48px rgba(0,0,0,.48)`). `--fd-shadow-soft` was removed; app CSS no longer uses slate-tinted shadows or `rgba(15,23,42,·)`.
- **Scrim**: `--fd-scrim: rgba(0,0,0,.2)` backs the narrow Inspector drawer.
- **Freedive surface aliases**: `--fd-bg`, `--fd-surface`, `--fd-canvas`, `--fd-inspector`, `--fd-sidebar`, `--fd-subtle`, `--fd-hover`, `--fd-selected`, `--fd-border`, `--fd-hairline`, `--fd-border-strong`, `--fd-text-secondary`, `--fd-rail`, `--fd-scrim`, `--fd-glass`/`--fd-glass-strong`, `--fd-code-bg`, `--fd-accent-soft`, `--fd-accent-ring`.

## Typography

Font stack (`--aui-font`, TASK-19): Inter / InterVariable for Latin, then `-apple-system` / Segoe UI / system-ui, then explicit platform fallbacks in a defined order — Apple SD Gothic Neo, Malgun Gothic (Korean); Hiragino Sans, Hiragino Kaku Gothic ProN, Yu Gothic, Meiryo (Japanese); PingFang SC/TC, Microsoft YaHei/JhengHei (Chinese); Noto Sans KR, Noto Sans CJK KR/SC/JP, Noto Sans SC/JP; Noto Sans Devanagari, Nirmala UI, Mangal (Hindi); generic sans-serif last. CJK and Devanagari glyphs come from system fonts — no webfonts are downloaded. Mono: `ui-monospace` → SF Mono/Menlo/Consolas/Liberation Mono. `<html lang>` follows the active locale.

Type ladder tokens: `--fd-fs-micro` 11, `--fd-fs-meta` 12, `--fd-fs-body-sm` 13, `--fd-fs-body` 14, `--fd-fs-lead` 16, `--fd-fs-section` 20, `--fd-fs-title` 24, `--fd-fs-display` 24. App styles never go below 11px; vendored affectUI components keep their upstream CSS untouched.

| Role | Size / line-height | Notes |
| --- | --- | --- |
| Micro | 11px / 16 (`--fd-fs-micro`) | timestamps, kbd, numbers — the floor |
| Meta | 12px / 16 (`--fd-fs-meta`) | hints, badges, status labels |
| Body-sm | 13px / 20 (`--fd-fs-body-sm`) | secondary copy, fields, rows |
| Body | 14px / 20 (prose 22) (`--fd-fs-body`) | default copy, `overflow-wrap: break-word` |
| Lead | 16px / 24 (`--fd-fs-lead`) | lead paragraphs |
| Section | 20px / 24 (`--fd-fs-section`) | section display |
| Screen title | 24px / 32, `-0.24px` (`--fd-fs-title`, affectUI `.ui-as-page-title`) | Providers/Settings/Doctor titles (TASK-33) |
| Display | 24px / 32, `-0.48px` (`--fd-fs-display`) | Large display text; the session hero title is affectUI Start's 28/34/500, `-0.025em` |
| Header title | 13px / 500 | session header crumb, row names, group labels in the sidebar are 12px |

## Geometry

- **Spacing**: 2px grid (`--fd-space-1..16` = 2/4/6/8/12/16/20/24/32px).
- **Controls**: `--fd-control-xs` 24 / `--fd-control-sm` 28 / `--fd-control-md` 32 / `--fd-control-lg` 36; chip height 20 (`--fd-chip-h`). Header controls and Segmented use 28px; composer toolbar buttons are 28px.
- **Radius**: chip/kbd 6, control/row 8, card 10, panel/dialog 12, composer/modal 16, pill 999 (dots, avatars, status pills only). No raw 7/9/11/14px radii remain in app CSS, but raw 4/5px radii still appear in 11 places — `brand.css` (`.about-brand-meta` 5px) and `setup.css` (onboarding title focus ring/disclosure link, provider/settings skeleton lines, doctor code chip, provider status badge, HUD/QuickPanel risk chips/pills) — plus 1–2px marker remnants in `setup.css` (onboarding progress 2px, compact approval progress 1px) and `session.css` (annotation arrow 2px). Tokenizing these to the ladder is a follow-up.
- **Layout (TASK-34 D0/D2)**: sidebar 224px (200px at 960–1119, 80px folded), nav rows 30px high at r8 13/500 with 20px icons; session header 48px high with a 13/500 title (affectUI `.ui-as-bar--main`, padding 0 12 0 18); page/session content max 800px (`760px` inner with 20px side padding), producing 760/712/652px inner widths at 1440/960/1240; Inspector docked column 316px at ≥1240 and 360px drawer at 960–1239.
- **Padding**: cards 16–20px; approval card 16px (max 520px, r16); the done answer is plain text with 30px pill chips (no card); composer = affectUI Chat Composer (`.ui-ccc`): white writing area r16 with 14/10/10 padding and a 40px two-line field, toolbar = *when to ask* (affectUI Select as a quiet text button) on the left, model picker · mic · send on the right; the tray below shows the run state, and the Enter hint only while the field accepts input; Inspector body 16/14/24.

## Shell and layout

- **Inset app shell**: neutral outer chrome (`#f6f6f7` light / `#111112` dark) frames a crisp inset white/dark canvas (`12px` radius, hairline border).
- **Sidebar** follows the affectUI app shell (`.ui-as-side`): an 18px brand tile and the name as plain 14/500 text in one 30px row (no version pill: the version lives in Settings › About), 30px nav rows at 13px with 16px muted icons, `aria-current="page"` on the active row, and one static dot for the session (`SessionDot`): blue while it runs, amber once it waits for your answer (Ace's Marketer), also on Settings' way back. A 28px button in the brand row, or `⌘\`, folds it to a rail of 34px icon tiles (affectUI App Shell *Collapse sidebar* and Double Sidebar; Ace's Lightbound), remembered across starts; it is 80px wide so the Mac's window buttons fit above it. Names become tooltips and stay for screen readers, a missing permission stays as one amber icon, and Settings always shows its words.
- **Session header** (48px): crumbs *Session / first request*, a state pill only when there is something to say, the elapsed time, then Stop while a run is active, the details toggle (`aria-expanded`/`aria-controls`) and New.
- **Session content** is always inside `.session-content` (`max-width: 800px`, 20px sides). The thread is a 680px column.
- **Details panel, docked** (≥1240px): a 300px column on the right. Closed until asked for, and it stays the way you left it (`freedive.details-open`). One column of folding sections, no tabs: *Steps*, *Used in this session*, *Last step*, *Activity* (`details-steps|usage|speed|activity`), each a 13/500 head that folds with a chevron; folded content is `inert`.
- **Details panel, drawer** (960–1239px): the same column as a 360px (or `100vw - 48px`) right slide-over with scrim, `role="dialog" aria-modal="true"`, focus trap (controls in folded sections are skipped), Esc close, focus return to the header toggle, and 300ms slide.

## Principles (TASK-64)

Where a choice is open, these decide it. They come from Rico's own letter and work (`_heyrico`, acedesign.io: Twin, Langdock, Teamloom); the parts come from affectUI Clean.

1. **One thing leads each screen.** One primary button, one title, one lead line. Everything else is quiet.
2. **Say each thing once.** If the mark shows the state, no pill repeats it. If the button says *Stop*, no hint explains it.
3. **Colour carries meaning only.** Logos and status have colour; layout is made with space, hairlines and two weights.
4. **An error says what to do next.** The known cause and the way out come first, the raw words stay small below.
5. **What the agent did can be seen and stopped.** Steps, approval and Stop are always one glance or one key away.
6. **The words fit the row in all five languages.** Shorten the sentence before shrinking the type.

## Reference map (TASK-68)

Which public affectUI example each part of the app follows; these were opened and measured. On 2026-12-23 the names on all four lists (components, screens, blocks, illustrations) were gone through for parts still missing: that is how the panel got Voice Capture. Open the example first when you change or add one of these.

| Part of the app | affectUI example |
| --- | --- |
| Window, sidebar, foot card | App Shell, AI Chat, Platform Sidebar, Double Sidebar |
| Empty session | AI Chat / Overview |
| Running session | AI Chat / Agents, Agent Chat / Progress, Thinking State, Agent Plan |
| Activity | Agent / Activity (screen); a request's details: Agent / Run Detail (one time axis for all steps) and Agent Time Split (the ticked bar) |
| A question back | Decision Card: the answers numbered, to click, press or say; the last row is the box below |
| Details panel | Live Session, Agent Plan |
| Composer, dictation, model picker | Chat Composer, Agent Steering, Model Picker |
| Approval card, when to ask | Approval Card, Agent / Permissions. One edge only, the card's own: no rules between its parts, no ring on the icon, the picture or the keys. The picture of the screen is a shade darker instead, so that a page's words do not pass for the card's |
| Answers | Message Actions |
| Panel at rest and at work | Agent Island (one line that opens into a card), Command Menu |
| The cloud on the panel | Frost Cloud, Glow Cloud (illustrations) |
| Panel while you speak | Voice Capture (illustration) |
| Pointer and marks on the screen | Computer Use (one pointer that stays and glides) |
| Models, keys, first download | Settings / Models, Integrations, Integration Settings, Model Pull |
| Recommended, on Models | Latency Range: a tinted frame with a head and one way out, a white card in it with one thing said large and a small chart beside it |
| With or without a decision model | Card "Replies": two cards to choose from, each with its own number |
| Recommended plans | Integration Picker: the list at the start, the chosen one beside it with its marks on a small stage |
| Recommended models | Agent / Model Usage and Ace's Langdock table: logo tile, name, one muted line, thin bars beside their numbers; the row is the button |
| When to ask | Autonomy Dial: every row is held against the engine's rules by `tests/ui/autonomy.test.tsx` |
| Settings, memory, permissions | Settings, Memory Panel, Agent / Permissions |
| Shortcut field | Select trigger with Kbd inside: there is no recorder in the catalogue |
| Doctor | Fix Connection |
| First run | Onboarding / Ready |
| Short messages | Toaster |

Left out by what they are for, since Freedive has one agent and one person: fleets and hand-offs (Agent Board, Crew, Swimlanes, Mission Control), team screens (CRM, Kanban, Members, Subscription), marketing blocks (Pricing, Testimonials, Logo Marquee), and charts of cost or tokens beyond the few rows in the details panel.

### All 321 public examples, sorted (2026-12-23)

The four public lists were read again (201 components, 66 screens, 22 blocks, 32 illustrations) and every name put in one place. Opened and photographed: about 110, those that could matter here; the rest were sorted by name and one-line description.

| | Count | What they are |
| --- | --- | --- |
| Followed | 58 | A part of the app was built to the example's measures |
| Same job | 76 | We have our own part for it, usually one row or line where the example is a card |
| Many agents | 64 | Fleets, hand-offs, boards, roadmaps: Freedive is one agent |
| Team or business | 47 | CRM, mail, invoices, members, calendars, pricing |
| Developer tools | 36 | Traces, evals, diffs, threat models, decision trees |
| Pictures for a web page | 25 | Illustrations that explain a product and do nothing in an app |
| No use here | 15 | Charts, tables, one-time codes, color pickers |

- **Followed, components:** agent-island, agent-plan, agent-steering, agent-time-split, approval-card, autonomy-dial, badge, button, card, chat-composer, checkbox, command-menu, computer-use, dialog, decision-card, empty-state, form-field, icon-button, integration-settings, kbd, memory-panel, message-actions, model-picker, model-pull, progress-tracker, segmented-control, select, skeleton, smart-recommendation, spinner, switch, tag-input, text-area, text-field, thinking-loader, thinking-state, toaster, tooltip.
- **Followed, screens:** agent-activity, agent-permissions, agent-run-detail, agent-chat-progress, ai-chat-agents, ai-chat-connection, assistant-overview, agent-chat, app-shell, integrations, onboarding-ready, settings-general, settings-models, settings-preferences, settings-privacy; **blocks:** live-session, platform-sidebar; **illustrations:** frost-cloud, glow-cloud, voice-capture.
- **Same job:** agent-activity-log, context-window, number-input, run-controls, scroll-area, trace-waterfall, usage-meter, voice-session, breakdown-chart, combobox, separator, popover, agent-recap, agent-timing, ai-answer, approval-gates, away-summary, blocked-on-you, change-summary, compact-breakdown, confidence-gate, context-menu, cost-waterfall, decision-inbox, dropdown-menu, fallback-chain, feedback-memory, hover-card, integration-picker, latency-range, model-cascade, model-fit, model-router, model-usage, notification-stack, permission-request, prompt-history, reasoning-summary, response-stream, run-window, running-now, setup-guide, stepper-form, tips-panel, toggle-group, token-budget, tool-activity, tool-call-card, workflow-run-timeline, prompt-library, inference-trace, agent-trail, settings-security, agent-run, agent-step-inspector, agent-memory, agent-tool-calls, agent-thread, agent-chat-rail, assistant-home, onboarding, settings-notifications, app-shell-flat, app-shell-floating, app-shell-island, ai-chat-workflow, agent-guardrails, agent-executions, run-inspector, agent-overview, automation-sidebar, app-directory, model-menu, voice-orb, progress-pill, screen-reveal.

Added by this pass: **Decision Card** (a question with its answers) and **Agent / Run Detail** with **Agent Time Split** (where the time of a request went). Measured and already equal: the select's list (13/20 rows 32px high, 4px inset, hairline and soft shadow) and the buttons (28px, 6px radius).

### Rico's works beside ours

All nine works on acedesign.io were gone through on 2026-12-23 (Lightbound, Conduit, Twin, Langdock, Marketer, Alpaca, Aster, Scout, Teamloom). What they share and what the app does with it:

| In his works | In Freedive |
| --- | --- |
| One column of 640–700px in the middle, a small title, much air; the head of a list stands outside its card (Lightbound home, Marketer Activity) | Session, page frame and `PageGroup` |
| A finished run is one line: what it did, how long; the steps are behind it (Alpaca run log, Marketer thread) | `ThinkingSteps`: *6 steps · Ledger, Mail · 12s* |
| What needs you comes first, in one warm color, with the answer beside it (Marketer *Needs input*) | Approval card, amber dot in the sidebar, Doctor's *Fix* |
| Black is for the one main action, blue only for what is alive or chosen | Buttons, `--fd-agent` |
| Hairlines and light instead of boxes; dark is its own design, not an inversion | Card shadow tokens, dark thumb and tray |

## Setup screens

- **Page frame** (`components/Page.tsx`, `styles/page.css`): Models, Settings and Doctor share it. One 760px column (696px of content), 46px from the top. `Page` = 24/500 title and a 13px line. `PageGroup` = 14/500 head, an optional line, count or action on the right, 32px apart. Inside, one r12 card of 60px `PageRow`s: a 13/500 name and one muted 12px line at the start, the control at the end; `is-stacked` puts a wide control under its name. A new setting is a `PageRow`; no screen draws its own card. Links inside a sentence are ink with a faint underline.

- **Onboarding** (`styles/onboarding.css`, affectUI Onboarding / Ready): two halves. Left: a 400px column with three dashes for progress, the 24/500 title, one line, three 60px steps with one action each, and a full-width *Start*; brand at the top left (window drag area), language at the bottom left. Right: `SetupScene`, a 12s scene drawn in CSS (you say it, the pointer types the reply, Freedive asks before sending), still under reduced motion and hidden below 1080px. The shortcut step opens the panel; before a model is connected it also rehearses "scroll down" with the demo, so nothing is captured, sent or touched.
- **Models** (`ProvidersScreen`, `styles/models.css`): affectUI Settings / Models in the page frame. First what is in use, as three rows: *Main*, *Quick click* and *Background*, each with the model picker. Then a search field and two groups: *Connected* (logo tile, name, *In use* chip, number of models) and what can be connected, by kind. A row opens its page in a dialog (`ProviderDialog`): key or sign-in, then the models of that plan in place (`ProviderModels`), also right after a key is accepted. A local server that is found gets a one-click row.
- **Settings**: while it is open the app sidebar becomes `SettingsNav` (*‹ Settings*, then two groups with 12px muted labels). Each section is a page in the frame above; settings save by themselves. *When to ask* is affectUI Autonomy Dial: three stops, and under them what Freedive does, in two groups (*On its own*, *Asks first*) between which the rows glide; a lock marks what always asks. **Memory** (`MemoryPanel`, affectUI Memory Panel): one row per note, *Edit* / *Forget* on hover or focus, an in-place editor (Enter saves, Esc cancels), and an 8s *Undo* after forgetting or resetting.
- **Errors in a session** (`session/ErrorCard.tsx`, `.fault`; affectUI AI Chat / Fix Connection, measured 2026-12-24): one gray r10 box, 10/12/12 padding. What happened in 13/500, one muted line on what helps, one black button, the other ways beside it. The engine's own words and the error code open with *Details*. The floating island words an error the same way (`.isl-help`).
- **Number field** (`components/NumberField.tsx`, affectUI Number Input): 144×32, the unit inside beside the value, − and + (24px) that repeat while held, arrow keys and Page Up / Down; saved on Enter, on leaving, or when the button is let go. All controls of a card end on one line.
- **One place for a fact**: system, input and capture are in Doctor only (Settings › Advanced no longer repeats them); setup again is a line of its own, like *Clear history*.
- **CSS variables** that are used without a fallback must exist (`tests/ui/css-variables.test.ts`): a wrong name draws nothing and says nothing.
- **Activity rows** (affectUI Agent / Activity): one status per row, how it ended when it failed or was stopped, otherwise who let it. *Ask again* is a quiet button that turns to ink when its row is pointed at or focused.
- **Doctor** (`styles/doctor.css`, affectUI Fix Connection, in the page frame): the result first (green or amber tile, one phrase, the counts, *Run again*), then *Fix* with only what needs you and its button, then *Working* folded by group with a count. Optional providers never block (`doctor.ts` and `bridge/studio.ts` agree).
- **Quick panel** (`styles/panel.css`, affectUI Agent Island with Frost Cloud): a cloud (`components/brand/Buddy.tsx`) floats at the top centre and one white surface (`components/island/Shell.tsx`) hangs under it. The window is see-through and stays in one place; clicks beside the surface go to the app below.
  - **One line**: 260–380px, as wide as its words need, moved by a spring (`lib/spring.ts`). It shows the state: a mark, what is being done now, the time, *Stop*. Each step stays at least 0.42 s; the old words blur out as the new ones come into focus (`island/Line.tsx`), so quick steps can still be read.
  - **Card**: 420px. It opens by itself for a question, a failure and the result; a result folds back into the line after 7 s, a question or failure does not. It carries the last steps, *Take over*, *Retry*, and the approval card with its own *Stop*.
  - **The cloud reacts**: rest, listening (moves with your voice), thinking, working, asking, done, stuck. With reduced motion only the face changes.
  - While you speak (Voice Capture): your voice as ink bars, the words under it, *Discard* `Esc` and *Send* `↵`. The card's foot has the model and *Voice ⌘D*.
- **Overlay**: click-through; the affectUI `Computer Use` cursor, which glides, gives a little (0.8, 300 ms) when it arrives to press, and keeps its `Freedive` tag for the whole task (on the other side at the screen's edge), and hover-`×` annotations (`circle`/`box`/`point`/`label`/`arrow`/`path`, a freehand line), in the color or background the user asked for. Nothing else is drawn.
- **Vendored controls**: `TextField`, `TagInput`, `Button`, and `FormField` honor localized labels, `data-motion="reduced"`, and static-hint WCAG AA contrast (error-only fade animations in `FormField`).

## Freedive-owned Pro-pattern components

Reimplemented natively from the public previews (`src/renderer/src/components/` and screens):

- **SessionScreen** — hero state as affectUI AI Chat / Overview (`.ui-as-start` 672px: 28/34 title, subtitle, composer 30px below, then one Overview card *Example requests* — 12/500 head, rows with an 18px icon tile, 13px title and 11px hint on the right) and active run state (affectUI AI Chat bar: *Session / first request* crumbs — the section's 16px icon, muted home, faint slash, 13/500 ink task with ellipsis — started elapsed, step n/m, tool-call count and state pill, thinking indicator only while thinking/transcribing, timeline, paused notice, approval slot, bottom composer). Empty and active states never duplicate the composer or the old orb card.
- **ApprovalCard** — the affectUI Approval Card (`.ui-apc`, Clean), only what helps you answer: the action as the title, its effect as one muted line with the voice hint, a plain countdown, the exact text when it types, the strip of screen round the target as wide as the card with a ring where it will press, then one *remember* checkbox, quiet Deny + `Esc` and primary Allow + `⌘⇧↵`. The primary says the outcome where Freedive's own check knows it (*Delete*, *Send*, *Open*, *Run*; Ace's Conduit), never a word taken from the screen, and is the soft red button when nothing brings it back. A badge appears only when the action destroys something, and that card says *This asks every time* instead of the checkbox. With `onStop` (the panel) it adds a Stop button. Keys: `Y`/`1` once, `N`/`Esc` deny, `2` session, `3` always. In the panel and HUD the answer morphs into a 40px resolved row (`approval-resolved`); in the thread it stays as a line on the step that asked. While it is open the state is said once (the pill in the header); the step list says where it stopped (*Waiting at step 2*, its mark amber) and the field says what it is for (*Allow above, or say what to do instead*), after affectUI Approval Gates' *Ask for changes*. The field and the microphone stay open: a typed or spoken yes or no answers the card, anything else replaces the step. On the island the question comes first and the field is the last line. The card takes the keyboard only from an empty field; a half-written sentence keeps it.
- **DecisionCard / AnswerRows** (`AnswerRows.tsx`) — affectUI Decision Card (Clean), measured: r14 card with 6px inside, an 11/500 amber tag on a 28px line, the question 14/500, rows 32px high with a 20px r6 number. Two to four answers; a number key picks outside a field, a lone number or "the second one" does in the box and by voice (`core/answers.ts`). The panel shows the rows under the question, its own box taking any other answer.
- **ThinkingSteps** — each run of computer-use steps is one affectUI Thinking State (`.ui-thinkc`), not a stack of cards: a 36px quiet line (3×3 pixel mark that blinks while it works, *Working…* with a shimmer or *N steps*, time in placeholder grey, chevron on hover), then the steps on a 1px rail with 5px dots; the active step is a 6px blue square that pulses, a failed one a red alert icon. A step you cut off (Stop, a correction, taking over; reason `cut-short`) never ran, so it is no failure: a hollow dot, a muted label and *· Not run*, not counted in *N not done*; the one running at that moment (`interrupted`) says *· Stopped*, since it may have run in part; the panel island shows both with a dash instead of a cross. A finished step shows no driver note ("Opened: Safari", in English): its label says it already. Open while running or after a failure, folded once done. A request in several parts ends its list, while it runs, with one quiet row *Still to do: …* on a hollow dot (affectUI Agent Plan's pending step: an empty circle and a quieter name), as does every step to come; the one that waits for your answer is orange and still, like the dot in the sidebar; the panel shows it with an empty circle and its ring counts what is left. The same mark and shimmer show *Thinking* under the last message and lead the panel island.
- **Timeline / DoneCard / ErrorCard** — affectUI AI Chat / Agents thread: a 680px column (40/32 padding, 22px between turns), user bubble on the right, plain 14px answers. The timeline keeps `timeline-user`, `timeline-assistant`, `action-card` (a ThinkingSteps row) and `timeline-error` contracts; summary notes render `DoneCard` as plain text: the lead line is the summary itself with its icon (green check only when checked on screen); *Not confirmed. Check the screen* and *Stopped* come as a small note under it (`.done-note`), and a verdict leads only when there is no summary; then affectUI **Message Actions** (`.mac`, measured from `.ui-mac*`): a quiet row of 28px icon buttons with 16px glyphs — *Copy* (morphs into a green check with a *Copied* tip), *Run again* (spins, re-sends that answer's own request), *Read aloud* (the speaker turns into four bouncing blue bars while that answer is spoken; a second press stops it; `speech.read` / `speech.stop`) and *View details* (left out while the details panel is open); names show as a small popover tip after 380ms; older answers' bars sit at 0.6 opacity until pointed at. New session and the next instruction are not repeated there: they are the header's + and the composer. ErrorCard is the same plain answer with a red alert and the error code as a mono chip. A provider failure is sorted in the main process (`providerErrorCode`: `provider-auth`, `-rate`, `-model`, `-timeout`, `-offline`, `-busy`) so the lead line says the cause and the next step in plain words, with the provider's own words and the code small below (`.done-note.is-raw`). After a retry the card says *Tried again*. Then pill chips: Retry first only when recoverable, the provider deep link when the code is provider-related, then Open settings / Run Doctor. The approval card's remember option is the affectUI Checkbox. Times in the thread use muted, not affectUI's faint grey, to keep 4.5:1.
- **Composer (ChatComposer)** — one composer family for hero and active states: textarea with 160px max resize, ModelSwitcher, mic (`⌘D`/`Ctrl+D` voice toggle), and send; no Stop button (the header owns the sole `stop-button`). The status footer shows only while busy or awaiting approval; when busy it switches to an affectUI `Agent Steering` hint (`↵ steer next step`) signaling live mid-task steering. While listening it takes affectUI Chat Composer's dictation state: the words heard so far fill the empty field in placeholder grey, the model picker gives way to a 16-bar trace of the mic level (2.4px bars on a 6px pitch in a 24px lane, `--aui-focus` blue, 0.11s height ease), and mic + send become ✕ *Discard (Esc)* and a solid ✓ *Done talking*. A held mic button stays a mic until release.
- **Inspector** (`Inspector.tsx`, the details panel) — *Steps*: per request, the last 8 with *N earlier steps*, a word only when something was missed, Retry on a failed one. *Used in this session*: model, time, screens sent, requests and tokens as rows; the time turns amber past the warn line. *Last step*: the 6-clock bar with its legend. *Activity*: folded until opened.
- **Session budget note** — once a run passes the warn line (Settings › Safety › Limits), the session header shows *80% of 30 min used* in `--aui-warning` 12/500 beside the clock, and the panel's foot line says the same in place of the screens-sent count; nothing shows before that.
- **Activity** (`screens/ActivityScreen.tsx`, `styles/activity.css`, affectUI Agent / Activity): with few questions asked, this is where you see what was done without you. The 48px bar holds the title, four filters with counts and the search; a gray 32px head per day; 57px rows with the time, the app's own icon, the request, and under it who let it (blue dot *On its own*, amber *You allowed*), the apps, steps and time. A row opens the details at the right (340px; over the list below 1120px). *Ask again* puts the request in the box and does not send it. The example's *Undo* is left out: Freedive cannot take back what another app did.
- **ReadinessBar** — not a strip above the screen but affectUI AI Chat's sidebar foot card (`.ui-as-guide`): r12 card above the studio tools, the brain with its status dot and a chevron (opens Providers), its state · mode with the hotkey keys, then a hairline and the permissions line (green check, or an amber alert with the denied count, Open System Settings and a re-check icon); permission names exposed `sr-only`. With it gone from the top, each screen's own 48px bar is the first thing in the main panel, as in AI Chat.
- **Recommended** (`RecommendedScreen.tsx`, `styles/recommended.css`, shared pieces in `components/Recommendations.tsx`): a screen of its own, below Models. Two choice cards (*with a decision model* / *LLM only*) hold for the whole page. *Plans* is a tablist with the chosen set beside it: who gives what, its pairs with their times, and *Use*, or *Connect* where a plan is missing. *Models* is a table of 15 in two groups, ready and after connecting, by time or by score; a row unfolds to its five errands, the places it can come from and whose numbers these are. Its button is a word until the pointer or the focus is on the row. Bars are 4px, one hue; the strong one is the pair in use. No score is a dash, never an empty bar.
- **The way there** (`RecommendedCard`), under *in use* on Models: the pair in use, else the best one for what is connected with *Use*, else the plan to begin with; the four quickest beside it; *See all*. Nothing else about recommendations is on Models.
- **ProviderLogo** (`ProviderLogo.tsx`): the companies' marks from `assets/brands/`, one color (`currentColor`), no brand colors anywhere.
- **ModelSwitcher** (`ModelSwitcher.tsx`, rows in `ModelRows.tsx`) = affectUI Model Picker, wider: opens from the composer, the Quick Panel's foot and Providers. Four views: *Combos* (the pairs inside the plans that are connected, then popular models, `shared/model-combos.ts`; one click sets the main model, the quick click and what happens when it fails), *Main*, *Quick click* and *Background* (`sideGroups`; what our own runs with a model came to stands beside it); a search field in the last two; one group per connected subscription or key with its models under it, the one in use first; a row is one click to switch and shows what is known (*Tested*, the median answer time on this Mac after three answers). While a task runs the rows are disabled. Providers shows the same rows in place (`ProviderModels.tsx`), also right after a key is accepted (*Connected · N models*).
- **ModelPull** = affectUI Model Pull (Clean), measured: the speech model's first download as a r14 card — 30px logo tile, name + size, a *Downloading N%* pill with a spinner; one 32px row per file (16px line glyph, kind label with an *n of m* tag, 6px bar blue for weights / green for the rest with a sheen while it grows, size, ✓); a gray foot with *Download → Load → Ready* and speed · time left. Shown in the panel while the first voice request waits, and in Settings › Voice. Studio: `?scenario=stt-download`.
- **QuickPanel** (the `⌃Space` panel, the only control surface; described above) and **OverlayHud** (click-through pointer and marks). The pointer stays for the whole run and glides from place to place on a spring; it never blinks out between steps. When to ask (always / if risky / full access) is in Settings › Safety as affectUI Agent / Permissions' autonomy tiles (a 3px grey tray, a raised card sliding under the choice, 16px icon that turns blue, 13/500 name, 12px one-line hint; a radiogroup with arrow keys) and on the composer toolbar (affectUI Chat Composer's *Request approval* slot), with the same icons in both; the TASK-33 rebuild replaced the legacy Onboarding, Providers, Settings, Doctor and setup screen components.
- **Segmented** wrapper (`ui.tsx`) extends the vendored `SegmentedControl` with `fullWidth`, `kind: 'radio' | 'tabs'`, `disabled`, per-option `disabled`/`controls`; visible labels remain the accessible names (do not map `title` to `aria-label`).

## Motion

- Tokens: `--fd-dur-press: 120ms`, `--fd-dur-hover: 150ms`, `--fd-dur-enter: 200ms`, `--fd-dur-panel: 300ms` (legacy aliases `--fd-dur-standard` 200ms, `--fd-dur-calm` 300ms).
- Springs (`lib/spring.ts`) move only the island's size and the pointer; everything else uses the durations above.
- Easings: `--fd-ease` / `--aui-ease`: `cubic-bezier(0.22,1,0.36,1)`; `--aui-ease-pop: cubic-bezier(0.34,1.56,0.64,1)` is kept for vendored pops.
- Approval resolved morph 300ms, Inspector drawer slide 300ms, Inspector tabpanel fade 150ms; done/error cards use short enter transitions.
- `prefers-reduced-motion` and the Settings motion preference (`data-motion="reduced"`) collapse transitions/animations, including `.approval-progress-fill`, `.session-new-badge`, `.spin`, `.autonomy-needle`, `.tool-call-chev`, `.hud-annotation-fade`; covered by `tests/ui/reduced-motion.test.tsx`.

## Focus, keyboard, and accessibility

- `:focus-visible` uses the `--aui-focus` token ring everywhere; text fields substitute a strengthened border. Focus rings clear 3:1 on both themes.
- **Increase contrast** (`prefers-contrast: more`, macOS *Increase contrast*): quiet text, placeholders and hairlines step up in both themes (muted labels 5.7 → 10.4:1 light, 5.8 → 9.6:1 dark; placeholders reach AA). The default look stays affectUI's.
- Approval keyboard model: `Y`/`Enter` allow (Enter only when the card itself is focused), `N`/`Esc` deny, number keys for scopes; typing contexts are guarded so shortcuts never fire while composing text. Destructive cards lock to Deny + Allow once. Global `⌘/Ctrl+Shift+Enter` allows/denies per the card contract. Covered by `tests/ui/approval-keyboard-a11y.test.tsx`.
- Inspector drawer traps Tab inside, moves focus into the panel on open, closes on scrim click/Esc, and returns focus to `.session-inspector-toggle`. Tab semantics use `aria-controls`/`aria-selected`.
- Live regions announce approval requests/resolutions and transcript milestones; icon-only controls carry `aria-label`s; resolved/verification rows use real data (no stale "Needs approval" after resolution).
- An **axe-core smoke** runs in the studio E2E suite over the primary screens (including quick panel and HUD) with a **serious/critical = 0 gate** — no rule waivers. The TASK-34 sweep also runs axe over 960–1920 light/dark (EN + KO key widths) with zero serious/critical findings. Residual **moderate** findings (heading-order on several screens; region/landmark on standalone quick-panel/HUD windows) are tracked in [docs/validation.md](validation.md), outside the gate.

## Iconography

Direct subpath imports from `@tabler/icons-react/dist/esm/icons/*` mapped in `src/renderer/src/icons.ts` (stroke-based, 1.8px, inherited `currentColor`). Tree-shaking avoids loading the full barrel and cuts the renderer bundle from ~7,554 modules (~1.86 MB) down to **~623 modules (~1.0 MB, ~213 ms build)** with zero icon-font downloads.

## Responsive rules

- **Breakpoints**: the details panel docks at **≥1240** (300px) and is a 360px drawer at **960–1239**; sidebar is 224px, 200px at **960–1119**, 80px folded; run stats leave the session header at **≤960**; the onboarding scene leaves below **1080**. The thread is a 680px column, pages 696px of content.
- **KO growth**: layouts tolerate up to 1.4× Korean string expansion — buttons/pills wrap or flex, titles allow two lines, header stats hide at ≤960; Korean sweep at 960/1120/1240/1440 (light) + 1440 (dark) shows zero horizontal overflow, zero clipped controls, and zero clipped labels.
- **Verification**: TASK-34 measured `document.documentElement.scrollWidth <= innerWidth`, approval card ≤520, done card ≤760, error card ≤520, Inspector 316 docked / 360 drawer, hero composer 760×99 (or 712×99 at 960), header 54px, nav 30px, and axe serious/critical 0 across **960, 1120, 1240, 1440, 1680, 1920 × light/dark (EN)** plus KO key widths. Captures live in `tasks/TASK-34/refs/before` and `tasks/TASK-34/refs/after` in the workstream shared space.
- **Check** (TASK-64): every screen and session state at 960×600, 1120×700, 1240×800, 1440×900 and 1920×1080 in all five languages, plus the panel at 480px: no cut text, nothing outside its card, no line over three rows.
- **Wording** (`tests/ui/wording.test.ts`, all five languages): a one-line description has no final mark, two sentences have both. A button is called what it is called in that language. No words of the trade ("endpoint", "binary", "컨트롤" for what a model is sent), no "은(는)", one tone in Korean (-습니다; "듣는 중…" for a state). An error says what happened, then what helps. A description fits two lines.
- **Permanent check** (TASK-76): `e2e/desktop-sizes.spec.ts` walks sixteen screens and states in all five languages at 1000×660 (the smallest window), 1120×700, 1239×800, 1240×800, 1440×900, 1728×1117 and 2560×1440, and fails on a page wider than the window, anything outside it, cut words without an ellipsis, and controls on top of each other. It runs with the studio E2E.
- **Very wide windows**: reading columns keep their 680–760px; the Activity list stops at 1200px, so a row's button stays near its request.
- The overlay HUD and quick panel are sized independently of the main window and remain usable at narrow widths.

## Screenshots

Reference captures live in [docs/screenshots/](screenshots/): session hero (light/dark, 960/1440), partial transcript, approval, completion, quick panel, HUD, providers (including detail and Korean), settings (including Korean/Hindi language sections), onboarding, and doctor. Every studio and Electron E2E capture is retaken by `pnpm e2e`, so they follow the current design; only the two Electron hardware captures are manual. The 25 files are:

- **20 studio E2E shots** (Playwright 2×, retaken on every `pnpm e2e`): 15 at 1440×900 → 2880×1800 (`doctor-light-1440`, `onboarding-light-1440`, `providers-light-1440`, `providers-detail-dark-1440`, `providers-ko-light`, `session-approval-light-1440`, `session-complete-light-1440`, `session-done-light-1440`, `session-error-light-1440`, `session-hero-light-1440`, `session-hero-dark-1440`, `session-partial-light-1440`, `settings-dark-1440`, `settings-language-ko-light`, `settings-language-hi-light`), 2 at 1120×760 → 2240×1520 (`session-approval-dark-1120`, `session-hero-dark-1120`), `session-hero-light-960` (960×760), `hud-approval-studio` (1280×800, cropped to the panel at 16:10) and `quickpanel-light` (480×120).
- **3 Electron E2E shots** (Playwright `scale: 'css'`, 1240×820 at 1×): `electron/approval`, `electron/done`, `electron/settings-ko`.
- **1 Electron HUD check capture**: `electron/hud-approval.png` (3600×2338, 2× overlay capture from the physical-display HUD check).
- **1 packaged GUI capture**: `electron/packaged-onboarding.png` (1240×820, 1×).

Most are regenerated automatically by the Playwright studio/Electron E2E suites (studio bridge, `pnpm dev:studio`); the remaining states are re-shot through the same studio bridge with a seeded state. TASK-34 before/after pairs and the responsive sweep captures are published under `tasks/TASK-34/refs/` in the workstream shared space; the TASK-33 setup-screen matrix, dark/KO/HUD/QuickPanel captures and acceptance report are under `tasks/TASK-33/`.
