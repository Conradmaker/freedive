import type { Action } from '@shared/actions'
import { contentWords, plain } from './said-words'

/**
 * Two things a reply leaves out when it types (gpt-6-luna, small-app tasks 12-23): that the field already holds something
 * ("Archived" typed after "Open" made "OpenArchived"), and that Return is not the button the request names.
 */

const CHANGES =
  /\b(?:change|set|rename|update|edit|replace|correct)\b|바꿔|바꾸|변경|수정|고쳐|고치|교체|変更|変え|直して|修正|改|设为|设置|替换|बदल/i
// "add … to the end", "이어서": what is there stays.
const KEEPS =
  /\b(?:add|append|insert|prepend|after|before|end of|continue|another)\b|추가|덧붙|이어|뒤에|앞에|끝에|追加|続け|末尾|添加|加上|后面|前面|जोड़/i
const LETTER = /[\p{L}\p{N}]/u

/** The request says a field is to read exactly this ("change Status to Archived"), so what it holds now goes. */
export function setsTo(request: string, text: string): boolean {
  const value = text.normalize('NFC').trim().toLowerCase()
  if (!value) return false
  // One sentence at a time: "Change the title to X. After that, add a tag."
  return request
    .normalize('NFC')
    .toLowerCase()
    .split(/(?<=[.!?])\s+|[。！？\n;]+/)
    .some((said) => CHANGES.test(said) && !KEEPS.test(said) && becomes(said, value))
}

