/**
 * A word on every item of a list. A quick brain that plans the next click looks a list over and takes what catches its eye: of a request
 * with two conditions it left items out or took one too many, and said it was done (closing set 12-25: three of ten). Asked about each
 * one by itself, with its own values written next to what is wanted, the same brain gets them right. Asked beside the plan, not
 * before it, so nothing waits for it unless the two disagree.
 */
import { SAVES_IT } from './came-up'
import { cleanAxLabel } from './element-table'
import { sanitizePromptValue } from './prompt'
import { dayIn } from './calendar'
import { plainly } from './plain-page'

export type Fits = 'yes' | 'no' | 'already'
export interface Verdict {
  /** What the item is called on the page. */
  name: string
  fits: Fits
  /** Its values against what is wanted, in a few words. */
  why: string
}

const MOST_TEXT = 9000

const SYSTEM = `You check a list for someone, one item at a time. You get their request and the text of the page in front of them: a line of the page is a line here, " | " stands between the cells of a line, [ ] is a button, and an item may take several lines. The request means some of the items: those it wants something done with.
Reply with one JSON object and nothing else: {"items":[{"name":"...","why":"...","fits":"yes"}, ...],"actions":[]}
- One entry for every item of the list, in the order of the page, none left out. Headers, menus, tabs and page numbers are no items.
- name: what tells this item from the others (its name, title or number), copied from the page. When two have the same name, add the cell that tells them apart.
- why: a few words, copied from that very item, set against what is wanted ("1,500 > 1,000", "Jan 9 after Jan 8", "ends @other.example"). Never what another item says.
- fits: "yes" only if every condition of the request holds for that item, "no" if one fails, "already" if the item says that it has been done. Something earlier that the request does not leave out is no "already".
- An exception takes out just what it names: with "not those I wrote to today", someone written to on another day still fits.
- A button says what can be done with an item, not what has been done: [Mark late] is not late yet, [Undo order] has been ordered.
- Look at each value digit by digit and letter by letter. Alike is not the same: another ending, another number, another unit.
- "Set now" says which tab or day is chosen: all items of the page belong to it. When the request is about another one, no item of this page fits.
- When the request compares items (the same twice, the cheapest two, one that overlaps another), name the other item in why.
- "actions" stays empty.`

/**
 * `buttons`: what the buttons of the page are called. `states`: what the switches and pickers of the items are set to, which the text of a
 * page does not tell. `facts`: what was worked out from the page without a model.
 */
export function rowCheckPrompt(request: string, page: string, today: Date, buttons: readonly string[] = [], states: readonly string[] = [], facts: readonly string[] = []): { system: string; user: string } {
  const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  const names = new Set(buttons.map((name) => name.trim()))
  const often = new Map<string, number>()
  for (const cell of page.split(/\n| \| /)) often.set(cell.trim(), (often.get(cell.trim()) ?? 0) + 1)
  // The box before a name is called by that name, which is no button to be told of.
  const isButton = (cell: string, first: boolean): boolean => names.has(cell) && (!first || often.get(cell)! > 1)
  const lines = page.slice(0, MOST_TEXT).split('\n').map((line) => sanitizePromptValue(line.split(' | ').map((cell, at) => (isButton(cell.trim(), at === 0) ? `[${cell.trim()}]` : cell)).join(' | '), 300)).filter(Boolean)
  const set = states.length > 0 ? `\nSet now:\n${states.slice(0, 60).map((one) => sanitizePromptValue(one, 200)).join('\n')}` : ''
  const known = facts.length > 0 ? `\nWorked out, and right: ${facts.map((one) => sanitizePromptValue(one, 1500)).join('. ')}.` : ''
  return { system: SYSTEM, user: `Request: ${sanitizePromptValue(request, 1000)}\nToday: ${day}\nPage:\n${plainly(lines.join('\n'), page)}${set}${known}` }
}

const SETTLE = `Two people disagree about one item of a list. You get the request, the text of the page, the item, and what each of them says. Decide by the values on the page alone: find the item, copy the values that count, and hold each against what is wanted, letter by letter and number by number. A name that only looks or sounds like what is wanted is not it. Reply with one JSON object and nothing else: {"values":"...","why":"...","fits":"yes" or "no","actions":[]}`

/** The brain was told that an item does not fit and wants it all the same: the one item, looked at by itself. */
export function settlePrompt(request: string, page: string, item: Verdict, wants: string): { system: string; user: string } {
  const text = page.slice(0, MOST_TEXT).split('\n').map((line) => sanitizePromptValue(line, 300)).filter(Boolean).join('\n')
  return { system: SETTLE, user: `Request: ${sanitizePromptValue(request, 1000)}\nPage:\n${plainly(text, page)}\nItem: "${sanitizePromptValue(item.name, 120)}"\nOne says: it does not fit (${sanitizePromptValue(item.why, 200)}).\nThe other wants to pick it: ${sanitizePromptValue(wants || 'it fits', 400)}` }
}

