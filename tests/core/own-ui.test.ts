import { describe, expect, it } from 'vitest'
import {
  hitsOwnUi,
  hudDomRectToBounds,
  OWN_UI_GUARD_MARGIN_PX
} from '../../src/main/core/own-ui'

describe('own-UI guard geometry', () => {
  it('converts overlay-relative CSS rects to screen DIP bounds', () => {
    const overlay = { x: 0, y: 39, width: 1440, height: 900 }
    expect(hudDomRectToBounds(overlay, { left: 440, top: 800, right: 1000, bottom: 860 })).toEqual({
      x: 440,
      y: 839,
      width: 560,
      height: 60
    })
    expect(hudDomRectToBounds(overlay, { left: 0, top: 0, right: 0, bottom: 10 })).toBeNull()
    expect(
      hudDomRectToBounds(overlay, { left: Number.NaN, top: 0, right: 10, bottom: 10 })
    ).toBeNull()
  })

  it('treats points within the 8px margin as hits', () => {
    const rects = [{ x: 100, y: 200, width: 80, height: 40 }]
    expect(OWN_UI_GUARD_MARGIN_PX).toBe(8)
    expect(hitsOwnUi({ x: 100, y: 200 }, rects)).toBe(true)
    expect(hitsOwnUi({ x: 180, y: 240 }, rects)).toBe(true)
    expect(hitsOwnUi({ x: 92, y: 192 }, rects)).toBe(true)
    expect(hitsOwnUi({ x: 188, y: 248 }, rects)).toBe(true)
    expect(hitsOwnUi({ x: 91.9, y: 200 }, rects)).toBe(false)
    expect(hitsOwnUi({ x: 100, y: 191 }, rects)).toBe(false)
    expect(hitsOwnUi({ x: 150, y: 220 }, [])).toBe(false)
  })
})
