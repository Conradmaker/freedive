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

/** The most a pixel has to change to count, for dark text on white; pale text on a pale page changes less (`contrastOf`). */
const CHANGED = 105
const CHANGED_LEAST = 30
/** Two pixels this much less apart than a change are the same thing. */
const SAME_SHARE = 0.53
const MIN_SAMPLES = 12
const LINES = 9
/** Change over this much of the height around the wheel is a whole pane, not a clock or a caret. */
const WHOLE_PANE = 0.7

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
  // Gray on white or dim on dark never reached the change that black on white makes, and a scroll there read as "still"
  // (30 of 105 pages and places, TASK-65). Measured against the strongest change there is around the wheel.
  let least = CHANGED
  // Vertical lines around the pointer, sampled only where the pixel visibly changed: matching blank space proves
  // nothing.
  const cx = Math.round((x * (width - 1)) / 1000)
  const cy = Math.round((y * (height - 1)) / 1000)
  const gap = Math.max(2, Math.floor(width / 55))
  const radius = Math.ceil(height * 0.38)
  const rowStep = Math.max(1, Math.ceil(height / 100))
  const top = Math.max(0, cy - radius)
  const bottom = Math.min(height, cy + radius)
  const sign = Math.sign(dy)

  interface Sample {
    i: number
    row: number
    line: number
  }

  const sampled = (columns: readonly number[]): Sample[] => {
    const samples: Sample[] = []
    for (let row = top; row < bottom; row += rowStep) {
      columns.forEach((column, line) => {
        if (column < 0 || column >= width) return
        const i = row * stride + column * 4
        if (distance(i, i) > least) samples.push({ i, row, line })
      })
    }
    return samples
  }

  // Text and images must reappear together over several rows and columns; periodic patterns and motion the other
  // way do not count.
  const best = (samples: readonly Sample[], direction: number): number => {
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
        if (distance(i + delta * stride, i) < least * SAME_SHARE) {
          hits++
          lines |= 1 << line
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

  const verdict = (samples: readonly Sample[]): 'moved' | 'back' | 'neither' => {
    const forward = best(samples, sign)
    const back = best(samples, -sign)
    if (forward >= samples.length * 0.25 && forward > back * 1.12) return 'moved'
    return back >= samples.length * 0.25 && back > forward * 1.12 ? 'back' : 'neither'
  }

  const contrastOf = (from: number, to: number): number => {
    const changes: number[] = []
    for (let row = top; row < bottom; row += rowStep) {
      for (let column = from; column < to; column += 3) {
        const i = row * stride + column * 4
        const change = distance(i, i)
        if (change > CHANGED_LEAST) changes.push(change)
      }
    }
    return changes.length < MIN_SAMPLES * 2 ? CHANGED : (changes.sort((p, q) => q - p)[Math.floor(changes.length * 0.1)] ?? CHANGED)
  }
  /** What is drawn around the wheel is still where it was: the pane did not move, whatever else did. */
  const stayedPut = (from: number, to: number): boolean => {
    let drawn = 0
    let same = 0
    for (let column = from; column < to; column += 4) {
      for (let row = top + 2; row < bottom; row += 2) {
        const i = row * stride + column * 4
        const above = i - 2 * stride
        if (Math.abs(A[i]! - A[above]!) + Math.abs(A[i + 1]! - A[above + 1]!) + Math.abs(A[i + 2]! - A[above + 2]!) <= CHANGED_LEAST) continue
        drawn += 1
        if (distance(i, i) <= CHANGED_LEAST && distance(above, above) <= CHANGED_LEAST) same += 1
      }
    }
    return same >= MIN_SAMPLES && same >= drawn * 0.25
  }
  const reach = Math.floor(width / 4)
  least = Math.max(CHANGED_LEAST, Math.min(CHANGED, contrastOf(Math.max(0, cx - reach), Math.min(width, cx + reach)) * 0.4))

  const near = sampled(Array.from({ length: LINES }, (_, line) => cx + (line - 4) * gap))
  if (near.length >= MIN_SAMPLES) {
    const found = verdict(near)
    if (found !== 'neither') return found === 'moved' ? 'moved' : 'still'
  }
  // A narrow list (short names, the wheel beside them) has little under those nine lines, and "still" there told
  // the brain its scroll did nothing and blocked the next one. Look again where the change near the wheel is.
  // The wheel stands in a margin, or beside a few short names: anywhere across the screen will do.
  const wide = !stayedPut(Math.max(0, cx - reach), Math.min(width, cx + reach))
  if (wide) least = Math.max(CHANGED_LEAST, Math.min(CHANGED, contrastOf(0, width) * 0.4))
  const busy: Array<{ column: number; changed: number }> = []
  for (let column = wide ? 0 : Math.max(0, cx - reach); column < (wide ? width : Math.min(width, cx + reach)); column += 4) {
    let changed = 0
    for (let row = top; row < bottom; row += rowStep) {
      const i = row * stride + column * 4
      if (distance(i, i) > least) changed++
    }
    if (changed > 1) busy.push({ column, changed })
  }
  const columns = busy.sort((p, q) => q.changed - p.changed).slice(0, LINES).map((entry) => entry.column)
  const around = columns.length > 1 ? sampled(columns) : []
  // Nothing near the wheel changed at all: it did not scroll (the end of the page, or a pane that does not scroll),
  // whatever changed elsewhere (a clock, a video).
  if (around.length < MIN_SAMPLES) return near.length > 0 && wide ? 'unknown' : 'still'
  const found = verdict(around)
  if (found !== 'neither') return found === 'moved' ? 'moved' : 'still'
  // Changed from top to bottom with nothing seen again: a scroll of nearly a whole page leaves no overlap to match.
  const rows = around.map((sample) => sample.row)
  return wide || Math.max(...rows) - Math.min(...rows) >= (bottom - top) * WHOLE_PANE ? 'unknown' : 'still'
}