export function settledIn(reply: string): { fits: boolean; why: string } | undefined {
  const fits = /"fits"\s*:\s*"(yes|no)"/i.exec(reply)?.[1]?.toLowerCase()
  return fits === undefined ? undefined : { fits: fits === 'yes', why: /"why"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(reply)?.[1]?.replace(/\\(.)/g, '$1') ?? '' }
}

/** What was said of each item so far; the reply may still be arriving. Save is no item, though it was judged like one ("요청은 저장까지 하기"). */
export function verdictsIn(reply: string): Verdict[] {
  return [...reply.matchAll(/\{[^{}]*\}/g)].flatMap(([one]) => {
    try {
      const { name, why, fits } = JSON.parse(one) as Record<string, unknown>
      const said = String(fits).toLowerCase()
      return typeof name === 'string' && name.trim() && !SAVES_IT.test(name.trim()) && (said === 'yes' || said === 'no' || said === 'already') ? [{ name: name.trim(), fits: said, why: typeof why === 'string' ? why.trim() : '' }] : []
    } catch {
      return []
    }
  })
}

/**
 * A verdict that rests on what the item's own line does not say, while other lines have it in that column: "개발팀" of somebody in 디자인팀,
 * who was then left out (step-5, 12-25: two of five). Such a one says nothing. Words of the request are named to say what is missing.
 */
export function misread(request: string, page: string, item: Verdict): boolean {
  if (item.fits === 'already') return false
  const rows = page.split('\n').map((line) => line.split(' | ').map((cell) => cell.trim().toLowerCase())).filter((cells) => cells.length >= 2)
  const name = item.name.trim().toLowerCase()
  const own = rows.filter((cells) => cells.includes(name))
  if (own.length !== 1) return false
  const mine = own[0]!
  // The first line of a table names its columns.
  const others = rows.filter((cells) => cells.length === mine.length).slice(1).filter((cells) => cells !== mine)
  const [line, why, asked] = [mine.join(' '), item.why.toLowerCase(), request.toLowerCase()]
  return mine.some((cell, at) => others.some((cells) => {
    const value = cells[at]!
    return value !== cell && value.length >= 2 && /\p{L}/u.test(value) && why.includes(value) && !line.includes(value) && asked.includes(value) === (item.fits === 'yes')
  }))
}

export const asksToSwap = (request: string): boolean => SWAPS.test(request)
const SWAPS = /맞바꾸|맞바꿔|맞교환|서로\s*(?:바꾸|바꿔|교환)|\b(?:swap|switch|trade|exchange)\b|入れ替え|交換|交换|对调|互换|अदला[- ]बदली/i
/** "Swap 오세린's nights with 정다운": the other one is changed too, and is no wrong pick for not being who the condition is about. */
export function withoutPartner(request: string, items: readonly Verdict[]): Verdict[] {
  const named = (item: Verdict): boolean => item.name.trim().length > 1 && request.includes(item.name.trim())
  // On the page of another week neither of the two fits, and that is right.
  if (!asksToSwap(request) || !items.some((item) => item.fits === 'yes' && named(item))) return [...items]
  return items.filter((item) => item.fits !== 'no' || !named(item))
}

/** "Two of them", "한 군데만": so many are enough, however many fit. */
export const asksForSome = (request: string): boolean =>
  /(?:한|두|세|네|다섯|하나|둘|셋|\d+)\s*(?:개|명|곳|군데|권|건|자리|장|편|분)(?:만|씩)?(?![가-힣]*\s*이[상하])|\b(?:one|two|three|four|five|a couple|a few|some|any)\s+(?:of|or)\b|[一二三两]\s*(?:つ|人|件|冊|个|本|家)|どれか|任意/i.test(request)

/** The request picks some of a list by what they are, not by name: "마감 지나서 낸 애들", "anyone who can edit". */
export const picksByCondition = (request: string): boolean => PICKS.test(request)
const PICKS =
  /(?:중에|중에서|가운데|전부|모두|다 |만 |것들|것만|거만|애들|사람들|이하|이상|이후|이전|미만|초과|넘는|지난|지나|아직|안 [가-힣]|않은|없는|있는|같은|겹치|빼고|말고|제외)|\b(?:all|every|each|any(?:one|body|thing)?|everyone|everybody|those|ones|which|who|whose|that (?:are|is|have|has|were|was)|only|except|without|before|after|over|under|more than|less than|at least|older|newer|not yet)\b|(?:全部|すべて|全員|のうち|だけ|まで|以上|以下|以降|まだ|ない|もの|やつ|人[にはを]|所有|每个|超过|没有|还没|之前|之后|सभी|जो|केवल)/i

