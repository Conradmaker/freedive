import type { Action } from '@shared/actions'
import { systemKeyOf, type SystemKey } from '@shared/system-keys'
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

/**
 * Characters that change how text looks without showing (zero-width, direction overrides, controls), written
 * as ⟨U+202E⟩ so the text on screen is the text typed (Opensky ASK-4). Tabs and line breaks stay.
 */
export function showHidden(text: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what this makes visible.
  return text.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, (char) =>
    `⟨U+${char.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}⟩`
  )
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

/** Louder, pause, brighter: the computer's own keys by what they do. */
const SYSTEM_TEXT: Record<SystemKey, string> = {
  'volume-up': 'stepVolumeUp',
  'volume-down': 'stepVolumeDown',
  'volume-to': 'stepVolumeTo',
  mute: 'stepMute',
  unmute: 'stepUnmute',
  'brightness-up': 'stepBrightnessUp',
  'brightness-down': 'stepBrightnessDown',
  play: 'stepPlay',
  pause: 'stepPause',
  'next-track': 'stepNextTrack',
  'previous-track': 'stepPreviousTrack'
}

function localizedDirection(
  direction: string,
  t?: TranslateFn
): string {
  const key = DIRECTION_KEY[direction]
  return key && t ? t('session', key) : direction
}

/** What a step does, in the few words the floating island has room for: names, never places in numbers. */
export function stepText(action: Action, t: TranslateFn): string {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
      return action.label ? describeAction(action, t) : t('session', 'stepClick')
    case 'move':
      return action.label ? t('session', 'actionAnnotate', { text: truncate(action.label) }) : t('session', 'stepMove')
    case 'drag': {
      const [from, to] = [action.from.label, action.to.label]
      return from && to ? t('session', 'stepDragNamed', { from: truncate(from, 24), to: truncate(to, 24) }) : t('session', 'stepDrag')
    }
    case 'scroll':
      return t('session', 'stepScroll', { direction: localizedDirection(action.direction, t) })
    case 'wait':
      return t('session', 'stepWait')
    case 'inspect':
      return t('session', 'stepInspect')
    default:
      return describeAction(action, t)
  }
}

/** Short human description of an action, used in cards and announcements. */
export function describeAction(action: Action, t?: TranslateFn): string {
  const fmt = (key: string, params?: Record<string, string | number>): string =>
    t ? t('session', key, params) : defaultDescribe(key, params)
  switch (action.type) {
    case 'click':
      if (action.label) return fmt('actionClickLabel', { label: action.label })
      return fmt('actionClick', { x: Math.round(action.x), y: Math.round(action.y) })
    case 'double-click':
    case 'triple-click':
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
      if (/^\s*<svg[\s>]/i.test(action.text)) return fmt('actionDraws', {})
      return fmt('actionType', { text: truncate(showHidden(action.text)) })
    case 'key': {
      const system = systemKeyOf(action.keys)
      return system && t ? t('session', SYSTEM_TEXT[system.key], { percent: system.amount ?? 0 }) : fmt('actionKey', { keys: keyLabel(action.keys) })
    }
    case 'open-app':
      return fmt('actionOpenApp', { app: action.app })
    case 'install-app':
      return fmt('actionInstallApp', { app: action.app })
    case 'wait':
      return fmt('actionWait', { ms: action.ms })
    case 'say':
      return fmt('actionSay', { text: truncate(action.text) })
    case 'annotate': {
      const mark = action.annotation
      const text = mark.kind === 'label' ? mark.text : 'label' in mark ? mark.label : undefined
      return text ? fmt('actionAnnotate', { text: truncate(text) }) : fmt('actionAnnotatePlain', {})
    }
    case 'read':
      return fmt('actionRead', { count: action.links.length })
    case 'inspect':
      return `Inspect (${Math.round(action.x)}, ${Math.round(action.y)})`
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

function defaultDescribe(key: string, params?: Record<string, string | number>): string {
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
    case 'actionRead':
      return `Read ${p['count']} pages`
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

/** 650_000_000 → "650 MB", 1_600_000_000 → "1.6 GB", as affectUI Model Pull writes sizes. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = Math.max(0, bytes)
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit += 1
  }
  return `${Number(value.toFixed(value >= 100 || unit === 0 ? 0 : 1))} ${units[unit]}`
}

/** 24 hours, so a time reads the same in every interface language. */
export function formatClock(at: number): string {
  try {
    return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  } catch {
    return ''
  }
}

/** 1234 → 1.2K: short enough for a header line. */
export function formatCount(value: number): string {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

/** Formats prompt-cache hit ratio when provider reports cached input tokens (e.g. "78% cached"). */
export function formatCacheHitRate(cached?: number, input?: number): string | null {
  if (!cached || !input || cached <= 0 || input <= 0) return null
  const pct = Math.min(100, Math.round((cached / input) * 100))
  return pct > 0 ? `${pct}% cached` : null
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
      if (lower === 'command' || lower === 'cmd' || lower === 'meta' || lower === 'super') return mac ? '⌘' : 'Win'
      if (lower === 'alt' || lower === 'option') return mac ? '⌥' : 'Alt'
      if (lower === 'shift') return mac ? '⇧' : 'Shift'
      if (lower === 'space') return mac ? 'Space' : 'Space'
      return key.length === 1 ? key.toUpperCase() : key
    })
    .filter(Boolean)
}
