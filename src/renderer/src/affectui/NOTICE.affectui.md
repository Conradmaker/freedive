# affectUI vendored components — attribution

The files in this directory are vendored from the public affectUI registry
(`https://www.affectui.com/r/<slug>-clean.json`), MIT Licensed, © affectUI
contributors. Each file keeps its source registry URL in its header comment.

Freedive adaptations (minimal, documented in the handoff):

- `"use client"` directives removed (no RSC in Electron renderer).
- Strict-mode null-safety fixes for this repo's `noUncheckedIndexedAccess`
  (non-null assertions / explicit guards where the upstream code indexed
  arrays without checks). No behavior changes intended.
- Global design tokens (`--aui-*`) come from `../styles/tokens.css`; the
  components' own `<style>` blocks fall back to the same measured values.

Vendored 2026-12-15; unused items were removed later. Kept (19 items):

| File | Registry slug |
| --- | --- |
| Badge.tsx | badge-clean |
| Button.tsx | button-clean |
| Card.tsx | card-clean |
| Checkbox.tsx | checkbox-clean |
| EmptyState.tsx | empty-state-clean |
| FormField.tsx | form-field-clean |
| IconButton.tsx | icon-button-clean |
| Kbd.tsx | kbd-clean |
| NumberTicker.tsx | number-ticker (single-style item) |
| ProgressTracker.tsx | progress-tracker-clean |
| SegmentedControl.tsx | segmented-control-clean |
| Select.tsx | select-clean |
| Skeleton.tsx | skeleton-clean |
| Spinner.tsx | spinner-clean |
| Switch.tsx | switch-clean |
| TagInput.tsx | tag-input-clean |
| TextArea.tsx | text-area-clean |
| TextField.tsx | text-field-clean |
| ThinkingLoader.tsx | thinking-loader-clean |

Pro items (chat-composer, approval-card, permission-request, autonomy-dial,
model-picker, voice-session, computer-use, agent-activity-log, agent-monitor)
return HTTP 401 without a license key and were NOT copied.

Screen layouts are references only, not copied code: the public previews of
AI Chat (Overview, Agents), Thinking State, Agent Island, Settings / Models,
Onboarding and Agent / Permissions were measured (sizes, spacing, colors) and
Freedive's own components were written to match them — ThinkingSteps,
QuickPanel, Inspector, ProvidersScreen, OnboardingScreen, the Safety autonomy
tiles and the sidebar readiness card. `docs/design-system.md` names the
reference for each.
