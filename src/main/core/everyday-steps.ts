import type { Action } from '@shared/actions'
import { DESTRUCTIVE_KEYS, parseKeyCombo } from './risk'

// Ordinary work that "Ask if risky" need not stop for (TASK-57). Skydive and Freefall run these; here copying, undoing,
// writing a line in Notes or opening Calendar each put a card up, and a five-step request stopped three times.
// What still asks: sending, paying, deleting, quitting, terminals, Return anywhere but a search field, links and
// apps that hold secrets or run code. "Always ask" is untouched, and so is everything the policy pins or blocks.

export type AppKind = 'terminal' | 'messenger' | 'mail' | 'calculator' | 'document' | 'other'

const TERMINAL = /terminal|iterm|\bwarp\b|kitty|alacritty|wezterm|hyper|ghostty|powershell|\bcmd\b|bash|zsh|터미널|ターミナル|终端|終端/i
const MESSENGER = /slack|discord|messages|메시지|メッセージ|信息|訊息|kakaotalk|카카오톡|telegram|whatsapp|signal|\bline\b|wechat|微信|\bteams\b|messenger/i
const MAIL = /mail|메일|メール|邮件|郵件|outlook|thunderbird|\bspark\b|superhuman/i
const CALCULATOR = /calculator|계산기|計算機|电卓|電卓|计算器|soulver|numi/i
/** Return only starts a new line here, so several lines may be written at once. */
const DOCUMENT =
  /(?:^|\s)(?:notes|메모|メモ|备忘录|備忘錄|textedit|텍스트\s?편집기|テキストエディット|文本编辑|文字編輯|pages|microsoft word|word|bear|obsidian|craft|ulysses|ia writer|typora|stickies|스티커|journal|일기|drafts|notepad|메모장|wordpad)$/i

/** The kind of the app in front. A browser counts as what its page is ("… - Gmail", "Slack | general"). */
export function appKind(app: { name?: string; title?: string } | null | undefined): AppKind {
  const name = app?.name?.normalize('NFC').trim() ?? ''
  if (TERMINAL.test(name)) return 'terminal'
  if (DOCUMENT.test(name)) return 'document'
  if (CALCULATOR.test(name)) return 'calculator'
  if (MAIL.test(name)) return 'mail'
  if (MESSENGER.test(name)) return 'messenger'
  const title = app?.title ?? ''
  if (/\b(?:gmail|outlook)\b|네이버 메일/i.test(title)) return 'mail'
  if (/\b(?:slack|discord|whatsapp|telegram|messenger)\b/i.test(title)) return 'messenger'
  return 'other'
}

/** Apps that run code, hold secrets or money, or hand the Mac to someone else: opening one unasked still asks. */
const GUARDED_APP =
  /terminal|iterm|warp|kitty|alacritty|wezterm|hyper|ghostty|powershell|\bcmd\b|command prompt|터미널|ターミナル|终端|終端|console|콘솔|script|스크립트|automator|오토메이터|shortcuts|단축어|ショートカット|快捷指令|keychain|키체인|password|암호|パスワード|密码|密碼|bitwarden|lastpass|dashlane|keepass|authenticator|wallet|지갑|ウォレット|钱包|錢包|bank|뱅킹|뱅크|토스|\btoss\b|paypal|venmo|\bpay\b|은행|銀行|银行|metamask|ledger|trezor|binance|coinbase|upbit|업비트|trading|증권|disk utility|디스크\s?유틸리티|ディスクユーティリティ|磁盘工具|migration|마이그레이션|installer|설치|remote|원격|teamviewer|anydesk|\bvnc\b|screen sharing|화면\s?공유|画面共有|屏幕共享|directory utility|regedit|registry|services|task manager|작업\s?관리자|group policy|vpn/i