function becomes(said: string, value: string): boolean {
  for (let at = said.indexOf(value); at >= 0; at = said.indexOf(value, at + 1)) {
    const before = said.slice(0, at)
    const after = said.slice(at + value.length)
    // "to 3" is not in "to 39".
    if (/[a-z0-9]$/i.test(value) && /^[a-z0-9]/i.test(after)) continue
    if (/^[a-z0-9]/i.test(value) && /[a-z0-9]$/i.test(before)) continue
    if (/(?:\b(?:to|as|with)|[为為成]|=)\s*["'“‘「『]?$/i.test(before) || /^["'”’」』]?\s*(?:으로|로(?![\p{Script=Hangul}])|に|へ|में|कर)/u.test(after)) return true
  }
  return false
}

const PRESS_BEFORE = /\b(?:press|click|tap|hit|push)\s+(?:on\s+)?(?:the\s+)?["'“‘]?$/i
const PRESS_AFTER = /^["'”’」』]?\s*(?:버튼|ボタン|按钮|बटन)?\s*(?:을|를|も|を)?\s*(?:한\s?번(?:만)?\s*)?(?:눌러|누르|누른|클릭|탭|押|クリック|दबा|क्लिक)/u
const PRESS_BEFORE_ZH = /(?:点击|點擊|单击|按下?|点)\s*["“「『]?$/

/** A control the request says to press, by the name it has on screen, that nothing has pressed. */
export function notPressed(request: string, names: readonly string[], pressed: readonly string[]): string | undefined {
  const said = request.normalize('NFC').toLowerCase()
  const did = new Set(pressed.map(plain))
  for (const name of new Set(names.map((one) => one.trim()))) {
    const own = name.normalize('NFC').toLowerCase()
    if (!LETTER.test(own) || did.has(plain(name))) continue
    for (let at = said.indexOf(own); at >= 0; at = said.indexOf(own, at + 1)) {
      const before = said.slice(0, at)
      const after = said.slice(at + own.length)
      if (/^[a-z0-9]/i.test(after) && /[a-z0-9]$/i.test(own)) continue
      if (PRESS_BEFORE.test(before) || PRESS_BEFORE_ZH.test(before) || PRESS_AFTER.test(after)) return name
    }
  }
  return undefined
}

/** The last thing done was Return in a field: pressed as a key, or with the text. */
export function endedWithReturn(last: Action | undefined): boolean {
  if (last?.type === 'type') return last.submit === true || /[\r\n]$/.test(last.text)
  return last?.type === 'key' && last.keys.length === 1 && /^(?:enter|return|numpadenter)$/i.test(last.keys[0]!)
}

const EXCEPT = /\b(?:except|but|other than|apart from|besides|all|every|each|others?|rest)\b|말고|빼고|제외|나머지|모두|전부|以外|除いて|すべて|全部|除了|其他|所有|छोड़कर|बाकी|सभी/i

/**
 * A row the request does not name is about to be opened, with one it does name beside it: gpt-6-luna took "Office move"
 * for "Hiring plan" by its number, and changed the wrong note (small-app tasks, 12-23). Returns the ones it names.
 */
export function besideNamed(
  request: string,
  picked: { role: string; label: string; x: number },
  listed: ReadonlyArray<{ role: string; label: string; x: number }>,
  clicked: readonly string[]
): string[] {
  if (!/^(?:row|cell)$/i.test(picked.role) || EXCEPT.test(request.replace(/\b(?:leave|keep) (?:everything|all)[^.]*/gi, ' '))) return []
  const said = ` ${plain(request)} `
  // Korean puts its particles on the name ("예산 초안을"), so a name in another script only has to begin a word.
  const names = (label: string): boolean => {
    const own = plain(label)
    return [...own].length >= 2 && said.includes(/^[a-z0-9 ]+$/.test(own) ? ` ${own} ` : ` ${own}`)
  }
  if (names(picked.label)) return []
  const done = new Set(clicked.map(plain))
  const named = listed.filter((one) => /^(?:row|cell)$/i.test(one.role) && Math.abs(one.x - picked.x) <= 15 && names(one.label))
  // Once one of them was opened, another row may be the next thing to do.
  return named.some((one) => done.has(plain(one.label))) ? [] : [...new Set(named.map((one) => one.label.trim()))].slice(0, 3)
}

const CLOSES = /^(?:done|finish(?:ed)?|ok(?:ay)?|close|완료|확인|닫기|마침|完了|閉じる|完成|确定|確定|关闭|關閉|पूर्ण|ठीक है|बंद करें)$/i

/**
 * The only thing done for a request with more to it was to press "Done": said twice in a row, the second time was taken
 * for finished already ("Finished and kept both changes", nothing changed; gpt-6-luna, small-app tasks 12-23).
 */
export function onlyClosed(request: string, deeds: readonly Action[]): string | undefined {
  const [only, ...others] = deeds
  if (others.length > 0 || only?.type !== 'click' || !only.label || !CLOSES.test(only.label.trim())) return undefined
  const own = contentWords(only.label)
  return contentWords(request).filter((word) => !own.includes(word)).length > 3 ? only.label.trim() : undefined
}

/** The list a thing was dragged in, as it stands now, top to bottom; undefined when it is no list of three or more. */
export function orderNow(listed: ReadonlyArray<{ role: string; label: string; x: number; y: number }>, dragged: string): string[] | undefined {
  const own = listed.find((one) => plain(one.label) === plain(dragged))
  if (!own) return undefined
  const rows = listed.filter((one) => one.role === own.role && Math.abs(one.x - own.x) <= 15 && one.label.trim()).sort((a, b) => a.y - b.y)
  return rows.length >= 3 ? rows.slice(0, 12).map((one) => one.label.trim()) : undefined
}

/** Said of the order it is in, not of the one that is wanted. */
const TURNED = /거꾸로|반대로|역순|뒤집|\b(?:revers\w*|backwards|upside|opposite|instead\s+of)\b|逆|反対|倒序|颠倒|उल्टा/i
/** The request lists every row once, and the list stands in that very order: nobody has to compare the two again. */
export function standsAsListed(said: string, rows: readonly string[]): boolean {
  if (rows.length < 3 || rows.length >= 12 || TURNED.test(said)) return false
  const text = said.normalize('NFC').toLowerCase()
  const places = rows.map((row) => text.indexOf(row.normalize('NFC').toLowerCase()))
  return places.every((at, index) => at >= 0 && at > (places[index - 1] ?? -1) && text.indexOf(rows[index]!.normalize('NFC').toLowerCase(), at + 1) < 0)
}

const squeezed = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[\s\-_–—]+/g, '')

/**
 * A code about to be typed ("LI-7866") that stands neither in what was said nor in anything Freedive can read as text: it
 * was read off the small picture, or made up. "LL-7866" was read as "LI-7866" and sent off as done (small-app tasks, 12-23).
 */
export function readOffPicture(text: string, known: readonly string[]): string | undefined {
  // An address or a path is not copied letter by letter from a picture.
  if (/[@/\\]|:\/\//.test(text)) return undefined
  const from = known.map(squeezed)
  return (text.match(/[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/g) ?? []).find((token) => looksLikeCode(token) && !from.some((one) => one.includes(squeezed(token))))
}

/** A listed name longer than this is shown to the model cut, with "…" at its end; in a long request, where names are copied from app to app, later. */
export const NAME_SHOWN = 60
export const NAME_SHOWN_LONG = 140

/** Whether the request speaks of the thing with this long name, by its first two words or more ("the Maple Street agreement"). */
export function spokenOf(request: string, name: string): boolean {
  const own = plain(name).split(' ').slice(0, 2).join(' ')
  return [...own].length >= 6 && ` ${plain(request)}`.includes(` ${own}`)
}

/**
 * Text about to be typed that holds a name only as far as the list showed it: the whole name. "Maple Street Elementary
 * School — service agreement for the p" was typed and printed as done by gpt-6-luna, 2 times of 2 (longname, 2026-12-23).
 */
export function cutName(text: string, names: ReadonlyArray<{ label: string; whole?: string }>, said: readonly string[] = []): string | undefined {
  const typed = squeezed(text)
  // Words the user gave are typed as given.
  if (said.some((one) => squeezed(one).includes(typed))) return undefined
  const long = names.map(({ label, whole = label }) => whole.replace(/\s+/g, ' ').trim()).filter((name) => name.length > NAME_SHOWN)
  // Forty characters: enough that no other name is likely to begin so.
  const begun = long.filter((name) => typed.includes(squeezed(name.slice(0, 40))))
  return begun.some((name) => typed.includes(squeezed(name))) ? undefined : begun[0]
}

export interface Misnoted {
  code: string
  number: string
  /** The numbers the text has there. Only their length is told to the brain. */
  right: string[]
}

/** Whether one of these numbers stands in the text, by itself. */
export const holdsNumber = (text: string, numbers: readonly string[]): boolean => amounts(text).some((one) => numbers.includes(one))

/** What the brain is told of it. The text itself goes to no model (SECURITY.md): only that they differ, and by how many digits. */
export function misnotedNote({ code, number, right }: Misnoted): string {
  const own = number.replace(/\D/g, '').length
  const digits = right[0]!.replace(/\D/g, '').length
  const how = own === digits ? 'the digits there are others, or in another order' : `the number there has ${digits} digits, not ${own}`
  return `You wrote down ${number} for ${code}, and that is a misreading of the small picture: in the text of that window ${how}. Do not use ${number}. Go back to where it stands (open-app), then in the next reply inspect{x,y,width,height} just that line, read it digit by digit and write it down again.`
}

const CODE = /[A-Za-z0-9]+(?:[-_][A-Za-z0-9]+)*/g
const amounts = (text: string): string[] => (text.match(/(?<![\d.,:/-])\d[\d,]*(?:\.\d+)?(?![\d:/-])/g) ?? []).map((one) => one.replace(/,/g, ''))
/** "2" for "21", "42500" for "42000": a digit lost, added or taken for another. */
const nearly = (a: string, b: string): boolean =>
  a !== b && (a.length === b.length ? a.length >= 3 && [...a].filter((digit, at) => digit !== b[at]).length === 1 : Math.abs(a.length - b.length) === 1 && (a.includes(b) || b.includes(a)))

/**
 * A number the brain wrote down for something with a code ("A-1757 수량 2개"), where the window's own text has another one
 * that looks like it ("수량을 21개로"): it was read wrong off the small picture. gpt-6-luna set 2 and said that all was done,
 * twice on the same mail (two-app tasks, 2026-12-23).
 */
/** `doubted`: a code whose number was read wrong before; for it any number that is not there counts. */
export function misnoted(notes: string, read: readonly string[], doubted?: string): Misnoted | undefined {
  const lines = read.flatMap((text) => text.split(/[\r\n]+/))
  const codes = [...notes.matchAll(CODE)].filter(([token]) => looksLikeCode(token))
  for (const [at, match] of codes.entries()) {
    const code = match[0]
    // Up to the next code or the end of the clause; a comma within a number ends nothing.
    const after = notes.slice(match.index + code.length, codes[at + 1]?.index).split(/[;\n]|,(?!\d)|\.(?!\d)/)[0]!
    const about = lines.filter((line) => (line.match(CODE) ?? []).some((token) => squeezed(token) === squeezed(code)))
    const there = new Set(about.flatMap((line) => amounts(line.replace(CODE, (token) => (looksLikeCode(token) ? ' ' : token)))))
    for (const number of amounts(after)) {
      if (there.has(number) || there.size === 0) continue
      const like = [...there].filter((other) => nearly(number, other))
      if (like.length > 0 || code === doubted) return { code, number, right: like.length > 0 ? like : [...there] }
    }
  }
  return undefined
}

const MONTHS = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec'
/** The days a text names, as "month-day". "3/4" may be either way round, so it is both. */
function daysIn(text: string): Set<string> {
  const days = new Set<string>()
  const add = (month: number, day: number): void => {
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) days.add(`${month}-${day}`)
  }
  for (const [, month, day] of text.matchAll(/(?:19|20)\d\d\s?[-./年년]\s?(\d{1,2})\s?[-./月월]\s?(\d{1,2})(?!\d)/g)) add(Number(month), Number(day))
  for (const [, month, day] of text.matchAll(/(?<!\d)(\d{1,2})\s?[월月]\s?(\d{1,2})(?!\d)/g)) add(Number(month), Number(day))
  for (const [, a, b] of text.matchAll(/(?<![\d/.-])(\d{1,2})[/.-](\d{1,2})(?:[/.-](?:\d\d){1,2})?(?![\d/-])/g)) {
    add(Number(a), Number(b))
    add(Number(b), Number(a))
  }
  const month = (name: string): number => MONTHS.split('|').indexOf(name.slice(0, 3).toLowerCase()) + 1
  for (const [, name, day] of text.matchAll(new RegExp(`\\b(${MONTHS})[a-z]*\\.?\\s+(\\d{1,2})(?!\\d)`, 'gi'))) add(month(name!), Number(day))
  for (const [, day, name] of text.matchAll(new RegExp(`(?<!\\d)(\\d{1,2})(?:st|nd|rd|th)?\\.?\\s+(?:de\\s+)?(${MONTHS})`, 'gi'))) add(month(name!), Number(day))
  return days
}

/** A whole date, and nothing beside it: what goes into a date field. */
const WHOLE_DATE = /^\s*(?:(?:19|20)\d\d\s?[-./年년]\s?\d{1,2}\s?[-./月월]\s?\d{1,2}\s?[일日.]?|\d{1,2}[/.-]\d{1,2}[/.-](?:\d\d){1,2})\s*$/

/**
 * A date about to go into a field that the request does not speak of and that no screen of it showed, while other dates
 * were shown: "2026-12-31" for a letter that says 2027-01-16 and had not been read (two-app bench, 2026-12-23).
 */
export function dateFromNowhere(text: string, said: readonly string[], shown: readonly string[]): string | undefined {
  if (!WHOLE_DATE.test(text)) return undefined
  // "Next Friday", "내일": the brain works such a date out.
  if (said.some((one) => daysIn(one).size > 0 || RELATIVE_DAY.test(one))) return undefined
  const known = shown.map(daysIn).filter((days) => days.size > 0)
  if (known.length === 0) return undefined
  return [...daysIn(text)].some((day) => known.some((days) => days.has(day))) ? undefined : text.trim()
}

const RELATIVE_DAY = /\b(?:today|tonight|tomorrow|day|days|week|weeks|weekend|month|months|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|오늘|내일|모레|글피|요일|주말|(?:이번|다음|다다음|지난)\s?(?:주|달|해)|월말|연말|\d+\s?(?:일|주|달|개월|년)\s?(?:뒤|후|안|이내|전)|今日|明日|明後日|曜日|来週|来月|今週|今月|明天|后天|下周|下个月|星期|周[一二三四五六日]/i

const CLOCK = /\d{1,2}[:：]\d\d|\d{1,2}\s?[시時点點](?!간|間)|(?<![\d:])\d{1,2}\s?(?:am|pm)\b/i
const ABOUT_A_TIME = /회의|미팅|약속|일정|예약|시간|\b(?:meet(?:ing)?|appointment|call|slot|times?|schedule|calendar)\b|会議|予定|打ち合わせ|時間|会议|时间|预约|मीटिंग|बैठक|समय/i

const PUTS_AWAY = /\b(?:archive|delete|trash|remove)\b|보관|삭제|휴지통|アーカイブ|削除|ゴミ箱|归档|封存|删除|संग्रह|हटाए/i
/** A button that takes the thing in front out of sight ("Archive"). */
export const putsAway = (label: string | undefined): boolean => PUTS_AWAY.test(label ?? '')

/**
 * Text about to be typed that ends in the middle of a number of the request: "팔달로 7로 202" out of "팔달로 7로 2027년
 * 1월 17일에" went into the address and was saved as done (step-5, TASK-72). Gives the number as the request has it, and the
 * date it begins, which is then no part of this field at all: told only of the number, the brain wrote all of "2027" there.
 */
export function cutNumber(text: string, request: string): { number: string; date?: string } | undefined {
  const plainText = (one: string): string => one.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
  const end = /(?:^|.*?)((?:\S+ )?\S*?[^\d\s]\S* ?)(?<!\d)(\d+)$/.exec(plainText(text))
  if (!end) return undefined
  const [, before = '', digits = ''] = end
  const said = plainText(request)
  let cut: { number: string; date?: string } | undefined
  for (let at = said.indexOf(before + digits); at >= 0; at = said.indexOf(before + digits, at + 1)) {
    const from = said.slice(at + before.length)
    const number = /^\d+/.exec(from)![0]
    // It stands there whole as well.
    if (number === digits) return undefined
    const date = /^(?:\d{4}\s?[-./年년]\s?\d{1,2}(?:\s?[-./月월]\s?\d{1,2}\s?[일日]?)?월?|\d{1,2}\s?[月월]\s?\d{1,2}\s?[일日])/.exec(from)?.[0].trim()
    cut ??= { number, ...(date ? { date } : {}) }
  }
  return cut
}

const TERM = String.raw`\d[\d,]*(?:\.\d+)?`
const UNIT = String.raw`\s?(?:원|개|명|円|元|[$€₩¥])?\s?`
const SUM = new RegExp(String.raw`(?<![\d.,/:-])(${TERM}${UNIT}(?:[-−–+*×x/÷]\s?${TERM}${UNIT})+)=\s?([-−]?${TERM})(?![\d%])`, 'g')
const value = (one: string): number => Number(one.replace(/,/g, '').replace('−', '-'))

/**
 * The sums a note works out ("12436-7829=4707"), with those that are wrong put right. Without thinking, step-5 took 7,829 from
 * 12,436 and got 4,707, wrote it down and was done (TASK-72). The numbers are the brain's own: nothing off the screen is used.
 */
export function rightSums(note: string): { note: string; wrong: Array<{ sum: string; said: string; is: string }> } {
  const wrong: Array<{ sum: string; said: string; is: string }> = []
  for (const [, sum = '', said = ''] of note.matchAll(SUM)) {
    const numbers = [...sum.matchAll(new RegExp(TERM, 'g'))].map((one) => value(one[0]))
    const signs = [...sum.replace(new RegExp(TERM, 'g'), '#').matchAll(/[-−–+*×x/÷]/g)].map((one) => one[0])
    const times = signs.filter((sign) => /[*×x/÷]/.test(sign))
    // Only what is read one way: a row of plus and minus, or one times or division.
    if (numbers.length !== signs.length + 1 || (times.length > 0 && signs.length > 1)) continue
    const got = numbers.slice(1).reduce((all, next, at) => (/[+]/.test(signs[at]!) ? all + next : /[*×x]/.test(signs[at]!) ? all * next : /[/÷]/.test(signs[at]!) ? all / next : all - next), numbers[0]!)
    if (!Number.isFinite(got)) continue
    const places = /\.(\d+)$/.exec(said)?.[1]?.length ?? 0
    // Rounded as it was written, up or down.
    const finer = numbers.some((one) => Math.abs(one * 10 ** places - Math.round(one * 10 ** places)) > 1e-6)
    if (Math.abs(got - value(said)) <= (times.length > 0 ? 1 / 10 ** places : finer ? 0.51 / 10 ** places : 1e-6)) continue
    const is = Number(got.toFixed(Math.max(places, 2))).toLocaleString('en-US', { useGrouping: said.includes(','), maximumFractionDigits: 6 })
    wrong.push({ sum: sum.trim(), said, is })
  }
  let put = note
  for (const { said, is } of wrong) {
    const same = new RegExp(String.raw`(?<![\d.,])${TERM}(?![\d])`, 'g')
    put = put.replace(same, (one) => (value(one) === Math.abs(value(said)) ? is.replace(/^-/, '') : one))
  }
  return { note: put, wrong }
}

/** What was sent last in this request, and in which app. */
export interface SentWords {
  app: string
  text: string
}
const bare = (text: string): string => text.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()
/**
 * About to write the very words that went out a moment ago: a model that has not seen its message land writes and sends it
 * again (Freefall #95: one message sent in three turns). Nothing else was picked in between, so it is no second person's.
 */
export const sentAlready = (text: string, app: string, sent: SentWords | undefined): boolean =>
  sent !== undefined && sent.app === app && bare(text) !== '' && bare(text) === bare(sent.text)

/** The request is about finding or keeping a time: a calendar is read for it, cell by cell. */
export const aboutATime = (said: string): boolean => ABOUT_A_TIME.test(said)

/**
 * A day about to be chosen that is none of those a letter offers: "1월 12일" picked for a mail that offers the 11th, 14th and
 * 15th. gpt-6-luna misread the calendar as full on all three, took a time of its own and ended "verified" (2026-12-23).
 * Only when one text names two times or more with their days: a list of mails has a date on every row.
 */
export function notOffered(picked: string, said: readonly string[], shown: readonly string[]): string | undefined {
  const days = daysIn(picked)
  if (days.size === 0 || !said.some(aboutATime) || said.some((one) => daysIn(one).size > 0 || RELATIVE_DAY.test(one))) return undefined
  const offers = shown.map((text) => text.split(/[\n,;、，；]|\s(?:or|and|또는|혹은|아니면)\s/i).filter((part) => CLOCK.test(part) && daysIn(part).size > 0)).filter((parts) => parts.length >= 2)
  if (offers.length === 0) return undefined
  return offers.some((parts) => parts.some((part) => [...daysIn(part)].some((day) => days.has(day)))) ? undefined : picked.trim()
}

function looksLikeCode(token: string): boolean {
  const digits = token.replace(/\D/g, '').length
  const letters = token.replace(/[^A-Za-z]/g, '')
  if (!letters || digits < 3 || digits + letters.length < 5) return false
  // Capitals and digits, or letters and digits by turns: "INV-2041", "a1b2c3"; not "report2026" or "iso8601".
  return letters === letters.toUpperCase() || (token.match(/[A-Za-z](?=\d)|\d(?=[A-Za-z])/g) ?? []).length >= 3
}

/** The part of the screen to magnify round what showed up under the pointer, all in 0–1000. */
export function closeUpArea(box: { x: number; y: number; width: number; height: number }): { x: number; y: number; width: number; height: number } {
  const width = Math.min(1000, Math.max(200, box.width + 50))
  const height = Math.min(1000, Math.max(130, box.height + 50))
  const at = (middle: number, size: number): number => Math.round(Math.min(1000 - size, Math.max(0, middle - size / 2)))
  return { x: at(box.x + box.width / 2, width), y: at(box.y + box.height / 2, height), width: Math.round(width), height: Math.round(height) }
}

type Area = { x: number; y: number; width: number; height: number }

/**
 * Where what a row opened is shown: the window beside its list, all in 0–1000; the whole window when the list left no room
 * (it made way for what was opened). "21개" in a mail was read as "2개" off the picture of the whole screen, 4 times of 4
 * (gpt-6-luna, two-app tasks, 2026-12-23).
 */
export function openedArea(row: { x: number; y: number; width?: number }, window: Area): Area | undefined {
  if (window.width < 60 || window.height < 60) return undefined
  const right = window.x + window.width
  const from = Math.max(window.x, row.x - (row.width ?? 0) / 2)
  const to = Math.min(right, row.x + (row.width ?? 0) / 2)
  const [before, after] = [from - window.x, right - to]
  const beside = Math.max(before, after)
  if (!row.width || beside < window.width * 0.35) return { ...window }
  return { x: Math.round(after >= before ? to : window.x), y: window.y, width: Math.round(beside), height: window.height }
}

const numbersIn = (text: string): Array<{ value: number; places: number }> =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((one) => ({ value: Number(one.replaceAll(',', '')), places: one.split('.')[1]?.length ?? 0 }))

/**
 * The answer gives a number a calculator does not show: `1492.30.2 ÷` was in it and "1,620" was told as the result
 * (gemma4:31b, TASK-72). Numbers of the request itself are no answer, and a rounded one counts as shown.
 */
export function notWhatItShows(answer: string, request: string, shown: readonly string[]): boolean {
  const there = shown.flatMap(numbersIn)
  const given = numbersIn(request).map((one) => one.value)
  const told = numbersIn(answer).filter((one) => one.value >= 10 && !given.includes(one.value))
  return there.length > 0 && told.length > 0 && !told.some((one) => there.some((other) => Math.abs(other.value - one.value) <= 0.5 * 10 ** -one.places + 1e-9))
}

/** Works out what was typed into a calculator: + - * / and brackets, times before plus. Nothing else is guessed at. */
function workOut(sum: string): number | undefined {
  const parts = sum.replace(/[\s=]+/g, '').replace(/[×x]/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').match(/\d[\d,]*(?:\.\d+)?|\.\d+|[-+*/()]|./g) ?? []
  let at = 0
  const one = (): number => {
    const part = parts[at++]
    if (part === '-') return -one()
    if (part === '(') {
      const inside = plus()
      return parts[at++] === ')' ? inside : NaN
    }
    return part !== undefined && /^[\d.]/.test(part) ? value(part) : NaN
  }
  const times = (): number => {
    let all = one()
    while (parts[at] === '*' || parts[at] === '/') all = parts[at++] === '*' ? all * one() : all / one()
    return all
  }
  const plus = (): number => {
    let all = times()
    while (parts[at] === '+' || parts[at] === '-') all = parts[at++] === '+' ? all + times() : all - times()
    return all
  }
  const is = plus()
  return at === parts.length && Number.isFinite(is) ? is : undefined
}

/**
 * The answer a calculator shows to the sum that was typed into it, as it is written there: only when it is what the sum comes to.
 * Four of five models were asked once more to read "2,720" off the window, 1.4 to 2.3 s each (12-24).
 */
export function shownAnswer(sum: string, shown: readonly string[]): string | undefined {
  const is = /[-+*/×x÷−–]/.test(sum.trim().slice(1)) ? workOut(sum) : undefined
  if (is === undefined) return undefined
  for (const text of shown) {
    const alone = /^[\s=\u200e\u200f\u202a-\u202e]*([-−]?\d[\d,]*(?:\.\d+)?)[\s\u200e\u200f\u202a-\u202e]*$/.exec(text)?.[1]
    if (alone && Math.abs(value(alone) - is) <= 0.5 * 10 ** -(alone.split('.')[1]?.length ?? 0) + 1e-9 && (alone.includes('.') || Math.abs(value(alone) - is) < 1e-6)) return alone
  }
  return undefined
}

const PUTS_IT_SOMEWHERE = /적어|적고|적은|써\s?[줘주넣]|쓰고|입력|붙여|복사|저장|보내|기록|메모|넣어|바꿔|\b(?:write|enter|paste|copy|save|send|note|put|fill|add it|then)\b|書いて|入力|貼り付け|コピー|保存|送|写|填|粘贴|复制|发送/iu
const ONLY_THE_ANSWER = /^(?:[^.]{0,24}(?:결과|답|값|금액|result|answer|total|結果|答え|结果|答案)[^.]{0,16})?$/iu

/** Nothing is wanted of the calculator but its answer: no place to write it in, and nothing else left to do. */
export const wantsOnlyTheAnswer = (request: string, left: string | undefined): boolean =>
  !PUTS_IT_SOMEWHERE.test(request) && !PUTS_IT_SOMEWHERE.test(left ?? '') && ONLY_THE_ANSWER.test((left ?? '').trim())

export const SUM_NOT_SHOWN_FEEDBACK =
  'The number in your answer is not the one this calculator shows, so its sum may have gone in wrong. Clear it, type the whole sum in one go with submit, then answer with the number it shows.'
