/**
 * Did the pane under the wheel scroll the way it was asked (Opensky `controls/outcome.js`, MIT, see
 * THIRD_PARTY_NOTICES.md)? A whole-frame diff says "changed" for a clock, a caret, a video or a hover anywhere on
 * the screen, so a scroll at the end of a page read as done and the brain was asked to scroll again. This looks
 * only near the wheel and only for content that reappears shifted in the asked direction.
 *
 * `moved`: content near the point shifted that way. `still`: there was enough content to tell and it did not.
 * `unknown`: nothing to compare (blank area, other size, no point): the caller keeps its own check.
 */
export type ScrollMotion = 'moved' | 'still' | 'unknown'

export interface MotionBitmap {
  width: number
  height: number
  /** 4 bytes a pixel (RGBA or BGRA: only the three colour channels are compared, in any order). */
  bytes: Uint8Array
}

/** Point in 0..1000 of the frame, `dy` > 0 for "down" (content moves up), < 0 for "up". */
export interface ScrollAt {
  x: number
  y: number
  dy: number
}

const CHANGED = 105
const SAME = 56
const MIN_SAMPLES = 12

export function scrollMotion(a: MotionBitmap | null, b: MotionBitmap | null, at: ScrollAt): ScrollMotion {
  const { x, y, dy } = at
  if (!a || !b || !dy || !(x >= 0 && y >= 0 && x <= 1000 && y <= 1000)) return 'unknown'
  const { width, height } = a
  if (
    width !== b.width ||
    height !== b.height ||
    width < 32 ||
    height < 32 ||
    a.bytes.length !== width * height * 4 ||
    b.bytes.length !== a.bytes.length
  ) {
    return 'unknown'
  }
  const A = a.bytes
  const B = b.bytes
  const stride = width * 4
  const distance = (i: number, j: number): number =>
    Math.abs(A[i]! - B[j]!) + Math.abs(A[i + 1]! - B[j + 1]!) + Math.abs(A[i + 2]! - B[j + 2]!)
  // Nine vertical lines around the pointer, sampled only where the pixel visibly changed: matching blank space
  // proves nothing.
  const cx = Math.round((x * (width - 1)) / 1000)
  const cy = Math.round((y * (height - 1)) / 1000)
  const gap = Math.max(2, Math.floor(width / 55))
  const radius = Math.ceil(height * 0.38)
  const rowStep = Math.max(1, Math.ceil(height / 100))
  const samples: Array<{ i: number; row: number; line: number }> = []
  for (let row = Math.max(0, cy - radius); row < Math.min(height, cy + radius); row += rowStep) {
    for (let line = -4; line <= 4; line++) {
      const column = cx + line * gap
      if (column < 0 || column >= width) continue
      const i = row * stride + column * 4
      if (distance(i, i) > CHANGED) samples.push({ i, row, line })
    }
  }
  // Nothing near the wheel changed at all: it did not scroll (the end of the page, or a pane that does not scroll),
  // whatever changed elsewhere (a clock, a video).
  if (samples.length === 0) return 'still'
  if (samples.length < MIN_SAMPLES) return 'unknown'
  // Text and images must reappear together over several rows and columns; periodic patterns and motion the other
  // way do not count.
  const best = (direction: number): number => {
    let score = 0
    for (let shift = 2; shift < height * 0.88; shift++) {
      const delta = shift * direction
      let total = 0
      let hits = 0
      let lines = 0
      let first = height
      let last = 0
      for (const { i, row, line } of samples) {
        const from = row + delta
        if (from < 0 || from >= height) continue
        total++
        if (distance(i + delta * stride, i) < SAME) {
          hits++
          lines |= 1 << (line + 4)
          first = Math.min(row, first)
          last = Math.max(row, last)
        }
      }
      if (hits >= MIN_SAMPLES && (lines & (lines - 1)) !== 0 && last - first >= height * 0.08 && hits >= total * 0.65) {
        score = Math.max(score, hits)
      }
    }
    return score
  }
  const sign = Math.sign(dy)
  const forward = best(sign)
  return forward >= samples.length * 0.25 && forward > best(-sign) * 1.12 ? 'moved' : 'still'
}
