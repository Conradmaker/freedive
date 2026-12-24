import type { Action } from '@shared/actions'
import { rightSums } from './typing-checks'

// "이 주문들 금액 다 더하면 얼마야?": the eight amounts were read right and added up wrong, 208,000 for 197,600 (gemma4:31b, TASK-85).
// The brain writes what is to be worked out, Freedive works it out.

const SUMS =
  /배송비.{0,4}(?:까지|포함|합)|送料(?:込|含)|含运费|\b(?:including|with|plus)\s+(?:shipping|delivery|postage)\b|합계|총합|총액|총\s*얼마|(?:다|모두|전부|싹)\s*(?:더|합)|더하면|더해\s*(?:줘|봐|서)|합치면|합해서|평균|차이(?:가|는)?\s*(?:얼마|몇)|(?:모두|전부|다)\s*(?:해서\s*)?얼마|\b(?:total|sum|add(?:ed)?\s+(?:(?:it|them|these|those|all|everything)\s+)*up|altogether|in\s+all|average|difference\s+between)\b|合計|全部で|足すと|平均|差は|总共|总计|合计|一共|加起来|कुल|जोड़|औसत/i

/** "청구서의 합계 금액을 메모에 적어 줘": a total that is written there, to be copied. Told how sums are worked out, a reply more was needed. */
const COPIED = /(?:합계|총합|총액|합계\s*금액)(?:\s*금액)?(?:을|를|만)?\s.{0,30}(?:적|써|쓰고|입력|복사|옮|붙)|\b(?:copy|enter|write|put|type)\b.{0,20}\b(?:the\s+)?total\b/i
const ADDS = /더하|더해|합치|합해|평균|차이|\badd|\bsum\b|average|altogether/i

export const asksForSums = (said: string): boolean => SUMS.test(said) && (!COPIED.test(said) || ADDS.test(said))

export const SUMS_NOTE =
  'Never work a number out yourself, not even an easy one. Write the working in double braces, with numbers, + - * / and ( ) only, and Freedive puts the result there: "합계는 {{12600+17800+32000}}원입니다.", "{{(80+95)/2}} on average". In say, in done and in what you type alike. Take every number that belongs to it, each once.'

/** Reads "12,600 + (3 × 4)" as arithmetic and nothing else. */
export function workOut(written: string): number | undefined {
  const text = written.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/원|개|명|円|元|[$€₩¥\s]/g, '').replace(/[−–]/g, '-').replace(/[×x]/g, '*').replace(/÷/g, '/')
  if (!/^[\d.+\-*/()]{1,2000}$/.test(text) || !/\d/.test(text)) return undefined
  let at = 0
  let deep = 0
  const one = (): number => {
    if (text[at] === '-') return (at += 1), -one()
    if (text[at] === '(') {
      if ((deep += 1) > 40) return NaN
      at += 1
      const inside = row()
      if (text[at] !== ')') return NaN
      at += 1
      deep -= 1
      return inside
    }
    const number = /^\d+(?:\.\d+)?|^\.\d+/.exec(text.slice(at))?.[0]
    if (!number) return NaN
    at += number.length
    return Number(number)
  }
  const product = (): number => {
    let value = one()
    while (text[at] === '*' || text[at] === '/') value = text[at++] === '*' ? value * one() : value / one()
    return value
  }
  const row = (): number => {
    let value = product()
    while (text[at] === '+' || text[at] === '-') value = text[at++] === '+' ? value + product() : value - product()
    return value
  }
  const value = row()
  return at === text.length && Number.isFinite(value) ? value : undefined
}

const WORKING = /\{\{\s*=?\s*([^{}]{1,2000}?)\s*=?\s*\}\}/g
const written = (value: number, grouped: boolean, places: number): string => value.toLocaleString('en-US', { useGrouping: grouped, maximumFractionDigits: places })

/** "a + b + c" written out beside a total that is not theirs: the total is put right. */
const ROW = /\d[\d,]*(?:\.\d+)?(?:\s?(?:원|円|元|[$€₩¥]))?(?:\s*\+\s*(?:[$€₩¥]\s?)?\d[\d,]*(?:\.\d+)?(?:\s?(?:원|円|元))?){2,}/
const NUMBER = /(?<![\d.,])\d[\d,]*(?:\.\d+)?(?!\d)/g

/** Puts results where the brain left the working. `fixed` carries a total put right in one text over to the next. */
export function sumsWorkedOut(fixed = new Map<string, string>()): { text(said: string): string; action(action: Action): Action } {
  const settle = (said: string, typed: boolean): string => {
    let text = said.replace(WORKING, (_, working: string) => {
      const value = workOut(working)
      return value === undefined ? working : written(value, !typed || /\d,\d{3}/.test(working), typed ? 6 : 2)
    })
    if (typed) return text
    text = rightSums(text).note
    const row = ROW.exec(text)
    const total = row ? workOut(row[0]) : undefined
    if (row && total !== undefined) {
      const terms = (row[0].match(NUMBER) ?? []).map((one) => Number(one.replace(/,/g, '')))
      const beside = new Set(`${text.slice(0, row.index)} ${text.slice(row.index + row[0].length)}`.match(NUMBER) ?? [])
      const values = [...beside].map((one) => ({ one, value: Number(one.replace(/,/g, '')) }))
      const off = values.filter(({ value }) => value > Math.max(...terms) && Math.abs(value - total) < total / 2)
      if (!values.some(({ value }) => Math.abs(value - total) < 0.01) && off.length === 1) fixed.set(off[0]!.one, written(total, true, 2))
    }
    return fixed.size === 0 ? text : text.replace(NUMBER, (one) => fixed.get(one) ?? one)
  }
  return {
    text: (said) => settle(said, false),
    action: (action) => {
      if (action.type === 'type') return { ...action, text: settle(action.text, true) }
      if (action.type === 'say') return { ...action, text: settle(action.text, false) }
      if (action.type === 'done' && action.summary) return { ...action, summary: settle(action.summary, false) }
      return action
    }
  }
}
