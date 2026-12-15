import type { Action } from '@shared/actions'
import type {
  ActionStatus,
  ApprovalMode,
  RiskLevel,
  SessionPhase
} from '@shared/events'
import type { ProviderKind } from '@shared/provider'

export const PHASE_LABEL: Record<SessionPhase, string> = {
  idle: 'Idle',
  listening: 'Listening',
  transcribing: 'Transcribing',
  thinking: 'Thinking',
  acting: 'Acting',
  awaiting_approval: 'Approval needed',
  paused: 'Paused',
  speaking: 'Speaking',
  done: 'Done',
  error: 'Error'
}

export const RISK_LABEL: Record<RiskLevel, string> = {
  safe: 'Safe',
  risky: 'Risky',
  destructive: 'Destructive'
}

export const STATUS_LABEL: Record<ActionStatus, string> = {
  planned: 'Planned',
  'awaiting-approval': 'Awaiting approval',
  executing: 'Executing',
  done: 'Done',
  skipped: 'Skipped',
  blocked: 'Blocked',
  error: 'Failed'
}

export const APPROVAL_MODE_LABEL: Record<ApprovalMode, string> = {
  ask: 'Always ask',
  'risky-only': 'Ask if risky',
  'full-access': 'Full access'
}

export const APPROVAL_MODE_HINT: Record<ApprovalMode, string> = {
  ask: 'Confirm every action before it runs.',
  'risky-only': 'Confirm risky actions; safe navigation runs directly.',
  'full-access': 'Run risky actions without asking. Pinned and destructive actions still ask.'
}

export const PROVIDER_KIND_LABEL: Record<ProviderKind, string> = {
  demo: 'Offline',
  turn: 'HTTP',
  realtime: 'WebSocket',
  cli: 'Subscription CLI'
}

function truncate(text: string, max = 48): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 1)}…`
}

/** Short human description of an action, used in cards and announcements. */
export function describeAction(action: Action): string {
  switch (action.type) {
    case 'click':
      return `Click at ${Math.round(action.x)}, ${Math.round(action.y)}`
    case 'double-click':
      return `Double-click at ${Math.round(action.x)}, ${Math.round(action.y)}`
    case 'right-click':
      return `Right-click at ${Math.round(action.x)}, ${Math.round(action.y)}`
    case 'move':
      return `Move pointer to ${Math.round(action.x)}, ${Math.round(action.y)}`
    case 'drag':
      return `Drag from ${Math.round(action.from.x)}, ${Math.round(action.from.y)} to ${Math.round(action.to.x)}, ${Math.round(action.to.y)}`
    case 'scroll':
      return `Scroll ${action.direction} ×${action.amount}`
    case 'type':
      return `Type “${truncate(action.text)}”`
    case 'key':
      return `Press ${keyLabel(action.keys)}`
    case 'open-app':
      return `Open ${action.app}`
    case 'wait':
      return `Wait ${action.ms} ms`
    case 'say':
      return `Say “${truncate(action.text)}”`
    case 'annotate':
      return `Annotate ${action.annotation.kind}`
    case 'ask':
      return `Ask: ${truncate(action.question, 64)}`
    case 'done':
      return action.summary ? `Done · ${truncate(action.summary, 64)}` : 'Done'
  }
}

/** Action preview rows for the approval card. */
export function previewAction(action: Action): string[] {
  switch (action.type) {
    case 'type':
      return [
        `Types ${action.text.length} characters into the focused field`,
        `“${truncate(action.text, 90)}”`
      ]
    case 'key':
      return [`Presses ${keyLabel(action.keys)}`]
    case 'open-app':
      return [`Brings ${action.app} to the front`]
    case 'click':
    case 'double-click':
    case 'right-click':
      return [`${action.type === 'double-click' ? 'Double-clicks' : action.type === 'right-click' ? 'Right-clicks' : 'Clicks'} the screen at ${Math.round(action.x)}, ${Math.round(action.y)}`]
    case 'scroll':
      return [`Scrolls ${action.direction} on the active window`]
    case 'drag':
      return ['Drags across the active window']
    case 'wait':
      return [`Waits ${action.ms} ms`]
    case 'ask':
      return [action.question]
    case 'say':
      return [action.text]
    default:
      return [describeAction(action)]
  }
}

const MAC_SYMBOLS: Record<string, string> = {
  cmd: '⌘',
  command: '⌘',
  meta: '⌘',
  shift: '⇧',
  alt: '⌥',
  option: '⌥',
  ctrl: '⌃',
  control: '⌃',
  enter: '↵',
  return: '↵',
  backspace: '⌫',
  delete: '⌫',
  escape: 'Esc',
  esc: 'Esc',
  tab: '⇥',
  space: 'Space'
}

export function isMac(): boolean {
  if (typeof navigator === 'undefined') return true
  return /mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent)
}

export function keyLabel(keys: readonly string[]): string {
  const mac = isMac()
  return keys
    .map((key) => {
      const lower = key.toLowerCase()
      if (mac && MAC_SYMBOLS[lower]) return MAC_SYMBOLS[lower]!
      if (lower === 'cmd' || lower === 'command' || lower === 'meta') return 'Ctrl'
      if (lower === 'alt' || lower === 'option') return mac ? '⌥' : 'Alt'
      if (lower === 'ctrl' || lower === 'control') return mac ? '⌃' : 'Ctrl'
      if (lower === 'shift') return mac ? '⇧' : 'Shift'
      return key.length === 1 ? key.toUpperCase() : key.charAt(0).toUpperCase() + key.slice(1)
    })
    .join(mac ? '' : '+')
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '0 ms'
  if (ms < 1000) return `${Math.round(ms)} ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`
  const minutes = Math.floor(ms / 60_000)
  const seconds = Math.round((ms % 60_000) / 1000)
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export function formatClock(at: number): string {
  try {
    return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/** Format a hotkey string like "Control+Space" for display with Kbd chips. */
export function hotkeyParts(hotkey: string): string[] {
  const mac = isMac()
  return hotkey
    .split('+')
    .map((part) => {
      const key = part.trim()
      const lower = key.toLowerCase()
      if (lower === 'control' || lower === 'ctrl') return mac ? '⌃' : 'Ctrl'
      if (lower === 'command' || lower === 'cmd' || lower === 'meta') return mac ? '⌘' : 'Win'
      if (lower === 'alt' || lower === 'option') return mac ? '⌥' : 'Alt'
      if (lower === 'shift') return mac ? '⇧' : 'Shift'
      if (lower === 'space') return mac ? 'Space' : 'Space'
      return key.length === 1 ? key.toUpperCase() : key
    })
    .filter(Boolean)
}
