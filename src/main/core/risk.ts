import type { Action } from '@shared/actions'
import type { LocalizedTextRef, RiskLevel } from '@shared/events'

export interface RiskAssessment {
  risk: RiskLevel
  /** Pinned actions can only ever be approved once; they never gain an "always" scope. */
  pinned: boolean
  reasons: string[]
  /** i18n-coded primary reason (TASK-27 D-07); `reasons` stays the English fallback. */
  reasonKey?: string
  reasonParams?: Record<string, string | number>
  preview: string[]
  /** i18n-coded preview rows parallel to `preview`. */
  previewKeys?: LocalizedTextRef[]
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

// Destructive typed commands follow Freefall `safety/gate.py` (MIT) — see
// THIRD_PARTY_NOTICES.md. Patterns are matched only for typed text, after
// shell-obfuscation normalization, so ordinary prose stays merely risky.
const DESTRUCTIVE_TEXT_PATTERN =
  /(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|curl[^|]*\|\s*(ba|z)?sh|wget[^|]*\|\s*(ba|z)?sh|\bdiskutil\s+erase|csrutil\s+disable)/i

const WINDOWS_DESTRUCTIVE_TEXT_PATTERN = new RegExp(
  String.raw`(?:^|[;&|({'\r\n"]|\b(?:cmd|powershell|pwsh)(?:\.exe)?\s+(?:[/-]\w+\s+)*)\s*@?(?:(?:[a-z]:)?[\\/\w.-]*[\\/])?(?:(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\s+/w|remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)(?:\.exe)?(?=[\s/;"']|$)|format(?:\.com|\.exe)?\s+(?:[a-z]:|/)|sc(?:\.exe)?\s+delete\b|reg(?:\.exe)?\s+(?:delete|import|restore)\b|vssadmin(?:\.exe)?\s+delete\b|(?:powershell|pwsh)(?:\.exe)?\s+(?:-\w+\s+)*-e(?:nc(?:odedcommand)?)?\s)`,
  'i'
)

/** Undo shell obfuscation for the deny check only; the typed text is unchanged. */
export function normalizeForDeny(text: string): string {
  return text
    .replace(/\$\{IFS\}|\$IFS/g, ' ')
    .replace(/\\(?=[A-Za-z0-9])/g, '')
}

/** True when typed text would run a destructive shell command if Enter follows. */
export function isDestructiveTypedText(text: string): boolean {
  return (
    DESTRUCTIVE_TEXT_PATTERN.test(normalizeForDeny(text)) ||
    WINDOWS_DESTRUCTIVE_TEXT_PATTERN.test(text)
  )
}

// Window titles that suggest a password, payment, OTP or identity-document
// field is focused. Adapted from Freefall `safety/gate.py` (MIT) but narrower
// than its element-label list so ordinary Mail/Documents windows stay usable;
// checked only for `type` actions.
const SENSITIVE_TITLE_PATTERN =
  /(password|passwd|passcode|비밀번호|암호|パスワード|暗証番号|密码|密碼|otp|one[\s-]?time|2fa|two[\s-]?factor|verification\s+code|security\s+code|인증\s?번호|認証コード|验证码|驗證碼|cvv|cvc|\bcard\s*(?:number|no\.?|details)?\b|카드\s?번호|カード番号|信用卡|银行卡|銀行卡|seed\s+phrase|recovery\s+phrase|mnemonic|助记词|助記詞|복구\s?문구|\bssn\b|social\s+security|passport|여권|주민등록|계좌\s?번호|口座番号|पासवर्ड|पिन\s?कोड|सत्यापन\s?कोड|رمز\s?المرور|رمز\s?التحقق|пароль|код\s+подтверждения)/i

/** Normalize NFKC, drop format characters and match sensitive title stems. */
export function isSensitiveWindowTitle(text: string | undefined | null): boolean {
  if (!text) return false
  const normalized = text
    .normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .toLowerCase()
  return SENSITIVE_TITLE_PATTERN.test(normalized)
}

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

// Shortcuts that only change the view (zoom, open or switch tabs). Like Skydive,
// these run without a pause; back/reload stay risky because they can drop input.
const VIEW_ONLY_SHORTCUTS = new Set([
  'cmd:=', 'cmd:-', 'cmd:0', 'cmd:t',
  'ctrl:=', 'ctrl:-', 'ctrl:0', 'ctrl:t', 'ctrl:tab', 'ctrl+shift:tab'
])

function isViewOnlyShortcut(combo: { modifiers: string[]; key: string }): boolean {
  const mods = combo.modifiers.map((m) => (m === 'meta' || m === 'command' ? 'cmd' : m === 'control' ? 'ctrl' : m))
  return VIEW_ONLY_SHORTCUTS.has(`${[...new Set(mods)].sort().join('+')}:${combo.key}`)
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

function describeType(text: string): { preview: string[]; previewKeys: LocalizedTextRef[] } {
  const lines = text.split('\n')
  const first = truncate(lines[0] ?? '', 48)
  const rows = [`Types ${text.length} character${text.length === 1 ? '' : 's'}${first ? `: “${first}”` : ''}`]
  const keys: LocalizedTextRef[] = [
    first
      ? { key: 'hud.previewType', params: { count: text.length, sample: first } }
      : { key: 'hud.previewTypePlain', params: { count: text.length } }
  ]
  if (lines.length > 1) {
    rows.push(`${lines.length} lines`)
    keys.push({ key: 'hud.previewTypeLines', params: { count: lines.length } })
  }
  return { preview: rows, previewKeys: keys }
}

function describeKey(
  combo: ParsedKeyCombo,
  keys: readonly string[]
): { preview: string[]; previewKeys: LocalizedTextRef[] } {
  const label = keys.join(' ').trim()
  if (combo.hasModifier) {
    const mods = combo.modifiers.join('+')
    const key = combo.key || '?'
    const preview = `Key combo ${mods}+${key}${label ? ` (${label})` : ''}`
    return {
      preview: [preview],
      previewKeys: [
        label
          ? { key: 'hud.previewKeyComboLabel', params: { combo: `${mods}+${key}`, label } }
          : { key: 'hud.previewKeyCombo', params: { combo: `${mods}+${key}` } }
      ]
    }
  }
  const pressed = combo.key || label || 'a key'
  return {
    preview: [`Presses ${pressed}`],
    previewKeys: [{ key: 'hud.previewPressesKey', params: { key: pressed } }]
  }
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
        return {
          risk: 'safe',
          pinned: false,
          reasons: [],
          preview: ['Types whitespace'],
          previewKeys: [{ key: 'hud.previewTypesWhitespace' }]
        }
      }
      const typed = describeType(action.text)
      if (isDestructiveTypedText(action.text)) {
        return {
          risk: 'destructive',
          pinned: true,
          reasons: ['Typing a destructive shell command'],
          reasonKey: 'hud.reasonDestructiveTyping',
          preview: [...typed.preview, 'May delete data and cannot always be undone'],
          previewKeys: [...typed.previewKeys, { key: 'hud.previewMayDelete' }]
        }
      }
      return {
        risk: 'risky',
        pinned: false,
        reasons: ['Typing can send, save or submit content'],
        reasonKey: 'hud.reasonTypingRisky',
        preview: typed.preview,
        previewKeys: typed.previewKeys
      }
    }
    case 'key': {
      const combo = parseKeyCombo(action.keys)
      const described = describeKey(combo, action.keys)
      if (combo.hasModifier && DESTRUCTIVE_KEYS.has(combo.key)) {
        return {
          risk: 'destructive',
          pinned: true,
          reasons: ['Destructive key combination'],
          reasonKey: 'hud.reasonDestructiveKey',
          preview: [...described.preview, 'May delete data and cannot always be undone'],
          previewKeys: [...described.previewKeys, { key: 'hud.previewMayDelete' }]
        }
      }
      if (SUBMIT_KEYS.has(combo.key)) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Pressing Enter may submit or confirm a dialog'],
          reasonKey: 'hud.reasonEnterSubmit',
          preview: described.preview,
          previewKeys: described.previewKeys
        }
      }
      if (combo.hasModifier && !isViewOnlyShortcut(combo)) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Keyboard shortcut changes application state'],
          reasonKey: 'hud.reasonShortcut',
          preview: described.preview,
          previewKeys: described.previewKeys
        }
      }
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: described.preview,
        previewKeys: described.previewKeys
      }
    }
    case 'click':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Clicks the screen'],
        previewKeys: [{ key: 'hud.previewClicksScreenSimple' }]
      }
    case 'double-click':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Double-clicks the screen'],
        previewKeys: [{ key: 'hud.previewDoubleClicksScreen' }]
      }
    case 'right-click':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Right-clicks the screen'],
        previewKeys: [{ key: 'hud.previewRightClicksScreen' }]
      }
    case 'move':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Moves the pointer'],
        previewKeys: [{ key: 'hud.previewMovesPointer' }]
      }
    case 'drag':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Drags across the screen'],
        previewKeys: [{ key: 'hud.previewDragsScreen' }]
      }
    case 'scroll':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: [`Scrolls ${action.direction}`],
        previewKeys: [{ key: 'hud.previewScrollsDirection', params: { direction: action.direction } }]
      }
    case 'open-app':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: [`Opens ${action.app}`],
        previewKeys: [{ key: 'hud.previewOpensApp', params: { app: action.app } }]
      }
    case 'wait':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: [`Waits ${action.ms} ms`],
        previewKeys: [{ key: 'hud.previewWaitsMs', params: { ms: action.ms } }]
      }
    case 'say':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Speaks to the user'],
        previewKeys: [{ key: 'hud.previewSpeaks' }]
      }
    case 'annotate':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Draws on the screen'],
        previewKeys: [{ key: 'hud.previewDraws' }]
      }
    case 'ask':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Asks the user a question'],
        previewKeys: [{ key: 'hud.previewAsks' }]
      }
    case 'done':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Finishes the turn'],
        previewKeys: [{ key: 'hud.previewFinishes' }]
      }
    default:
      return {
        risk: 'risky',
        pinned: true,
        reasons: ['Unknown action'],
        reasonKey: 'hud.reasonUnknown',
        preview: ['Unknown action'],
        previewKeys: [{ key: 'hud.previewUnknownAction' }]
      }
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
