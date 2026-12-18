import { describe, expect, it } from 'vitest'
import { displayChangeMoves } from '../../src/main/platform/displays'

describe('a running task stops when the screen changes under it (Opensky ACT-7)', () => {
  it('counts a screen added or removed, or a new size, scale or rotation', () => {
    expect(displayChangeMoves(undefined)).toBe(true)
    expect(displayChangeMoves(['bounds', 'workArea'])).toBe(true)
    expect(displayChangeMoves(['scaleFactor'])).toBe(true)
    expect(displayChangeMoves(['rotation'])).toBe(true)
  })

  it('ignores the Dock or taskbar making room: nothing on the display moves', () => {
    expect(displayChangeMoves(['workArea'])).toBe(false)
  })
})
