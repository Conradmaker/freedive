import { describe, expect, it } from 'vitest'
import {
  bitmapToGray,
  changedPixelRatio,
  diffGrayThumbs,
  FRAME_CHANGE_THRESHOLD,
  hasVisiblePatchChange,
  isFrameChanged,
  isStalePatch,
  meanAbsDiff,
  PerceptualChangeGate,
  type GrayThumb
} from '../../src/main/core/frame-compare'

function thumb(width: number, height: number, value: number): GrayThumb {
  return { width, height, data: new Uint8Array(width * height).fill(value) }
}

function patchedThumb(base: GrayThumb, patch: { x: number; y: number; size: number; value: number }): GrayThumb {
  const data = new Uint8Array(base.data)
  for (let y = patch.y; y < Math.min(base.height, patch.y + patch.size); y += 1) {
    for (let x = patch.x; x < Math.min(base.width, patch.x + patch.size); x += 1) {
      data[y * base.width + x] = patch.value
    }
  }
  return { ...base, data }
}

describe('frame comparison', () => {
  it('converts 4-byte and 3-byte bitmaps to grayscale luminance', () => {
    const bgra = new Uint8Array([10, 20, 30, 255, 200, 100, 0, 255])
    const gray = bitmapToGray(bgra, 2, 1)
    expect(Array.from(gray.data)).toEqual([20, 100])
    const rgb = bitmapToGray(new Uint8Array([0, 60, 90]), 1, 1)
    expect(rgb.data[0]).toBe(50)
  })

  it('computes mean absolute and thresholded pixel differences', () => {
    const a = thumb(10, 10, 100)
    const b = patchedThumb(a, { x: 0, y: 0, size: 2, value: 200 })
    // 4 of 100 pixels changed by 100.
    expect(meanAbsDiff(a, b)).toBeCloseTo(4, 5)
    expect(changedPixelRatio(a, b)).toBeCloseTo(0.04, 5)
    expect(diffGrayThumbs(a, b).score).toBeCloseTo(4, 5)
  })

  it('distinguishes tiny noise from a visible frame change', () => {
    const a = thumb(100, 100, 100)
    const noise = thumb(100, 100, 101)
    expect(isFrameChanged(diffGrayThumbs(a, noise))).toBe(false)
    // 0.2% of pixels changed by a visible amount crosses the ratio threshold.
    const patch = patchedThumb(a, { x: 0, y: 0, size: 5, value: 200 })
    const result = diffGrayThumbs(a, patch)
    expect(result.score).toBeLessThan(FRAME_CHANGE_THRESHOLD)
    expect(isFrameChanged(result)).toBe(true)
  })

  it('uses patch thresholds for stale targets and post-checks', () => {
    const same = diffGrayThumbs(thumb(16, 16, 100), thumb(16, 16, 100))
    expect(isStalePatch(same)).toBe(false)
    expect(hasVisiblePatchChange(same)).toBe(false)

    const moved = diffGrayThumbs(thumb(16, 16, 100), thumb(16, 16, 108))
    expect(isStalePatch(moved)).toBe(true)

    const smallChange = diffGrayThumbs(thumb(16, 16, 100), thumb(16, 16, 104))
    expect(isStalePatch(smallChange)).toBe(false)
    expect(hasVisiblePatchChange(smallChange)).toBe(true)
  })
})

describe('PerceptualChangeGate', () => {
  it('keeps the first frame and applies threshold plus heartbeat', () => {
    const gate = new PerceptualChangeGate({ threshold: 1.5, heartbeatMs: 2000 })
    const base = thumb(32, 32, 100)
    expect(gate.check(base, 1000)).toEqual({ keep: true, changed: true, score: 255 })
    // Tiny noise is dropped before the heartbeat.
    expect(gate.check(thumb(32, 32, 101), 1500)).toMatchObject({ keep: false, changed: false })
    // A visible change is kept immediately.
    expect(gate.check(thumb(32, 32, 140), 1600)).toMatchObject({ keep: true, changed: true })
    // Unchanged frame is dropped before the heartbeat...
    expect(gate.check(thumb(32, 32, 140), 3000)).toMatchObject({ keep: false, changed: false })
    // ...and emitted at the heartbeat so the view never goes stale.
    expect(gate.check(thumb(32, 32, 140), 3600)).toMatchObject({ keep: true, changed: false })
  })

  it('reset() forces the next frame to be kept', () => {
    const gate = new PerceptualChangeGate()
    const base = thumb(32, 32, 100)
    expect(gate.check(base, 1000).keep).toBe(true)
    expect(gate.check(base, 1100).keep).toBe(false)
    gate.reset()
    expect(gate.check(base, 1200)).toMatchObject({ keep: true, score: 255 })
  })
})
