# Design system

Freedive's renderer is built on the **affectUI Clean** design system: measured Clean tokens as a single source, MIT-licensed affectUI components vendored into the repo, and Freedive-owned components for the Pro patterns (whose public previews were used as references, never copied). TASK-19 refined the type scale, spacing and density on top of the measured Clean values; **TASK-34** applied the TASK-28 design bible Part E/D0/D2/D2.7 delta: two weights, a 11–24 type ladder, a 6/8/10/12/16/999 radius ladder, neutral light/dark surface ramps, the 800px session column, the rebuilt Session states and the Inspector. **TASK-33** rebuilt Onboarding, Providers, Settings, Doctor, the HUD and QuickPanel on those tokens (design bible Part D1/D3–D7, D8–D11), including Korean copy cleanup. The audit behind the base choices is [docs/research/affectui-full-audit.md](research/affectui-full-audit.md); the earlier survey is [docs/research/design-system.md](research/design-system.md).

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
- **HUD dark glass** stays dark in both themes (`--fd-hud-bg` translucent for the capsule/meta; the compact approval card paints `#17181c` opaque so warning/countdown contrast is independent of what the overlay covers).

## Typography

Font stack (`--aui-font`, TASK-19): Inter / InterVariable for Latin, then `-apple-system` / Segoe UI / system-ui, then explicit platform fallbacks in a defined order — Apple SD Gothic Neo, Malgun Gothic (Korean); Hiragino Sans, Hiragino Kaku Gothic ProN, Yu Gothic, Meiryo (Japanese); PingFang SC/TC, Microsoft YaHei/JhengHei (Chinese); Noto Sans KR, Noto Sans CJK KR/SC/JP, Noto Sans SC/JP; Noto Sans Devanagari, Nirmala UI, Mangal (Hindi); generic sans-serif last. CJK and Devanagari glyphs come from system fonts — no webfonts are downloaded. Mono: `ui-monospace` → SF Mono/Menlo/Consolas/Liberation Mono. `<html lang>` follows the active locale.

Type ladder tokens: `--fd-fs-micro` 11, `--fd-fs-meta` 12, `--fd-fs-body-sm` 13, `--fd-fs-body` 14, `--fd-fs-lead` 16, `--fd-fs-section` 20, `--fd-fs-title` 22, `--fd-fs-display` 24. App styles never go below 11px; vendored affectUI components keep their upstream CSS untouched.

| Role | Size / line-height | Notes |
| --- | --- | --- |
| Micro | 11px / 16 (`--fd-fs-micro`) | timestamps, kbd, numbers — the floor |
| Meta | 12px / 16 (`--fd-fs-meta`) | hints, badges, status labels |
| Body-sm | 13px / 20 (`--fd-fs-body-sm`) | secondary copy, fields, rows |
| Body | 14px / 20 (prose 22) (`--fd-fs-body`) | default copy, `overflow-wrap: break-word` |
| Lead | 16px / 24 (`--fd-fs-lead`) | lead paragraphs |
| Section | 20px / 24 (`--fd-fs-section`) | section display |
| Screen title | 22px / 30, `-0.44px` (`--fd-fs-title`) | Providers/Settings/Doctor titles (TASK-33) |
| Display | 24px / 32, `-0.48px` (`--fd-fs-display`) | Session hero title (24/500) |
| Header title | 15px / 500 (`--fd-fs-title-sm` defined, unreferenced) | session header title; brand name, section headings and provider/drive-confirm titles are still raw 15px; done result headline uses `--fd-fs-title` 22/500 |

## Geometry

- **Spacing**: 2px grid (`--fd-space-1..16` = 2/4/6/8/12/16/20/24/32px).
- **Controls**: `--fd-control-xs` 24 / `--fd-control-sm` 28 / `--fd-control-md` 32 / `--fd-control-lg` 36; chip height 20 (`--fd-chip-h`). Header controls and Segmented use 28px; composer toolbar buttons are 28px.
- **Radius**: chip/kbd 6, control/row 8, card 10, panel/dialog 12, composer/modal 16, pill 999 (dots, avatars, status pills only). No raw 7/9/11/14px radii remain in app CSS, but raw 4/5px radii still appear in 11 places — `brand.css` (`.about-brand-meta` 5px) and `setup.css` (onboarding title focus ring/disclosure link, provider/settings skeleton lines, doctor code chip, provider status badge, HUD/QuickPanel risk chips/pills) — plus 1–2px marker remnants in `setup.css` (onboarding progress 2px, compact approval progress 1px) and `session.css` (annotation arrow 2px). Tokenizing these to the ladder is a follow-up.
- **Layout (TASK-34 D0/D2)**: sidebar 232px (208px at 960–1119), nav rows 30px high at r8 13/500 with 20px icons; session header 54px high with a 15/500 title; page/session content max 800px (`760px` inner with 20px side padding), producing 760/712/652px inner widths at 1440/960/1240; Inspector docked column 316px at ≥1240 and 360px drawer at 960–1239.
- **Padding**: cards 16–20px; approval card 16px (max 520px, r16); done card r12; composer 8/12/6 with r16 and 99px one-line height; Inspector body 16px.

