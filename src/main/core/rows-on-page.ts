// The rows of a list as a page's own text has them: a table in one line each, or cards of a few lines that repeat
// ("누리 해치백" / "2022년식 | 하이브리드 | 52,800km" / "1,720만원"). With the numbers read, what is to be compared is arithmetic.

const LARGE: Record<string, number> = { 천: 1e3, 만: 1e4, 억: 1e8, 千: 1e3, 万: 1e4, 亿: 1e8, 億: 1e8, k: 1e3 }
/** An amount: its sign, digits, "만" and unit. */
export const NUMBER = /([₩$€£¥₹])?\s*(\d[\d,]*(?:\.\d+)?)\s*(천|만|억|千|万|亿|億|k(?![a-z]))?\s*([%\p{L}]{0,8})/iu

export const valueOf = (digits: string, large: string | undefined): number => Number(digits.replace(/,/g, '')) * (LARGE[large?.toLowerCase() ?? ''] ?? 1)

/** "2천5백만 원" as "2500만 원": digits and words mixed, as amounts are said. */
export const plainNumbers = (text: string): string =>
  text
    .replace(/(\d+)\s*천\s*(?:(\d+)\s*백)?\s*만/g, (_, thousands: string, hundreds: string | undefined) => `${Number(thousands) * 1000 + Number(hundreds ?? 0) * 100}만`)
    .replace(/(\d+)\s*백\s*만/g, (_, hundreds: string) => `${Number(hundreds) * 100}만`)
    .replace(/(\d+)\s*만\s*(\d+)\s*천(?!\s*만)/g, (_, tens: string, thousands: string) => `${Number(tens) * 10_000 + Number(thousands) * 1000}`)

export interface Amount {
  value: number
  unit: string
  /** A word before the number: "최소 6봉". */
  before: string
}

/** A cell that is one amount and nothing else: "4봉", "$12.00", "최소 6봉", "3 left". No time, date or name with a number in it. */
export function amountIn(cell: string): Amount | undefined {
  const found = /^([^\d₩$€£¥₹]{0,12}?)\s*([₩$€£¥₹]?\s*\d[\d,]*(?:\.\d+)?\s*(?:[천만억千万亿億]|k(?![a-z]))?\s*[%\p{L}]{0,8})(?:\s+[\p{L}]{1,8})?$/iu.exec(cell)
  const number = found ? NUMBER.exec(found[2]!) : null
  if (!number) return undefined
  return { value: valueOf(number[2]!, number[3]), unit: number[1] ?? number[4]!.toLowerCase(), before: found![1]!.replace(/[:：]/g, '').trim() }
}

export interface Column {
  column: number
  /** What it is called, by the row of names over it or the word before each number. */
  name: string
  own: Amount[]
  units: string[]
}

export interface List {
  rows: string[][]
  columns: Column[]
  /** What each row is called, and the words of it that no other row has. */
  names: string[]
  keys: string[][]
}

const cells = (line: string): string[] => line.split(/\s*\|\s*/).map((cell) => cell.trim()).filter(Boolean)
const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** What kind of line it is: how many cells, and what each amount is of. */
const shape = (row: readonly string[]): string => row.map((cell) => { const own = amountIn(cell); return own ? `#${own.before}${own.unit}` : '' }).join('|')

/** Cards: a line that comes again and again, always the same number of lines apart. */
function cards(lines: ReadonlyArray<readonly string[]>): string[][] | undefined {
  const at = new Map<string, number[]>()
  lines.forEach((row, index) => { const own = shape(row); if (own.includes('#')) at.set(own, [...(at.get(own) ?? []), index]) })
  const places = [...at.values()].sort((a, b) => b.length - a.length)[0]
  if (!places || places.length < 3) return undefined
  const steps = places.slice(1).map((place, index) => place - places[index]!)
  const step = steps[0]!
  if (step < 2 || step > 8 || steps.some((one) => one !== step)) return undefined
  // Where a card begins: there the first and the last one are as all the others are. What stands after the list ("더 보기") may look
  // like the first line of one more, so the earliest beginning is taken.
  for (let above = step - 1; above >= 0; above -= 1) {
    const [first, last] = [places[0]! - above, places.at(-1)! - above]
    if (first < 0 || last + step > lines.length) continue
    const alike = Array.from({ length: step }, (_, line) => new Set(places.map((place) => `${lines[place - above + line]!.length}`)).size === 1)
    if (alike.every(Boolean) && lines[first]!.some((cell) => /\p{L}{2}/u.test(cell))) return places.map((place) => lines.slice(place - above, place - above + step).flat())
  }
  return undefined
}

