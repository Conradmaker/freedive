import type { Action } from '@shared/actions'
import type { RiskLevel } from '@shared/events'

export interface RiskAssessment {
  risk: RiskLevel
  /** Pinned actions can only ever be approved once; they never gain an "always" scope. */
  pinned: boolean
  reasons: string[]
  preview: string[]
}

const MODIFIERS = new Set([
  'cmd',
  'command',
  'meta',
  'super',
  'ctrl',
  'control',
  'alt',
  'option',
  'shift'
])

const DESTRUCTIVE_KEYS = new Set(['delete', 'backspace', 'del', 'forward-delete', 'forwarddelete'])
const SUBMIT_KEYS = new Set(['enter', 'return', 'numpadenter'])

export function normalizeKeyName(key: string): string {
  const lowered = key.trim().toLowerCase()
  if (lowered === '⌘' || lowered === 'command') return 'cmd'
  if (lowered === '⌥' || lowered === 'option') return 'alt'
  if (lowered === '⇧') return 'shift'
  if (lowered === '⌃') return 'ctrl'
  if (lowered === '⌫') return 'backspace'
  if (lowered === '⌦') return 'delete'
  if (lowered === '↩') return 'enter'
  return lowered
}

export interface ParsedKeyCombo {
  modifiers: string[]
  key: string
  hasModifier: boolean
}

/** Parse a key combo expressed as a single string ("cmd+shift+delete") or token array. */
export function parseKeyCombo(keys: string | readonly string[]): ParsedKeyCombo {
  const list = typeof keys === 'string' ? [keys] : keys
  const parts: string[] = []
  for (const raw of list) {
    for (const piece of raw.split('+')) {
      const normalized = normalizeKeyName(piece)
      if (normalized) parts.push(normalized)
    }
  }
  const modifiers = parts.filter((p) => MODIFIERS.has(p))
  const nonModifiers = parts.filter((p) => !MODIFIERS.has(p))
  const key = nonModifiers[nonModifiers.length - 1] ?? ''
  return { modifiers, key, hasModifier: modifiers.length > 0 }
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

function describeType(text: string): string[] {
  const lines = text.split('\n')
  const first = truncate(lines[0] ?? '', 48)
  const rows = [`Types ${text.length} character${text.length === 1 ? '' : 's'}${first ? `: “${first}”` : ''}`]
  if (lines.length > 1) rows.push(`${lines.length} lines`)
  return rows
}

function describeKey(combo: ParsedKeyCombo, keys: readonly string[]): string[] {
  const label = keys.join(' ').trim()
  if (combo.hasModifier) {
    const mods = combo.modifiers.join('+')
    const key = combo.key || '?'
    return [`Key combo ${mods}+${key}${label ? ` (${label})` : ''}`]
  }
  return [`Presses ${combo.key || label || 'a key'}`]
}

/**
 * Deterministically classify an action's risk and build a human-readable preview.
 * Classification is intentionally conservative: typing, submitting and destructive
 * key combos need a checkpoint; navigation/observation actions stay safe.
 */
export function assessAction(action: Action): RiskAssessment {
  switch (action.type) {
    case 'type': {
      if (action.text.trim().length === 0) {
        return { risk: 'safe', pinned: false, reasons: [], preview: ['Types whitespace'] }
      }
      return {
        risk: 'risky',
        pinned: false,
        reasons: ['Typing can send, save or submit content'],
        preview: describeType(action.text)
      }
    }
    case 'key': {
      const combo = parseKeyCombo(action.keys)
      const preview = describeKey(combo, action.keys)
      if (combo.hasModifier && DESTRUCTIVE_KEYS.has(combo.key)) {
        return {
          risk: 'destructive',
          pinned: true,
          reasons: ['Destructive key combination'],
          preview: [...preview, 'May delete data and cannot always be undone']
        }
      }
      if (SUBMIT_KEYS.has(combo.key)) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Pressing Enter may submit or confirm a dialog'],
          preview
        }
      }
      if (combo.hasModifier) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Keyboard shortcut changes application state'],
          preview
        }
      }
      return { risk: 'safe', pinned: false, reasons: [], preview }
    }
    case 'click':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Clicks the screen'] }
    case 'double-click':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Double-clicks the screen'] }
    case 'right-click':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Right-clicks the screen'] }
    case 'move':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Moves the pointer'] }
    case 'drag':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Drags across the screen'] }
    case 'scroll':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: [`Scrolls ${action.direction}`]
      }
    case 'open-app':
      return { risk: 'safe', pinned: false, reasons: [], preview: [`Opens ${action.app}`] }
    case 'wait':
      return { risk: 'safe', pinned: false, reasons: [], preview: [`Waits ${action.ms} ms`] }
    case 'say':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Speaks to the user'] }
    case 'annotate':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Draws on the screen'] }
    case 'ask':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Asks the user a question'] }
    case 'done':
      return { risk: 'safe', pinned: false, reasons: [], preview: ['Finishes the turn'] }
    default:
      return { risk: 'risky', pinned: true, reasons: ['Unknown action'], preview: ['Unknown action'] }
  }
}

/** Stable signature used for session/always approval memory. */
export function actionSignature(action: Action): string {
  switch (action.type) {
    case 'type':
      return `type:${action.text.length}:${action.text.slice(0, 24)}`
    case 'key':
      return `key:${parseKeyCombo(action.keys).modifiers.sort().join('+')}:${parseKeyCombo(action.keys).key}`
    case 'open-app':
      return `open-app:${action.app.trim().toLowerCase()}`
    case 'click':
    case 'double-click':
    case 'right-click':
      return `${action.type}:${Math.round(action.x / 50)}:${Math.round(action.y / 50)}`
    case 'drag':
      return `drag:${Math.round(action.from.x / 50)}:${Math.round(action.from.y / 50)}:${Math.round(action.to.x / 50)}:${Math.round(action.to.y / 50)}`
    case 'scroll':
      return `scroll:${action.direction}`
    case 'move':
      return `move:${Math.round(action.x / 50)}:${Math.round(action.y / 50)}`
    case 'wait':
      return 'wait'
    case 'say':
      return 'say'
    case 'annotate':
      return `annotate:${action.annotation.kind}`
    case 'ask':
      return 'ask'
    case 'done':
      return 'done'
  }
}
