import type { Action } from '@shared/actions'
import type { ScreenElement } from './element-table'
import { learnedPick, NUMBERS, shortRequest, type LearnedName, type NamesOf } from './learned-names'
import { sanitizePromptValue } from './prompt'
import { maybeTwoThings } from './request-parts'
import { accounted, contentWords, goesAgainst } from './said-words'
import { sameUnit, units, type Unit } from './ui-words'
import { ordinalIn } from './word-pick'

/**
 * Menu commands (TASK-57 wave 6): nearly everything an app can do is in its menu bar, and macOS lists it without
 * opening a menu. "PDF로 내보내기" was three steps with the model (open File, look, press); it is one press by name now,
 * for the model and, when the words name one command, with no model at all.
 */
export interface MenuCommand {
  /** Titles from the menu bar down: ["File", "Export", "PDF…"]. */
  path: readonly string[]
  /** It has a check mark. */
  on?: boolean
  disabled?: boolean
}

export interface RawMenuItem {
  path?: unknown
  disabled?: unknown
  on?: unknown
  /** What macOS calls the item, mostly the selector it sends. */
  is?: unknown
  /** After the last rule of its menu: in Window and Tab that is the list of open windows and tabs. */
  last?: unknown
}

// Lists of the person's own things, not commands: pages visited, people, files, tabs. They are neither pressed by
// name here nor sent to a model.
const PRIVATE_ITEM = /^(?:_recentItemRequested|_processRequest|openHistoryMenuItem|openBookmarkMenuItem|activateTab|makeKeyAndOrderFront|switchToProfile\w*|\w*openRecent\w*):?$/i
const PRIVATE_MENU =
  /^(?:history|bookmarks?|fav(?:ou?)?rites|profiles?|people|accounts?|방문 기록|기록|북마크|책갈피|즐겨찾기|프로필|사용자|계정|履歴|ブックマーク|お気に入り|プロフィール|ユーザー|アカウント|历史记录|歷史記錄|历史|书签|書籤|收藏夹|个人资料|个人收藏|帐户)$/i
const PRIVATE_SUBMENU = /\brecent|^services$|^share\b|최근|^서비스$|^공유|最近|^サービス$|^共有|^服务$|^服務$|^共享|^分享/i
const OPEN_THINGS = /^(?:window|tabs?|윈도우|창|탭|ウインドウ|ウィンドウ|タブ|窗口|視窗|标签页|標籤頁|分頁)$/i
const ADDRESS = /\S+@\S+\.\S+/

const MAX_TITLE = 80

/** The commands of an app, without what is the person's own. */
export function menuCommands(raw: unknown): MenuCommand[] {
  if (!Array.isArray(raw)) return []
  const out: MenuCommand[] = []
  const seen = new Set<string>()
  for (const item of raw as RawMenuItem[]) {
    const path = Array.isArray(item?.path) ? item.path.filter((title): title is string => typeof title === 'string' && title.trim().length > 0) : []
    const top = path[0]
    if (path.length < 2 || !top || path.some((title) => title.length > MAX_TITLE || ADDRESS.test(title))) continue
    if (typeof item.is === 'string' && PRIVATE_ITEM.test(item.is)) continue
    if (PRIVATE_MENU.test(top) || path.slice(1, -1).some((title) => PRIVATE_SUBMENU.test(title))) continue
    if (OPEN_THINGS.test(top) && path.length === 2 && item.last === true) continue
    const key = path.join('\n')
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ path, ...(item.on === true ? { on: true } : {}), ...(item.disabled === true ? { disabled: true } : {}) })
  }
  return out
}

export const menuLabel = (command: Pick<MenuCommand, 'path'>): string => command.path.join(' > ')

/** The step that runs a command; x and y mean nothing. */
export const menuClick = (command: Pick<MenuCommand, 'path'>): Extract<Action, { type: 'click' }> => ({ type: 'click', x: 0, y: 0, label: menuLabel(command), menu: command.path })

const DIALOG = /(?:…|\.\.\.)\s*$/
const same = (title: string): string => title.normalize('NFKC').toLowerCase().replace(DIALOG, '').replace(/\s+/g, ' ').trim()

