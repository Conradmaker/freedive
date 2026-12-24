import { describe, expect, it } from 'vitest'
import { legendOn, spelledOut } from '../../src/main/core/legend'

const FOOT = '1.난류 2.우유 3.메밀 4.땅콩 5.대두 6.밀 7.고등어 8.게'

describe('numbers that stand for words', () => {
  it('reads what each number stands for', () => {
    expect(legendOn(`급식\n${FOOT}`)?.get(2)).toBe('우유')
    expect(legendOn('1 = Milk, 2 = Eggs, 3 = Tree nuts, 4 = Soy, 5 = Wheat')?.get(3)).toBe('Tree nuts')
  })
  it('writes the words behind the numbers', () => {
    expect(spelledOut(`두유 (5)\n요구르트 (2.5.)\n${FOOT}`)).toBe(`두유 (5 대두)\n요구르트 (2 우유, 5 대두)\n${FOOT}`)
    expect(spelledOut('Bread [5]', '1. Milk 2. Eggs 3. Nuts 4. Soy 5. Wheat')).toBe('Bread [5 Wheat]')
  })
  it('leaves other numbers alone', () => {
    expect(spelledOut(`우리 반 (24)\n${FOOT}`)).toContain('(24)')
    expect(spelledOut('회의 (3)\n1. 준비 2. 발표')).toBe('회의 (3)\n1. 준비 2. 발표')
    expect(legendOn('10:30 회의 11:30 점심 12:30 산책 13:30 정리 14:30 퇴근')).toBeUndefined()
  })
})
