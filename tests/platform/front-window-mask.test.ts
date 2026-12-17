import { describe, expect, it } from 'vitest'
import { maskOutside, windowRectInFrame } from '../../src/main/capture/frame-pipeline'

describe('front window only', () => {
  const display = { x: 1440, y: 0, width: 1440, height: 900 }

  it('maps a window on a second display into frame pixels and clips it', () => {
    const frame = { width: 720, height: 450 }
    expect(windowRectInFrame({ x: 1540, y: 100, width: 400, height: 200 }, display, frame)).toEqual({
      x: 50,
      y: 50,
      width: 200,
      height: 100
    })
    expect(windowRectInFrame({ x: 2700, y: 800, width: 400, height: 400 }, display, frame)).toEqual({
      x: 630,
      y: 400,
      width: 90,
      height: 50
    })
    expect(windowRectInFrame({ x: 0, y: 0, width: 800, height: 600 }, display, frame)).toBeNull()
  })

  it('blacks out every pixel outside the window and keeps alpha', () => {
    const width = 3
    const bitmap = Buffer.alloc(width * 2 * 4, 200)
    maskOutside(bitmap, width, { x: 1, y: 0, width: 1, height: 1 })
    const pixel = (x: number, y: number): number[] => [...bitmap.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]
    expect(pixel(1, 0)).toEqual([200, 200, 200, 200])
    expect(pixel(0, 0)).toEqual([0, 0, 0, 200])
    expect(pixel(1, 1)).toEqual([0, 0, 0, 200])
  })

})