/** The command a plan named: by its path, or its end ("Export > PDF…"), or its own name when one command has it. */
export function findMenuCommand(label: string | undefined, commands: readonly MenuCommand[] | null | undefined): MenuCommand | undefined {
  // "파일: 새로운 폴더", as the list in the prompt has it (GPT-6 Luna wrote that three times and got nowhere, TASK-72).
  const listed = /^([^:：>›▸→]{1,40})[:：]\s*(.+)$/.exec(label ?? '')
  const written = listed && commands?.some((command) => same(command.path[0] ?? '') === same(listed[1]!)) ? `${listed[1]} > ${listed[2]}` : (label ?? '')
  const parts = written.split(/\s*[>›▸→]\s*/).map(same).filter(Boolean)
  if (parts.length === 0 || !commands) return undefined
  const fits = commands.filter((command) => {
    const own = command.path.map(same)
    return parts.length <= own.length && parts.every((part, index) => own[own.length - parts.length + index] === part)
  })
  const whole = fits.filter((command) => command.path.length === parts.length)
  if (whole.length < 2) return whole[0] ?? (fits.length === 1 ? fits[0] : undefined)
  // Finder has both "Empty Trash…" and "Empty Trash" (which asks nothing): only the one written so.
  const opens = DIALOG.test(label ?? '')
  const exact = whole.filter((command) => DIALOG.test(command.path.at(-1)!) === opens)
  return exact.length === 1 ? exact[0] : undefined
}

/** What tells the two halves of a command apart: "메모 고정", "메모 고정 해제"; "Hide Sidebar", "Show Sidebar". */
const HALF_OF =
  /해제(?:하기)?|취소(?:하기)?|보기|보이기|가리기|숨기기|켜기|끄기|표시(?:하기)?|시작|종료|에 추가|에서 제거|\b(?:undo|show|hide|turn on|turn off|start|stop|enter|exit|add to|remove from|as)\b|\bun(?=[a-z]{3})|解除|表示|非表示|隠す|オン|オフ|にする|する|の|を|取消|显示|隐藏|打开|关闭|दिखाएं|छिपाएं|हटाएं/gi
const halfOf = (title: string): string => same(title).replace(HALF_OF, '').replace(/\s+/g, '')
/** The command that takes this one back, now that it was run: it stands where that one stood. */
export function otherHalf(path: readonly string[], commands: readonly MenuCommand[] | null | undefined): MenuCommand | undefined {
  const [above, title] = [path.slice(0, -1).map(same).join('>'), path.at(-1) ?? '']
  const beside = (commands ?? []).filter((one) => !one.disabled && one.path.length === path.length && one.path.slice(0, -1).map(same).join('>') === above)
  const still = beside.find((one) => same(one.path.at(-1)!) === same(title))
  // A tick before it: the same once more.
  if (still) return still.on === undefined ? undefined : still
  const others = beside.filter((one) => halfOf(one.path.at(-1)!) === halfOf(title))
  return others.length === 1 ? others[0] : undefined
}

export const MENU_ROLE = 'MenuItem'
const asElement = (command: MenuCommand): ScreenElement & { command: MenuCommand } => ({
  role: MENU_ROLE,
  label: menuLabel(command),
  x: 0,
  y: 0,
  command
})

/** The names of a command: its own title, with and without the menus above it, and what was learned for it. */
const namesFor = (learned: NamesOf): NamesOf => {
  const memo = new Map<string, LearnedName[]>()
  return (element) => {
    let own = memo.get(element.label)
    if (!own) {
      const { path } = (element as ScreenElement & { command: MenuCommand }).command
      own = [{ text: path.at(-1)! }, ...(path.length > 2 ? [{ text: path.slice(1).join(' ') }] : [])]
      memo.set(element.label, own)
    }
    return [...own, ...(learned(element) ?? [])]
  }
}

