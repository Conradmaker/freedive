// "최소 수량보다 적게 남은 것들 전부", "$30 아래", "4점 이상": which rows that means is arithmetic, and a brain that had it right in
// its note still ordered four that had enough when it was asked to look again (Step 5, 2026-12-25). So it is worked out here.

import { listOn, NUMBER, plainNumbers, rowCalled, valueOf, type Column, type List } from './rows-on-page'

type Way = 'less' | 'most' | 'more' | 'least'

/** What follows the thing that is compared with ("최소 수량보다 적게", "3만 원 이하"). */
const AFTER: ReadonlyArray<readonly [Way, RegExp]> = [
  ['most', /^\s*(?:(?:을|를|이|가)?\s*안\s*넘|(?:을|를|이|가)?\s*넘지\s*않|이하|이전|까지|or (?:less|fewer|below|under|older|earlier)|and (?:below|under)|以下|以内|以前)/i],
  ['least', /^\s*(?:이상|이후|부터|or (?:more|above|over|higher|newer|later)|and (?:above|over|up|newer|later)|以上|以降|以后)/i],
  ['less', /^\s*(?:을|를|이|가|에|도|보다|より)?\s*(?:더\s*)?(?:적|낮|작은|작게|싼|싸|모자라|모자란|부족|미만|아래|밑|안\s*되는|못\s*미치|못\s*채|未満|少な|安い|を下回|に満たない)/],
  ['more', /^\s*(?:을|를|이|가|도|보다|より)?\s*(?:더\s*)?(?:많|높|큰|크게|비싼|비싸|초과|넘|웃도|超|多い|高い|を上回)/]
]
/** What stands before it ("less than the minimum", "over $30", "少于最低库存"). */
const BEFORE: ReadonlyArray<readonly [Way, RegExp]> = [
  ['most', /(?:\b(?:at most|up to|no more than|not more than)|不超过|最多)\s*(?:the|its|their|a|an)?\s*$/i],
  ['least', /(?:\b(?:at least|no less than|not less than)|不少于|至少)\s*(?:the|its|their|a|an)?\s*$/i],
  ['less', /(?:\b(?:less than|fewer than|lower than|smaller than|cheaper than|below|under|beneath)|少于|低于|小于|不到|不足)\s*(?:the|its|their|a|an)?\s*$/i],
  ['more', /(?:\b(?:more than|greater than|higher than|bigger than|over|above|beyond|exceed(?:s|ed|ing)?)|多于|高于|大于|超过)\s*(?:the|its|their|a|an)?\s*$/i]
]
const SIGN: Record<Way, string> = { less: '<', most: '≤', more: '>', least: '≥' }
const HOLDS: Record<Way, (a: number, b: number) => boolean> = { less: (a, b) => a < b, most: (a, b) => a <= b, more: (a, b) => a > b, least: (a, b) => a >= b }

const flat = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

const wayAt = (request: string, from: number, to: number): Way | undefined =>
  AFTER.find(([, says]) => says.test(request.slice(to)))?.[0] ?? BEFORE.find(([, says]) => says.test(request.slice(0, from)))?.[0]

/** What the most and the least are said of, and what amounts of that are counted in. */
const MOST: ReadonlyArray<readonly [least: boolean, says: RegExp, units: RegExp, hint?: RegExp]> = [
  [true, /짧|가까[운이]|\b(?:shortest|nearest|closest|lowest mileage)\b|短|近/i, /^(?:km|m|mi|miles?|킬로|미터|公里|米|キロ)$/i, /시간|time|時間|时间/i],
  [false, /[긴길]게?|먼|멀|\b(?:longest|farthest|furthest)\b|長|长|遠|远/i, /^(?:km|m|mi|miles?|킬로|미터|公里|米|キロ)$/i, /시간|time|時間|时间/i],
  [true, /짧|빨리|\b(?:shortest|quickest|fastest)\b|短|早/i, /^(?:분|시간|초|일|min|mins|minutes?|h|hrs?|hours?|days?|分|時間|小时|分钟)$/i, /거리|distance|距離|距离/i],
  [false, /[긴길]게?|오래|\blongest\b|長|长/i, /^(?:분|시간|초|일|min|mins|minutes?|h|hrs?|hours?|days?|分|時間|小时|分钟)$/i, /거리|distance|距離|距离/i],
  [true, /싼|싸|저렴|\bcheapest\b|安い|便宜/i, /^(?:원|円|元|[₩$€£¥₹])$/],
  [false, /비싼|비싸|\b(?:most expensive|priciest)\b|高い|贵/i, /^(?:원|円|元|[₩$€£¥₹])$/],
  [true, /가벼[운우]|\blightest\b|軽い|轻/i, /^(?:kg|g|lbs?|oz|킬로)$/i],
  [false, /무거[운우]|\bheaviest\b|重い|重/i, /^(?:kg|g|lbs?|oz|킬로)$/i]
]
const SUPER = /제일|가장|최단|최저|최고|최소|최대|최장|\b(?:most|least|fewest|lowest|highest|\w{3,}est)\b|一番|最も|最[短安高低多少小大]|最/i
/** For what is counted by its own name: "리뷰가 제일 많은", "the fewest seats". */
const MANY: ReadonlyArray<readonly [least: boolean, says: RegExp]> = [
  [true, /적|낮|작|최저|최소|\b(?:least|fewest|lowest|smallest)\b|少な|低|小/i],
  [false, /많|높|[큰크]|최고|최대|\b(?:most|highest|largest|biggest)\b|多|高|大/i]
]

