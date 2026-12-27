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

// $'\x73'udo is sudo to bash and zsh.
const ANSI_C_WORD = /\$'((?:\\[\s\S]|[^'\\])*)'/g
const ANSI_C_ESCAPE = /\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|U([0-9a-fA-F]{1,8})|([0-7]{1,3}))/g

function readAnsiC(body: string): string {
  return body.replace(ANSI_C_ESCAPE, (whole: string, hex?: string, short?: string, long?: string, octal?: string) => {
    const code = octal !== undefined ? parseInt(octal, 8) & 0xff : parseInt(hex ?? short ?? long ?? '', 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
  })
}

/** Undo shell obfuscation and invisible format characters for the deny check only (Freefall `normalize_for_deny`). */
export function normalizeForDeny(text: string): string {
  return text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\$\{IFS\}|\$IFS/g, ' ')
    .replace(/\\\r?\n/g, '')
    .replace(ANSI_C_WORD, (_word, body: string) => readAnsiC(body))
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
  'ctrl:=', 'ctrl:-', 'ctrl:0', 'ctrl:t', 'ctrl:tab', 'ctrl+shift:tab', 'ctrl:home', 'ctrl:end', 'ctrl:f',
  // YouTube's speed and next video: in a field no more than the character itself, which was never asked about.
  'shift:.', 'shift:,', 'shift:n', 'shift:p'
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
  /\b(delete|remove|erase|discard|empty trash|uninstall|factory\s*reset|reset\s+all|deactivate|close\s+(?:my\s+|your\s+|the\s+)?account|overwrite|wipe|don['’]?t\s+save|clear\s+(?:\w+\s+){0,2}(?:all|everything|history|data|cache|browsing)|replace\s+all)\b|저장\s*(?:안\s*함|하지\s*않음)|덮어쓰기|保存しない|上書き|不保存|覆盖|삭제|지우기|계정\s*삭제|초기화|탈퇴|휴지통\s*비우기|削除|ゴミ箱を空に|アンインストール|初期化|退会|删除|清空(?:废纸篓|回收站|垃圾桶)|卸载|注销|हटाएं/i
// The whole label empties a search or text field, or takes a filter off: the words are typed again in a moment, and
// "검색어 지우기" asked twice in one minute (2026-12-23). Not "clear search history", nor "delete selected items".
// So does putting back what a page only shows: options, a sort order, the zoom ("옵션 초기화" asked in a shop, 2026-12-23).
const RESETS_VIEW =
  /^\s*(?:(?:옵션|필터|선택|조건|검색\s*조건|정렬|보기|화면|확대(?:\/축소)?|배율|레이아웃|색상|지도|날짜)(?:을|를)?\s*(?:모두|전체|전부)?\s*(?:초기화|해제|되돌리기)(?:\s*버튼)?|(?:전체|모두)\s*(?:선택\s*)?해제|reset(?: (?:the|all|your))*(?: (?:options?|filters?|selections?|sort(?:ing)?|zoom|view|layout|map|dates?|colou?rs?))|(?:clear|remove)(?: (?:the|all|your))*(?: (?:filters?|selections?|sort(?:ing)?|dates?))|(?:条件|絞り込み|並べ替え|選択|表示)(?:を)?(?:すべて)?(?:リセット|クリア|解除)|(?:重置|清除)(?:选项|選項|筛选|篩選|条件|條件|排序|缩放|縮放|选择|選擇))\s*$/i
const CLEARS_TEXT =
  /^\s*(?:(?:검색어?|입력(?:\s?(?:값|창|란))?|텍스트|글자|필터|서식|주소)(?:를|을)?\s*(?:모두|전체)?\s*(?:지우기|삭제|초기화|해제)(?:\s*버튼)?|(?:clear|reset|delete|remove)(?: (?:the|all|your))*(?: search)?(?: (?:search|text|input|field|box|bar|query|terms?|filters?|formatting|address))(?: (?:button|field|box))?|(?:検索(?:ワード|語|キーワード)?|入力(?:内容)?|テキスト|フィルター?|書式)(?:を)?(?:すべて)?(?:クリア|消去|削除|解除)|(?:清除|清空|删除|刪除)(?:搜索|搜尋|搜索词|搜尋字詞|文本|文字|输入|輸入|筛选|篩選|格式)(?:内容|內容|框|条件|條件)?)\s*$/i

const clears = (label: string): boolean => CLEARS_TEXT.test(label) || RESETS_VIEW.test(label)

// Money leaves with one press: asked every time, also with full access. Not a page about it ("구매 내역", "Payment methods"),
// nor what only leads to one ("Checkout", "Upgrade") or is mostly free ("Subscribe"): those ask with "Ask if risky".
const PAY_LABEL = new RegExp(
  [
    String.raw`\b(?:pay(?:\s+now|\s+with\b.*)?|buy(?:\s+(?:now|it now))?|purchase|order\s+(?:now|again)|(?:place|submit|confirm|complete)\s+(?:(?:your|the|my)\s+)?(?:order|purchase|payment|booking)|confirm\s+and\s+(?:pay|book)|place\s+(?:(?:your|a)\s+)?bid|bid\s+now|start\s+(?:(?:your|my|a)\s+)?(?:[\w-]+\s+)?(?:free\s+)?trial|transfer\s+(?:money|funds)|send\s+money|wire|donate)\b(?!\s*(?:history|methods?|options?|list|guide|orders?\b))`,
    // "Get for $2.99", "Send $20"; not a bare price, which in a shop is a link to the thing.
    String.raw`\b(?:get|unlock|install|join|continue|rent|renew|send|tip|bid|pledge|transfer)\b.*(?:[$€£¥₹₩]\s?\d|\d\s?(?:€|usd|eur|gbp)\b)`,
    String.raw`^\s*(?:rent|renew|top\s?up|add\s+funds)(?:\s+now)?\s*$`,
    String.raw`(?:결제|구매|송금|이체|주문|기부|후원|충전|출금|입찰|대여)\s*(?:하기|확인|확정|완료|진행)|^(?:(?:바로|지금)\s*)?(?:결제|구매|송금|이체|주문|재주문)$|\d[\d,]*\s*원\s*(?:결제|송금|이체|주문)|무료\s*체험\s*(?:시작|신청)|(?:멤버십|유료)\s*(?:가입|구독)`,
    String.raw`(?:購入|注文|支払い?|振込|寄付|入札|チャージ|レンタル)(?:する|を確定|手続き)|^(?:購入|振込)$|支払う|今すぐ(?:購入|買う)|再注文`,
    String.raw`(?:立即|确认|確認|去)(?:支付|付款|购买|購買|转账|轉帳|下单|下單|续费|續費|充值|儲值)|^(?:支付|付款|购买|購買|转账|轉帳|下单|下單|续费|續費|充值|儲值)$|提交(?:订单|訂單)|再次(?:购买|購買)`,
    String.raw`भुगतान करें|(?:अभी |^)खरीदें|ऑर्डर करें`
  ].join('|'),
  'i'
)

// Opens the page or the list about it, and no money moves: "결제 수단 바꾸기", "구매 내역 보기", "Payment methods". Paying itself is asked every time.
const ABOUT_MONEY =
  /^\s*(?:(?:결제|구매|주문|송금|이체|환불)\s*(?:수단|방법|내역|정보|목록|기록|상세|조회)(?:\s*(?:보기|바꾸기|변경|선택|관리|조회|열기|확인))?|(?:view\s+|change\s+|manage\s+|choose\s+|see\s+)?(?:(?:your|my)\s+)?(?:payment|purchase|order|billing)\s+(?:methods?|options?|history|details?)|(?:支払い?|購入|注文)(?:方法|履歴)(?:を?(?:変更|選択|見る))?|(?:支付|付款|购买|購買|订单|訂單)(?:方式|记录|記錄|详情|詳情))\s*$/i

// A signature binds like a payment does (Freefall 296e5fd). Not the signature under a mail ("Add signature", "서명").
const SIGN_LABEL =
  /^\s*(?:e-?sign|sign)(?:\s+(?:here|now|(?:the\s+|this\s+)?(?:document|contract|agreement)|and\s+\w+))?\s*$|\badopt\s+and\s+sign\b|전자\s*서명|서명\s*(?:하기|완료|제출)|署名(?:する|して)|電子署名|(?:确认|確認|立即)(?:签名|簽名|签署|簽署)|^(?:签署|簽署)|电子签名|電子簽名|हस्ताक्षर करें/i

const SEND_LABEL =
  /\b(send|publish|post|submit|reply|share|pay|buy|purchase|place order|checkout|confirm|transfer|wire|sign\s*out|log\s*out|deploy|merge\s+(?:pull\s+request|branch)|confirm\s+merge)\b|배포|デプロイ|部署|(?<!내)보내기|전송|게시|발행|제출|결제|구매|송금|이체|주문\s*완료|로그아웃|送信|公開|投稿|購入|振込|ログアウト|发送|发布|提交|支付|购买|转账|下单|भेजें|प्रकाशित/i

// Grants access, installs, signs up or commits to paying later: the user should see it first, even with full
// access ("Allow" on a permission sheet, "Subscribe", "Book now", "Accept all" on a consent banner).
const COMMIT_LABEL =
  /\b(allow|accept(?: all)?|agree|authori[sz]e|grant|install|subscribe|unsubscribe|upgrade|renew|donate|book(?: now)?|reserve|sign\s*up|register|create account)\b|허용|동의|설치|구독|업그레이드|예약|가입|기부|許可|同意|インストール|購読|登録|予約|アップグレード|允许|允許|同意|安装|安裝|订阅|訂閱|预约|預約|注册|註冊|升级|升級/i

// The whole label says no to it ("Don't Allow" on a permission sheet): refusing grants nothing, and asking first only kept
// the careful answer waiting (TASK-62). Not "Don't Save", which loses work and is asked about above.
const REFUSE_LABEL =
  /^\s*(?:(?:don['’]?t|do\s+not|never)\s+(?:allow|accept|agree|authori[sz]e|grant|install|subscribe|upgrade)|(?:허용|동의|설치|구독|업그레이드)\s*(?:안\s*함|하지\s*않(?:음|기))|(?:許可|同意|インストール|購読|登録)しない|不(?:允许|允許|同意|安装|安裝|订阅|訂閱|升级|升級))\s*[.!]?\s*$/i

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
  if (clears(label)) return { risk: 'safe', pinned: false, reasons: [], preview, previewKeys }
  if (DELETE_LABEL.test(label)) {
    return { risk: 'destructive', pinned: true, reasons: ['Clicking it may delete data'], reasonKey: 'hud.reasonClickDeletes', preview, previewKeys }
  }
  if (QUIT_CLOSE_LABEL.test(label)) return quitClose(preview, previewKeys)
  if (PAY_LABEL.test(label)) {
    return { risk: 'destructive', pinned: true, reasons: ['Clicking it may pay or send money'], reasonKey: 'hud.reasonClickSends', preview, previewKeys }
  }
  if (SIGN_LABEL.test(label)) {
    return { risk: 'destructive', pinned: true, reasons: ['Clicking it may sign for you'], reasonKey: 'hud.reasonClickCommits', preview, previewKeys }
  }
  if (SEND_LABEL.test(label) && !ABOUT_MONEY.test(label)) {
    return { risk: 'risky', pinned: false, reasons: ['Clicking it may send, publish or pay'], reasonKey: 'hud.reasonClickSends', preview, previewKeys }
  }
  if (COMMIT_LABEL.test(label) && !REFUSE_LABEL.test(label)) {
    return { risk: 'risky', pinned: false, reasons: ['Clicking it may grant access, install, sign up or commit you'], reasonKey: 'hud.reasonClickCommits', preview, previewKeys }
  }
  return { risk: 'safe', pinned: false, reasons: [], preview, previewKeys }
}

/**
 * The brain said what a click does that its label does not ("OK", "Continue", an icon). It can only add a question:
 * a label that already asks keeps its own reason, and an effect never makes a click safer (Opensky).
 */
// In a menu a bare "Close" closes the window, and some commands act at once that a button would name in full.
const MENU_CLOSES = /^close\b|(?:닫기|閉じる|关闭|關閉)$/i
const MENU_DELETES = /\btrash\b|휴지통|ゴミ箱|废纸篓|垃圾桶|\brevert\b|되돌아가|(?<!실행 )복귀|이전 버전|\breset\b|재설정|リセット|重置|\bkill\b|\bforce\b|강제|強制|强制/i
const MENU_RUNS =
  /\b(?:run|debug|execute|restart|shut ?down|sleep|eject|unmount|disconnect|broadcast|paste)\b|^실행 > (?!취소)|디버[깅그]|재시[동작]|시스템 종료|추출|연결 해제|브로드캐스트|붙여|貼り付け|ペースト|粘贴|貼上|\bfill form\b/i

/** A menu bar command: judged by all its titles, and by what a menu's short words mean there. */
function assessMenu(path: readonly string[]): RiskAssessment {
  const label = path.join(' > ')
  const byLabel = assessClickLabel(label)
  if (byLabel.risk === 'destructive') return byLabel
  const title = path.at(-1) ?? ''
  if (MENU_CLOSES.test(title)) return quitClose(byLabel.preview, byLabel.previewKeys)
  if (MENU_DELETES.test(label)) return { ...assessClickLabel('delete'), preview: byLabel.preview, previewKeys: byLabel.previewKeys }
  if (byLabel.risk === 'safe' && MENU_RUNS.test(label)) {
    return { ...byLabel, risk: 'risky', reasons: ['The command may act at once and not be undone'], reasonKey: 'hud.reasonMenuRuns' }
  }
  return byLabel
}

/** Says itself what it does: gemma4:31b called the 저장 of an order form "sends", and an ordinary form stopped to ask. */
const JUST_KEEPS = /^(?:save(?: changes| draft| as draft)?|저장(?:하기)?|임시 ?저장|(?:変更を)?保存(?:する)?|下書き保存|保存(?:更改|草稿)?|儲存|सहेजें|सेव करें)$/i

function assessClick(action: Extract<Action, { type: 'click' }>): RiskAssessment {
  const byLabel: RiskAssessment = action.menu
    ? assessMenu(action.menu)
    : action.label
      ? assessClickLabel(action.label)
      : { risk: 'safe', pinned: false, reasons: [], preview: ['Clicks the screen'], previewKeys: [{ key: 'hud.previewClicksScreenSimple' }] }
  if (byLabel.risk !== 'safe' || !action.effect || (action.effect === 'deletes' && clears(action.label ?? ''))) return byLabel
  if (action.effect === 'sends' && JUST_KEEPS.test(action.label?.trim() ?? '')) return byLabel
  const as = (word: string): RiskAssessment => ({ ...assessClickLabel(word), preview: byLabel.preview, previewKeys: byLabel.previewKeys })
  return as(action.effect === 'deletes' ? 'delete' : action.effect === 'grants' ? 'allow' : action.effect === 'pays' ? 'pay' : 'send')
}

const BIN = /\b(?:trash|bin|recycle|wastebasket)\b|휴지통|ゴミ箱|废纸篓|回收站|कूड़ेदान|ट्रैश/i

/**
 * Deterministically classify an action's risk and build a human-readable preview.
 * Classification is intentionally conservative: typing, submitting and destructive
 * key combos need a checkpoint; navigation/observation actions stay safe.
 */
export function assessAction(action: Action): RiskAssessment {
  switch (action.type) {
    case 'type': {
      // A bare line break is Return: typed into a terminal or a chat it runs or sends what is there.
      if (action.text.trim().length === 0 && !action.submit && !/[\r\n]/.test(action.text)) {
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
      return assessClick(action)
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
      // Dropped on the bin, a thing is deleted like any other way.
      if (action.to.label && !action.to.side && BIN.test(action.to.label)) return assessAction({ type: 'click', x: action.to.x, y: action.to.y, label: action.to.label, effect: 'deletes' })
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
    // New software on the computer: shown with where it comes from, every time, whatever was allowed before.
    case 'install-app':
      return {
        risk: 'destructive',
        pinned: true,
        reasons: ['Installs an app'],
        reasonKey: 'hud.reasonInstall',
        preview: [`Downloads ${action.app} from ${action.from ?? 'its maker'} and puts it into Applications`],
        previewKeys: [action.from ? { key: 'hud.previewInstallsFrom', params: { app: action.app, from: action.from } } : { key: 'hud.previewInstalls', params: { app: action.app } }]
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
    case 'read':
      return {
        risk: 'safe',
        pinned: false,
        reasons: [],
        preview: ['Reads the pages behind these links'],
        previewKeys: [{ key: 'hud.previewReads' }]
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
    case 'install-app':
      return `install-app:${action.app.trim().toLowerCase()}:${action.from ?? ''}`
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
      // The button's name too: "Send" allowed for the session must not allow "Pay" in the same spot.
      // So does what it brings about: "OK" that sends says nothing about "OK" that pays.
      return `${action.type}:${Math.round(action.x / 50)}:${Math.round(action.y / 50)}:${(action.label ?? '').trim().toLowerCase()}${action.type === 'click' && action.effect ? `:${action.effect}` : ''}`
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
    case 'read':
      return `read:${action.links.join('|')}`
    case 'ask':
      return 'ask'
    case 'done':
      return 'done'
  }
}
