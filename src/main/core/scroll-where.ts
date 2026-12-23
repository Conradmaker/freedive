import type { ScreenElement } from './element-table'

/** Rows in one column from this many on are a list that may scroll. */
const LIST_ROWS = 6
const SAME_COLUMN = 12

/**
 * The longest column of controls the pointer was not over: a list moves only with the pointer on it. step-5 scrolled the
 * empty half beside the contacts three times and gave up (goal bench, 2026-12-23).
 */
export function listElsewhere(
  elements: readonly ScreenElement[] | undefined,
  at: { x: number; y: number }
): { x: number; y: number; first: string } | undefined {
  let best: ScreenElement[] = []
  for (const one of elements ?? []) {
    const column = (elements ?? []).filter((other) => other.role === one.role && Math.abs(other.x - one.x) <= SAME_COLUMN && other.label !== '')
    if (column.length > best.length) best = column
  }
  if (best.length < LIST_ROWS) return undefined
  const rows = [...best].sort((a, b) => a.y - b.y)
  const half = Math.max(...rows.map((row) => (row.width ?? 0) / 2), SAME_COLUMN)
  const middle = rows[Math.floor(rows.length / 2)]!
  const within = Math.abs(at.x - middle.x) <= half && at.y >= rows[0]!.y - 20 && at.y <= rows.at(-1)!.y + 20
  return within ? undefined : { x: Math.round(middle.x), y: Math.round(middle.y), first: rows[0]!.label }
}