/** The request asks for the most or least of something that is counted. */
export const asksForMost = (request: string): boolean => SUPER.test(request) && (MOST.some(([, says]) => says.test(request)) || MANY.some(([, says]) => says.test(request)))

/** The request picks by comparing numbers. Whether the page has them is seen later. */
export const comparesNumbers = (request: string): boolean =>
  [...AFTER, ...BEFORE].some(([, says]) => new RegExp(says.source.replace(/^\^\\s\*/, '').replace(/\\s\*\$$/, ''), 'i').test(request))

export interface Compared {
  /** What was compared: "남은 수량 < 최소 수량". */
  by: string
  /** Each row it holds for, by its name, with what its last cell says where the rows differ there ("발주 취소"). */
  rows: Array<{ name: string; keys: readonly string[]; last?: string }>
  /** The other rows of the same list. */
  others: Array<{ name: string; keys: readonly string[] }>
}

/** The rows of a page's list that the request means by comparing numbers, or undefined when that cannot be told for sure. */
export function comparedOn(said: string, page: string): Compared | undefined {
  const request = plainNumbers(said)
  const list = listOn(page)
  if (!list) return undefined
  const { rows, columns } = list
  const ends = new Set(rows.map((row) => row.at(-1)!))
  const says = columns.every((one) => one.column !== rows[0]!.length - 1) && ends.size > 1 && ends.size < rows.length
  const made = (left: Column, way: Way, right: (row: number) => number, by: string): Compared => split(list, rows.map((_, at) => HOLDS[way](left.own[at]!.value, right(at))), by, says)
  const every: Compared[] = []
  // Against another column: "최소 수량보다 적은".
  for (const right of columns) {
    const name = right.name.trim()
    if (flat(name).length < 2) continue
    const found = new RegExp(name.split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'i').exec(request)
    const way = found ? wayAt(request, found.index, found.index + found[0].length) : undefined
    if (!way) continue
    const alike = columns.filter((one) => one !== right && one.units.every((unit, at) => unit === right.units[at]))
    if (alike.length !== 1) return undefined
    every.push(made(alike[0]!, way, (at) => right.own[at]!.value, `${alike[0]!.name || 'the other number'} ${SIGN[way]} ${name}`))
  }
  // Against a number: "3만 원 이하", "under $30". "3만 원 이하에 4점 이상": each number has its own column.
  for (const found of request.matchAll(new RegExp(NUMBER.source, 'giu'))) {
    const [whole, sign, digits, large, tail] = found
    const start = found.index! + (whole.length - whole.trimStart().length)
    for (let length = tail!.length; length >= 0; length -= 1) {
      const unit = sign ?? tail!.slice(0, length).toLowerCase()
      // "2022년 이후", of cells that say "2022년식".
      const fits = columns.filter((one) => one.units.every((own) => own === unit || own === `${unit}식`) && (unit !== '' || one.name !== ''))
      if (fits.length === 0) continue
      const way = wayAt(request, start, start + whole.trimStart().length - tail!.length + (sign ? 0 : length))
      if (!way) continue
      const meant = fits.length > 1 || unit === '' ? fits.filter((one) => flat(one.name).length >= 2 && flat(request).includes(flat(one.name))) : fits
      if (meant.length !== 1) return undefined
      const value = valueOf(digits!, large)
      every.push(made(meant[0]!, way, () => value, `${meant[0]!.name || 'the number'} ${SIGN[way]} ${value}${unit}`))
      break
    }
  }
  if (every.length === 0) return undefined
  // "하이브리드 중에 2천5백만 원 이하": the kind counts as much as the number.
  for (const kind of kindsOn(request, list)) every.push(split(list, kind.holds, kind.by, says))
  return every.reduce(both)
}

