// "같은 이름 같은 번호로 두 번 잡힌 게 있으면 더 나중에 접수된 쪽을 취소해줘": the brain found the two and then took January 4 for later than
// January 9, two times of three, and once so did the check beside it (step-5, 12-25). Which rows are the same, and which date of
// two comes later, needs no model.
import { dayIn } from './calendar'

const ASKS =
  /중복|두\s?번\s?(?:잡|들어|예약|주문|결제|등록|신청|올라|있|된)|똑같|같은\s*(?:사람|이름|번호|전화|주소|손님|고객|주문|물건|상품|메일|항목)|겹치|겹친|\bduplicat|\btwice\b|\bsame (?:person|name|number|phone|e-?mail|address|customer|guest|order|item)|重複|二重|同じ(?:人|名前|番号|電話|注文|商品)|两次|重复|同一(?:个)?(?:人|名|号)|दो बार|डुप्लिकेट/i

/** The request is about what stands on a list twice. */
export const asksForTwice = (said: string): boolean => ASKS.test(said)

const plain = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

interface Stamp { day: number; time: number; hasDay: boolean }

/** "1/9 09:15", "1월 9일 오전 9:15", "2027-01-09": as something that can be put in order. */
function stampIn(cell: string, asian: boolean): Stamp | undefined {
  const at = /(?<!\d)([01]?\d|2[0-4]):([0-5]\d)(?!\d)/.exec(cell)
  const late = /오후|午後|下午|\bp\.?m\b/i.test(cell)
  const time = at ? ((Number(at[1]) % (late ? 12 : 24)) + (late ? 12 : 0)) * 60 + Number(at[2]) : 0
  const named = dayIn(cell)
  if (named) return { day: (named.year ?? 0) * 400 + named.month * 32 + named.day, time, hasDay: true }
  const short = /(?<![\d/.-])(\d{1,2})[/.](\d{1,2})(?![\d/.-])/.exec(cell)
  if (short) {
    const [first, second] = [Number(short[1]), Number(short[2])]
    // 3/4 is April in one country and March in another.
    if (first > 12 || second > 31 || first < 1 || second < 1 || !asian) return undefined
    return { day: first * 32 + second, time, hasDay: true }
  }
  return at ? { day: 0, time, hasDay: false } : undefined
}

/** The rows that are the same in two cells or more which tell one row from another, and which of their dates comes later. */
export function twiceOn(request: string, page: string): string | undefined {
  if (!asksForTwice(request)) return undefined
  const lines = page.split('\n').map((line) => line.split(' | ').map((cell) => cell.trim())).filter((row) => row.length >= 3)
  const widths = new Map<number, number>()
  for (const row of lines) widths.set(row.length, (widths.get(row.length) ?? 0) + 1)
  const width = [...widths].sort((a, b) => b[1] - a[1])[0]?.[0]
  const rows = lines.filter((row) => row.length === width && row.some((cell) => /\d/.test(cell)))
  if (width === undefined || rows.length < 3 || rows.length > 120) return undefined
  const head = lines.find((row) => !row.some((cell) => /\d/.test(cell)) && (row.length === width || row.length === width - 1))
  const often = (column: number, cell: string): number => rows.filter((row) => plain(row[column]!) === cell).length
  const tells = (column: number, cell: string): boolean => cell.length > 1 && often(column, cell) <= Math.max(2, rows.length / 3)
  // "더 나중에 접수된 쪽" is about the column "접수", not about the hour of the booking.
  const meant = head?.findIndex((cell) => plain(cell).length > 1 && plain(request).includes(plain(cell)) && rows.some((row) => stampIn(row[head.indexOf(cell)]!, true))) ?? -1
  const asian = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}]/u.test(page)
  const name = (row: readonly string[]): string => row.slice(0, 2).join(' · ')
  const pairs = rows.flatMap((one, at) =>
    rows.slice(at + 1).flatMap((other) => {
      const same = one.flatMap((cell, column) => (plain(cell) === plain(other[column]!) && tells(column, plain(cell)) ? [column] : []))
      if (same.length < 2) return []
      const order = one.flatMap((cell, column) => {
        if (meant >= 0 && column !== meant) return []
        const [mine, theirs] = [stampIn(cell, asian), stampIn(other[column]!, asian)]
        if (!mine || !theirs || mine.hasDay !== theirs.hasDay) return []
        const more = mine.day - theirs.day || mine.time - theirs.time
        if (more === 0) return []
        const [later, earlier] = more > 0 ? [one, other] : [other, one]
        return [`${head?.[column] ? `${head[column]} ` : ''}"${later[column]}" (${name(later)}) is later than "${earlier[column]}" (${name(earlier)})`]
      })
      return [`"${name(one)}" and "${name(other)}" are the same in ${same.map((column) => `"${one[column]}"`).join(' and ')}${order.length > 0 ? `; ${order.join('; ')}` : ''}`]
    })
  )
  if (pairs.length === 0) return `no two of the ${rows.length} rows are the same in two cells`
  return `${pairs.slice(0, 8).join('. ')}${pairs.length > 8 ? `. And ${pairs.length - 8} more pairs` : '. No other two rows are'}`
}
