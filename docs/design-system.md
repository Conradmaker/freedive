# Design system

Freedive's renderer is built on the **affectUI Clean** design system: measured Clean tokens as a single source, MIT-licensed affectUI components vendored into the repo, and Freedive-owned components for the Pro patterns (whose public previews were used as references, never copied). TASK-19 refined the type scale, spacing and density on top of the measured Clean values (desktop up-scale: larger controls and a strict type ladder). The audit behind the base choices is [docs/research/affectui-full-audit.md](research/affectui-full-audit.md); the earlier survey is [docs/research/design-system.md](research/design-system.md).

## Tokens (measured Clean values, as adjusted)

Single source: `src/renderer/src/styles/tokens.css`. The `--aui-*` radius values are the *rendered* Clean values (the audit notes Clean renders 6px where its token says 7px via `calc()`; Freedive absorbs that derivation). Freedive deliberately adjusts a few measured values for WCAG AA contrast — these are called out explicitly below instead of hiding behind "measured":

| Token | Light | Dark |
| --- | --- | --- |
| `--aui-radius-sm` / `--aui-radius` / `--aui-radius-lg` | 5px / 7px / 10px | same |
| `--fd-radius-chip` / `--fd-radius-control` / `--fd-radius-card` / `--fd-radius-composer` | 6px / 8px / 12px / 16px (pill 999px is reserved for true pills/capsules only) | same |
| `--aui-ink` | `rgba(0,0,0,.88)` | `rgba(255,255,255,.9)` |
| `--aui-muted` | `rgba(0,0,0,.60)`¹ | `rgba(255,255,255,.48)` |
| `--aui-placeholder` | `rgba(0,0,0,.3)` | `rgba(255,255,255,.3)` |
| `--aui-surface` / `--aui-overlay` | `#ffffff` / `#ffffff` | `#1c1c1e` / `#171719` |
| `--aui-border` / `--aui-border-strong` | `rgba(0,0,0,.08)` / `.13` | `rgba(255,255,255,.08)` / `.16` |
| `--aui-primary` / `--aui-on-primary` | `rgba(0,0,0,.88)` / `#fff` | `rgba(255,255,255,.92)` / `#111112` |
| `--aui-focus` | `rgba(0,96,226,.7)` | `rgba(77,141,255,.8)` |
| `--aui-danger` / `--aui-warning` / `--aui-success` / `--aui-info` | `#c4320a` / `#8f4a00`² / `#146b3a`² / `#005bb0`² | `#ff8a7a` / `#ffb35c` / `#63c98d` / `#4fb0fe` |
| `--fd-accent` (Freedive azure) | `#0190fe` (allow-button-on-white uses `#0068bd`²) | `#4fb0fe` |
| `--aui-blue/green/amber/orange/red/pink/purple/teal/cyan` | `#0190fe` `#5fc88a` `#e8b000` `#f28a2e` `#f04438` `#ee3e9e` `#a651f0` `#13b3a0` `#14b3f0` | blue raised to `#4fb0fe`, rest shared |

¹ **Adjusted (TASK-17):** the measured light muted was `rgba(0,0,0,.45)` (~3.4:1 on white, fails WCAG AA 4.5:1). It is raised to `.60` (~5.7:1 on white). Dark muted already passes and is untouched.
² **Adjusted (TASK-17 follow-up):** the measured light status text colors fail AA on their own soft tints (success `#1e8a4f` ≈3.9:1, warning `#b25e00` ≈4.2:1, info `#0070d6` ≈4.3:1). They are darkened to `#146b3a` / `#8f4a00` / `#005bb0` (≈6:1 on their soft backgrounds). Soft backgrounds, dark tokens, and `--aui-danger` are unchanged. The azure allow-button variant on white is likewise deepened `#0190fe` → `#0068bd` (≈5.7:1).

- **Shadows**: card and popover use the audit's exact multi-layer values (0.5px hairline ring + soft drop), light and dark variants.
- **Freedive surface aliases**: `--fd-bg`, `--fd-canvas`, `--fd-inspector`, `--fd-sidebar`, `--fd-glass`/`--fd-glass-strong`, `--fd-hairline`, `--fd-rail`, `--fd-hover`, `--fd-selected`, `--fd-code-bg`, `--fd-shadow-soft`.