/** The rows of a kind that the request names, where a column has a few values that come again: "하이브리드" of four fuels. */
function kindsOn(request: string, list: List): Array<{ by: string; holds: boolean[] }> {
  const { rows, columns } = list
  // The last cell is as a rule the button's.
  return rows[0]!.slice(0, -1).flatMap((_, column) => {
    if (columns.some((one) => one.column === column)) return []
    const own = rows.map((row) => (row[column] ?? '').trim())
    const values = [...new Set(own)]
    if (values.length < 2 || values.length > rows.length * 0.75) return []
    const hits = values.filter((value) => flat(value).length >= 2 && namesKind(request, value))
    if (hits.length === 0 || hits.length === values.length) return []
    return [{ by: hits.map((value) => `"${value}"`).join(' or '), holds: own.map((value) => hits.includes(value)) }]
  })
}

function namesKind(request: string, value: string): boolean {
  const word = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')
  const found = new RegExp(`(?<![\\p{L}\\p{N}])${word}${/^[\p{ASCII}]+$/u.test(value) ? '(?![\\p{L}\\p{N}])' : ''}`, 'iu').exec(request)
  if (!found) return false
  // "휘발유 말고", "not petrol": which ones that leaves is the brain's to say.
  const [before, after] = [request.slice(0, found.index), request.slice(found.index + found[0].length)]
  return !/^\S{0,3}\s*(?:말고|빼고|제외|아닌|없는|以外|除)/.test(after) && !/(?:\b(?:not|no|except|without|but)|除了|非)\s*$/i.test(before)
}

function split(list: List, holds: readonly boolean[], by: string, says: boolean): Compared {
  const own = (at: number): { name: string; keys: readonly string[] } => ({ name: list.names[at]!, keys: list.keys[at]! })
  return {
    by,
    rows: list.rows.flatMap((row, at) => (holds[at] ? [{ ...own(at), ...(says ? { last: row.at(-1)! } : {}) }] : [])),
    others: list.rows.flatMap((_, at) => (holds[at] ? [] : [own(at)]))
  }
}

/** Rows for which the one and the other holds. */
function both(a: Compared, b: Compared): Compared {
  const names = new Set(b.rows.map((one) => one.name))
  const rows = a.rows.filter((one) => names.has(one.name))
  const others = [...a.rows, ...b.rows].map(({ name, keys }) => ({ name, keys })).concat(a.others)
  return { by: `${a.by} and ${b.by}`, rows, others: others.filter((one, at) => others.findIndex((other) => other.name === one.name) === at && !rows.some((row) => row.name === one.name)) }
}

const listed = (names: readonly string[], most: number): string => `${names.slice(0, most).join(', ')}${names.length > most ? ` and ${names.length - most} more` : ''}`

/** The same in words for the next step. */
export function comparedInWords(found: Compared): string {
  const rows = found.rows.map(({ name, last }) => `"${name}"${last ? ` (its last cell: "${last}")` : ''}`)
  return rows.length === 0 ? `${found.by} holds for none of the ${found.others.length} rows` : `${found.by} holds for ${rows.length} of ${rows.length + found.others.length} rows: ${listed(rows, 40)}. Not for the others`
}

/** Rows it holds for that were not pressed, those left out whose button says something else already ("발주 취소"). */
export function comparedLeft(found: Compared, pressed: ReadonlyArray<{ row: string; label: string }>): string[] {
  const labels = new Set(pressed.map((one) => one.label))
  return found.rows.filter(({ keys, last }) => !pressed.some((one) => rowCalled([keys], one.row) === 0) && (last === undefined || labels.has(last))).map(({ name }) => name)
}

/** One of the rows it holds for was pressed. */
export const comparedPressed = (found: Compared, pressed: ReadonlyArray<{ row: string }>): boolean => found.rows.some(({ keys }) => pressed.some((one) => rowCalled([keys], one.row) === 0))

/** The row that is about to be pressed is one it does not hold for. */
export function comparedAgainst(found: Compared, pressed: string): string | undefined {
  const all = [...found.rows, ...found.others]
  const at = rowCalled(all.map((one) => one.keys), pressed)
  return at !== undefined && at >= found.rows.length ? all[at]!.name : undefined
}

