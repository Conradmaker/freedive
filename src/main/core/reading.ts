import { countsAs } from './menu-choice'
import { listOn } from './rows-on-page'
import { cleanAxLabel } from './element-table'
import type { PageName } from './page-names'
import { assessAction } from './risk'
import { accounted, contentWords } from './said-words'
import { pageWords } from './telling'
import { sameUnit, units } from './ui-words'

// Work that goes over many pages or many rows (TASK-88). One page after the other cost a reply each to open it, to read it and
// to go back: 26 s for seven notices. And of a list that went on below the window only what was in view was done, and called done.

/** "전부 초대해줘", "every one of them", "날짜 지난 것들만": all of something, in view or not. */
const ALL =
  /전부|모두|모든|죄다|싹\s*다|일일이|하나하나|하나씩|것들|(?:^|\s)다\s+(?=\S)|(?:들|거|것|건)\s?다(?=\s)|\b(?:all|every|each|everyone|everybody|everything)\b|全部|すべて|全て|ぜんぶ|一括|まとめて(?=[^\s。、.!?く]{2})|한꺼번에|일괄|批量|全員|みんな|それぞれ|所有|每(?:个|個|一|位|条|张)|(?<![首成古京])都(?=[^\s市]{1,8}(?:了|掉|上|吧|$))|सभी|सारे|सारी|सब(?=\s|$)|हर\s?एक|प्रत्येक/i
