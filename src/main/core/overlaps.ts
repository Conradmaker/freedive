// "1월 12일 회의 중에 겹치는 게 있으면": a meeting that ends at 10:00 and one that starts then were taken for a clash, and both were
// declined (Step 5, 2026-12-25). When things start and end stands on the page, so what overlaps is worked out here.
import { dayIn } from './calendar'

const ASKS = /겹치|겹쳐|겹침|겹친|충돌|같은\s*시간|\boverlap|\bclash|\bconflict|\bdouble[- ]?book|重な|かぶ|被っ|ダブルブッキング|重叠|冲突|撞|टकरा|ओवरलैप/i

/** The request is about things that take place at the same time. */
export const asksForOverlap = (said: string): boolean => ASKS.test(said)

export interface Slot {
  name: string
  /** The words of the page over it: the day. */
  under: string
  from: number
  to: number
}

const EARLY = /^(?:오전|午前|上午|a\.?m\.?)$/i
const HALF = '(오전|오후|午前|午後|上午|下午)?'
const RANGE = new RegExp(`${HALF}\\s*(?<!\\d)([01]?\\d|2[0-4]):([0-5]\\d)\\s*([ap]\\.?m\\.?)?\\s*(?:[-–—~〜～]|to|부터|から|到|至|से)\\s*${HALF}\\s*([01]?\\d|2[0-4]):([0-5]\\d)(?!\\d)\\s*([ap]\\.?m\\.?)?`, 'i')

const minutes = (hour: string, minute: string, half: string | undefined): number => {
  const at = Number(hour)
  return (half === undefined ? at : (at % 12) + (EARLY.test(half) ? 0 : 12)) * 60 + Number(minute)
}

function rangeIn(text: string): { from: number; to: number } | undefined {
  const found = RANGE.exec(text)
  if (!found) return undefined
  const [, before, hour, minute, after, toBefore, toHour, toMinute, toAfter] = found
  const half = before ?? after
  const toHalf = toBefore ?? toAfter
  const to = minutes(toHour!, toMinute!, toHalf ?? half)
  // "9:30 – 11:00 AM", and "11:30 – 1:00 PM", which begins in the morning.
  const same = minutes(hour!, minute!, half ?? toHalf)
  const from = half === undefined && toHalf !== undefined && same >= to ? minutes(hour!, minute!, 'am') : same
  return to > from ? { from, to } : undefined
}

const letters = (text: string): boolean => (text.match(/\p{L}/gu)?.length ?? 0) >= 2

/** What the page says takes place from when to when, by the lines of its text ("10:00 – 11:30 | 예산 검토 | 재무팀"). */
export function slotsOn(page: string): Slot[] {
  const lines = page.split('\n').map((line) => line.trim()).filter(Boolean)
  const slots: Slot[] = []
  let under = ''
  lines.forEach((line, at) => {
    const time = rangeIn(line)
    if (!time) {
      if (line.length <= 60 && dayIn(line)) under = line
      return
    }
    const own = line.split('|').map((cell) => cell.replace(RANGE, '').replace(/^[\s·,:]+|[\s·,:]+$/g, '')).filter(letters)
    const next = lines[at + 1]
    const name = own[0] ?? (next && !rangeIn(next) && !dayIn(next) ? next.split('|')[0]!.trim() : undefined)
    if (name) slots.push({ name: name.slice(0, 80), under, ...time })
  })
  return slots
}

const clock = (at: number): string => `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
const told = (one: Slot): string => `"${one.name}" ${clock(one.from)}–${clock(one.to)} (${one.to - one.from} min)`

/** What of the page overlaps, on the day the request names or on every day, in words for the next step. */
export function overlapsOn(request: string, page: string): string | undefined {
  if (!asksForOverlap(request)) return undefined
  const slots = slotsOn(page)
  const day = dayIn(request)
  const named = day ? slots.filter((one) => { const own = dayIn(one.under); return own?.month === day.month && own.day === day.day }) : slots
  if (named.length < 2 || named.length > 80) return undefined
  const pairs = named.flatMap((one, at) => named.slice(at + 1).flatMap((other) => (one.under === other.under && one.from < other.to && other.from < one.to ? [[one, other] as const] : [])))
  const where = (one: Slot): string => (one.under ? `${one.under}: ` : '')
  if (pairs.length === 0) return `none of the ${named.length} overlap${day ? ' on that day' : ''}`
  return `${pairs.slice(0, 8).map(([one, other]) => `${where(one)}${told(one)} and ${told(other)}`).join('; ')}${pairs.length > 8 ? `; and ${pairs.length - 8} more pairs` : ''}. Nothing else overlaps${day ? ' on that day' : ''}: one that starts when another ends does not`
}