const tokens = (text: string): string[] => cleanAxLabel(text).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/**
 * What was said of the item that a row or a control belongs to; undefined when no one item can be told. `whole`: all of the items are
 * here. While they still arrive, "번호" is in one name only because the others have not come.
 */
export function verdictOf(items: readonly Verdict[], row: string, whole = true): Verdict | undefined {
  const own = tokens(row)
  if (own.length === 0) return undefined
  // The days of a calendar are called "9" and "10", and the button in one of them "3월 9일 대체식 신청".
  const day = dayIn(row)?.day
  if (day !== undefined && items.filter((item) => /^\d{1,2}(?!\d)/.test(item.name) && !dayIn(item.name)).length * 2 > items.length) {
    const that = items.filter((item) => Number(/^\d{1,2}(?!\d)/.exec(item.name)?.[0]) === day)
    return that.length === 1 ? that[0] : undefined
  }
  const scored = items.flatMap((item) => {
    const name = tokens(item.name)
    const [small, large] = name.length <= own.length ? [name, own] : [own, name]
    // A number or a letter alone names nothing: "1" is in every other row.
    return small.length > 0 && small.join('').length > 1 && small.every((one) => large.includes(one)) ? [{ item, score: small.length }] : []
  })
  const best = Math.max(0, ...scored.map((one) => one.score))
  const top = scored.filter((one) => one.score === best).map((one) => one.item)
  if (top.length > 0 || !whole) return top.length === 1 ? top[0] : undefined
  // "마루실 14시" is a cell of the line "마루실 10인": a word that only one of them has. Not "2월", which every date of the month has, nor one
  // word of many: "동네 가게 맞춤 광고에 내 정보 사용" is not "동네 이름".
  const words = own.filter((word) => word.length > 1 && !/\d/.test(word))
  const having = words.flatMap((word) => { const some = items.filter((item) => tokens(item.name).includes(word)); return some.length === 1 ? some : [] })
  return having.length * 2 >= words.length && new Set(having).size === 1 ? having[0] : undefined
}

/**
 * "전화번호랑 생일은 안 보이게 해줘", and a check that finds no item that fits: the request names what it means, and there was nothing to pick.
 * It held both settings, one after the other (step-5, 12-25).
 */
export function namedNotPicked(request: string, items: readonly Verdict[]): boolean {
  const said = tokens(request).join('')
  return items.length > 0 && items.every((item) => item.fits === 'no') && items.some((item) => { const name = tokens(item.name).filter((word) => !/\d/.test(word)); return (name[0]?.length ?? 0) > 1 && said.includes(name[0]!) })
}

/** The items that fit and were not picked, and those picked that do not fit. */
export function againstCheck(items: readonly Verdict[], picked: readonly string[]): { left: Verdict[]; wrong: Verdict[] } {
  const times = new Map<string, number>()
  for (const name of picked) times.set(name, (times.get(name) ?? 0) + 1)
  // Pressed twice, it was taken back.
  const [ever, still] = [new Set<Verdict>(), new Set<Verdict>()]
  for (const [name, count] of times) {
    const item = verdictOf(items, name)
    if (item) ever.add(item)
    if (item && count % 2 === 1) still.add(item)
  }
  return { left: items.filter((item) => item.fits === 'yes' && !ever.has(item)), wrong: items.filter((item) => item.fits === 'no' && still.has(item)) }
}

/**
 * The same list as was judged before, with nothing new but what was pressed on it. Another day of the same rooms has the same names
 * and is another list.
 */
export function sameList(before: { text: string; items: readonly Verdict[] | null }, now: string, picked: readonly string[]): boolean {
  if (before.text === now) return true
  const [old, own] = [new Set(before.text.split('\n')), now.split('\n')]
  const items = before.items ?? []
  const words = new Set(own.flatMap(tokens))
  if (!items.every((item) => tokens(item.name).every((one) => words.has(one)))) return false
  const pressed = new Set(picked.flatMap((name) => verdictOf(items, name) ?? []))
  // On a card "♥" and "찜 해제" are lines of their own, the same for every card that was pressed.
  const changed = [...new Set(own)].filter((line) => !old.has(line)).filter((line) => { const item = verdictOf(items, line); return !item || !pressed.has(item) })
  return changed.length <= 3 && changed.filter((line) => verdictOf(items, line)).length <= 1
}

export const inWords = (items: readonly Verdict[]): string => items.slice(0, 20).map((item) => `"${sanitizePromptValue(item.name, 60)}" (${sanitizePromptValue(item.why, 100)})`).join(', ')
