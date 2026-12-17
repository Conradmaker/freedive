import type { Action } from '@shared/actions'
import { localizeSessionText } from './session-text'
import type {
  ActionStatus,
  ApprovalMode,
  RiskLevel,
  SessionPhase
} from '@shared/events'

export type TranslateFn = (
  namespace: 'session' | 'hud' | 'common',
  key: string,
  params?: Record<string, string | number>
) => string

export const PHASE_LABEL_KEY: Record<SessionPhase, string> = {
  idle: 'phaseIdle',
  listening: 'phaseListening',
  transcribing: 'phaseTranscribing',
  thinking: 'phaseThinking',
  acting: 'phaseActing',
  awaiting_approval: 'phaseApprovalNeeded',
  paused: 'paused',
  speaking: 'phaseSpeaking',
  done: 'done',
  error: 'phaseError'
}

export const PHASE_HUD_KEY: Record<SessionPhase, string> = {
  idle: 'phaseIdle',
  listening: 'phaseListening',
  transcribing: 'phaseTranscribing',
  thinking: 'phaseThinking',
  acting: 'phaseActing',
  awaiting_approval: 'phaseApprovalNeeded',
  paused: 'phasePaused',
  speaking: 'phaseSpeaking',
  done: 'phaseDone',
  error: 'phaseError'
}

export const RISK_KEY: Record<RiskLevel, string> = {
  safe: 'riskSafe',
  risky: 'riskRisky',
  destructive: 'riskDestructive'
}

export const STATUS_KEY: Record<ActionStatus, string> = {
  planned: 'statusPlanned',
  'awaiting-approval': 'statusAwaitingApproval',
  executing: 'statusExecuting',
  done: 'statusDone',
  skipped: 'statusSkipped',
  blocked: 'statusBlocked',
  error: 'statusError'
}

export const APPROVAL_MODE_KEY: Record<ApprovalMode, string> = {
  ask: 'approvalModeAsk',
  'risky-only': 'approvalModeRisky',
  'full-access': 'approvalModeFull'
}

export const APPROVAL_MODE_HINT_KEY: Record<ApprovalMode, string> = {
  ask: 'approvalHintAsk',
  'risky-only': 'approvalHintRisky',
  'full-access': 'approvalHintFull'
}

function truncate(text: string, max = 48): string {
  if (text.length <= max) return text
  return `${text.slice(0, max - 1)}…`
}

const DIRECTION_KEY: Record<string, string> = {
  down: 'directionDown',
  up: 'directionUp',
  left: 'directionLeft',
  right: 'directionRight'
}

function localizedDirection(
  direction: string,
  t?: TranslateFn
): string {
  const key = DIRECTION_KEY[direction]
  return key && t ? t('session', key) : direction
}

/** Short human description of an action, used in cards and announcements. */
export function describeAction(action: Action, t?: TranslateFn): string {
  const fmt = (key: string, params?: Record<string, string | number>): string =>
    t ? t('session', key, params) : defaultDescribe(action, key, params)
  switch (action.type) {
    case 'click':
      if (action.label) return fmt('actionClickLabel', { label: action.label })
      return fmt('actionClick', { x: Math.round(action.x), y: Math.round(action.y) })
    case 'double-click':
      if (action.label) return fmt('actionDoubleClickLabel', { label: action.label })
      return fmt('actionDoubleClick', { x: Math.round(action.x), y: Math.round(action.y) })
    case 'right-click':
      if (action.label) return fmt('actionRightClickLabel', { label: action.label })
      return fmt('actionRightClick', { x: Math.round(action.x), y: Math.round(action.y) })
    case 'move':
      return fmt('actionMove', { x: Math.round(action.x), y: Math.round(action.y) })
    case 'drag':
      return fmt('actionDrag', {
        x1: Math.round(action.from.x),
        y1: Math.round(action.from.y),
        x2: Math.round(action.to.x),
        y2: Math.round(action.to.y)
      })
    case 'scroll':
      return fmt('actionScroll', { direction: localizedDirection(action.direction, t), amount: action.amount })
    case 'type':
      return fmt('actionType', { text: truncate(action.text) })
    case 'key':
      return fmt('actionKey', { keys: keyLabel(action.keys) })
    case 'open-app':
      return fmt('actionOpenApp', { app: action.app })
    case 'wait':
      return fmt('actionWait', { ms: action.ms })
    case 'say':
      return fmt('actionSay', { text: truncate(action.text) })
    case 'annotate': {
      const mark = action.annotation
      const text = mark.kind === 'label' ? mark.text : 'label' in mark ? mark.label : undefined
      return text ? fmt('actionAnnotate', { text: truncate(text) }) : fmt('actionAnnotatePlain', {})
    }
    case 'ask':
      return fmt('actionAsk', { question: truncate(action.question, 64) })
    case 'done':
      return action.summary
        ? fmt('actionDoneSummary', {
            summary: truncate(localizeSessionText(action.summary, (key) => fmt(key)) ?? action.summary, 64)
          })
        : fmt('actionDone')
  }
}

