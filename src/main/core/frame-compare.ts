// Perceptual frame comparison follows Freefall `capture/gate.py` (MIT) and
// Opensky `controls/guard.js` (MIT) — see THIRD_PARTY_NOTICES.md.
//
// Pure grayscale math only: Electron decoding (`nativeImage`) stays in
// CaptureController so the orchestrator and tests can run without Electron.

export interface GrayThumb {
  width: number
  height: number
  data: Uint8Array
}

export interface NormalizedRect {
  x: number
  y: number
  width: number
  height: number
}

export interface FrameDiffResult {
  /** Mean absolute grayscale difference, 0..255. */
  score: number
  /** Fraction of pixels whose grayscale delta reaches the visible threshold. */
  changedRatio: number
  /** Optional whole-frame mean grayscale difference alongside a local target patch diff. */
  frameScore?: number
  /** Optional whole-frame visibly changed pixel fraction alongside a local target patch diff. */
  frameChangedRatio?: number
  /** Normalized [0, 1000] bounding box enclosing pixels that changed visibly (Freefall `changed_rect`). */
  changedBox?: NormalizedRect
}

/** Mean gray difference above which a frame counts as changed (Freefall 1.5). */
export const FRAME_CHANGE_THRESHOLD = 1.5
/** Pixel delta that counts as a visible change (JPEG noise stays below ~8). */
export const VISIBLE_PIXEL_DELTA = 12
/** Fraction of visibly changed pixels that marks a changed frame. */
export const FRAME_CHANGED_RATIO = 0.002
/** Target-patch mean difference above which the target moved (TASK-26 §5.6 #2). */
export const STALE_PATCH_THRESHOLD = 6
/** Local patch mean difference that confirms a visible action result. */
export const POST_CHECK_PATCH_THRESHOLD = 2
/** Local patch visibly-changed pixel fraction that confirms a result. */
export const POST_CHECK_PATCH_RATIO = 0.02

/** Convert a 4-byte pixel bitmap (BGRA/RGBA) into an 8-bit luminance thumb. */
export function bitmapToGray(
  bitmap: Uint8Array,
  width: number,
  height: number
): GrayThumb {
  const pixels = Math.max(0, width * height)
  const data = new Uint8Array(pixels)
  if (bitmap.length >= pixels * 4) {
    for (let i = 0; i < pixels; i += 1) {
      const offset = i * 4
      // Channel order differs by platform (BGRA vs RGBA); the plain average
      // of the three colour channels is order-independent and stable.
      const c0 = bitmap[offset] ?? 0
      const c1 = bitmap[offset + 1] ?? 0
      const c2 = bitmap[offset + 2] ?? 0
      data[i] = Math.round((c0 + c1 + c2) / 3)
    }
  } else if (bitmap.length >= pixels * 3) {
    for (let i = 0; i < pixels; i += 1) {
      const offset = i * 3
      data[i] = Math.round(((bitmap[offset] ?? 0) + (bitmap[offset + 1] ?? 0) + (bitmap[offset + 2] ?? 0)) / 3)
    }
  } else {
    for (let i = 0; i < Math.min(pixels, bitmap.length); i += 1) data[i] = bitmap[i] ?? 0
  }
  return { width, height, data }
}

/** Mean absolute grayscale difference (0..255) between two equal-size thumbs. */
export function meanAbsDiff(a: Uint8Array | GrayThumb, b: Uint8Array | GrayThumb): number {
  const left = a instanceof Uint8Array ? a : a.data
  const right = b instanceof Uint8Array ? b : b.data
  const length = Math.min(left.length, right.length)
  if (length === 0) return 0
  let total = 0
  for (let i = 0; i < length; i += 1) total += Math.abs((left[i] ?? 0) - (right[i] ?? 0))
  return total / length
}

/** Fraction of pixels whose grayscale delta is at least `delta`. */
export function changedPixelRatio(
  a: Uint8Array | GrayThumb,
  b: Uint8Array | GrayThumb,
  delta: number = VISIBLE_PIXEL_DELTA
): number {
  const left = a instanceof Uint8Array ? a : a.data
  const right = b instanceof Uint8Array ? b : b.data
  const length = Math.min(left.length, right.length)
  if (length === 0) return 0
  let changed = 0
  for (let i = 0; i < length; i += 1) {
    if (Math.abs((left[i] ?? 0) - (right[i] ?? 0)) >= delta) changed += 1
  }
  return changed / length
}

/**
 * Normalized [0, 1000] bounding box enclosing all visibly changed pixels between
 * two equal-size grayscale thumbnails (adapted from Freefall `changed_rect`).
 * Returns undefined when no pixels differ by at least `delta`.
 */
export function changedBoundingBox(
  a: GrayThumb,
  b: GrayThumb,
  delta: number = VISIBLE_PIXEL_DELTA
): NormalizedRect | undefined {
  if (a.width <= 0 || a.height <= 0 || a.width !== b.width || a.height !== b.height) return undefined
  const { width, height } = a
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y += 1) {
    const row = y * width
    for (let x = 0; x < width; x += 1) {
      const idx = row + x
      if (Math.abs((a.data[idx] ?? 0) - (b.data[idx] ?? 0)) >= delta) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < minX || maxY < minY) return undefined
  const x = Math.round((minX / width) * 1000)
  const y = Math.round((minY / height) * 1000)
  const right = Math.round(((maxX + 1) / width) * 1000)
  const bottom = Math.round(((maxY + 1) / height) * 1000)
  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y)
  }
}

export function diffGrayThumbs(a: Uint8Array | GrayThumb, b: Uint8Array | GrayThumb): FrameDiffResult {
  const changedBox =
    !(a instanceof Uint8Array) && !(b instanceof Uint8Array)
      ? changedBoundingBox(a, b)
      : undefined
  return {
    score: meanAbsDiff(a, b),
    changedRatio: changedPixelRatio(a, b),
    ...(changedBox ? { changedBox } : {})
  }
}

/** Whole-frame visible change (a changed pixel or enough global contrast). */
export function isFrameChanged(result: FrameDiffResult | null | undefined): boolean {
  if (!result) return false
  return result.score >= FRAME_CHANGE_THRESHOLD || result.changedRatio >= FRAME_CHANGED_RATIO
}

/** Target patch moved enough to refuse a stale coordinate action. */
export function isStalePatch(result: FrameDiffResult | null | undefined): boolean {
  if (!result) return false
  return result.score >= STALE_PATCH_THRESHOLD
}

/** Target patch shows a visible change after an action. */
export function hasVisiblePatchChange(result: FrameDiffResult | null | undefined): boolean {
  if (!result) return false
  return result.score >= POST_CHECK_PATCH_THRESHOLD || result.changedRatio >= POST_CHECK_PATCH_RATIO
}
