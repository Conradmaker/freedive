import { describe, expect, it } from 'vitest'
import {
  boundsOf,
  clampNormalized,
  isWithinNormalized,
  normalizedToDip,
  normalizedToPhysical,
  physicalToNormalized,
  pickDisplay
} from '../../src/main/core/coordinates'
import type { DisplaySnapshot } from '@shared/bridge'

const primary: DisplaySnapshot = {
  id: 1,
  name: 'Built-in',
  bounds: { x: 0, y: 0, width: 1440, height: 900 },
  workArea: { x: 0, y: 0, width: 1440, height: 870 },
  scaleFactor: 2,
  primary: true
}

const external: DisplaySnapshot = {
  id: 2,
  name: 'External',
  bounds: { x: 1440, y: -200, width: 2560, height: 1440 },
  workArea: { x: 1440, y: -200, width: 2560, height: 1400 },
  scaleFactor: 1,
  primary: false
}

describe('normalized coordinates', () => {
  it('clamps and validates normalized values', () => {
    expect(clampNormalized(-50)).toBe(0)
    expect(clampNormalized(1500)).toBe(1000)
    expect(clampNormalized(Number.NaN)).toBe(0)
    expect(isWithinNormalized(0, 1000)).toBe(true)
    expect(isWithinNormalized(1001, 0)).toBe(false)
  })

  it('maps normalized points to 1x display DIP', () => {
    const oneX = { bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 1 }
    expect(normalizedToDip(0, 0, oneX)).toEqual({ x: 0, y: 0 })
    expect(normalizedToDip(500, 500, oneX)).toEqual({ x: 640, y: 360 })
    expect(normalizedToDip(1000, 1000, oneX)).toEqual({ x: 1280, y: 720 })
  })

  it('maps normalized points to 2x physical pixels', () => {
    const at2x = { bounds: { x: 0, y: 0, width: 1280, height: 720 }, scaleFactor: 2 }
    expect(normalizedToPhysical(500, 500, at2x)).toEqual({ x: 1280, y: 720 })
    expect(normalizedToPhysical(1000, 1000, at2x)).toEqual({ x: 2560, y: 1440 })
  })

  it('handles multi-display offsets and negative origins', () => {
    expect(normalizedToDip(500, 500, external)).toEqual({ x: 1440 + 1280, y: -200 + 720 })
    expect(normalizedToDip(0, 0, external)).toEqual({ x: 1440, y: -200 })
    const physical = normalizedToPhysical(250, 750, external)
    expect(physical).toEqual({ x: 1440 + 640, y: -200 + 1080 })
  })

  it('maps normalized points on displays with negative x and y origins', () => {
    const left: DisplaySnapshot = {
      id: 3,
      name: 'Left monitor',
      bounds: { x: -1920, y: -1080, width: 1920, height: 1080 },
      workArea: { x: -1920, y: -1040, width: 1920, height: 1040 },
      scaleFactor: 2,
      primary: false
    }
    expect(normalizedToDip(0, 0, left)).toEqual({ x: -1920, y: -1080 })
    expect(normalizedToDip(500, 500, left)).toEqual({ x: -960, y: -540 })
    expect(normalizedToDip(1000, 1000, left)).toEqual({ x: 0, y: 0 })
    expect(normalizedToPhysical(500, 250, left)).toEqual({ x: -1920, y: -1620 })
    const physical = normalizedToPhysical(750, 750, left)
    expect(physical).toEqual({ x: -960, y: -540 })
    expect(physicalToNormalized(physical, left)).toEqual({ x: 750, y: 750 })
    expect(boundsOf(left)).toEqual(left.bounds)
  })

  it('round-trips physical pixels back to normalized coordinates', () => {
    const physical = normalizedToPhysical(250, 750, primary)
    const normalized = physicalToNormalized(physical, primary)
    expect(normalized.x).toBeCloseTo(250, 5)
    expect(normalized.y).toBeCloseTo(750, 5)
  })

  it('picks preferred display or falls back to primary', () => {
    expect(pickDisplay([primary, external], 2)?.id).toBe(2)
    expect(pickDisplay([external, primary])?.id).toBe(1)
    expect(pickDisplay([])).toBeUndefined()
  })
})
