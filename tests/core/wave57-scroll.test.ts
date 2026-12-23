import { describe, expect, it } from 'vitest'
import { MAX_SCROLL_STEPS, scrollSteps } from '@shared/actions'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { parseLocalCommand } from '../../src/main/core/local-commands'

// Measured 12-22 on GitHub, Hacker News and IKEA: models wrote 300, 500 and 1000 (pixels) where Freedive read steps, so
// every one of them became the furthest scroll there is, and one task went up and down until it gave up.
describe('how far a scroll goes', () => {
  it('reads small numbers as steps and large ones as pixels', () => {
    expect([1, 3, 8, 50].map(scrollSteps)).toEqual([1, 3, 8, 50])
    expect([100, 300, 500, 1000, 640].map(scrollSteps)).toEqual([1, 3, 5, 10, 6.4])
  })

  it('stays between one step and the furthest scroll', () => {
    expect(scrollSteps(0.2)).toBe(1)
    expect(scrollSteps(51)).toBe(1)
    expect(scrollSteps(90_000)).toBe(MAX_SCROLL_STEPS)
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, '5', undefined]) expect(scrollSteps(bad)).toBeUndefined()
  })

  it('does so for a plan and for a spoken amount alike', () => {
    const amountOf = (amount: unknown): unknown => {
      const [action] = validateActionPlan({ actions: [{ type: 'scroll', direction: 'down', amount }] }).actions
      return action?.type === 'scroll' ? action.amount : undefined
    }
    expect([300, 5, undefined].map(amountOf)).toEqual([3, 5, 3])
    expect(parseLocalCommand('scroll down 500')?.actions[0]).toMatchObject({ amount: 5 })
    expect(parseLocalCommand('scroll down 5')?.actions[0]).toMatchObject({ amount: 5 })
  })
})
