import type { Action } from '@shared/actions'
import type { LocalizedTextRef, RiskLevel } from '@shared/events'
import { lookupTable } from '@shared/lookup-table'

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

export const DESTRUCTIVE_KEYS = new Set(['delete', 'backspace', 'del', 'forward-delete', 'forwarddelete'])
const SUBMIT_KEYS = new Set(['enter', 'return', 'numpadenter'])

/** ⌘Q, ⌘W, Ctrl+W, Ctrl+Q, Ctrl+F4, Alt+F4: quitting or closing can lose unsaved work (Freefall 0.3.0). */
function isQuitOrClose(combo: ParsedKeyCombo): boolean {
  const command = combo.modifiers.some((m) => ['cmd', 'meta', 'super', 'ctrl', 'control'].includes(m))
  if (command && ['q', 'w', 'f4'].includes(combo.key)) return true
  return combo.key === 'f4' && combo.modifiers.includes('alt')
}

// Destructive typed commands follow Freefall `safety/gate.py` (MIT) — see
// THIRD_PARTY_NOTICES.md. Patterns are matched only for typed text, after
// shell-obfuscation normalization, so ordinary prose stays merely risky.
const DESTRUCTIVE_TEXT_PATTERN =
  /(rm\s+-[a-z]*r[a-z]*f|rm\s+-[a-z]*f[a-z]*r|\bsudo\b|\bmkfs\b|\bdd\s+if=|:\(\)\s*\{|(curl|wget)\b[^|]*\|\s*(sudo\s+)?((ba|z|da|fi)?sh|python[\d.]*|perl|ruby|node)\b|sh\s+(<\(|-c\s+['\x22]?\$\()\s*(curl|wget)\b|\bdiskutil\s+erase|csrutil\s+disable|\bgit\s+push\b[^|;&\n]*(?:--force\b|\s-f(?:\s|$))|\bchmod\s+-R\s+777\b|\b(?:drop\s+(?:table|database|schema)|truncate\s+table)\b|\bset-mppreference\b|\bosascript\s+-e\b|\bpython[\d.]*\s+-c\s+['"][^'"]*\b(?:rmtree|unlink|system|popen)\b|\bnode\s+-e\s+['"][^'"]*\b(?:rmSync|unlinkSync|execSync)\b)/i

const WINDOWS_DESTRUCTIVE_TEXT_PATTERN = new RegExp(
  String.raw`(?:^|[;&|({'\r\n"]|\b(?:cmd|powershell|pwsh)(?:\.exe)?\s+(?:[/-]\w+\s+)*)\s*@?(?:(?:[a-z]:)?[\\/\w.-]*[\\/])?(?:(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\s+/w|remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)(?:\.exe)?(?=[\s/;"')]|$)|format(?:\.com|\.exe)?\s+(?:[a-z]:|/)|sc(?:\.exe)?\s+delete\b|reg(?:\.exe)?\s+(?:delete|import|restore)\b|vssadmin(?:\.exe)?\s+delete\b|(?:powershell|pwsh)(?:\.exe)?\s+(?:-\w+\s+)*-(?:e|ec|en\w*)\s)`,
  'i'
)

// Quotes inside or around a bare word vanish in the shell: r""m, 'sudo' and d"e"l run rm, sudo and del.
const QUOTED_WORD = /(['"])([\w./-]*)\1/g

/** Undo shell obfuscation and invisible format characters for the deny check only (Freefall `normalize_for_deny`). */
export function normalizeForDeny(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\$\{IFS\}|\$IFS/g, ' ')
    .replace(/\\\r?\n/g, '')
    .replace(QUOTED_WORD, '$2')
    .replace(/\\(?=[A-Za-z0-9./-])/g, '')
}

/**
 * The same for cmd and PowerShell, whose paths keep their backslashes: a caret or backtick before a
 * letter is dropped (d^el, Re`move-Item), but not a caret after a quote or slash, a pattern's anchor
 * (grep "^del"). A caret at a line end joins the next line; a backtick there continues it.
 */
function normalizeWindowsForDeny(text: string): string {
  return text
    .replace(/%comspec%/gi, 'cmd')
    // "re"+"move-item" is one word to PowerShell.
    .replace(/(['"])\s*\+\s*\1/g, '')
    .replace(/\^\r?\n/g, '')
    .replace(/`\r?\n/g, ' ')
    .replace(QUOTED_WORD, '$2')
    .replace(/(?<!["'/])\^(?=[\w.-])|`(?=[\w.-])/g, '')
}

// A cmd variable run as the command (set x=del & %x% …, or !x! with delayed expansion) hides what runs
// (Freefall #607): ask, as for a command we cannot read.
const WINDOWS_VARIABLE_COMMAND = /(?:^|[&|(]|\b(?:call|cmd(?:\.exe)?\s+(?:\/\w+(?::\w+)?\s+)*\/[ck]))\s*[%!][\w-]+[%!](?=\s|$)/i

/** True when typed text would run a destructive shell command if Enter follows. */
export function isDestructiveTypedText(text: string): boolean {
  return (
    WINDOWS_VARIABLE_COMMAND.test(text) ||
    DESTRUCTIVE_TEXT_PATTERN.test(normalizeForDeny(text)) ||
    WINDOWS_DESTRUCTIVE_TEXT_PATTERN.test(text) ||
    WINDOWS_DESTRUCTIVE_TEXT_PATTERN.test(normalizeWindowsForDeny(text))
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

// Key names models and people write for the same key (Opensky `normalizeShortcut`, test/shortcuts.test.js).
// Before this, "ArrowDown", "PgDn" or "opt+bs" failed as an unsupported key, and "super+e" or "win+r"
// pressed a bare letter on macOS: "super" set no flag and "win" was no modifier.
const KEY_ALIASES = lookupTable<string>({
  '⌘': 'cmd', command: 'cmd',
  '⌥': 'alt', option: 'alt', opt: 'alt',
  '⇧': 'shift',
  '⌃': 'ctrl', control: 'ctrl',
  win: 'meta', windows: 'meta', super: 'meta',
  '⌫': 'backspace', bs: 'backspace', back_space: 'backspace',
  '⌦': 'delete', del: 'delete',
  '↩': 'enter', cr: 'enter',
  '⎋': 'escape', esc: 'escape',
  spacebar: 'space', 'space bar': 'space', ' ': 'space',
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right',
  'up arrow': 'up', 'down arrow': 'down', 'left arrow': 'left', 'right arrow': 'right',
  // Not X11's "next"/"prior": "press next" said aloud is the Next button, not Page Down.
  page_up: 'pageup', pgup: 'pageup',
  page_down: 'pagedown', pgdn: 'pagedown',
  pageup: 'pageup', pagedown: 'pagedown',
  equal: '=', equals: '=', minus: '-', dash: '-', hyphen: '-',
  comma: ',', dot: '.', period: '.', slash: '/', forwardslash: '/', backslash: '\\',
  semicolon: ';', quote: "'", apostrophe: "'", backquote: '`', backtick: '`', grave: '`',
  bracketleft: '[', leftbracket: '[', bracketright: ']', rightbracket: ']'
})

export function normalizeKeyName(key: string): string {
  // "Space Bar" and "arrow_right": case, spaces and separators are spelling, not part of the key.
  const lowered = key === ' ' ? ' ' : key.trim().toLowerCase()
  // One character is the key itself: "-" is minus and "_" is underscore, never a separator.
  if (lowered.length <= 1) return KEY_ALIASES[lowered] ?? lowered
  const known = KEY_ALIASES[lowered] ?? KEY_ALIASES[lowered.replace(/[\s_-]+/g, '')] ?? KEY_ALIASES[lowered.replace(/[_-]+/g, ' ')]
  if (known) return known
  // "arrow_right", "arrow-left": the arrow keys by any separator.
  const arrow = /^arrow[\s_-]*(up|down|left|right)$/.exec(lowered)?.[1]
  return arrow ?? lowered
}

// Shortcuts that only change the view (zoom, tabs, app/tab switch, top/bottom, find). Like Skydive,
// these run without a pause; back/reload/copy/paste/undo stay risky because they mutate state or drop input.
const VIEW_ONLY_SHORTCUTS = new Set([
  'cmd:=', 'cmd:-', 'cmd:0', 'cmd:t', 'cmd:up', 'cmd:down', 'cmd:f',
  'cmd:tab', 'cmd+shift:tab', 'alt:tab', 'alt+shift:tab',
  'cmd+shift:[', 'cmd+shift:]', 'ctrl:pageup', 'ctrl:pagedown',
  'cmd:1', 'cmd:2', 'cmd:3', 'cmd:4', 'cmd:5', 'cmd:6', 'cmd:7', 'cmd:8', 'cmd:9',
  'ctrl:1', 'ctrl:2', 'ctrl:3', 'ctrl:4', 'ctrl:5', 'ctrl:6', 'ctrl:7', 'ctrl:8', 'ctrl:9',
  'ctrl:=', 'ctrl:-', 'ctrl:0', 'ctrl:t', 'ctrl:tab', 'ctrl+shift:tab', 'ctrl:home', 'ctrl:end', 'ctrl:f'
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

function describeType(text: string): { preview: string[]; previewKeys: LocalizedTextRef[] } {
  // The action line already quotes the text; the preview adds only its size,
  // and only when the line cuts it short (48 characters) or it spans lines.
  const lines = text.split('\n')
  if (lines.length === 1 && text.length <= 48) return { preview: [], previewKeys: [] }
  const rows = [`Types ${text.length} character${text.length === 1 ? '' : 's'}`]
  const keys: LocalizedTextRef[] = [{ key: 'hud.previewTypePlain', params: { count: text.length } }]
  if (lines.length > 1) {
    rows.push(`${lines.length} lines`)
    keys.push({ key: 'hud.previewTypeLines', params: { count: lines.length } })
  }
  return { preview: rows, previewKeys: keys }
}

// Buttons whose click cannot be taken back (opendive/freefall label checks).
const DELETE_LABEL =
  /\b(delete|remove|erase|discard|empty trash|uninstall|factory\s*reset|reset\s+all|deactivate)\b|삭제|지우기|계정\s*삭제|초기화|탈퇴|削除|アンインストール|初期化|退会|删除|卸载|注销|हटाएं/i
const SEND_LABEL =
  /\b(send|publish|post|submit|reply|share|pay|buy|purchase|place order|checkout|confirm|transfer|wire|sign\s*out|log\s*out)\b|보내기|전송|게시|발행|제출|결제|구매|송금|이체|주문\s*완료|로그아웃|送信|公開|投稿|購入|振込|ログアウト|发送|发布|提交|支付|购买|转账|下单|भेजें|प्रकाशित/i

// Grants access, installs, signs up or commits to paying later: the user should see it first, even with full
// access ("Allow" on a permission sheet, "Subscribe", "Book now", "Accept all" on a consent banner).
const COMMIT_LABEL =
  /\b(allow|accept(?: all)?|agree|authori[sz]e|grant|install|subscribe|unsubscribe|upgrade|renew|donate|book(?: now)?|reserve|sign\s*up|register|create account)\b|허용|동의|설치|구독|업그레이드|예약|가입|기부|許可|同意|インストール|購読|登録|予約|アップグレード|允许|允許|同意|安装|安裝|订阅|訂閱|预约|預約|注册|註冊|升级|升級/i

// Quit, or close a window, tab or app: not a plain dialog "Close" (localdive #148).
const QUIT_CLOSE_LABEL =
  /\bquit\b|\bclose[ -]?button\b|\bclose (?:(?:the|this|current|all|other) )*(?:windows?|tabs?|documents?|apps?|applications?)\b|종료|끝내기|(?:창|탭|문서|앱) 닫기|닫기 버튼|終了|(?:ウィンドウ|ウインドウ|タブ|ドキュメント|アプリ)を閉じる|閉じるボタン|退出|(?:关闭|關閉)(?:窗口|視窗|标签页|標籤頁|分頁|文档|文件|应用|應用|程序|程式|按钮|按鈕)|(?:विंडो|टैब|दस्तावेज़|ऐप) बंद करें|बंद करें बटन/i

/** Quitting or closing can lose unsaved work, by keys or by a click: always ask. */
function quitClose(preview: string[], previewKeys: RiskAssessment['previewKeys']): RiskAssessment {
  return {
    risk: 'destructive',
    pinned: true,
    reasons: ['Quits the app or closes a window or tab'],
    reasonKey: 'hud.reasonQuitClose',
    preview: [...preview, 'Unsaved work may be lost'],
    previewKeys: [...(previewKeys ?? []), { key: 'hud.previewUnsavedLost' }]
  }
}

function assessClickLabel(label: string): RiskAssessment {
  const preview = [`Clicks “${label}”`]
  const previewKeys = [{ key: 'hud.previewClicksLabel', params: { label } }]
  if (DELETE_LABEL.test(label)) {
    return { risk: 'destructive', pinned: true, reasons: ['Clicking it may delete data'], reasonKey: 'hud.reasonClickDeletes', preview, previewKeys }
  }
  if (QUIT_CLOSE_LABEL.test(label)) return quitClose(preview, previewKeys)
  if (SEND_LABEL.test(label)) {
    return { risk: 'risky', pinned: false, reasons: ['Clicking it may send, publish or pay'], reasonKey: 'hud.reasonClickSends', preview, previewKeys }
  }
  if (COMMIT_LABEL.test(label)) {
    return { risk: 'risky', pinned: false, reasons: ['Clicking it may grant access, install, sign up or commit you'], reasonKey: 'hud.reasonClickCommits', preview, previewKeys }
  }
  return { risk: 'safe', pinned: false, reasons: [], preview, previewKeys }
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
          preview: [...typed.preview, 'May delete data'],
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
      // The action line already names the keys; the preview adds only consequences.
      const combo = parseKeyCombo(action.keys)
      if (isQuitOrClose(combo)) return quitClose([], [])
      if (combo.hasModifier && DESTRUCTIVE_KEYS.has(combo.key)) {
        return {
          risk: 'destructive',
          pinned: true,
          reasons: ['Destructive key combination'],
          reasonKey: 'hud.reasonDestructiveKey',
          preview: ['May delete data'],
          previewKeys: [{ key: 'hud.previewMayDelete' }]
        }
      }
      if (SUBMIT_KEYS.has(combo.key)) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Pressing Enter may submit or confirm a dialog'],
          reasonKey: 'hud.reasonEnterSubmit',
          preview: [],
          previewKeys: []
        }
      }
      if (combo.hasModifier && !isViewOnlyShortcut(combo)) {
        return {
          risk: 'risky',
          pinned: false,
          reasons: ['Keyboard shortcut changes application state'],
          reasonKey: 'hud.reasonShortcut',
          preview: [],
          previewKeys: []
        }
      }
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: [],
        previewKeys: []
      }
    }
    case 'click':
      if (action.label) return assessClickLabel(action.label)
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Clicks the screen'],
        previewKeys: [{ key: 'hud.previewClicksScreenSimple' }]
      }
    case 'double-click':
      if (action.label) return assessClickLabel(action.label)
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Double-clicks the screen'],
        previewKeys: [{ key: 'hud.previewDoubleClicksScreen' }]
      }
    case 'triple-click':
      if (action.label) return assessClickLabel(action.label)
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Triple-clicks the screen'],
        previewKeys: [{ key: 'hud.previewDoubleClicksScreen' }]
      }
    case 'right-click':
      if (action.label) return assessClickLabel(action.label)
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
    case 'inspect':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Zooms into a screen region'],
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
    case 'triple-click':
    case 'right-click':
      // The button's name too: "Send" allowed for the session must not allow "Pay" in the same spot.
      return `${action.type}:${Math.round(action.x / 50)}:${Math.round(action.y / 50)}:${(action.label ?? '').trim().toLowerCase()}`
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
    case 'inspect':
      return `inspect:${Math.round(action.x / 50)}:${Math.round(action.y / 50)}:${Math.round(action.width / 50)}:${Math.round(action.height / 50)}`
    case 'ask':
      return 'ask'
    case 'done':
      return 'done'
  }
}