// Typing, sending and deleting are the model's, and so are two steps. Copying is a command.
const NOT_A_COMMAND =
  /입력|써\s*줘|적어|타이핑|(?<!내)보내|전송|결제|송금|이체|제출|발행|게시|검색해|그리고|다음에|하고 나서|지워|삭제|\b(?:type|write|send|pay|purchase|submit|publish|remove|erase|search for|and then|then|delete|drag)\b|["“”‘]/i
const MENU_WORD = /\bmenu\b|메뉴|メニュー|菜单|選單/i

// What the word table drops as "kinds of thing" tells commands apart: "새 탭" is not "새로운 윈도우", nor is "새 페이지".
const KINDS: readonly RegExp[] = [
  /\btabs?\b|탭|タブ|标签|分頁/i,
  /\bpages?\b|페이지|쪽(?!지)|ページ|页|頁/i,
  /\bpan(?:el|e)s?\b|패널|パネル|面板/i,
  /\bsettings?\b|\bpreferences\b|설정|設定|设置|偏好/i,
  /\bsections?\b|섹션|セクション/i,
  /\bmodes?\b|모드|モード|模式/i,
  /\bboxe?s?\b|상자|ボックス/i,
  /\bviews?\b|보기|表示|视图/i
]
const VIEW = KINDS.length - 1

// What is done: "모두 선택", "모두 열기" and "모두 보기" differ in nothing else.
const DOING: ReadonlyArray<readonly [name: string, words: RegExp]> = [
  ['open', /\bopen\b|열어|열기|열고|開く|開いて|打开|打開/i],
  ['go', /\b(?:go|jump|move|take me|bring)\b|이동|가줘|가자|가기|올라가|내려가|넘어가|넘겨|옮겨|옮기|移動|前往/i],
  ['select', /\b(?:select|choose|pick)\b|선택|골라|選択|选择|選取/i],
  ['change', /\b(?:change|switch|convert|toggle)\b|변경|바꿔|바꾸|전환|변환|変更|更改|切换|切換/i],
  ['show', /\b(?:show|view|display)\b|보여|보기|표시|띄워|表示|显示|顯示/i],
  ['set', /\b(?:set|use)\b|설정|지정|사용/i]
]
const MAKES = /\b(?:make|create|new)\b|만들|생성|作成|作って|新建|创建/i
// Around the name: how much, now, start.
const AROUND =
  /^(?:make|create|start|begin|bit|little|specific|certain|current|some|quick|quickly|take|bring|move|convert|display|put|here|as)$|^(?:만들|생성|시작|하나|한번|조금|살짝|약간|지금|현재|바로|얼른|빨리|옮겨|옮기|띄워|되게|보이게|올라|내려가|넘겨|넘어|부분|작성|쳐$|찍$|달$|그어$)/
/** In a title, but nobody says it: "Enter Full Screen", "전체 화면 시작". */
const UNSAID = /^(?:enter|as|시작|찍)$/
const KO_TAIL = /(?:해주세요|해줄래|할래요?|해줘요?|하기|해봐|어줘요?|아줘요?|주세요|줘요?|순서로|순으로|으로|에서|로|을|를|은|는|에|의|해|기)$/

/** Meanings and words, with a Korean word the table does not know cut to its stem ("복사해줘", "복사하기" → 복사). */
function wordsIn(text: string): Unit[] {
  return units(text.replace(/\s+(?=(?:줘요?|주세요|줄래)(?:\s|$))/g, '')).flatMap((unit) => {
    if (unit.means || !/\p{Script=Hangul}/u.test(unit.word)) return [unit]
    const bare = unit.word.replace(KO_TAIL, '').replace(KO_TAIL, '')
    return bare.length === 0 ? [] : [{ ...unit, word: bare }]
  })
}

const THING = /^(?:folder|file|document|photo|picture|image|video|message|mail|note|song|window|app|application|폴더|파일|문서|사진|그림|이미지|영상|메시지|메일|메모|노래|곡|창|윈도우|앱)s?$/

// "새로운 탭에서 열기" opens what is selected there; "새 탭 열어줘" is another command.
const INSIDE = /에서\s|\bin (?:an? )?(?:new|other|separate)\b|で開く|在新/i

// "Hide this photo" is not "Hide Photos", the app.
const THIS_ONE = /\b(?:this|that|these|those)\b|(?:^|\s)(?:이|그|저)\s|이거|그거/i
const ofTheApp = (command: MenuCommand): boolean => command.path.length === 2 && command.path[1]!.includes(command.path[0]!)

const doing = (text: string): string[] => DOING.filter(([, words]) => words.test(text)).map(([name]) => name)

interface Read {
  command: MenuCommand
  title: string
  own: Unit[]
  above: Unit[]
  whole: string
  does: string[]
}
/** The last menu read: a request is matched against it at every pause while the person speaks. */
let readCommands: { of: readonly MenuCommand[]; as: Read[] } | undefined
function readAll(commands: readonly MenuCommand[]): Read[] {
  if (readCommands?.of !== commands) {
    readCommands = {
      of: commands,
      as: commands.map((command) => {
        const title = command.path.at(-1)!
        return { command, title, own: wordsIn(title), above: wordsIn(command.path.slice(0, -1).join(' ')), whole: command.path.join(' '), does: doing(title) }
      })
    }
  }
  return readCommands.as
}

/**
 * Said and written cover each other: every word said is in the command's title (or the menus above it), and every word
 * of its title was said. "PDF로 내보내줘" is Export > PDF; "파일 내보내줘" is not.
 */
function covered(text: string, commands: readonly MenuCommand[]): MenuCommand | undefined {
  const said = wordsIn(text).filter((unit) => !unit.describes)
  const makes = MAKES.test(text)
  const does = doing(text)
  const content = said.filter((unit) => !AROUND.test(unit.word))
  if (content.length === 0 && does.length === 0) return undefined
  const fits: Array<Read & { onTitle: number; exact: number; sameDoing: boolean }> = []
  for (const read of readAll(commands)) {
    const { own, above, title, whole } = read
    const kindsFit = KINDS.every((kind, at) => {
      const inSaid = kind.test(text)
      return inSaid === kind.test(title) || (inSaid ? kind.test(whole) || at === VIEW : at === VIEW)
    })
    if (!kindsFit) continue
    const isNew = (unit: Unit): boolean => NEW.some((word) => sameUnit(unit, word))
    const titleSaid = own.every((unit) => unit.describes || UNSAID.test(unit.word) || content.some((other) => sameUnit(unit, other)) || (makes && isNew(unit)))
    if (!titleSaid) continue
    const onTitle = content.filter((unit) => own.some((other) => sameUnit(unit, other)))
    const left = content.filter((unit) => !onTitle.includes(unit) && !above.some((other) => sameUnit(unit, other)))
    // "이 파일 이름 바꿔줘": the thing it is done to may go unmentioned in the title, when the title says something else.
    if (left.length > 0 && !(own.length > 0 && left.every((unit) => THING.test(unit.word)))) continue
    // "바탕화면에 폴더 하나 만들어": Go > Desktop makes no folder.
    if (left.length > 0 && makes && !/\bmake\s+(?:the|this|that|it|my)\b/i.test(text) && read.does.length === 0 && !own.some(isNew)) continue
    const sameDoing = read.does.some((name) => does.includes(name))
    if (read.does.length > 0 && does.length > 0 && !sameDoing) continue
    // Nothing but "모두 보기" was said or written: the doing has to agree.
    if (onTitle.length === 0 && !sameDoing) continue
    if (goesAgainst(text, whole) || (INSIDE.test(title) && !INSIDE.test(text)) || (THIS_ONE.test(text) && ofTheApp(read.command))) continue
    fits.push({ ...read, onTitle: onTitle.length, exact: onTitle.filter((unit) => own.some((other) => other.word === unit.word)).length, sameDoing })
  }
  const most = Math.max(...fits.map((fit) => fit.onTitle))
  let best = fits.filter((fit) => fit.onTitle === most)
  if (best.length > 1 && best.some((fit) => fit.sameDoing)) best = best.filter((fit) => fit.sameDoing)
  // "Last Page" and "Previous Page" can mean one thing: the one said in the same word.
  if (best.length > 1) best = best.filter((fit) => fit.exact === Math.max(...best.map((other) => other.exact)))
  // "Empty Trash…" asks first, and "Empty Trash" (with Option held) does not: the one that asks.
  if (best.length > 1 && new Set(best.map((fit) => same(fit.whole))).size === 1) best = best.filter((fit) => /(?:…|\.\.\.)$/.test(fit.title)).slice(0, 1)
  return best.length === 1 ? best[0]!.command : undefined
}
const NEW = units('new add')

/** Worth reading the menus for: a short request that is not a question, typing, sending or two steps. */
export const mayBeCommand = (text: string): boolean => {
  const said = text.trim()
  return shortRequest(said) && !NOT_A_COMMAND.test(said) && !MENU_WORD.test(said)
}

/**
 * The one command a short request names ("PDF로 내보내줘", "사이드바 가려줘"), or undefined: then the model decides.
 * Nothing may point the other way, and a number has to be the title's own. Opening a menu to look is not one.
 */
export function pickMenu(text: string, commands: readonly MenuCommand[] | null | undefined, learned?: NamesOf): MenuCommand | undefined {
  const said = text.trim()
  if (!commands || commands.length === 0 || !mayBeCommand(said)) return undefined
  const command = covered(said, commands) ?? (learned ? learnedPick(said, commands.map(asElement), namesFor(learned))?.element.command : undefined)
  if (!command) return undefined
  const whole = command.path.join(' ')
  const numbers = said.match(NUMBERS) ?? []
  if (numbers.some((number) => !(whole.match(NUMBERS) as string[] | null)?.includes(number)) || ordinalIn(said) !== ordinalIn(whole)) return undefined
  // "이름 좀 바꾸게 해 줘" went to Sort By > Name, "make a copy" to Copy (TASK-92).
  if (command.path.length > 2 && BY_ORDER.test(command.path.at(-2)!) && !ORDERED.test(said)) return undefined
  // "A bit more" names nothing, least of all Indentation > Increase; and Go > Downloads takes no file there.
  if (command.path.length > 2 && SO_MUCH.test(command.path.at(-1)!) && !namesOne(said, command.path.at(-2)!)) return undefined
  if (GOES_TO.test(command.path[0]!) && TAKES_THERE.test(said)) return undefined
  if (A_COPY.test(said) && COPIES.test(command.path.at(-1)!)) return undefined
  if (maybeTwoThings(said) && !maybeTwoThings(whole)) return undefined
  return goesAgainst(said, whole) ? undefined : command
}

// Known to everyone by their keys, or not worth a place in the prompt.
const KNOWN =
  /^(?:cut|copy|paste|undo|redo|select all|hide others|show all|minimi[sz]e.*|zoom(?: all)?|bring all to front|start dictation|emoji.*|잘라내기|오려두기|복사(?:하기)?|붙여넣기|실행 취소.*|실행 복귀.*|다시 실행.*|(?:전체|모두) 선택|기타 가리기|모두 보기|최소화|모두 최소화|확대\/축소|모두 확대\/축소|(?:모두|모든 .*) 앞으로 가져오기|받아쓰기 시작|이모티콘.*|이모지.*)(?:…|\.\.\.)?$/i
// "Hide Notes", "Quit Notes", "About Notes"; "Hide Sidebar" is worth its place.
const APP_ITSELF = /^(?:quit|hide|about)\b|(?:종료|가리기|에 관하여|정보|終了|を隠す|について)$|^(?:退出|隐藏|隱藏|关于|關於)/i
const CLUTTER = /substitutions|speech|autofill|writing tools|대체|말하기|자동 ?완성|자동 ?채우기|글쓰기 도구|スピーチ|自動入力|语音|自动填充/i

// "Open With" lists every app that is installed: found by name when asked for, not sent along.
/** "Sort By > Name", "정렬 > 이름": only when an order is asked for. */
const BY_ORDER = /\bsort\b|\barrange\b|\bgroup\b|정렬|그룹|並べ|表示順|排序|分组|क्रम/i
const ORDERED = /\b(?:sort|order|arrange|group|by|first)\b|정렬|순|부터|먼저|그룹|나열|줄\s?세|並|順|ソート|から|グループ|排|按|序|分组|क्रम|हिसाब|पहले|सॉर्ट/i
const SO_MUCH = /^(?:increase|decrease|more|less|bigger|smaller|늘리기|늘림|줄이기|줄임|증가|감소|크게|작게|増やす|減らす|大きく|小さく|增加|减少|放大|缩小|बढ़ाएं|घटाएं)$/i
const namesOne = (said: string, name: string): boolean => wordsIn(name).some((unit) => wordsIn(said).some((other) => sameUnit(unit, other)))
const GOES_TO = /^(?:go|이동|移動|前往|जाएं)$/i
/** "이 파일 다운로드 폴더로 옮겨", "put the photos on the desktop": something is taken there. */
const TAKES_THERE = /(?:옮겨|옮기|넣어|보내|복사|이동\s?(?:시켜|해\s?줘?))|\b(?:move|put|copy|send|drag|bring)\s+(?:this|that|it|these|those|them|the|my|all)\b|(?:を|も).*(?:移動|移して|入れて|コピー)|(?:移|放|搬|复制|拷)(?:动|到|进|去)|ले जा|रख (?:दो|दे|ो)|डाल/i
const A_COPY = /\b(?:a|another) copy\b|사본|복제|複製|コピーを?作|一[份个個]|副本|कॉपी बना|डुप्लीकेट/i
const COPIES = /^(?:copy|복사(?:하기)?|コピー|拷贝|拷貝|कॉपी(?: करें)?)$/i
const INSTALLED = /\bopen with\b|다음으로 열기|응용 프로그램으로 열기|このアプリケーションで開く|打开方式|打開檔案的應用程式/i

export const MENU_LISTED = 60
const RELEVANT = 25

/**
 * The menus as lines for the prompt ("File: New Note | Import… | Export > PDF…"): what can be run now, without what
 * everyone knows by its key. What shares words with the request comes first, then an even share of every menu, in the
 * menus' own order. Untrusted text, like every label.
 */
export function menuLines(commands: readonly MenuCommand[] | null | undefined, text = '', limit = MENU_LISTED): string[] {
  // The app's own menu comes first in the bar.
  const appMenu = commands?.[0]?.path[0]
  const listed = (commands ?? []).filter(
    (c) => !c.disabled && !KNOWN.test(c.path.at(-1)!) && !(c.path[0] === appMenu && ofTheApp(c) && APP_ITSELF.test(c.path[1]!)) && !c.path.slice(1).some((title) => CLUTTER.test(title) || INSTALLED.test(title))
  )
  const chosen = new Set<MenuCommand>()
  if (listed.length > limit) {
    const words = contentWords(text)
    const near = (command: MenuCommand): number => {
      const own = contentWords(command.path.slice(1).join(' '))
      const run = own.join(' ')
      return words.filter((word) => accounted(word, own, run)).length
    }
    const related = listed.map((command) => ({ command, near: near(command) })).filter((entry) => entry.near > 0)
    for (const { command } of related.sort((x, y) => y.near - x.near).slice(0, RELEVANT)) chosen.add(command)
    const menus = new Map<string, MenuCommand[]>()
    for (const command of listed) menus.set(command.path[0]!, [...(menus.get(command.path[0]!) ?? []), command])
    for (let row = 0; chosen.size < limit && [...menus.values()].some((menu) => row < menu.length); row += 1) {
      for (const menu of menus.values()) {
        const command = menu[row]
        if (command && chosen.size < limit) chosen.add(command)
      }
    }
  }
  const byMenu = new Map<string, string[]>()
  for (const command of listed) {
    if (listed.length > limit && !chosen.has(command)) continue
    const [top, ...rest] = command.path as [string, ...string[]]
    const row = byMenu.get(top) ?? []
    row.push(`${sanitizePromptValue(rest.join(' > '), 80)}${command.on ? ' (on)' : ''}`)
    byMenu.set(top, row)
  }
  return [...byMenu].map(([top, rows]) => `${sanitizePromptValue(top, 40)}: ${rows.join(' | ')}`)
}
