# Design system

Freedive's renderer is built on the **affectUI Clean** design system paired with neutral chrome / inset canvas craft (`_heyrico` / `acedesign.io` layout discipline): measured Clean tokens as a single source, **19 active MIT-licensed affectUI components** vendored in `src/renderer/src/affectui/` (17 unused ones pruned), direct Tabler icon subpaths in `src/renderer/src/icons.ts` (~623 modules / ~213 ms Vite build), and Freedive-owned components for Pro patterns (referenced from public previews, never copied). All 5 locales (`en`, `ko`, `zh`, `ja`, `hi`) have full translation parity, including `html[lang="ko"] { word-break: keep-all; }`. The earlier audits live in [docs/research/affectui-full-audit.md](research/affectui-full-audit.md) and [docs/research/design-system.md](research/design-system.md).

## Tokens (TASK-34 Part E)

Single source: `src/renderer/src/styles/tokens.css`. App UI uses only **400 / 500** weights. The token ladder is **11 / 12 / 13 / 14 / 16 / 20 / 22 / 24px**; raw 10px and 21px sizes do not remain in app CSS. The ladder is the target, not yet a fully enforced invariant: app CSS still has 25 raw `12.5px` values (6 in `app.css`, 19 in `setup.css`) and 9 raw `15px` values (5 in `app.css`, 4 in `setup.css`), and `--fd-fs-title-sm: 15px` is defined in `tokens.css` with no reference in CSS or TSX. Moving these into ladder tokens is a tokenization follow-up. The `--aui-*` names remain for vendored affectUI components; their radius values are aligned to the Freedive ladder (6 / 8 / 10). Contrast deviations from measured Clean are called out explicitly below instead of hidden behind "measured":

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
| Header title | 15px / 500 (`--fd-fs-title-sm` defined, unreferenced) | session header title; brand name, section headings and provider/drive-confirm titles are still raw 15px; done result headline uses `--fd-fs-title` 24/500 |

## Geometry

- **Spacing**: 2px grid (`--fd-space-1..16` = 2/4/6/8/12/16/20/24/32px).
- **Controls**: `--fd-control-xs` 24 / `--fd-control-sm` 28 / `--fd-control-md` 32 / `--fd-control-lg` 36; chip height 20 (`--fd-chip-h`). Header controls and Segmented use 28px; composer toolbar buttons are 28px.
- **Radius**: chip/kbd 6, control/row 8, card 10, panel/dialog 12, composer/modal 16, pill 999 (dots, avatars, status pills only). No raw 7/9/11/14px radii remain in app CSS, but raw 4/5px radii still appear in 11 places — `brand.css` (`.about-brand-meta` 5px) and `setup.css` (onboarding title focus ring/disclosure link, provider/settings skeleton lines, doctor code chip, provider status badge, HUD/QuickPanel risk chips/pills) — plus 1–2px marker remnants in `setup.css` (onboarding progress 2px, compact approval progress 1px) and `session.css` (annotation arrow 2px). Tokenizing these to the ladder is a follow-up.
- **Layout (TASK-34 D0/D2)**: sidebar 232px (208px at 960–1119), nav rows 30px high at r8 13/500 with 20px icons; session header 48px high with a 13/500 title (affectUI `.ui-as-bar--main`, padding 0 12 0 18); page/session content max 800px (`760px` inner with 20px side padding), producing 760/712/652px inner widths at 1440/960/1240; Inspector docked column 316px at ≥1240 and 360px drawer at 960–1239.
- **Padding**: cards 16–20px; approval card 16px (max 520px, r16); the done answer is plain text with 30px pill chips (no card); composer = affectUI Chat Composer (`.ui-ccc`): white writing area r16 with 14/10/10 padding and a 40px two-line field, toolbar = *when to ask* (affectUI Select as a quiet text button) on the left, model picker · mic · send on the right; the tray below shows the run state, and the Enter hint only while the field accepts input; Inspector body 16/14/24.

## Shell and layout

