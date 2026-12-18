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
