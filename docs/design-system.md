# Design system

Freedive's renderer is built on the **affectUI Clean** design system: measured Clean tokens as a single source, MIT-licensed affectUI components vendored into the repo, and Freedive-owned components for the Pro patterns (whose public previews were used as references, never copied). The audit behind these choices is [docs/research/affectui-full-audit.md](research/affectui-full-audit.md); the earlier survey is [docs/research/design-system.md](research/design-system.md).

## Tokens (measured Clean values)

Single source: `src/renderer/src/styles/tokens.css`. Radius values are the *rendered* Clean values (the audit notes Clean renders 6px where its token says 7px via `calc()`; Freedive absorbs that derivation).

| Token | Light | Dark |
| --- | --- | --- |
| `--aui-radius-sm` / `--aui-radius` / `--aui-radius-lg` | 5px / 7px / 10px | same |
| `--aui-ink` | `rgba(0,0,0,.88)` | `rgba(255,255,255,.9)` |
| `--aui-muted` | `rgba(0,0,0,.60)`¹ | `rgba(255,255,255,.48)` |
| `--aui-placeholder` | `rgba(0,0,0,.3)` | `rgba(255,255,255,.3)` |
| `--aui-surface` / `--aui-overlay` | `#ffffff` / `#ffffff` | `#1c1c1e` / `#171719` |
| `--aui-border` / `--aui-border-strong` | `rgba(0,0,0,.08)` / `.13` | `rgba(255,255,255,.08)` / `.16` |
| `--aui-primary` / `--aui-on-primary` | `rgba(0,0,0,.88)` / `#fff` | `rgba(255,255,255,.92)` / `#111112` |
| `--aui-focus` | `rgba(0,96,226,.7)` | `rgba(77,141,255,.8)` |
| `--aui-danger` / `--aui-warning` / `--aui-success` / `--aui-info` | `#c4320a` / `#b25e00` / `#1e8a4f` / `#0070d6` | `#ff8a7a` / `#ffb35c` / `#63c98d` / `#4fb0fe` |
| `--fd-accent` (Freedive azure) | `#0190fe` | `#4fb0fe` |
| `--aui-blue/green/amber/orange/red/pink/purple/teal/cyan` | `#0190fe` `#5fc88a` `#e8b000` `#f28a2e` `#f04438` `#ee3e9e` `#a651f0` `#13b3a0` `#14b3f0` | blue raised to `#4fb0fe`, rest shared |

¹ Contrast correction: the measured light muted was `rgba(0,0,0,.45)` (~3.4:1 on white, fails WCAG AA 4.5:1). It is raised to `.60` (~5.7:1 on white) so secondary text stays readable; dark muted already passes and is untouched. This is recorded in the `tokens.css` header.

- **Spacing**: 2px grid (`--fd-space-1..12` = 2/4/6/8/12/16/24px).
- **Control heights**: chip 18px, small 24px, medium 28px, large 32px.
- **Shadows**: card and popover use the audit's exact multi-layer values (0.5px hairline ring + soft drop), light and dark variants.
- **Freedive surface aliases**: `--fd-bg`, `--fd-canvas`, `--fd-inspector`, `--fd-sidebar`, `--fd-glass`/`--fd-glass-strong`, `--fd-hairline`, `--fd-rail`, `--fd-hover`, `--fd-selected`, `--fd-code-bg`, `--fd-shadow-soft`.

## Vendored affectUI components (MIT)