- **Inset app shell**: neutral outer chrome (`#f6f6f7` light / `#111112` dark) frames a crisp inset white/dark canvas (`12px` radius, hairline border).
- **Sidebar** follows the affectUI app shell (`.ui-as-side`): an 18px brand tile and the name as plain 14/500 text in one 30px row (no version pill: the version lives in Settings › About), 30px nav rows at 13px with 16px muted icons, `aria-current="page"` on the active row, and one static dot while a run is in progress.
- **Session header**: `Session` title 13/500, optional state pill (`session-status-badge` only for non-idle/stopped/pending phases), run stats (`session-run-meta`: elapsed · frames · turns, hidden at ≤960), Dry run | Drive segmented control (r8 tray, 28px), a single Stop icon button while active/pending, the Inspector toggle (`aria-expanded`/`aria-controls`) and New.
- **Session content** is always inside `.session-content` with `width: 100%; max-width: 800px; min-width: 0; padding: 0 20px`. The active thread is a 744px canvas (680px column + 32px sides). On the empty hero screen, Inspector auto-collapses so the composer and the example card stay centered.
- **Wide Inspector**: docked right column (316px at ≥1240px), laid out like affectUI AI Chat / Agents' brief panel (`.ui-as-brief`): 48px head, a tray tab bar (chip-grey track, 3px inset, 26px tabs at 13/500, raised card under the active one) for Overview / Steps / Activity, then 18px-spaced r12 cards (half-pixel strong edge + card shadow). Overview is a details card (13px muted term, 500 ink value); Steps follow `.ui-as-activity` (27px outlined round marks with the action's icon on a 1px rail); hiding it collapses the grid to a single column (`.session--inspector-hidden`).
- **Narrow Inspector**: opens as a 360px (or `100vw - 48px`) right slide-over with scrim, `role="dialog" aria-modal="true"`, focus trap, Esc close, focus return to the header toggle, and 300ms slide; closing restores `aria-expanded="false"`.

## Setup screens

