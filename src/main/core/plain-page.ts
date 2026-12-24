// What a page leaves to be worked out in the head, written out before a model reads it: the column over each cell of a table that repeats,
// the words behind numbers in brackets, and whether a value lies in the range beside it.
import { spelledOut } from './legend'
import { NUMBER, namedCells, valueOf } from './rows-on-page'

const N = String.raw`\d[\d,]*(?:\.\d+)?`
const UNIT = String.raw`(?:\s*[%\p{L}µ/²³]+)?`
const BELOW = new RegExp(`^(?:(?:<|under|below|less than|低于|小于)\\s*(${N})${UNIT}|(${N})${UNIT}\\s*(?:미만|未満|未满))$`, 'iu')
const MOST = new RegExp(`^(?:(?:≤|<=|up to|at most|不超过|不高于)\\s*(${N})${UNIT}|(${N})${UNIT}\\s*(?:이하|以下|or less|or lower|or below))$`, 'iu')
const LEAST = new RegExp(`^(?:(?:≥|>=|at least|不低于)\\s*(${N})${UNIT}|(${N})${UNIT}\\s*(?:이상|以上|or more|or higher|or above))$`, 'iu')
const ABOVE = new RegExp(`^(?:(?:>|over|above|more than|高于|大于)\\s*(${N})${UNIT}|(${N})${UNIT}\\s*(?:초과|超))$`, 'iu')
const BETWEEN = new RegExp(`^(${N})${UNIT}\\s*(?:[-–—~〜～]|to|에서)\\s*(${N})${UNIT}$`, 'iu')
/** A page that says its ranges are what a value should lie in: "정상 범위", "Reference range". */
const SAYS_RANGE = /범위|기준치?|정상|참고치|\b(?:range|reference|normal|limits?|target)\b|範囲|基準|正常|范围|参考/i

const VALUE = new RegExp(`^${N}${UNIT}$`, 'iu')
const number = (text: string): number => valueOf(text, undefined)

const say = (line: string, within: (value: number) => boolean, value: string): string => `${line} | ${within(number(NUMBER.exec(value)![2]!)) ? 'in range' : 'OUT OF RANGE'}`

function lies(cell: string): ((value: number) => boolean) | undefined {
  const [below, most, least, above, between] = [BELOW, MOST, LEAST, ABOVE, BETWEEN].map((one) => one.exec(cell))
  const at = (found: RegExpExecArray): number => number((found[1] ?? found[2])!)
  if (below) return (value) => value < at(below)
  if (most) return (value) => value <= at(most)
  if (least) return (value) => value >= at(least)
  if (above) return (value) => value > at(above)
  if (between) { const [from, to] = [number(between[1]!), number(between[2]!)]; return from < to ? (value) => value >= from && value <= to : undefined }
  return undefined
}

/**
 * "공복 혈당 | 104 mg/dL | 100 미만" with "out of range" behind it. Read off two years of a check-up by a model, a value that was over its
 * limit both times was named as new, and one that was new left out (step-5, 12-25).
 */
export function rangesTold(page: string): string {
  const lines = page.split('\n')
  if (!lines.some((line) => line.split(' | ').some((cell) => cell.length <= 24 && SAYS_RANGE.test(cell)))) return page
  const isValue = (cell: string): boolean => !lies(cell) && VALUE.test(cell)
  const told = lines.map((line, at) => {
    const cells = line.split(' | ').map((cell) => cell.trim())
    // A page read ahead has each cell on a line of its own.
    if (cells.length === 1 && at >= 2 && lies(line.trim()) && isValue(lines[at - 1]!.trim()) && !isValue(lines[at - 2]!.trim())) return say(line, lies(line.trim())!, lines[at - 1]!.trim())
    const ranges = cells.flatMap((cell) => lies(cell) ?? [])
    const values = cells.slice(1).filter(isValue)
    if (cells.length < 3 || ranges.length !== 1 || values.length !== 1) return undefined
    return say(line, ranges[0]!, values[0]!)
  })
  return told.filter(Boolean).length < 3 ? page : lines.map((line, at) => told[at] ?? line).join('\n')
}

/** `whole`: all of the page, where `page` is what of it is told. */
export const plainly = (page: string, whole = page): string => rangesTold(spelledOut(namedCells(page), whole))
