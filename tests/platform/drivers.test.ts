import { describe, expect, it } from 'vitest'
import { glideArgs, toXdotoolKeySym } from '../../src/main/platform/linux'
import { encodeWheelDelta } from '../../src/main/platform/windows'

describe('Linux pointer glide', () => {
  it('glides to a click target in one chained xdotool call, like macOS', () => {
    // 64 ms → 8 samples 8 ms apart, slow-fast-slow, ending exactly on the target.
    const args = glideArgs({ x: 0, y: 0 }, { x: 240, y: 0 }, 64)
    const xs = args.flatMap((arg, i) => (arg === 'mousemove' ? [Number(args[i + 1])] : []))
    expect(xs).toHaveLength(8)
    expect(xs.at(-1)).toBe(240)
    expect(args.filter((arg) => arg === 'sleep')).toHaveLength(7)
    expect(args[args.indexOf('sleep') + 1]).toBe('0.008')
    const strides = xs.map((x, i) => x - (xs[i - 1] ?? 0))
    expect(Math.max(...strides)).toBe(strides[3]) // fastest in the middle
    expect(strides[0]).toBeLessThan(strides[3]!)
    expect(strides.at(-1)!).toBeLessThan(strides[3]!)
    // Fast (0) or no start point jumps.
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