- **Onboarding**: one 560px column after affectUI Onboarding (`.ui-onb`): brand mark, 22/30/500 title, 13/20 muted lead, then one r12 checklist card — 13/500 head with a `n/3` count, a 3px ink bar on a chip-grey track, and 56px rows (16px marks: a 1.5px ring, ink on the current step, a 9% ink wash with an ink check when done; 13/500 title, 12.5px muted line, the row's one action). Privacy line, language Select and Start sit 24px below.
- **Providers**: affectUI **Settings / Models** (`.ui-sm`): the bar is a small tray SegmentedControl (All / CLIs / API keys / Realtime / Demo) on the left and a 220px search on the right; each group is a 13/500 head over one r12 card of 56px rows — 28px white logo tile (half-pixel strong edge), 13/500 name, a status pill (`.ui-ss-badge`: r999, 11.5/18/500, tone without a dot) and the row's Settings button; one primary action lives in the detail panel/drawer. OpenAI-compatible shows a positive one-click banner when a local server (Ollama/LM Studio/llama.cpp/vLLM) is auto-detected. Detail docks at 380px on ≥1440px and opens as a 400px modal drawer below 1440px.
- **Settings**: `.settings-shell` sidebar + bordered `.settings-card` containers (collapsing `.settings-nav` into a horizontal pill bar at ≤960px); General includes Skydive-style **Custom instructions** (`TextArea`); Safety uses a symmetrical **2×2 numeric grid** (`Approval countdown`, `Session budget`, `Warn at`, `Steps per request`); Shortcuts includes a built-in `<Kbd>` reference card (`Esc Esc`, `⌘D`, `⌘⇧↵`/`Y`, `2`/`3`/`N`); auto-save writes once via canonical v2 with no concurrent v1 disk race.
- **Doctor**: 880px column with bordered group cards, summary bar with single recheck spinner, copyable environment metadata row, and optional providers kept non-blocking (aligned across `doctor.ts` and `bridge/studio.ts`).
- **Panel** (`styles/panel.css`, affectUI Clean Command Menu + Agent Island `.ui-islc`): 456 px island, radius 22 (26 while it works), Agent Island shadow (black with a white ring in dark); 40 px input row; while running, the island head — pixel mark, what it is doing now (shimmer), time and a ring that fills with the steps done (check when done, cross on failure) — then the last steps as 28 px rows; Take over / Stop as 32 px r16 pills, Stop tinted red; footer with the brain line in `--aui-muted`. The approval card follows the panel theme (no dark glass). Follows light/dark.
- **Overlay**: click-through; the affectUI `Computer Use` gliding cursor with a `Freedive` tag, and hover-`×` annotations (`circle`/`box`/`point`/`label`/`arrow`). Nothing else is drawn.
- **First run** (`styles/onboarding.css`, affectUI Clean Progress Tracker): 560 px column, 28/600 title; one card (radius 10, padding 14/6/6, 4 px blue bar, `n/3`), three 60 px rows with 18 px ring checks that fill blue when done.
- **Vendored controls**: `TextField`, `TagInput`, `Button`, and `FormField` honor localized labels, `data-motion="reduced"`, and static-hint WCAG AA contrast (error-only fade animations in `FormField`).

## Freedive-owned Pro-pattern components

Reimplemented natively from the public previews (`src/renderer/src/components/` and screens):

- **SessionScreen** — hero state as affectUI AI Chat / Overview (`.ui-as-start` 672px: 28/34 title, subtitle, composer 30px below, then one Overview card *Example requests* — 12/500 head, rows with an 18px icon tile, 12.5px title and 11px hint on the right) and active run state (affectUI AI Chat bar: *Session / first request* crumbs — muted home, faint slash, 13/500 ink task with ellipsis — started elapsed, step n/m, tool-call count and state pill, thinking indicator only while thinking/transcribing, timeline, paused notice, approval slot, bottom composer). Empty and active states never duplicate the composer or the old orb card.
- **ApprovalCard** — the affectUI Approval Card (`.ui-apc`, Clean): 16px padding, r16, 1px inset ring; header = 32px outlined action icon, the action as a 14/550 title, the effect as a muted 13px line, one risk badge and a plain countdown; target/undo details and the target crop on a hairline; footer on a hairline = one *remember* checkbox (session, or always when that is the only wider scope), quiet Deny + `Esc`, primary Allow + `⌘⇧↵`. Keyboard model unchanged (`Y`/`1` once, `N`/`Esc` deny, `2` session, `3` always). Destructive cards show *This asks every time.* in place of the checkbox. Resolved rows (`ApprovalResolvedRow`, 40px, `data-testid="approval-resolved"`) morph in over 300ms.
- **ThinkingSteps** — each run of computer-use steps is one affectUI Thinking State (`.ui-thinkc`), not a stack of cards: a 36px quiet line (3×3 pixel mark that blinks while it works, *Working…* with a shimmer or *N steps*, time in placeholder grey, chevron on hover), then the steps on a 1px rail with 5px dots; the active step is a 6px blue square that pulses, a failed one a red alert icon. Open while running or after a failure, folded once done. The same mark and shimmer show *Thinking* under the last message and lead the panel island.
- **Timeline / DoneCard / ErrorCard** — affectUI AI Chat / Agents thread: a 680px column (40/32 padding, 22px between turns), user bubble on the right, plain 14px answers. The timeline keeps `timeline-user`, `timeline-assistant`, `action-card` (a ThinkingSteps row) and `timeline-error` contracts; summary notes render `DoneCard` as plain text — a 14/500 verdict with its icon (green check when verified) and the run time, the summary, then *New session* · *View in Inspector* · *Send next instruction* as 30px pill chips (`.ui-as-chat__agent`). ErrorCard is the same plain answer with a red alert, the error code as a mono chip, and the same pill chips: Retry first only when recoverable, the provider deep link when the code is provider-related, then Open settings / Run Doctor. The approval card's remember option is the affectUI Checkbox. Times in the thread use muted, not affectUI's faint grey, to keep 4.5:1.
- **Composer (ChatComposer)** — one composer family for hero and active states: textarea with 160px max resize, ModelPicker (scoped to `activeProviderId`), mic (`⌘D`/`Ctrl+D` voice toggle), and send; no Stop button (the header owns the sole `stop-button`). The status footer shows only while busy or awaiting approval; when busy it switches to an affectUI `Agent Steering` hint (`↵ steer next step`) signaling live mid-task steering.
- **Inspector** — 44px header with optional close (drawer), full-width Overview/Steps/Activity underline tabs (`role=tablist/tab`, 150ms tabpanel fade). Overview shows real session stats plus an affectUI `Voice Session`-style **6-clock stacked latency bar** and 800 ms budget badge (`under`/`over`) whenever latency data is recorded; Steps uses an affectUI `Agent Trail` connected vertical status rail (done check, executing pulse, awaiting-approval dashed amber ring, error/blocked crimson node) with expandable detail and failed-step Retry; Activity lazy-loads localized activity rows.
- **ReadinessBar** — one-line summary + denied count + per-permission Open Settings + single re-check icon; permission names exposed `sr-only`.
- **ModelPicker**, **VoiceOrb** (HUD/QuickPanel), **QuickPanel** (the `⌃Space` panel, the only control surface) and **OverlayHud** (click-through cursor and annotations) remain in place. When to ask (always / if risky / full access) is in Settings › Safety as affectUI Agent / Permissions' autonomy tiles (a 3px grey tray, a raised card sliding under the choice, 16px icon that turns blue, 13/500 name, 12px one-line hint; a radiogroup with arrow keys) and on the composer toolbar (affectUI Chat Composer's *Request approval* slot), with the same icons in both; the TASK-33 rebuild replaced the legacy Onboarding, Providers, Settings, Doctor and setup screen components.
- **Segmented** wrapper (`ui.tsx`) extends the vendored `SegmentedControl` with `fullWidth`, `kind: 'radio' | 'tabs'`, `disabled`, per-option `disabled`/`controls`; visible labels remain the accessible names (do not map `title` to `aria-label`).

