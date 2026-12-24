import { describe, expect, it } from 'vitest'
import { plainly, rangesTold } from '../../src/main/core/plain-page'
import { sideBySide } from '../../src/main/core/side-by-side'
import type { ScreenElement } from '../../src/main/core/element-table'

describe('values beside the range they should lie in', () => {
  const page = ['항목 | 결과 | 정상 범위', '공복 혈당 | 104 mg/dL | 100 미만', 'ALT | 40 U/L | 40 이하', '혈색소 | 12.7 g/dL | 13.0 – 16.5', '비타민 D | 24 ng/mL | 30 이상'].join('\n')
  it('says which are outside', () => {
    expect(rangesTold(page).split('\n').map((line) => line.split(' | ').at(-1))).toEqual(['정상 범위', 'OUT OF RANGE', 'in range', 'OUT OF RANGE', 'OUT OF RANGE'])
    expect(rangesTold(['Test | Result | Reference range', 'Iron | 60 | 65 - 175', 'Zinc | 80 | 60 - 120', 'LDL | 128 mg/dL | < 130 mg/dL'].join('\n')).match(/OUT OF RANGE/g)).toHaveLength(1)
  })
  it('says it of a page that was read ahead, too', () => {
    const ahead = page.split('\n').flatMap((line) => line.split(' | ')).join('\n')
    expect(rangesTold(ahead).match(/OUT OF RANGE|in range/g)).toEqual(['OUT OF RANGE', 'in range', 'OUT OF RANGE', 'OUT OF RANGE'])
    expect(rangesTold(ahead)).toContain('100 미만 | OUT OF RANGE')
  })
  it('leaves tables alone that speak of no range, and times and ages', () => {
    const ages = ['수업 | 나이 | 정원', '도예 | 8–13세 | 12명', '수영 | 7–10세 | 20명', '미술 | 9–12세 | 8명'].join('\n')
    expect(rangesTold(ages)).toBe(ages)
    const hours = ['Normal hours', 'Mon | 9:00 – 18:00 | open', 'Tue | 9:00 – 18:00 | open', 'Wed | 9:00 – 18:00 | open'].join('\n')
    expect(rangesTold(hours)).toBe(hours)
    expect(plainly('아무 표도 없는 글')).toBe('아무 표도 없는 글')
  })
})

describe('places next to each other', () => {
  const seat = (row: string, n: number, free: boolean): ScreenElement => ({ role: 'AXButton', label: `${row}열 ${n}번${free ? '' : ' 매진'}`, x: 100 + n * 40 + (n > 4 ? 50 : 0), y: 200 + row.charCodeAt(0) * 2 * 10, width: 34, height: 40, ...(free ? {} : { disabled: true }) })
  const hall = (free: string): ScreenElement[] => [...'CDE'].flatMap((row) => [1, 2, 3, 4, 5, 6, 7, 8].map((n) => seat(row, n, free.split(' ').includes(row + n))))
  it('does not count over an aisle', () => {
    expect(sideBySide('세 자리 나란히 붙은 데로 잡아줘', hall('D4 D5 D6 E1 E2'))?.says).toBe('there are no 3 next to each other here')
    const sides = sideBySide('three seats next to each other', hall('D4 D5 D6 D7 E3 E4 E5 E6'))
    expect(sides?.says).toMatch(/^"D열 5번" "D열 6번" "D열 7번" \(3\)\. Any other 3/)
    expect([sides?.alone.has('D열 4번'), sides?.alone.has('D열 5번'), sides?.alone.has('E열 3번')]).toEqual([true, false, true])
  })
  it('says nothing when it is not asked for or there are no rows', () => {
    expect(sideBySide('D열 5번으로 잡아줘', hall('D5 D6'))).toBeUndefined()
    expect(sideBySide('나란히 두 자리', hall('D5 D6').slice(0, 8))).toBeUndefined()
  })
})