## Typography

Font stack (`--aui-font`, TASK-19): Inter / InterVariable for Latin, then `-apple-system` / Segoe UI / system-ui, then explicit platform fallbacks in a defined order — Apple SD Gothic Neo, Malgun Gothic (Korean); Hiragino Sans, Hiragino Kaku Gothic ProN, Yu Gothic, Meiryo (Japanese); PingFang SC/TC, Microsoft YaHei/JhengHei (Chinese); Noto Sans KR, Noto Sans CJK KR/SC/JP, Noto Sans SC/JP; Noto Sans Devanagari, Nirmala UI, Mangal (Hindi); generic sans-serif last. CJK and Devanagari glyphs come from system fonts — no webfonts are downloaded. Mono: `ui-monospace` → SF Mono/Menlo/Consolas/Liberation Mono. `<html lang>` follows the active locale.

Type ladder — Freedive-owned styles only use **11 / 12 / 13 / 14 / 15 / 20 / 30px** and never go below 11px. Vendored affectUI components keep their upstream CSS untouched (minor deviations such as TextField's fixed 13px and TagInput's 12.5px chip remain; TagInput's 10px avatar is not enabled, and unused vendored components are not rendered). Tokens: `--fd-fs-micro` 11, `--fd-fs-meta` 12, `--fd-fs-body-sm` 13, `--fd-fs-body` 14, `--fd-fs-title` 15.

| Role | Size / line-height | Notes |
| --- | --- | --- |
| Body | 14px / 1.6 (`--fd-lh-body`) | `overflow-wrap: break-word` |
| Body-sm | 13px / 1.55 | secondary text, fields |
| Meta | 12px / 1.5 | timestamps, hints, badges (badge text 12px) |
| Title | 15px / 600, letter-spacing 0 | section/card titles |
| Display | 30px (26px at ≤960px) | session hero |
| Micro | 11px | labels/numbers only — the floor |

## Geometry

- **Spacing**: 2px grid (`--fd-space-1..16` = 2/4/6/8/12/16/20/24/32px; TASK-19 added `--fd-space-10` 20px and `--fd-space-16` 32px).
- **Controls**: small 32px / medium 36px / large 40px (`--fd-control-sm/md/lg`); chip height 20px (`--fd-chip-h`, badge padding `0 8px`).
- **Radius**: chip 6px, control 8px, card 12px, composer 16px; pill 999px reserved for capsules/pills only.
- **Padding**: cards 20px; permission rows `20px 0`; sections 24px, screen-level 32px.
- **Columns**: reading column max 720px (onboarding/settings content); the wide layout grid is 1080px.

## Vendored affectUI components (MIT)

36 components are vendored from the public registry (`https://www.affectui.com/r/<slug>-clean.json`) into `src/renderer/src/affectui/`, with attribution in `NOTICE.affectui.md` (each file keeps its registry slug; adaptations are limited to removing `"use client"` directives and strict-null-safety fixes for this repo's `noUncheckedIndexedAccess`):

Button, Badge, Card, TextField, TextArea, Switch, SegmentedControl, Select, Dialog, DropdownMenu, Tooltip, Kbd, Spinner, Skeleton, ThinkingLoader, ToolCallCard, EmptyState, ProgressTracker, ToggleGroup, ScrollArea, Checkbox, FormField, IconButton, Separator, Popover, Avatar, Breadcrumb, CodeBlock, NotificationStack, DecisionInbox, ContextMenu, HoverCard, Pagination, OtpInput, TagInput, NumberTicker.

Pro items (chat-composer, approval-card, permission-request, autonomy-dial, model-picker, voice-session, computer-use, agent-activity-log, agent-monitor) return HTTP 401 without a license key and were **not** copied or purchased. Their public previews/docs were inspected for reference captures only.

Note: a few vendored internals bypass the token scale slightly (e.g. `TextField` fixed 13px, `TagInput`, `NumberTicker`); they were left unmodified as they do not materially conflict with the scale.

## Freedive-owned Pro-pattern components

Reimplemented natively from the public previews (`src/renderer/src/components/` and screens):

- **ApprovalCard** — morphing approve/deny card with countdown, scope buttons (destructive pinned to *Allow once*), `Y`/`Enter` allow, `N`/`Esc` deny, scope shortcuts, live-region announcements, and a compact HUD variant.
- **Composer** (chat composer) — model picker, permission segment, voice strip with partial transcript, send/stop states (TASK-19: provider label next to the model removed; hint legend split into separate hints).
- **VoiceOrb** — rAF-driven orb that pauses when the window is hidden and respects reduced motion.
- **ModelPicker**, **ReadinessBar** (one-line summary + denied count + per-permission Open Settings + single re-check icon; permission names exposed `sr-only`), **Stepper** (onboarding), **PermissionRow** (one primary action per state, path collapsed, re-check icon), **Inspector** (latency/budget/activity, drawer on narrow windows).
- **QuickPanel** — the `⌃Space` floating panel (mini status/approval cards, voice/text input, “open main window”).
- **Overlay HUD v2** — idle-hidden and click-through when idle (renders nothing and hides the window; hit-testing only while the pointer is over the capsule/slot), single unified approval card (no duplicate buttons), annotations with circle/box/point/label/arrow, fade-out, work-area-aware bottom positioning.

## Motion

- Durations: instant 120ms, quick 160ms, standard 220ms, calm 320ms, slow 420ms.
- Easings: `--aui-ease: cubic-bezier(0.22,1,0.36,1)`; `--aui-ease-pop: cubic-bezier(0.34,1.56,0.64,1)` for pops/morphs.
- `prefers-reduced-motion` collapses transitions; the Settings motion preference (`full` / `on` / `system`, rendered as `data-motion`) overrides it. Covered by `tests/ui/reduced-motion.test.tsx`.
- Organic feedback: screen/list transitions, approval-card morph, number tickers, Thinking Loader phase rolling, loading shimmer, toast stack.

## Focus, keyboard, and accessibility

- `:focus-visible` uses the `--aui-focus` token ring everywhere.
- Approval keyboard model: `Y`/`Enter` allow (Enter only when the card itself is focused), `N`/`Esc` deny, number keys for scopes; typing contexts are guarded so shortcuts never fire while composing text. Destructive cards lock to Deny + Allow once. Covered by `tests/ui/approval-keyboard-a11y.test.tsx`.
- Live regions announce approval requests/resolutions and transcript milestones; icon-only controls carry `aria-label`s.
- An **axe-core smoke** runs in the studio E2E suite over the primary screens (12 screens incl. quick panel and HUD) with a **serious/critical = 0 gate** — no rule waivers. That gate passes. Residual **moderate** findings (heading-order on several screens; region/landmark on the standalone quick-panel/HUD windows and onboarding) remain recorded in [docs/validation.md](validation.md); they are outside the gate and tracked there, not hidden.

## Iconography

Inline SVG icons in the affectUI/Tabler style (stroke-based, 1.5px, inherited `currentColor`), drawn in the components themselves — no webfont or icon-font downloads, so the UI works fully offline.

## Responsive rules

- Breakpoints at 1120px and 980px: the Inspector becomes a drawer/tab instead of disappearing, sidebars compress, and the session hero reflows so nothing is clipped under the header (covered by the 960px studio capture).
- **Narrow-header rule (TASK-19):** at ≤1120px the session header wraps (`flex-wrap`, auto height, title group shrinks, header actions wrap right-aligned) so in the 981–1100px band the header stays inside the main column and the Inspector tab remains clickable; at ≤980px the run-meta is hidden. The 1440px one-line header look is unchanged.
- The overlay HUD and quick panel are sized independently of the main window and remain usable at narrow widths.

## Screenshots

Reference captures live in [docs/screenshots/](screenshots/): session hero (light/dark, 960/1440), partial transcript, approval, completion, quick panel, HUD, providers (including detail and Korean), settings (including Korean/Hindi language sections), onboarding, and doctor — all reflecting the TASK-19 refinement. Most are regenerated automatically by the Playwright studio/Electron E2E suites (studio bridge, `pnpm dev:studio`); a few surfaces not covered by those suites (e.g. the Korean onboarding permissions step via the studio `?permissions=needed` hook, Hindi settings, the standalone quick panel) are re-shot with capture specs. CI Electron screenshots are taken at a narrow window size and legitimately differ from local wide-window captures.