## Motion

- Tokens: `--fd-dur-press: 120ms`, `--fd-dur-hover: 150ms`, `--fd-dur-enter: 200ms`, `--fd-dur-panel: 300ms` (legacy aliases `--fd-dur-standard` 200ms, `--fd-dur-calm` 300ms).
- Easings: `--fd-ease` / `--aui-ease`: `cubic-bezier(0.22,1,0.36,1)`; `--aui-ease-pop: cubic-bezier(0.34,1.56,0.64,1)` is kept for vendored pops.
- Approval resolved morph 300ms, Inspector drawer slide 300ms, Inspector tabpanel fade 150ms; done/error cards use short enter transitions.
- `prefers-reduced-motion` and the Settings motion preference (`data-motion="reduced"`) collapse transitions/animations, including `.approval-progress-fill`, `.session-new-badge`, `.spin`, `.autonomy-needle`, `.tool-call-chev`, `.hud-annotation-fade`; covered by `tests/ui/reduced-motion.test.tsx`.

## Focus, keyboard, and accessibility

- `:focus-visible` uses the `--aui-focus` token ring everywhere; text fields substitute a strengthened border. Focus rings clear 3:1 on both themes.
- Approval keyboard model: `Y`/`Enter` allow (Enter only when the card itself is focused), `N`/`Esc` deny, number keys for scopes; typing contexts are guarded so shortcuts never fire while composing text. Destructive cards lock to Deny + Allow once. Global `⌘/Ctrl+Shift+Enter` allows/denies per the card contract. Covered by `tests/ui/approval-keyboard-a11y.test.tsx`.
- Inspector drawer traps Tab inside, moves focus into the panel on open, closes on scrim click/Esc, and returns focus to `.session-inspector-toggle`. Tab semantics use `aria-controls`/`aria-selected`.
- Live regions announce approval requests/resolutions and transcript milestones; icon-only controls carry `aria-label`s; resolved/verification rows use real data (no stale "Needs approval" after resolution).
- An **axe-core smoke** runs in the studio E2E suite over the primary screens (including quick panel and HUD) with a **serious/critical = 0 gate** — no rule waivers. The TASK-34 sweep also runs axe over 960–1920 light/dark (EN + KO key widths) with zero serious/critical findings. Residual **moderate** findings (heading-order on several screens; region/landmark on standalone quick-panel/HUD windows) are tracked in [docs/validation.md](validation.md), outside the gate.

## Iconography

Direct subpath imports from `@tabler/icons-react/dist/esm/icons/*` mapped in `src/renderer/src/icons.ts` (stroke-based, 1.8px, inherited `currentColor`). Tree-shaking avoids loading the full barrel and cuts the renderer bundle from ~7,554 modules (~1.86 MB) down to **~623 modules (~1.0 MB, ~213 ms build)** with zero icon-font downloads.

## Responsive rules