export function listOn(page: string): List | undefined {
  const lines = page.split('\n').map(cells).filter((row) => row.length > 0)
  const all = lines.filter((row) => row.length >= 2)
  const lengths = new Map<number, number>()
  for (const row of all) if (row.some((cell) => amountIn(cell))) lengths.set(row.length, (lengths.get(row.length) ?? 0) + 1)
  const [width, count] = [...lengths].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  const blocks = cards(lines)
  const table = count < 2 ? [] : all.filter((row) => row.length === width && row.some((cell) => amountIn(cell)))
  const rows = blocks ?? table
  if (rows.length < 2 || rows.length > 120) return undefined
  // The row of names over them: it has no number, and the last cell, of a button, may be missing.
  const over = blocks ? undefined : all.slice(0, all.indexOf(table[0]!)).reverse().find((row) => (row.length === width || row.length === width - 1) && !row.some((cell) => /\d/.test(cell)))
  const columns = rows[0]!.flatMap((_, column): Column[] => {
    const own = rows.map((row) => amountIn(row[column] ?? ''))
    const first = own[0]
    if (!first || own.some((one) => !one)) return []
    const name = over?.[column] ?? (own.every((one) => one!.before === first.before) ? first.before : '')
    return [{ column, name, own: own as Amount[], units: own.map((one) => one!.unit) }]
  })
  const often = new Map<string, number>()
  for (const row of rows) for (const cell of new Set(row.map(plain))) often.set(cell, (often.get(cell) ?? 0) + 1)
  // By its column: "쓰레기봉투 50L" is a name, though it reads like an amount.
  const said = rows[0]!.findIndex((_, column) => !columns.some((one) => one.column === column) && rows.every((row) => /\p{L}{2}/u.test(row[column] ?? '')) && new Set(rows.map((row) => plain(row[column]!))).size > rows.length / 4)
  const told = rows[0]!.findIndex((_, column) => /\p{L}/u.test(rows[0]![column]!) && rows.every((row) => often.get(plain(row[column] ?? '')) === 1))
  // Without a name of its own no row can be spoken of.
  if (said < 0 && told < 0) return undefined
  const names = rows.map((row) => (said >= 0 && often.get(plain(row[said]!)) === 1 ? row[said]! : [...new Set([said, told].filter((one) => one >= 0).map((one) => row[one]!))].join(' · ')))
  if (new Set(names).size < rows.length) return undefined
  return { rows, columns, names, keys: rows.map((row) => row.filter((cell) => plain(cell).length > 1 && /\p{L}/u.test(cell) && often.get(plain(cell)) === 1)) }
}

/** The row of the list that these words are of. */
export function rowCalled(keys: ReadonlyArray<readonly string[]>, words: string): number | undefined {
  const own = ` ${plain(words)} `
  const at = keys.flatMap((mine, index) => (mine.some((key) => own.includes(` ${plain(key)} `)) ? [index] : []))
  return at.length === 1 ? at[0] : undefined
}

/**
 * A table whose cells say the same over and over ("해솔실 | 가능 | 가능 | 사용 중 | 가능"), with the name of its column on each cell
 * ("해솔실 | 9시 가능 | 10시 가능 | 11시 사용 중"). Counted out by a model, 14:00 was read one column off, by the plan and by the check of
 * the rows alike, and a room that was taken came out as free (step-5, 12-25).
 */
export function namedCells(page: string): string {
  const lines = page.split('\n')
  const rows = lines.map(cells)
  const repeats = (row: readonly string[]): boolean => new Set(row.slice(1)).size < row.length - 1
  for (let at = 0; at < rows.length; at += 1) {
    const over = rows[at]!
    if (over.length < 4 || new Set(over).size < over.length || over.some((cell) => cell.length > 20)) continue
    let end = at + 1
    while (end < rows.length && rows[end]!.length === over.length) end += 1
    const under = rows.slice(at + 1, end)
    if (under.length < 2 || under.filter(repeats).length * 2 <= under.length) continue
    under.forEach((row, index) => { lines[at + 1 + index] = row.map((cell, column) => (column === 0 ? cell : `${over[column]} ${cell}`)).join(' | ') })
    at = end - 1
  }
  return lines.join('\n')
}
