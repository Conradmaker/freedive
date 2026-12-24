// "세 자리 나란히 붙은 데": which seats stand next to each other with no aisle between is told by where they are, not by their numbers.
// By the numbers 4, 5 and 6 are one row; the aisle runs between 4 and 5 (step-5, 12-25: wrong each time).
import type { ScreenElement } from './element-table'

const ASKS = /나란히|붙어\s*있|붙은|붙여|연석|연달아|이어진|옆자리|\b(?:side by side|next to each other|seats? together|adjacent|adjoining|in a row)\b|隣同士|並び|並んで|隣り合|连着|连在一起|相邻|挨着|连号|साथ[- ]साथ|अगल[- ]बगल/i
const TAKEN = /매진|선택\s*불가|예약\s*(?:됨|완료)|사용\s*중|\b(?:taken|sold|unavailable|occupied|reserved|booked)\b|売切|予約済|選択不可|已售|不可选|已占/i
const COUNT: Record<string, number> = { 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, two: 2, three: 3, four: 4, five: 5, six: 6, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
const MANY = /(\d{1,2}|두|세|네|다섯|여섯|two|three|four|five|six|[二两三四五六])\s*(?:자리|좌석|석|명|칸|개|seats?|places?|spots?|of us|people|adjacent|席|人|名|个|張|张|枚)/i

export const asksForSideBySide = (request: string): boolean => ASKS.test(request)

export interface Sides {
  says: string
  /** Every place of these rows that is no part of such a group. */
  alone: Set<string>
}

/** The free ones that stand next to each other, row by row; undefined where nothing stands in rows. */
export function sideBySide(request: string, elements: readonly ScreenElement[]): Sides | undefined {
  if (!asksForSideBySide(request)) return undefined
  const small = elements.filter((one) => /button|checkbox|radio|cell/i.test(one.role) && (one.width ?? 0) > 0 && one.width! <= 70 && /\d/.test(one.label))
  const rows = new Map<number, ScreenElement[]>()
  for (const one of small) {
    const at = [...rows.keys()].find((y) => Math.abs(y - one.y) <= 3)
    if (at === undefined) rows.set(one.y, [one])
    else rows.get(at)!.push(one)
  }
  const lines = [...rows.values()].filter((row) => row.length >= 4).map((row) => row.toSorted((a, b) => a.x - b.x))
  if (lines.length < 2) return undefined
  const gap = (a: ScreenElement, b: ScreenElement): number => b.x - a.x - (a.width! + b.width!) / 2
  const least = Math.min(...lines.flatMap((row) => row.slice(1).map((one, at) => gap(row[at]!, one))).filter((one) => one > -1))
  const said = MANY.exec(request)?.[1]?.toLowerCase()
  const wanted = Math.max(2, said ? (COUNT[said] ?? Number(said)) : 2)
  const runs: string[][] = []
  for (const row of lines) {
    let run: ScreenElement[] = []
    const close = (): void => { if (run.length >= wanted) runs.push(run.map((one) => one.label)); run = [] }
    for (const one of row) {
      const free = !one.disabled && !TAKEN.test(one.label)
      if (run.length > 0 && (!free || gap(run.at(-1)!, one) > least + one.width! * 0.4)) close()
      if (free) run.push(one)
    }
    close()
  }
  const alone = new Set(lines.flat().map((one) => one.label).filter((label) => !runs.some((run) => run.includes(label))))
  if (runs.length === 0) return { says: `there are no ${wanted} next to each other here`, alone }
  return { says: `${runs.slice(0, 20).map((run) => `${run.map((label) => `"${label}"`).join(' ')} (${run.length})`).join('; ')}. Any other ${wanted} have an aisle or a taken one between them`, alone }
}
