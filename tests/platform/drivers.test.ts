import { describe, expect, it } from 'vitest'
import { glideArgs, toXdotoolKeySym } from '../../src/main/platform/linux'
import { encodeWheelDelta } from '../../src/main/platform/windows'

describe('Linux pointer glide', () => {
  it('glides to a click target in one chained xdotool call, like macOS', () => {
    // 60ms → 5 even steps, 12ms apart.
    expect(glideArgs({ x: 0, y: 0 }, { x: 100, y: 50 }, 60)).toEqual([
      'mousemove', '20', '10', 'sleep', '0.012',
      'mousemove', '40', '20', 'sleep', '0.012',
      'mousemove', '60', '30', 'sleep', '0.012',
      'mousemove', '80', '40', 'sleep', '0.012',
      'mousemove', '100', '50'
    ])
    // Deliberate (320ms) caps at 24 steps; Fast (0) or no start point jumps.
    expect(glideArgs({ x: 0, y: 0 }, { x: 240, y: 0 }, 320).filter((arg) => arg === 'mousemove')).toHaveLength(24)
    expect(glideArgs({ x: 0, y: 0 }, { x: 7, y: 9 }, 0)).toEqual(['mousemove', '7', '9'])
    expect(glideArgs(null, { x: 7, y: 9 }, 280)).toEqual(['mousemove', '7', '9'])
  })
})

describe('Linux xdotool KeySym mapping', () => {
  it('maps normalized special and function keys to case-sensitive X11 KeySyms', () => {
    expect(toXdotoolKeySym('enter')).toBe('Return')
    expect(toXdotoolKeySym('return')).toBe('Return')
    expect(toXdotoolKeySym('escape')).toBe('Escape')
    expect(toXdotoolKeySym('esc')).toBe('Escape')
    expect(toXdotoolKeySym('backspace')).toBe('BackSpace')
    expect(toXdotoolKeySym('tab')).toBe('Tab')
    expect(toXdotoolKeySym('delete')).toBe('Delete')
    expect(toXdotoolKeySym('up')).toBe('Up')
    expect(toXdotoolKeySym('down')).toBe('Down')
    expect(toXdotoolKeySym('left')).toBe('Left')
    expect(toXdotoolKeySym('right')).toBe('Right')
    expect(toXdotoolKeySym('pageup')).toBe('Prior')
    expect(toXdotoolKeySym('pagedown')).toBe('Next')
    expect(toXdotoolKeySym('f1')).toBe('F1')
    expect(toXdotoolKeySym('f12')).toBe('F12')
    expect(toXdotoolKeySym('c')).toBe('c')
  })
})

describe('Windows SendInput wheel delta encoding', () => {
  it('encodes signed wheel deltas as unsigned 32-bit two-complement values for Koffi uint32', () => {
    expect(encodeWheelDelta('up', 1)).toBe(120)
    expect(encodeWheelDelta('right', 2)).toBe(240)
    expect(encodeWheelDelta('down', 1)).toBe((-120) >>> 0)
    expect(encodeWheelDelta('left', 3)).toBe((-360) >>> 0)
    expect(encodeWheelDelta('down', 1)).toBeGreaterThan(0)
  })
})