## Shell and layout (TASK-34 D0)

- **Sidebar** stays fixed-width on the left (232px, 208px at 960–1119); brand lockup is TASK-29's `BrandLockup`/`BrandMark`; nav rows are buttons with `aria-current="page"`, a 20px active indicator dot, and the status/hotkey card pinned to the bottom.
- **Session header**: `Session` title 15/500, optional state pill (`session-status-badge` only for non-idle/stopped/pending phases), run stats (`session-run-meta`: elapsed · frames · turns, hidden at ≤960), Dry run | Drive segmented control (r8 tray, 28px), a single Stop icon button while active/pending, the Inspector toggle (`aria-expanded`/`aria-controls`) and New. No row of five text buttons.
- **Session content** is always inside `.session-content` with `width: 100%; max-width: 800px; min-width: 0; padding: 0 20px`, so the timeline, hero, approval card and composer share one reading column and never exceed the main column at 960/1120/1240.
- **Wide Inspector**: default docked right column 316px; hiding it collapses the grid to a single column (`.session--inspector-hidden`).
- **Narrow Inspector**: opens as a 360px (or `100vw - 48px`) right slide-over with scrim, `role="dialog" aria-modal="true"`, focus trap, Esc close, focus return to the header toggle, and 300ms slide; closing restores `aria-expanded="false"`.

## Setup screens (TASK-33 Part D1/D3–D7)

- **Onboarding (D1)**: centered `.onboarding-inner` 580 (step 1) / 920 (step 2), progress row + 4px track, 22/500/30 title, two 60px `mode-option` radio rows (r10, 13/500 + 12.5/18), drive-blocked warning and disclosure link; step 2 3-column grid at ≥1200 (2 columns at 960–1199, gap 12, align-items start, cards r10 pad16); fixed 66px glass action bar aligned to the inner column with 36px ghost/primary buttons; title focused programmatically on step entry; drive preflight dialogs for blocked permissions.
- **Providers (D3)**: title 22/500; toolbar search 32h (280px, 200px at 960–1119), filter chips 28h; grid `minmax(300px,1fr)` gap 12 (3 columns at 1240–1439, 2 columns otherwise); card r10 pad16, 32px tile r8, h18 status badge, 32h Select + ghost Settings; skeleton/empty/error strip; detail docked 380px sticky top16 at ≥1440 and 400px drawer (max `100vw - 264px`) with scrim, `role=dialog`, focus trap, Esc close and focus return at <1440.
- **Settings (D4)**: `.settings-shell` grid 176px + minmax(0,1fr) gap 24 (160px/20 at 960–1119), sticky nav top16 with 32h r8 13/500 rows and 16px icons; flat sections (15/24 heading, 12.5/18 description), rows min-h 52 pad `12px 0` hairline; 32h controls, 32×20 switches, 28h segmented controls; auto-save status (transient "Saved" fade) + error strip with Retry; cards only for danger/group panels; barge-in mode (auto/always/off), STT download consent switch and locale select wired to shared settings v2.
- **Doctor (D5)**: 880px column centered in the 1120px page; summary bar r10 pad12 16 with status-soft tint, 32h secondary recheck and ghost Settings; meta row 12/16 muted with 14px copy icon; group labels 12/500/16; rows min-h 44 pad `10px 0` hairline with 16px icon, 13/500 title and 12.5/18 two-line detail; warning/error badge + Fix only when needed; recheck spinner and 150ms changed-row fade; 18 rows grouped Input/Capture/Permissions/Providers/Audio/Storage; CLI footnote.
- **HUD v2 (D6)**: dark glass capsule h56 r12 min 320 max `min(480px,100vw-32px)` pad `8px 12px` gap 8 (28px orb, 8px dot, 11/500 phase without uppercase, 13/500 ellipsis headline, 28×28 r8 icon buttons); approval slot `min(456px,100vw-24px)` with opaque `#17181c` r16 pad16 card, 32h r8 buttons, 20h r5 risk chip; annotation ring `clamp(72px,12vmin,123px)` and 2-line 180px label; annotations hide when the approval card is open at ≤600px height so nothing overlaps; 480×360 caps the slot at `calc(100vh - 160px)` and scrolls internally.
- **QuickPanel (D7)**: fixed 420px panel (`min(420px,100vw-32px)`) r16 glass-strong blur16 popover, 16px top margin; row 1 status pill h20 + mode + BrandMark + Open Freedive + close (approval state swaps to amber h18 badge "Approval waiting · 1" + Open); row 2 32h input + 32×32 send; row 3 44px orb + Talk 32h + End ghost danger + 11/16 hint; orb pulses only while listening; Enter sends, Esc hides; theme mirrors the app setting (`data-theme`, `.dark`, system listener) so dark mode uses dark glass with a light ring.
- **Vendored controls**: `TextField` and `TagInput` accept localized label props (`optionalLabel`, `clearLabel`, `showPasswordLabel`, `hidePasswordLabel`, `copyLabel`, `copiedLabel`, `removeLabel`, `morePlaceholder`, `limitMessage`) instead of hardcoded English. Store toasts resolve copy through `activeLocale()` and common toast keys; `PermissionRow` and `Stepper` were removed as unused.