- **TASK-34 breakpoints**: Inspector docks at **≥1240** (316px) and becomes a 360px drawer at **960–1239**; sidebar is 232px, 208px at **960–1119**; header wraps only at **≤960** and run stats are hidden only at **≤960** (visible at 1120/1240 where they fit). Content column is max 800px, so 960/1120/1240/1440/1680/1920 measure 752/800/692/800/800/800 outer and 712/760/652/760/760/760 inner (after 20px side padding) in the sweep.
- **KO growth**: layouts tolerate up to 1.4× Korean string expansion — buttons/pills wrap or flex, titles allow two lines, header stats hide at ≤960; Korean sweep at 960/1120/1240/1440 (light) + 1440 (dark) shows zero horizontal overflow, zero clipped controls, and zero clipped labels.
- **Verification**: TASK-34 measured `document.documentElement.scrollWidth <= innerWidth`, approval card ≤520, done card ≤760, error card ≤520, Inspector 316 docked / 360 drawer, hero composer 760×99 (or 712×99 at 960), header 54px, nav 30px, and axe serious/critical 0 across **960, 1120, 1240, 1440, 1680, 1920 × light/dark (EN)** plus KO key widths. Captures live in `tasks/TASK-34/refs/before` and `tasks/TASK-34/refs/after` in the workstream shared space.
- **TASK-33 setup screens**: Onboarding 1440×900 `.onboarding` 900/900 with CTA bottom 885 and inner bottom 876; step 2 grid 920/880 column, 3 columns ≥1200 (285px cards at 1240/1440), 2 columns at 960–1199 (350/418px cards); 0 horizontal overflow at all six widths EN/KO. Providers main 704/824/944px at 960/1120/1240 (2/2/3 columns, 346/406/307px cards), ≥1440 main 724px + docked 380px at x1016/1136/1256; 400px drawer at 960–1439; search 200px at 960 and 280px above. Settings shell 160+20 (960) / 176+24 (1120–1920; content 524/624/744/920px), nav sticky top16, 32h items no wrap. Doctor column 704/824/880px at 960/1120/≥1240, summary 56h, 18 rows, first row 59h. HUD 1280×800 and 680×480 have no overlap or out-of-viewport elements; 480×360 slot 456×200 with 254px content scrolling internally; QuickPanel 420px at 520×360 (50px side margins) and 388px at 420×260 (16px margins), 0 overflow in idle/approval/listening EN/KO. KO copy audit shows no English sentences in captured domains; remaining Latin tokens are proper nouns/tech identifiers (provider names, model ids, URLs, CLI/API names, platform/studio metadata, `fps`/`px` units) and studio mock action content (“Thanks, I will take a look today.” and annotation `Confirm`).
- **TASK-33 verification**: 21 axe runs across the six widths × EN/KO light, 1440 dark, HUD and QuickPanel states report 0 serious/critical violations and 0 console/page errors.
- The overlay HUD and quick panel are sized independently of the main window and remain usable at narrow widths.

## Screenshots

Reference captures live in [docs/screenshots/](screenshots/): session hero (light/dark, 960/1440), partial transcript, approval, completion, quick panel, HUD, providers (including detail and Korean), settings (including Korean/Hindi language sections), onboarding, and doctor. **All captures were refreshed at v0.3.0 (2026-12-16)** and show the `v0.3.0` sidebar badge where the sidebar is visible. The 26 files are:

- **11 studio E2E shots** (Playwright 2×): 8 at 1440×900 → 2880×1800 (`doctor-light-1440`, `onboarding-light-1440`, `providers-light-1440`, `session-approval-light-1440`, `session-done-light-1440`, `session-error-light-1440`, `session-hero-light-1440`, `settings-dark-1440`), 2 at 1120×760 → 2240×1520 (`session-approval-dark-1120`, `session-hero-dark-1120`) and `hud-approval-studio` at 1280×800 → 2560×1600.
- **3 Electron E2E shots** (Playwright `scale: 'css'`, 1240×820 at 1×): `electron/approval`, `electron/done`, `electron/settings-ko`.
- **1 Electron HUD check capture**: `electron/hud-approval.png` (3600×2338, 2× overlay capture from the physical-display HUD check).
- **1 packaged GUI capture**: `electron/packaged-onboarding.png` (1240×820, 1×).
- **10 static studio-bridge shots** (1×): 7 at 1440×900 (`providers-detail-dark-1440`, `providers-ko-light`, `session-complete-light-1440`, `session-hero-dark-1440`, `session-partial-light-1440`, `settings-language-hi-light`, `settings-language-ko-light`), plus `hud-approval-light` (1280×800), `quickpanel-light` (520×360) and `session-hero-light-960` (960×760).

Most are regenerated automatically by the Playwright studio/Electron E2E suites (studio bridge, `pnpm dev:studio`); the remaining states are re-shot through the same studio bridge with a seeded state. TASK-34 before/after pairs and the responsive sweep captures are published under `tasks/TASK-34/refs/` in the workstream shared space; the TASK-33 setup-screen matrix, dark/KO/HUD/QuickPanel captures and acceptance report are under `tasks/TASK-33/`.