/** The amounts a request for the most or least goes by. */
function measured(request: string, list: List): { column: Column; least: boolean } | undefined {
  if (!SUPER.test(request)) return undefined
  for (const [least, says, units, hint] of MOST) {
    if (!says.test(request) || hint?.test(request)) continue
    const own = list.columns.filter((one) => one.units.every((unit) => units.test(unit)))
    if (own.length === 1) return { column: own[0]!, least }
  }
  const named = list.columns.filter((one) => flat(one.name).length >= 2 && flat(request).includes(flat(one.name)))
  const way = named.length === 1 ? MANY.find(([, says]) => says.test(request.slice(request.search(SUPER)))) : undefined
  return way ? { column: named[0]!, least: way[0] } : undefined
}

const TOLD = 12

/** The rows that fit, as places in the list, in the order the request asks by. */
function inOrder(request: string, page: string): { list: List; column: Column; least: boolean; which: string; order: number[] } | undefined {
  const list = listOn(page)
  const by = list ? measured(request, list) : undefined
  if (!list || !by) return undefined
  const { column, least } = by
  const numbers = comparedOn(request, page)
  const kinds = numbers ? [] : kindsOn(request, list)
  const fits = numbers ? new Set(numbers.rows.map((one) => one.name)) : undefined
  const left = list.rows.map((_, at) => at).filter((at) => (fits ? fits.has(list.names[at]!) : kinds.every((kind) => kind.holds[at])))
  const which = numbers?.by ?? kinds.map((kind) => kind.by).join(' and ')
  return { list, column, least, which, order: left.sort((a, b) => (column.own[a]!.value - column.own[b]!.value) * (least ? 1 : -1)) }
}

const SMALL: Record<string, number> = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, one: 1, two: 2, three: 3, four: 4, five: 5, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, एक: 1, दो: 2, तीन: 3 }
/** "주행거리 제일 짧은 두 대", "the two cheapest": so many of the first. */
export function firstOf(request: string): number | undefined {
  const at = request.search(SUPER)
  if (at < 0) return undefined
  const said = request.slice(Math.max(0, at - 16), at + 40)
  const found = /(?<![\d.,])(\d{1,2}|다섯|한|두|세|네)\s?(?:개|대|곳|권|명|건|편|장|가지|군데)(?!월)/.exec(said)?.[1] ?? /\b(one|two|three|four|five|[1-9])\b(?!\s*(?:km|kg|cm|won|dollars|years?|days?|hours?|minutes?))/i.exec(said)?.[1] ?? /(\d{1,2}|[一二两三四五])\s?(?:つ|台|件|本|冊|個|个|辆|家|款)/.exec(said)?.[1]
  return found ? (SMALL[found.toLowerCase()] ?? Number(found)) : undefined
}

/**
 * The row that is about to be pressed is not among the first ones they asked for: of five cars that fitted, the fifth was put to be
 * compared, and the one with the second fewest kilometres was named in the end (step-5, 12-25).
 */
export function beyondOrder(request: string, page: string, pressed: string): { name: string; first: string[] } | undefined {
  const many = firstOf(request)
  const found = many !== undefined ? inOrder(request, page) : undefined
  if (!found || many === undefined || found.order.length <= many) return undefined
  const { list, column, order } = found
  const at = rowCalled(list.keys, pressed)
  if (at === undefined) return undefined
  // As good as the last of them, it may be taken for it.
  const last = column.own[order[many - 1]!]!.value
  if (order.slice(0, many).includes(at) || (order.includes(at) && column.own[at]!.value === last)) return undefined
  const called = (row: number): string => `${list.rows[row]!.filter((_, index) => index !== column.column).slice(0, 4).join(', ').slice(0, 60)} (${list.rows[row]![column.column]})`
  return { name: called(at), first: order.slice(0, many).map(called) }
}

/**
 * The rows of the page in the order the request asks by, with all they say: of five cars that fitted, the third was taken for one
 * of "the two with the fewest kilometres" (step-5, 12-25).
 */
export function orderedOn(request: string, page: string): string | undefined {
  const found = inOrder(request, page)
  if (!found) return undefined
  const { list, column, least, which, order } = found
  if (order.length === 0) return `none of the ${list.rows.length} rows shown fits ${which}`
  const row = (at: number): string => `${list.rows[at]![column.column]}: ${list.rows[at]!.filter((_, index) => index !== column.column).join(', ').slice(0, 110)}`
  return `${which ? `${order.length} of the ${list.rows.length} rows shown fit ${which}; those` : `the ${order.length} rows shown`}, ${least ? 'least' : 'most'} ${column.name || column.units[0]} first: ${order.slice(0, TOLD).map((at, index) => `${index + 1}) ${row(at)}`).join('; ')}${order.length > TOLD ? '; …' : ''}`
}