## Freedive-owned Pro-pattern components

Reimplemented natively from the public previews (`src/renderer/src/components/` and screens):

- **SessionScreen** — hero state (BrandMark eyebrow, 24/500 title, subtitle, inline 760×99 composer, mode·provider·permission meta, four one-column suggestion rows) and active run state (run header with last prompt, started elapsed, step n/m, tool-call count and state pill, thinking indicator only while thinking/transcribing, timeline, paused notice, approval slot, bottom composer). Empty and active states never duplicate the composer or the old orb card.
- **ApprovalCard** — quiet 520px card with countdown, scope buttons, keyboard model (`Y`/`1` allow once, `N` deny, `2` session, `3` always, `Esc` deny, global `⌘/Ctrl+Shift+Enter`), destructive lock to *Allow once*, hover/focus countdown pause, focus ownership, and a compact dark-glass HUD variant. Resolved rows (`ApprovalResolvedRow`, 40px high, check/deny icon, localized verdict/scope/time, `data-testid="approval-resolved"`) morph in over 300ms; the standalone fallback resolves after 1200ms. Errors namespace included for localized error copy.
- **Timeline / DoneCard / ErrorCard** — session timeline keeps `timeline-user`, `timeline-assistant`, `action-card` (ToolCallCard), and `timeline-error` contracts; summary notes render `DoneCard` (pill `Done — verified` / `Done — not verified` / `Done — asked a question` / `Stopped`, 22/500 result title, verification rows, one primary *New session* plus ghost *View in Inspector* / *Send next instruction*, real elapsed/frames data). ErrorCard is a 520px card with a human title, error-code chip, primary Retry only when recoverable, provider deep link when the code is provider-related, and generic Open settings / Run Doctor actions.
- **Composer (ChatComposer)** — one composer family for hero and active states: textarea with 160px max resize, ModelPicker, AutonomyDial (supports disabled), mic, and send; no Stop button (the header owns the sole `stop-button`). Awaiting approval disables textarea and toolbar and shows the waiting placeholder/note; busy Enter steers; done state shows the continue placeholder; status row shows mode chip, provider, approval note, char count and Enter hint; sr-only `composer-hints` retains the hint legend.
- **Inspector** — 44px header with optional close (drawer), full-width Overview/Steps/Activity Segmented tabs (`role=tablist/tab`, 150ms tabpanel fade). Overview shows real session stats (status, elapsed, steps done/total, tool calls, provider, mode) or an inspector EmptyState; Steps lists real timeline actions with selected detail (index, name, status, risk, mode, post-check, detail code, Retry ghost/secondary for failed steps) and an empty state; Activity lazy-loads localized activity rows (`.activity-time` + localized summary, refresh action, EmptyState when empty) with `data-testid="activity-feed"`.
- **ReadinessBar** — one-line summary + denied count + per-permission Open Settings + single re-check icon; permission names exposed `sr-only`.
- **ModelPicker**, **AutonomyDial**, **VoiceOrb** (HUD/QuickPanel), **QuickPanel** (the `⌃Space` floating panel), and **Overlay HUD v2** (idle-hidden and click-through when idle, single unified approval card, annotations, work-area-aware bottom positioning) remain in place; the TASK-33 rebuild replaced the legacy Onboarding, Providers, Settings, Doctor and setup screen components.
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

Inline SVG icons in the affectUI/Tabler style (stroke-based, 1.8px in the Freedive icon system, inherited `currentColor`), drawn in the components themselves — no webfont or icon-font downloads, so the UI works fully offline.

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