/** An app's plain name: not a path, a file or an address. */
export function isAppName(app: string): boolean {
  const name = app.trim()
  return /^[\p{L}\p{N}][\p{L}\p{N} .&'’+-]{0,60}$/u.test(name) && !/\.[a-z0-9]{1,5}$/i.test(name)
}

/** An installed app's plain name, of the kind anyone opens: not a path, a file or an address, and not a guarded one. */
export function isOrdinaryApp(app: string): boolean {
  return isAppName(app) && !GUARDED_APP.test(app.trim())
}

export interface EverydayContext {
  /** The app keys go to. */
  appKind?: AppKind
  /** A field that takes writing has the cursor, or is the one this step names; never a password field. */
  writingField?: boolean
  /** This step ticks a checkbox or picks an option in a form, by the control's own role; a switch acts at once and is not one. */
  box?: boolean
  /** This step clicks a link on a web page, by the control's own role. */
  link?: boolean
  /** The words of this request, as the user said them. */
  saidNow?: string
  /** The step is the user's own sentence taken literally ("copy", "type hello", dictation), not a model's plan. */
  ownWords?: boolean
  /** What was typed lately and may still be unsent. */
  recentTypedText?: string
  /** The step right before this one made a new folder or began a rename, so the field with the cursor takes its name; for Return, the step before wrote that name. */
  naming?: boolean
}

const LINE_CHARS = 500
const DOCUMENT_CHARS = 4000
const SUMS = /^[\d\s.,+\-*/×÷=%()^]{1,100}$/
const RETURN = /^(?:enter|return|numpadenter)$/
/** A file's or folder's name: one short line, no path and no address. */
const NAME = /^(?!.*:\/\/)[^\r\n/\\]{1,120}$/

const NAMES_NEXT = /^(?:new folder|rename|새로운 폴더|새 폴더|폴더 만들기|이름 (?:변경|바꾸기)|新規フォルダ(?:ー|を作成)?|名前(?:を変更|の変更)|新建文件夹|新資料夾|重命名|नया फ़ोल्डर|नाम बदलें)(?:…|\.\.\.)?$/i

/** After this step the field with the cursor holds the name of a new folder, or of what is being renamed. */
export function asksForName(last: Action | undefined): boolean {
  if (last?.type === 'click') return NAMES_NEXT.test((last.menu?.at(-1) ?? last.label ?? '').trim())
  if (last?.type !== 'key') return false
  const combo = parseKeyCombo(last.keys)
  const mods = [...new Set(combo.modifiers.map((m) => (m === 'meta' || m === 'command' ? 'cmd' : m === 'control' ? 'ctrl' : m)))].sort().join('+')
  return combo.key === 'n' && (mods === 'cmd+shift' || mods === 'cmd+ctrl' || mods === 'ctrl+shift')
}

/** The last steps: something asked for a name, and a name was written and nothing sent. */
export function wroteName(steps: readonly Action[]): boolean {
  const last = steps.at(-1)
  if (last?.type !== 'type' || last.submit || !NAME.test(last.text)) return false
  // Choosing all of the old name, or clicking the field it is in, is part of writing it.
  const before = steps.slice(0, -1).findLast((step) => !(step.type === 'key' && /^(?:cmd|ctrl)[+ ]a$/i.test(step.keys.join('+'))) && !(step.type === 'click' && NAME_FIELD.test(step.label?.trim() ?? '')))
  return asksForName(before)
}
/** The button a brain expects under a new folder's name, where Return is all there is. */
export const KEEPS_NAME = /^(?:create|ok|okay|done|save|만들기|생성|확인|완료|저장|作成|保存|完了|创建|創建|确定|確定|完成|बनाएं|ठीक है)$/i
/** Calls a new folder by a name the app has another word for ("새 폴더" where the menu says "새로운 폴더"), or the button that would make it. */
export const makesFolder = (label: string): boolean => NAMES_NEXT.test(label.trim()) || /^(?:create|만들기|생성|作成|创建|創建|बनाएं)$/i.test(label.trim())
const NAME_FIELD = /^(?:name|이름|名前|名称|名稱|नाम)$/i

/** Undone with one key, or changing only what is selected, shown or on the clipboard. */
const EDITING = new Set([
  'cmd:c', 'cmd:a', 'cmd:z', 'cmd+shift:z', 'cmd:b', 'cmd:i', 'cmd:u', 'cmd:n', 'cmd:l', 'cmd:,', 'cmd:h', 'cmd:m',
  // A new folder, empty or around what is selected (three folders asked six times, TASK-72).
  'cmd+shift:n', 'cmd+ctrl:n',
  // Shows something to choose from, or the next find: the choice in it is judged by itself. MiniMax opened a file this way (TASK-72).
  'cmd:o', 'cmd:g', 'cmd+shift:g', 'cmd:k', 'cmd+shift:p', 'cmd+shift:t', 'ctrl:o', 'ctrl:g', 'ctrl:k', 'ctrl+shift:p', 'ctrl+shift:t',
  'ctrl:c', 'ctrl:a', 'ctrl:z', 'ctrl:y', 'ctrl+shift:z', 'ctrl:b', 'ctrl:i', 'ctrl:u', 'ctrl:n', 'ctrl:l',
  'ctrl:left', 'ctrl:right', 'ctrl:up', 'ctrl:down'
])
/** Back and forward a page. */
const LEAFS = /^(?:cmd:\[|cmd:\]|alt:left|alt:right)$/
const SELECTING = /^(?:(?:alt|cmd|ctrl)\+)?shift:(?:up|down|left|right|home|end|pageup|pagedown)$/

/** Shortcuts that write, reload or leave: fine when the request itself asks for that. */
const ASKED_FOR: ReadonlyArray<[RegExp, RegExp]> = [
  [/^(?:cmd|ctrl):v$/, /\b(?:paste|copy|move)\b|붙여|복사|옮겨|貼り付け|ペースト|コピー|粘贴|貼上|复制|複製/i],
  // Finder's "move here" for what was copied.
  [/^alt\+cmd:v$/, /\b(?:move|put|sort|tidy|organi[sz]e)\b|옮겨|옮기|이동|정리|넣어|移動|移して|整理|移动|स्थानांतरित|ले जा/i],
  [/^(?:cmd|ctrl):x$/, /\b(?:cut|move)\b|잘라|옮겨|切り取|剪切/i],
  [/^(?:cmd|ctrl):s$/, /\bsave\b|저장|保存|儲存/i],
  [/^(?:(?:cmd|ctrl):r|:f5)$/, /\b(?:reload|refresh)\b|새로\s?고침|再読み込み|更新して|刷新|重新整理/i],
  [/^(?:cmd:\[|alt:left)$/, /\b(?:go|page) back\b|\bprevious page\b|뒤로|이전|戻|返回/i],
  [/^(?:cmd:\]|alt:right)$/, /\b(?:go|page) forward\b|\bnext page\b|앞으로|다음 페이지|進|前进|前進/i]
]
const NOT_THAT = /\b(?:don'?t|do not|without|never)\b|지(?:는|를)?\s?(?:마(?![가-힣])|마[세라요시]|말)|말고|않|しないで|不要|别|別/i

const CLOSES =
  /\b(?:close|quit|exit)\b|닫아|닫고|닫기|닫을|닫자|꺼\s?(?:줘|주|봐|라)|끄고|종료|閉じ|終了|关闭|關閉|关掉|關掉|退出|बंद कर/i

/** The request itself is to close or quit something ("크롬 닫아줘"). */
export const asksToClose = (said: string): boolean => CLOSES.test(said) && !NOT_THAT.test(said)

/** Backspace or Delete, alone or by the word or line. With Shift it empties the Trash or a browser's history instead. */
export function deletesText(keys: readonly string[]): boolean {
  const combo = parseKeyCombo(keys)
  return DESTRUCTIVE_KEYS.has(combo.key) && !combo.modifiers.includes('shift')
}

/**
 * "Reply" and "Forward" in a mail app open a draft; the Send in it still asks. Elsewhere "Reply" may post what is
 * written, so only a reply that was asked for, with nothing written and no field holding the cursor, goes ahead.
 */
const OPENS_DRAFT = /^(?:reply(?: all)?|forward)$/i
/** Edit > Paste, Paste and Match Style, Paste Special… */
const PASTES = /\bpaste\b|붙여|貼り付け|ペースト|粘贴|貼上/i
const ASKS_REPLY = /\b(?:reply|respond|answer|forward)\b|답장|답변|회신|전달|返信|転送|回复|回覆|转发|轉寄/i

/** "Send me the weekly digest" is a tick until the form is sent; agreeing, sharing or handing over data is more than that. */
const GIVES =
  /\b(?:agree|accept|consent|terms|allow|permit|grant|share|sharing|personal|privacy|diagnostics?|usage|analytics|data|crash|reports?|track\w*)\b|동의|약관|허용|권한|공유|개인|진단|사용 정보|데이터|분석|보고|추적|同意|規約|許可|共有|データ|診断|解析|条款|條款|允许|允許|共享|数据|數據|诊断|診斷|分析/i

/** Links that only lead to a page about it: rust-lang.org's "Install" asked every time. Its button on that page still does. */
const LEADS_TO_PAGE =
  /^(?:how to )?(?:install(?:ation)?(?: guide| instructions)?|sign ?up|register|create (?:an? |your )?account|upgrade)$|^(?:설치(?:하기| 방법| 안내| 가이드)?|(?:회원 ?)?가입(?:하기)?|업그레이드)$|^(?:インストール(?:方法)?|新規登録|会員登録|アップグレード)$|^(?:安装(?:指南|方法)?|安裝|注册|註冊|升级|升級)$|^(?:इंस्टॉल|साइन अप|रजिस्टर)$/i

/** A menu bar command that pastes, as ⌘V does. */
export const isPasteCommand = (action: Action): boolean => action.type === 'click' && action.menu !== undefined && PASTES.test(action.menu.join(' > '))

/** True for a step "Ask if risky" lets through. Asked only once nothing pinned, blocked or out of scope applies. */
export function isEverydayStep(action: Action, ctx: EverydayContext): boolean {
  const kind = ctx.appKind ?? 'other'
  if (action.type === 'click' && action.menu) {
    // Edit > Paste is ⌘V: fine where writing goes and when the request asks for it.
    const asked = !NOT_THAT.test(ctx.saidNow ?? '') && ASKED_FOR[0]![1].test(ctx.saidNow ?? '')
    return isPasteCommand(action) && asked && kind !== 'terminal' && kind !== 'messenger'
  }
  if (action.type === 'click') {
    if (ctx.box && !action.effect && !GIVES.test(action.label ?? '')) return true
    if (ctx.link && !action.effect && LEADS_TO_PAGE.test(action.label?.trim() ?? '')) return true
    if (action.effect || !OPENS_DRAFT.test(action.label?.trim() ?? '')) return false
    return kind === 'mail' || (kind !== 'messenger' && !ctx.recentTypedText && !ctx.writingField && !NOT_THAT.test(ctx.saidNow ?? '') && ASKS_REPLY.test(ctx.saidNow ?? ''))
  }
  if (action.type === 'type') {
    const { text } = action
    // A sum with its Return is the sum's answer, and a new folder's name with its Return is the name.
    if (action.submit) return (kind === 'calculator' && SUMS.test(text)) || (ctx.naming === true && ctx.writingField === true && kind === 'other' && NAME.test(text)) ||
        // In a note Return is a new line, as the key alone is below (gemma4:31b, 2026-12-23).
        (kind === 'document' && ctx.writingField === true && text.length <= DOCUMENT_CHARS)
    const lines = /[\r\n]/.test(text)
    if (ctx.ownWords) return !lines || (kind !== 'terminal' && kind !== 'messenger')
    if (kind === 'terminal') return false
    if (kind === 'calculator' && SUMS.test(text)) return true
    if (!ctx.writingField) return false
    return lines ? kind === 'document' && text.length <= DOCUMENT_CHARS : text.length <= LINE_CHARS || (kind === 'document' && text.length <= DOCUMENT_CHARS)
  }
  if (action.type !== 'key') return false
  const combo = parseKeyCombo(action.keys)
  const mods = [...new Set(combo.modifiers.map((m) => (m === 'meta' || m === 'command' || m === 'super' ? 'cmd' : m === 'control' ? 'ctrl' : m === 'option' ? 'alt' : m)))].sort().join('+')
  const pressed = `${mods}:${combo.key}`
  // Return sends in a messenger and runs in a terminal, whoever said it. After a new folder's name it only keeps the name
  // (Step writes name and Return as two steps: three folders asked three times, TASK-72).
  if (RETURN.test(combo.key)) return kind === 'calculator' || (ctx.naming === true && ctx.writingField === true && kind === 'other' && mods === '') || (kind === 'document' && mods === '' && ctx.writingField === true) || (ctx.ownWords === true && mods === '' && kind !== 'terminal' && kind !== 'messenger' && kind !== 'mail')
  if (ctx.ownWords) return true
  if (kind === 'terminal') return false
  if (EDITING.has(pressed) || SELECTING.test(pressed)) return true
  const said = ctx.saidNow ?? ''
  // Back and forward lose only what was typed on the page.
  if (LEAFS.test(pressed) && !ctx.recentTypedText && !NOT_THAT.test(said)) return true
  return !NOT_THAT.test(said) && ASKED_FOR.some(([keys, words]) => keys.test(pressed) && words.test(said))
}
