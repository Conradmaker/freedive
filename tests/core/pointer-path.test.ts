import { describe, expect, it } from 'vitest'
import { glideDuration, minimumJerk, pointerPath } from '../../src/main/core/pointer-path'

describe('pointer path like a hand', () => {
  it('takes longer for a longer way, within the speed budget (Fitts)', () => {
    expect(glideDuration(0, 120)).toBe(0)
    expect(glideDuration(500, 0)).toBe(0)
    const hop = glideDuration(30, 120)
    const across = glideDuration(1400, 120)
    expect(hop).toBeGreaterThanOrEqual(40)
    expect(hop).toBeLessThan(80)
    expect(across).toBe(120)
    expect(glideDuration(300, 120)).toBeGreaterThan(hop)
    expect(glideDuration(300, 120)).toBeLessThan(across)
  })

  it('starts and ends slowly with the fastest part mid-way (minimum jerk)', () => {
    expect(minimumJerk(0)).toBe(0)
    expect(minimumJerk(1)).toBe(1)
    expect(minimumJerk(0.5)).toBeCloseTo(0.5)
    expect(minimumJerk(0.1)).toBeLessThan(0.1)
    expect(minimumJerk(0.9)).toBeGreaterThan(0.9)
  })

  it('bows a little to one side and lands exactly on the target', () => {
    const path = pointerPath({ x: 0, y: 0 }, { x: 400, y: 0 }, 96)
    expect(path).toHaveLength(12)
    expect(path.at(-1)).toMatchObject({ x: 400, y: 0 })
    const off = path.slice(0, -1).map((step) => step.y)
    expect(Math.max(...off.map(Math.abs))).toBeLessThanOrEqual(18)
    expect(off.every((y) => y >= 0)).toBe(true)
    expect(path.reduce((sum, step) => sum + step.waitMs, 0)).toBeCloseTo(96)
    // No glide asked, or already there: one jump.
    expect(pointerPath({ x: 0, y: 0 }, { x: 400, y: 0 }, 0)).toEqual([{ x: 400, y: 0, waitMs: 0 }])
    expect(pointerPath({ x: 5, y: 5 }, { x: 5, y: 6 }, 80)).toHaveLength(1)
  })
})