/** "전체 화면", "모두 선택", "all right", "select all": a button, a view or a word on the way, not a list to go through. */
const NOT_ALL = /모두\s*(?:선택|보기|펼치|접기)|\b(?:all right|at all|after all|above all|first of all|all set|all done|that'?s all|select all|every (?:day|week|month|year|time))\b|すべて(?:選択|表示)|全(?:选|選)/i
export const asksForAll = (said: string): boolean => ALL.test(said.replace(NOT_ALL, ' '))

/** So many pages with one step, and how much of them all together. */
export const READ_AT_ONCE = 10
const READ_CHARS = 13_000
const LEAST = 1_100
const MOST = 5_000

export interface PageRead {
  name: string
  text: string
  /** Seen in the window, not read ahead. */
  seen?: true
  /** No page of its own: what an item of the list in front shows beside it once it is pressed. */
  shown?: true
  /** Where the link to it leads, so that it can be opened from any page. */
  address?: string
  /** What can be pressed there, by name. */
  buttons?: readonly string[]
  /** How much had been done when it was read: until something else is done it says the same. */
  after?: number
}

/**
 * What of a long page is worth its room: how it begins, and further down the lines that speak of the request or hold a
 * number, with the line before each. The page's order is kept, and what is left out shows as "…".
 */
export function gist(text: string, request: string, most: number): string {
  const lines = (pageWords(text, Number.MAX_SAFE_INTEGER)?.text ?? text.trim()).split('\n').map((line) => (line.length > 600 ? `${line.slice(0, 599)}…` : line))
  if (lines.join('\n').length <= most) return lines.join('\n')
  const asked = units(request).filter((unit) => unit.means || unit.word.length > 1)
  const words = contentWords(request)
  const worth = lines.map((line) => {
    const own = contentWords(line)
    const run = own.join(' ')
    const near = words.filter((word) => accounted(word, own, run)).length + units(line).filter((unit) => asked.some((one) => sameUnit(one, unit))).length
    return near * 3 + (/\d/.test(line) ? 2 : 0) + (line.length < 4 ? -1 : 0)
  })
  const keep = new Set<number>()
  let room = most
  const take = (index: number): void => {
    const line = lines[index]
    if (line === undefined || keep.has(index) || line.length + 1 > room) return
    keep.add(index)
    room -= line.length + 1
  }
  for (let index = 0; index < lines.length && most - room < most * 0.4; index += 1) take(index)
  const start = keep.size
  for (const { index } of worth.map((score, index) => ({ score, index })).filter(({ score, index }) => index >= start && score > 0).sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (room < 40) break
    take(index)
    take(index - 1)
  }
  for (let index = start; index < lines.length && room >= 40; index += 1) take(index)
  let last = -1
  const out: string[] = []
  for (const index of [...keep].sort((a, b) => a - b)) {
    if (index !== last + 1) out.push('…')
    out.push(lines[index]!)
    last = index
  }
  if (last !== lines.length - 1) out.push('…')
  return out.join('\n')
}

/** The pages of this request as the next step is told them, the room shared among them; what was read last counts most. */
export function pagesForPrompt(pages: readonly PageRead[], request: string): PageRead[] {
  if (pages.length === 0) return []
  let room = READ_CHARS
  const out: PageRead[] = []
  const queue = [...pages].reverse()
  while (queue.length > 0 && room >= 300) {
    const page = queue.shift()!
    const share = Math.max(LEAST, Math.min(MOST, Math.floor(room / (queue.length + 1))))
    const text = gist(page.text, request, Math.min(share, room))
    room -= text.length
    out.push({ ...page, text })
  }
  return out.reverse()
}

/** Keeps a page once, by its name and what it says: the second visit takes the place of the first. */
export function withPage(pages: readonly PageRead[], page: PageRead): PageRead[] {
  // Twelve courses with a link "강의 계획서" each: by the name alone only the last was kept, and read again 18 times (step-5, 12-25).
  const same = (one: PageRead): boolean => (one.address && page.address ? one.address === page.address : one.name === page.name && (one.seen === page.seen || one.text === page.text))
  return [...pages.filter((one) => !same(one)), page].slice(-16)
}

/** Where a page that was read ahead is, called by its link's name or by what stands in that name alone. */
export function readPageCalled(pages: readonly PageRead[], name: string): string | undefined {
  const said = plain(name)
  if (said.length < 2) return undefined
  const known = pages.filter((page) => page.address !== undefined)
  const same = known.filter((page) => plain(page.name) === said)
  const found = same.length > 0 ? same : known.filter((page) => ` ${plain(page.name)} `.includes(` ${said} `) || ` ${said} `.includes(` ${plain(page.name)} `))
  return new Set(found.map((page) => page.address)).size === 1 ? found[0]!.address : undefined
}

/** A page is read with a plain visit, so a link that may do something by being opened is left to a click everybody sees. */
const DEED_ADDRESS = /(?:log|sign)[-_]?(?:out|off)|unsubscribe|opt[-_]?out|(?:^|[/?&=_-])(?:delete|remove|destroy|cancel|confirm|accept|decline|approve|verify|activate|revoke|checkout|pay|purchase|buy|order[-_]?now|add[-_]to|vote|like|follow|invite|rsvp)(?:$|[/?&=_.-])|[?&](?:token|code|otp|key|sig(?:nature)?|auth)=|\.(?:zip|dmg|exe|pkg|msi|deb|rpm|apk|iso|tar|gz|7z|rar|mp4|mov|mp3)(?:$|\?)/i
export const opensQuietly = (label: string, address: string): boolean => assessAction({ type: 'click', x: 0, y: 0, label }).risk === 'safe' && !DEED_ADDRESS.test(address)

/** Offered only when a request has to know what stands on other pages. */
export const READ_NOTE =
  `When what is asked for stands on the pages behind links here (or on pages 2, 3 … of this list), do not open them one by one. {"type":"read","links":[4,6,"<exact name of a link out of view>"]} reads up to ${READ_AT_ONCE} of them at once, with this page still in front, and gives you their text in the next step: name every one you need in that one action, and nothing after it. It reads signed out: open a page yourself only to act on it, or when its text asks to sign in. Items of a list that show their details beside it once they are pressed are read with it too: name them by their numbers, and each is opened in turn. Not needed when the answer already stands here.`

export const PAGES_NOTE =
  'Reply in this order: {"note":"…","actions":[…]}. The note first: what you compare or take from the pages that were read, one after the other, and which it is to be. Only then the actions. To open one of those pages, whatever is in front now, click it by its name: {"type":"click","label":"<the name after Behind the link>"}. What is to be pressed there goes into the same reply, by the name of its button.'

export const ALL_NOTE =
  'They ask for all of them, in view or not. Go through the text of the page row by row and begin the reply with "note": those that fit, each with the word it fits by. Then act on every one of them in this one reply: up to 40 actions are fine here. Out of view, each by its exact name, {"type":"click","label":"…"}: it is scrolled to by itself. Where every row has a button of the same name, say whose: {"type":"click","label":"Follow","row":"Kim Haneul"}. A form to fill several times goes in that one reply too, round after round, each with its Save or Add. When this one reply does all of them, close it with done as well; its "when" is what the last one then says. A row that was missed is told to you.'

/** The words of a row, as a person reads them off one line of the page. */
const cells = (line: string): string[] => line.split(/\s*\|\s*/).map((cell) => cell.trim()).filter(Boolean)
const plain = (text: string): string => cleanAxLabel(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** "목록의 날짜는 게시일이고 마감일은 본문 확인이 필요합니다", written as the answer, with the pages one `read` away (step-5, 12-25). */
export const saysBehind = (text: string): boolean =>
  /(?:본문|상세|세부|각\s*(?:공지|글|항목|페이지|상품|링크)|원문|자세한 내용)[^.?!\n]{0,40}(?:확인|열어|읽어|봐야|들어가)[^.?!\n]{0,12}(?:해야|필요|야 (?:합|해|알)|봐야)|(?:본문|상세|세부|원문|공지|글)[^.?!\n]{0,40}(?:읽|열|확인)[^.?!\n]{0,14}(?:할까요|볼까요|드릴까요|릴까요|시겠어요|시겠습니까|시겠나요)|\b(?:want me to|would you like me to|shall i|should i)\s+(?:open|check|read|look)\b|\b(?:(?:have|need|necessary|required) to|must|should|would|by|without)\s+(?:be\s+)?(?:open|check|read|visit|see|look)(?:ing)?\b[^.?!\n]{0,30}\b(?:each|every|individual|the (?:full|actual|detail\w*))\b[^.?!\n]{0,40}|(?:本文|詳細|各ページ)[^。\n]{0,30}(?:必要|確認)|(?:正文|详情|各个?(?:页面|公告))[^。\n]{0,30}(?:需要|才能|确认)/i.test(text)
export const READ_THEM_FEEDBACK =
  'You say it stands on the pages behind the links, and they can be read from here. Do it now: {"type":"read","links":[…]} with every one that may fit, and nothing else. The answer comes after that.'

/** "찾는 중…" by itself on a page: what was asked for is still on its way. */
export const saysWait = (text: string): boolean =>
  text.trim().length <= 30 && /^[\s.…]*(?:잠시만|(?:\S{1,10}\s+){0,2}(?:(?:불러오는|불러 오는|찾는|가져오는)\s*중(?=입니다|이에요|[\s.…]*$)|(?:검색|조회|처리)(?:하는)?\s*중(?=입니다|이에요|\s*[.…]))|로딩|(?:now\s+)?(?:loading|searching|fetching)\b|processing\s*[.…]|please wait|読み込み中|検索中|加载中|正在加载|搜索中|लोड हो रह)/i.test(text)

const OFF = /끄|꺼|끈|해제|비활성|\b(?:turn|switch)\b.*\boff\b|\b(?:disable|uncheck|untick)\b|オフ|無効|(?:チェック|選択|マーク|印)\s*(?:は|を)?\s*(?:全部|すべて)?\s*外|(?<![相有机无公海])[关關](?![于於注心系键鍵联聯])|取消勾选|बंद/i
const ON = /켜|켠|켤|활성화|체크|\b(?:turn|switch)\b.*\bon\b|\b(?:enable|check|tick)\b|オン|有効|チェック|打开|勾选|चालू/i
/** "광고 알림 전부 끄고": how every switch of it is to stand in the end; undefined where the request asks for both, or neither. */
export function stateAsked(request: string): boolean | undefined {
  const [off, on] = [OFF.test(request), ON.test(request.replace(/비활성화|(?:체크|선택)\s*해제|チェック\s*(?:は|を)?\s*(?:全部|すべて)?\s*外|取消勾选/g, ' '))]
  return off === on ? undefined : on
}

const LEAVES_OUT = /빼고|빼놓고|제외|말고|아닌|않은|없는|\b(?:except|excluding|but not|other than|without|not in|who (?:are|is)n.?t)\b|以外|除[くいけ外了]|不是|没有|छोड़कर|के अलावा/i
/** A button that takes back what the one in its place did: "되돌리기" where "예약 취소" was. */
export const wouldUndo = (now: string, before: string): boolean => plain(now) !== plain(before) && /되돌리|실행 ?취소|복구|\bundo\b|\brestore\b|元に戻す|取り消す|撤销|恢复|वापस/iu.test(now) || (TAKES_BACK.test(now) && !TAKES_BACK.test(before))
const TAKES_BACK = /언팔|취소|해제|풀어|\bun\p{L}+|\b(?:remove|cancel|undo)\b|解除|取消|取り消/iu

export interface Picked {
  /** What the request picks the rows by, as the page writes it: "디자인팀". */
  by: string[]
  /** The rows that have it, each by the words no other row has. */
  names: string[]
}

/** Said in full, from the start of a word on: "디자인팀" is in "디자인팀 사람들", "모임" alone does not make "데이터 모임". */
function saidOf(request: string): (cell: string) => boolean {
  const words = plain(request).split(' ')
  return (cell) => {
    const own = cell.replace(/ /g, '')
    if (!/\p{L}/u.test(own) || own.length < (/^[a-z0-9]+$/.test(own) ? 3 : 2)) return false
    return words.some((_, at) => {
      const rest = words.slice(at)
      return /^[a-z0-9 ]+$/.test(cell) ? (` ${rest.join(' ')} `).startsWith(` ${cell} `) || (` ${rest.join(' ')} `).startsWith(` ${cell}s `) : rest.join('').startsWith(own)
    })
  }
}

interface Table {
  rows: string[][]
  /** By column: the words there that the request names. */
  asked: Map<number, Set<string>>
  /** The words of a row that no other row has. */
  own: (row: number) => string[]
}

/** The rows of a page that are all alike, and what of them the request picks by. */
/** "초대" in "전부 초대해줘", "follow" in "follow everyone": the word for what is to be done. Of other languages it is not known. */
function isDone(request: string, word: string): boolean {
  if (!/[가-힣]|^[\x20-\x7e]+$/.test(word)) return true
  const said = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*')
  return new RegExp(/[가-힣]/.test(word) ? `${said}\\s*(?:을|를)?\\s*(?:좀\\s*)?(?:해|하|시켜|눌|누르)` : `(?:^|\\b(?:please|and|then|to|you|just|,)\\s*)${said}\\b`, 'i').test(request)
}

/** The names of the columns: no number in it, where a column below has one in every row ("품목 | 남은 수량 | 최소 수량"). */
function isHead(row: readonly string[], below: ReadonlyArray<readonly string[]>): boolean {
  return below.length >= 2 && !row.some((cell) => /\d/.test(cell)) && row.some((_, column) => below.every((one) => /\d/.test(one[column] ?? '')))
}

function pickTable(request: string, page: string): Table | undefined {
  if (LEAVES_OUT.test(request)) return undefined
  const all = page.split('\n').map(cells).filter((row) => row.length >= 2)
  const lengths = new Map<number, number>()
  for (const row of all) lengths.set(row.length, (lengths.get(row.length) ?? 0) + 1)
  const [width, count] = [...lengths].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  if (count < 3) return undefined
  const alike = all.filter((row) => row.length === width)
  const rows = isHead(alike[0]!, alike.slice(1)) ? alike.slice(1) : alike
  if (rows.length < 2) return undefined
  const said = saidOf(request)
  const asked = new Map<number, Set<string>>()
  for (let column = 0; column < width; column += 1) {
    // The button's own word is what is done, and once it is done the rows that still have it are those left to do.
    if (column === width - 1 && TAKES_BACK.test(request)) continue
    const values = rows.map((row) => plain(row[column]!))
    // "최소 수량보다 적은 것 전부" names a column, and that is no kind of row (step-5, 12-25).
    const named = new Set(values.filter((value) => value && said(value) && values.lastIndexOf(value) > 0))
    // What every row has picks none, and a name of one row only is no kind.
    const fits = values.filter((value) => named.has(value)).length
    if (named.size > 0 && fits < rows.length && new Set(values).size < rows.length) asked.set(column, named)
  }
  // The button's word alone ("초대" in "전부 초대해줘") says what is done, not to whom. A list with boxes to tick ends in "디자인팀".
  if (![...asked].some(([column, named]) => column < width - 1 || ![...named].some((word) => isDone(request, word)))) return undefined
  const often = new Map<string, number>()
  for (const row of rows) for (const cell of new Set(row.map(plain))) often.set(cell, (often.get(cell) ?? 0) + 1)
  return { rows, asked, own: (row) => rows[row]!.filter((cell) => /\p{L}/u.test(cell) && often.get(plain(cell)) === 1) }
}

const fitsAll = (row: readonly string[], asked: Table['asked']): boolean => [...asked].every(([column, named]) => named.has(plain(row[column]!)))

/** The rows the request is about, read off the page's own columns: the brain took two of another team along and left one out. */
export function rowsPicked(request: string, page: string): Picked | undefined {
  const table = pickTable(request, page)
  if (!table) return undefined
  const names = table.rows.flatMap((row, at) => (fitsAll(row, table.asked) && table.own(at).length > 0 ? [table.own(at)[0]!] : []))
  if (names.length === 0 || names.length > 60) return undefined
  const by = [...new Set(table.rows.flatMap((row) => [...table.asked].flatMap(([column, named]) => (named.has(plain(row[column]!)) ? [row[column]!] : []))))]
  return { by, names }
}

/** The row a button stands in says something else than the request picks by: "안슬기 | 개발팀" for "디자인팀 사람들 전부". */
export function rowAgainst(request: string, page: string, pressed: string): { name: string; has: string; wants: string } | undefined {
  const table = pickTable(request, page)
  if (!table) return undefined
  const button = ` ${plain(pressed)} `
  const at = table.rows.flatMap((_, row) => (table.own(row).some((cell) => button.includes(` ${plain(cell)} `)) ? [row] : []))
  if (at.length !== 1) return undefined
  const row = table.rows[at[0]!]!
  for (const [column, named] of table.asked) {
    const has = plain(row[column]!)
    if (named.has(has) || [...named].some((one) => has.includes(one) || (has.length > 1 && one.includes(has)))) continue
    const wants = table.rows.find((one) => named.has(plain(one[column]!)))![column]!
    return { name: table.own(at[0]!)[0]!, has: row[column]!, wants }
  }
  return undefined
}

/**
 * "今日もう送った人は外して", and the row says "本日 9:10 送信": the request leaves out what happened on that day, and the page calls the day
 * by another word (step-5, 12-25: two people reminded twice). Only when the day stands in the very clause that leaves something out.
 */
export function leftOutByDay(request: string, page: string, pressed: string): { name: string; has: string } | undefined {
  const clause = request.split(/[.!?。！？\n;；]+/).find((one) => LEAVE_THEM.test(one) && SAME_DAY.some((day) => day.test(one)))
  if (!clause) return undefined
  const days = SAME_DAY.filter((day) => day.test(clause))
  const all = page.split('\n').map(cells).filter((row) => row.length >= 2)
  const button = ` ${plain(pressed)} `
  const rows = all.filter((row) => row.some((cell) => cell.length > 1 && /\p{L}/u.test(cell) && button.includes(` ${plain(cell)} `) && all.filter((other) => other.some((one) => plain(one) === plain(cell))).length === 1))
  if (rows.length !== 1) return undefined
  const has = rows[0]!.find((cell) => days.some((day) => day.test(cell)))
  return has ? { name: rows[0]!.find((cell) => button.includes(` ${plain(cell)} `))!, has } : undefined
}
const LEAVE_THEM = /빼\s?(?:고|줘|주|놓|면)|빼고|제외|말고|外して|外し|除い|除く|除外|以外|\b(?:except|exclude|excluding|skip|leave out|leave off|without|but not|not the ones)\b|排除|除了|跳过|छोड़/i
const SAME_DAY = [/오늘|금일|今日|本日|\btoday\b|今天|आज/i, /어제|昨日|\byesterday\b|昨天/i]

/**
 * Rows of the page that share with the pressed ones what the request picks them by ("디자인팀"), and were not pressed.
 * 4 of 11 people were invited, those in view, and the end was "all of them invited" (Gemma 4 and Step 5 alike, 2026-12-25).
 */
export function rowsLeftOut(request: string, page: string, pressed: readonly string[]): string[] {
  const all = page.split('\n').map(cells).filter((row) => row.length >= 2)
  if (all.length < 3) return []
  const head = all.findIndex((row, at) => isHead(row, all.slice(at + 1).filter((one) => Math.abs(one.length - row.length) <= 1)))
  const rows = all.filter((_, at) => at !== head)
  const names = [...new Set(pressed.map(plain))].filter(Boolean)
  const table = pickTable(request, page)
  const isOf = (row: readonly string[], name: string): boolean => row.some((cell) => cell.length > 1 && !/^\d+$/.test(cell) && (` ${name} `.includes(` ${plain(cell)} `)))
  // The row whose own words, those of no other row, are in the name that was pressed.
  const often = new Map<string, number>()
  for (const row of rows) for (const cell of new Set(row.map(plain))) often.set(cell, (often.get(cell) ?? 0) + 1)
  const own = rows.map((row) => row.filter((cell) => often.get(plain(cell)) === 1))
  const done = new Set(rows.flatMap((_, index) => (names.some((name) => isOf(own[index]!, name)) ? [index] : [])))
  if (done.size < (table ? 1 : 2)) return []
  const words = contentWords(request)
  const verbs = names.flatMap(contentWords)
  const shared = [...often.keys()].filter((cell) => cell && [...done].every((index) => rows[index]!.some((one) => plain(one) === cell)))
  // "초대함" is what the press made of the button, not what the rows were picked by; a row that says so already needs none.
  const ofPress = (cell: string): boolean => { const mine = contentWords(cell); return verbs.some((word) => accounted(word, mine, mine.join(' '))) }
  const states = shared.filter((cell) => ofPress(cell) && often.get(cell)! < rows.length)
  const asked = shared.filter((cell) => {
    const mine = contentWords(cell)
    return often.get(cell)! > 1 && often.get(cell)! < rows.length && mine.length > 0 && !ofPress(cell) && words.some((word) => accounted(word, mine, mine.join(' ')))
  })
  if (asked.length === 0 && !table) return []
  const has = (row: readonly string[], cell: string): boolean => row.some((one) => plain(one) === cell)
  const fits = (row: readonly string[]): boolean => (table ? table.rows.includes(row as string[]) || table.rows.some((one) => one.join('|') === row.join('|')) ? fitsAll(row, table.asked) : false : asked.every((cell) => has(row, cell)))
  return rows.flatMap((row, index) => (!done.has(index) && fits(row) && !states.some((cell) => has(row, cell)) && own[index]!.length > 0 ? [own[index]![0]!] : []))
}

/**
 * Five of the people picked "未回答" and one "欠席", and a reminder went to that one too (step-5, 12-25: two of six). The one picked row
 * that says something else than all the others in a column whose values repeat. Asked before what is done with them all.
 */
export function oddOneOut(page: string, pressed: readonly string[], now: string): { name: string; has: string; others: string } | undefined {
  const all = page.split('\n').map(cells).filter((row) => row.length >= 2)
  const often = new Map<string, number>()
  for (const row of all) for (const cell of new Set(row.map(plain))) often.set(cell, (often.get(cell) ?? 0) + 1)
  const names = [...new Set(pressed.map(plain))].filter(Boolean)
  const own = (row: readonly string[]): string[] => row.filter((cell) => cell.length > 1 && /\p{L}/u.test(cell) && often.get(plain(cell)) === 1)
  const picked = all.filter((row) => own(row).some((cell) => names.some((name) => ` ${name} `.includes(` ${plain(cell)} `))))
  if (picked.length < 4) return undefined
  const like = all.filter((row) => own(row).length > 0 && row.length >= Math.min(...picked.map((one) => one.length)))
  const found: Array<{ name: string; has: string; others: string }> = []
  for (let column = 0; column < Math.min(...picked.map((one) => one.length)); column += 1) {
    const values = picked.map((row) => plain(row[column]!))
    const count = (value: string): number => like.filter((row) => plain(row[column] ?? '') === value).length
    // What most of the list says sets nobody apart; what all of them say is what they were picked by.
    const main = values.find((value) => values.filter((one) => one === value).length >= values.length - 1)
    if (!main || !/\p{L}/u.test(main) || count(main) > like.length * 0.6) continue
    const has = values.find((value) => value !== main)
    if (has === undefined) return undefined
    if (count(has) < 2) continue
    // One more of them is being picked: nothing is done with them yet.
    if (like.some((row) => count(plain(row[column] ?? '')) > 1 && own(row).some((cell) => ` ${plain(now)} `.includes(` ${plain(cell)} `)))) return undefined
    const odd = picked[values.indexOf(has)]!
    found.push({ name: own(odd)[0]!, has: odd[column]!, others: picked.find((row) => plain(row[column]!) === main)![column]! })
  }
  return found.length === 1 ? found[0] : undefined
}

/** Two names that differ in one part only, as the buttons of a list do: "김하늘 초대" and "한여울 초대", "Follow Kim" and "Follow Lee". */
export function sameKind(a: string, b: string): boolean {
  const [one, two] = [plain(a).split(' '), plain(b).split(' ')]
  return one.length > 1 && two.length > 1 && one.join(' ') !== two.join(' ') && (one.at(-1) === two.at(-1) || one[0] === two[0])
}

/** Controls of the same kind as two or more that were pressed, which no list has shown yet: they are further down the page. */
export function unseenOfKind(pressed: readonly string[], names: readonly PageName[], listed: ReadonlySet<string>): string[] {
  const unique = [...new Set(pressed)]
  const kinds = unique.filter((one) => unique.some((other) => other !== one && sameKind(one, other)))
  if (kinds.length < 2) return []
  return names.filter((name) => !name.several && !listed.has(name.label) && !unique.includes(name.label) && kinds.filter((one) => sameKind(one, name.label)).length >= 2).map((name) => name.label)
}

/**
 * What to call the row of each control whose name several have, from the first words of those rows: what no other row says, two
 * at most ("10:00 – 11:30 · 예산 검토"). Eight buttons "거절" were told apart by their height alone, and the wrong meeting was
 * declined (step-5, 12-25).
 */
export function rowNames(labels: readonly string[], rows: ReadonlyArray<readonly string[] | null | undefined>): Array<string | undefined> {
  const often = new Map<string, number>()
  labels.forEach((label, at) => new Set((rows[at] ?? []).map(plain)).forEach((cell) => often.set(`${label}\n${cell}`, (often.get(`${label}\n${cell}`) ?? 0) + 1)))
  return labels.map((label, at) => {
    const count = (cell: string): number => often.get(`${label}\n${plain(cell)}`) ?? 0
    const all = labels.filter((one) => one === label).length
    const words = (rows[at] ?? []).map((cell) => cell.replace(/\s+/g, ' ').trim()).filter((cell) => plain(cell).length > 0 && !plain(label).includes(plain(cell)))
    const own = words.filter((cell) => count(cell) === 1)
    const some = own.length > 0 ? own : words.filter((cell) => count(cell) < all)
    return some.length > 0 ? [...new Set(some)].slice(0, 2).map((cell) => (cell.length > 40 ? `${cell.slice(0, 39)}…` : cell)).join(' · ') : undefined
  })
}

/**
 * "무농약 콩나물" was about to be put in the basket for "콩나물", which the page has too, as sold out, and they had said not to swap
 * anything (step-5, 12-25). `told`: the request and the pages seen for it, then the notes, oldest first: the name is as the first of
 * them has it, for a later note has the swap already made up ("무농약 콩나물만 담기 가능"). What the page says of the one called just so.
 */
export function namedExactly(told: readonly string[], page: string, pressed: string): { name: string; says: string } | undefined {
  const sources = told.map((one) => ` ${plain(one)} `)
  const mine = plain(pressed)
  if (mine.length < 3) return undefined
  const firstOf = (own: string): boolean => { const first = sources.find((one) => one.includes(` ${own} `)); return first !== undefined && !first.includes(` ${mine} `) }
  const all = page.split('\n').flatMap((line) => cells(line).filter(Boolean))
  const at = all.flatMap((cell, index) => { const own = plain(cell); return own.length >= 2 && own !== mine && ` ${mine} `.includes(` ${own} `) && /\p{L}/u.test(own) && firstOf(own) ? [index] : [] })
  const names = new Set(at.map((index) => plain(all[index]!)))
  // Twice on the page, it may be the heading over all of them.
  if (names.size !== 1 || at.length !== 1) return undefined
  return { name: all[at[0]!]!, says: all[at[0]! + 1] ?? '' }
}

const SOLD_OUT = /[^\s|]{0,4}\s?품절|재고\s?(?:없음|소진)|매진|판매\s?(?:종료|중지)|\b(?:sold ?out|out of stock|unavailable)\b|売り切れ|在庫(?:切れ|なし)|品切れ|缺货|售罄|无货|(?:स्टॉक में नहीं|बिक गया)/i
/** What the page says of a row that cannot be bought: "일시 품절". The row is the one with these words as a cell of its own. */
export function soldOut(page: string, row: string): string | undefined {
  const pieces = rowPieces(row).map(plain).filter((piece) => piece.length > 1)
  const lines = page.split('\n').map(cells)
  const list = listOn(page)?.rows ?? []
  for (const rows of [list, lines]) {
    const mine = rows.filter((line) => line.some((cell) => pieces.includes(plain(cell))))
    if (mine.length === 1) {
      const says = SOLD_OUT.exec(mine[0]!.join(' | '))?.[0]
      if (says) return says.trim()
    }
  }
  // Cards of a few lines: right after its name.
  const all = lines.flat()
  const at = all.flatMap((cell, index) => (pieces.includes(plain(cell)) ? [index] : []))
  return at.length === 1 ? all.slice(at[0]! + 1, at[0]! + 3).map((cell) => (cell.length <= 30 ? SOLD_OUT.exec(cell)?.[0]?.trim() : undefined)).find(Boolean) : undefined
}

/** The same row, by any of the words it goes by: "현미 4kg" and "현미 4kg · 15,800원". */
export const sameRow = (one: string, other: string): boolean => {
  const others = rowPieces(other).map(plain)
  return rowPieces(one).map(plain).some((piece) => piece !== '' && others.includes(piece))
}

/** "부침 두부 3모" stands in what was read or asked: pressed three times, "담기" in that row is as it should be. */
export function asManyAs(texts: readonly string[], row: string, times: number): boolean {
  const names = rowPieces(row).map(plain).filter((name) => /\p{L}{2}/u.test(name))
  // "+" is pressed once less where the count begins at one.
  const count = new RegExp(`(?<![\\d.,])(?:${times}|${times + 1})(?![\\d.,]*\\d)`)
  return texts.some((text) => text.split(/[\n,;|]/).some((part) => { const own = plain(part); const name = names.find((one) => own.includes(one)); return name !== undefined && count.test(own.replace(name, ' ')) }))
}

const COUNTERS = '개|단|모|봉지?|포|판|병|팩|박스|상자|통|캔|잔|권|장|줄|세트|켤레|마리|송이|묶음|個|本|袋|枚|箱|缶|パック|盒|瓶|包|件|只|份|pcs?|pieces?|packs?|boxes|box|bottles?|cans?|bags?|units?'
/** How many of a row are wanted, as the request or a note has it: "우유 1L 2개" for the row "우유 1L" is two. */
export function howMany(texts: readonly string[], row: string): number | undefined {
  const names = rowPieces(row).map(plain).filter((name) => /\p{L}{2}/u.test(name))
  for (const text of texts) {
    for (const part of text.split(/[\n,;|·:]|(?<=\p{L})\.\s/u)) {
      const own = ` ${plain(part.replace(/[×✕]/g, ' x '))} `
      const name = names.find((one) => own.includes(` ${one} `))
      if (name === undefined) continue
      const rest = own.replace(` ${name} `, ' ').trim()
      const count = /^(\d{1,3})(?: x)?$/.exec(rest)?.[1] ?? new RegExp(`(?:^| )(\\d{1,3}) ?(?:${COUNTERS})(?= |$|를|을|만|씩|은|는)`).exec(rest)?.[1] ?? /(?:^| )x ?(\d{1,3})(?= |$)/.exec(rest)?.[1]
      if (count) return Number(count)
    }
  }
  return undefined
}

/**
 * "수량 늘리기, 담기, 수량 늘리기, 담기" was written for two cartons of milk, and four were in the basket (step-5, 12-25).
 * What was put in so far, by the presses of that row in order; the counter begins at one and goes back to it.
 */
export function putSoFar(presses: readonly string[]): { put: number; next: number } {
  let put = 0
  let next = 1
  for (const label of presses) {
    const does = countsAs(label)
    if (does === 'more') next += 1
    else if (does === 'fewer') next = Math.max(1, next - 1)
    else if (does === 'puts') {
      put += next
      next = 1
    }
  }
  return { put, next }
}

/** What the counter in a row shows, where the page writes it: "우유 1L", "2,850원", "1", "담기". */
export function counterIn(page: string, row: string): number | undefined {
  const names = rowPieces(row).map(plain).filter((name) => /\p{L}{2}/u.test(name))
  const all = page.split('\n').flatMap(cells)
  const at = all.flatMap((cell, index) => (names.includes(plain(cell)) ? [index] : []))
  if (at.length !== 1) return undefined
  const shown = all.slice(at[0]! + 1, at[0]! + 5).map((cell) => /^(?:(?:수량|qty|quantity|数量|個数)\s*:?\s*)?(\d{1,2})$/i.exec(cell)?.[1]).find(Boolean)
  return shown ? Number(shown) : undefined
}

/** The words to look a row up by: "현미 4kg · 15,800원" was put together here, and stands nowhere on the page in one piece. */
export function rowPieces(row: string): string[] {
  const pieces = row.split(' · ').map((piece) => piece.replace(/…$/, '').trim()).filter(Boolean)
  return pieces.length > 1 ? pieces : [pieces[0] ?? row]
}

/** Other names a link may go by, when it is called as its page would be ("기록과 글쓰기 강의 계획서 - 한결대학교"). */
export function linkNames(said: string, known: readonly string[]): string[] {
  const short = said.split(/\s+[-–—|·:]\s+/)[0]!.trim()
  const link = [...new Set(known)].filter((name) => name.length >= 2 && short.endsWith(name) && short.length > name.length).sort((a, b) => b.length - a.length)[0]
  return [...new Set([short, ...(link ? [short.slice(0, -link.length).trim()] : [])])].filter((name) => name.length >= 2 && name !== said)
}