36 components are vendored from the public registry (`https://www.affectui.com/r/<slug>-clean.json`) into `src/renderer/src/affectui/`, with attribution in `NOTICE.affectui.md` (each file keeps its registry slug; adaptations are limited to removing `"use client"` directives and strict-null-safety fixes for this repo's `noUncheckedIndexedAccess`):

Button, Badge, Card, TextField, TextArea, Switch, SegmentedControl, Select, Dialog, DropdownMenu, Tooltip, Kbd, Spinner, Skeleton, ThinkingLoader, ToolCallCard, EmptyState, ProgressTracker, ToggleGroup, ScrollArea, Checkbox, FormField, IconButton, Separator, Popover, Avatar, Breadcrumb, CodeBlock, NotificationStack, DecisionInbox, ContextMenu, HoverCard, Pagination, OtpInput, TagInput, NumberTicker.

Pro items (chat-composer, approval-card, permission-request, autonomy-dial, model-picker, voice-session, computer-use, agent-activity-log, agent-monitor) return HTTP 401 without a license key and were **not** copied or purchased. Their public previews/docs were inspected for reference captures only.

## Freedive-owned Pro-pattern components

Reimplemented natively from the public previews (`src/renderer/src/components/` and screens):

- **ApprovalCard** — morphing approve/deny card with countdown, scope buttons (destructive pinned to *Allow once*), `Y`/`Enter` allow, `N`/`Esc` deny, scope shortcuts, live-region announcements, and a compact HUD variant.
- **Composer** (chat composer) — model picker, permission segment, voice strip with partial transcript, send/stop states.
- **VoiceOrb** — rAF-driven orb that pauses when the window is hidden and respects reduced motion.
- **ModelPicker**, **ReadinessBar**, **Stepper** (onboarding), **PermissionRow**, **Inspector** (latency/budget/activity, drawer on narrow windows).
- **QuickPanel** — the `⌃Space` floating panel (mini status/approval cards, voice/text input, “open main window”).
- **Overlay HUD v2** — single unified approval card (no duplicate buttons), annotations with circle/box/point/label/arrow, fade-out.

## Motion

- Durations: instant 120ms, quick 160ms, standard 220ms, calm 320ms, slow 420ms.
- Easings: `--aui-ease: cubic-bezier(0.22,1,0.36,1)`; `--aui-ease-pop: cubic-bezier(0.34,1.56,0.64,1)` for pops/morphs.
- `prefers-reduced-motion` collapses transitions; the Settings motion preference (`full` / `on` / `system`, rendered as `data-motion`) overrides it. Covered by `tests/ui/reduced-motion.test.tsx`.
- Organic feedback: screen/list transitions, approval-card morph, number tickers, Thinking Loader phase rolling, loading shimmer, toast stack.

## Focus, keyboard, and accessibility

- `:focus-visible` uses the `--aui-focus` token ring everywhere.
- Approval keyboard model: `Y`/`Enter` allow (Enter only when the card itself is focused), `N`/`Esc` deny, number keys for scopes; typing contexts are guarded so shortcuts never fire while composing text. Destructive cards lock to Deny + Allow once. Covered by `tests/ui/approval-keyboard-a11y.test.tsx`.
- Live regions announce approval requests/resolutions and transcript milestones; icon-only controls carry `aria-label`s.
- An **axe-core smoke** runs in the studio E2E suite over the primary screens (session, providers, settings, doctor, onboarding, quick panel, HUD) in light and dark themes. Remaining violations found by the smoke are tracked as fixes, not waived silently; see [docs/validation.md](validation.md) for the current state.

## Iconography

Inline SVG icons in the affectUI/Tabler style (stroke-based, 1.5px, inherited `currentColor`), drawn in the components themselves — no webfont or icon-font downloads, so the UI works fully offline.

## Typography and i18n fonts

`--aui-font`: Inter → `-apple-system`/`Segoe UI`/`system-ui` → PingFang SC / Microsoft YaHei (Simplified Chinese), Hiragino Sans / Yu Gothic / Noto Sans CJK JP (Japanese), Noto Sans CJK SC, and Noto Sans Devanagari / Nirmala UI (Hindi). CJK and Devanagari glyphs come from system stacks — no webfonts are downloaded. Mono: `ui-monospace` → SF Mono/Menlo/Consolas/Liberation Mono. `<html lang>` follows the active locale.

## Responsive rules

- Breakpoints at 1120px and 980px: the Inspector becomes a drawer/tab instead of disappearing, sidebars compress, and the session hero reflows so nothing is clipped under the header (covered by the 960px studio capture).
- The overlay HUD and quick panel are sized independently of the main window and remain usable at narrow widths.

## Screenshots

Reference captures live in [docs/screenshots/](screenshots/): session hero (light/dark, 960/1440), partial transcript, approval, completion, quick panel, HUD, providers (including detail and Korean), settings (including Korean/Hindi language sections), onboarding, and doctor. They are regenerated from the studio bridge (`pnpm dev:studio`) by the Playwright studio suite.
