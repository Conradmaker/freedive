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

Vendored 2026-12-15 (36 items):

| File | Registry slug |
| --- | --- |
| Button.tsx | button-clean |
| Badge.tsx | badge-clean |
| Card.tsx | card-clean |
| TextField.tsx | text-field-clean |
| TextArea.tsx | text-area-clean |
| Switch.tsx | switch-clean |
| SegmentedControl.tsx | segmented-control-clean |
| Select.tsx | select-clean |
| Dialog.tsx | dialog-clean |
| DropdownMenu.tsx | dropdown-menu-clean |
| Tooltip.tsx | tooltip-clean |
| Kbd.tsx | kbd-clean |
| Spinner.tsx | spinner-clean |
| Skeleton.tsx | skeleton-clean |
| ThinkingLoader.tsx | thinking-loader-clean |
| ToolCallCard.tsx | tool-call-card-clean |
| EmptyState.tsx | empty-state-clean |
| ProgressTracker.tsx | progress-tracker-clean |
| ToggleGroup.tsx | toggle-group-clean |
| ScrollArea.tsx | scroll-area-clean |
| Checkbox.tsx | checkbox-clean |
| FormField.tsx | form-field-clean |
| IconButton.tsx | icon-button-clean |
| Separator.tsx | separator-clean |
| Popover.tsx | popover-clean |
| Avatar.tsx | avatar-clean |
| Breadcrumb.tsx | breadcrumb-clean |
| CodeBlock.tsx | code-block-clean |
| NotificationStack.tsx | notification-stack-clean |
| DecisionInbox.tsx | decision-inbox-clean |
| ContextMenu.tsx | context-menu-clean |
| HoverCard.tsx | hover-card-clean |
| Pagination.tsx | pagination-clean |
| OtpInput.tsx | otp-input-clean |
| TagInput.tsx | tag-input-clean |
| NumberTicker.tsx | number-ticker (single-style item) |

Pro items (chat-composer, approval-card, permission-request, autonomy-dial,
model-picker, voice-session, computer-use, agent-activity-log, agent-monitor)
return HTTP 401 without a license key and were NOT copied. Their public
previews/docs were inspected for reference captures only
(`/tmp/freedive-v2/captures-foundation/`); Freedive reimplements those
patterns natively (ApprovalCard, Composer, etc.).