function defaultDescribe(action: Action, key: string, params?: Record<string, string | number>): string {
  const p = params ?? {}
  switch (key) {
    case 'actionClick':
      return `Click at ${p['x']}, ${p['y']}`
    case 'actionClickLabel':
      return `Click “${p['label']}”`
    case 'actionDoubleClickLabel':
      return `Double-click “${p['label']}”`
    case 'actionRightClickLabel':
      return `Right-click “${p['label']}”`
    case 'actionDoubleClick':
      return `Double-click at ${p['x']}, ${p['y']}`
    case 'actionRightClick':
      return `Right-click at ${p['x']}, ${p['y']}`
    case 'actionMove':
      return `Move pointer to ${p['x']}, ${p['y']}`
    case 'actionDrag':
      return `Drag from ${p['x1']}, ${p['y1']} to ${p['x2']}, ${p['y2']}`
    case 'actionScroll':
      return `Scroll ${p['direction']} ×${p['amount']}`
    case 'actionType':
      return `Type \u201C${p['text']}\u201D`
    case 'actionKey':
      return `Press ${p['keys']}`
    case 'actionOpenApp':
      return `Open ${p['app']}`
    case 'actionWait':
      return `Wait ${p['ms']} ms`
    case 'actionSay':
      return `Say \u201C${p['text']}\u201D`
    case 'actionAnnotate':
      return `Point out \u201C${p['text']}\u201D`
    case 'actionAnnotatePlain':
      return 'Point out on screen'
    case 'actionAsk':
      return `Ask: ${p['question']}`
    case 'actionDoneSummary':
      return `Done \u00B7 ${p['summary']}`
    case 'actionDone':
      return 'Done'
    default:
      return key
  }
}

/** Action preview rows for the approval card. */
export function previewAction(action: Action, t?: TranslateFn): string[] {
  const fmt = (key: string, params?: Record<string, string | number>): string =>
    t ? t('session', key, params) : defaultPreview(key, params)
  switch (action.type) {
    case 'type':
      return [
        fmt('previewTypesIntoField', { count: action.text.length }),
        fmt('previewQuote', { text: truncate(action.text, 90) })
      ]
    case 'key':
      return [fmt('previewPresses', { keys: keyLabel(action.keys) })]
    case 'open-app':
      return [fmt('previewBringsToFront', { app: action.app })]
    case 'click':
    case 'double-click':
    case 'right-click': {
      const verbKey =
        action.type === 'double-click'
          ? 'previewDoubleClicks'
          : action.type === 'right-click'
            ? 'previewRightClicks'
            : 'previewClicks'
      return [
        fmt('previewClicksScreen', {
          verb: fmt(verbKey),
          x: Math.round(action.x),
          y: Math.round(action.y)
        })
      ]
    }
    case 'scroll':
      return [fmt('previewScrolls', { direction: localizedDirection(action.direction, t) })]
    case 'drag':
      return [fmt('previewDrags')]
    case 'wait':
      return [fmt('previewWaits', { ms: action.ms })]
    case 'ask':
      return [action.question]
    case 'say':
      return [action.text]
    default:
      return [describeAction(action, t)]
  }
}

function defaultPreview(key: string, params?: Record<string, string | number>): string {
  const p = params ?? {}
  switch (key) {
    case 'previewTypesIntoField':
      return `Types ${p['count']} characters into the focused field`
    case 'previewQuote':
      return `\u201C${p['text']}\u201D`
    case 'previewPresses':
      return `Presses ${p['keys']}`
    case 'previewBringsToFront':
      return `Brings ${p['app']} to the front`
    case 'previewClicksScreen':
      return `${p['verb']} the screen at ${p['x']}, ${p['y']}`
    case 'previewDoubleClicks':
      return 'Double-clicks'
    case 'previewRightClicks':
      return 'Right-clicks'
    case 'previewClicks':
      return 'Clicks'
    case 'previewScrolls':
      return `Scrolls ${p['direction']} on the active window`
    case 'previewDrags':
      return 'Drags across the active window'
    case 'previewWaits':
      return `Waits ${p['ms']} ms`
    default:
      return key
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

/** 1234 → 1.2K: short enough for a header line. */
export function formatCount(value: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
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
