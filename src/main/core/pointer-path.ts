// How a hand moves a mouse to a target: fast out of the start, slowing into the target (a minimum-jerk
// profile), over a time that grows with the log of the distance (Fitts's law), on a path that bows a
// little instead of a ruler-straight line. Freedive used to move at one constant speed for a fixed time
// whatever the distance; Freefall, open-skydive and Opensky jump the real pointer and glide only an
// overlay drawing (Opensky 200 ms ease-out, Freefall 0.55–1.2 s arc). Here the real pointer itself moves
// like a quick hand: a short hop in about 60 ms, across the screen in at most the speed's budget.

export interface Point {
  x: number
  y: number
}

/** One pointer sample; `waitMs` is how long to wait after the previous sample. */
export interface PathStep extends Point {
  waitMs: number
}

/** About 125 samples a second: smooth at any display refresh rate, few enough events to stay cheap. */
const STEP_MS = 8

/**
 * Glide time for this distance under the speed's budget (the longest a full-screen move may take):
 * 0.33 of the budget for a short hop, the full budget from about 1,000 points on.
 */
export function glideDuration(distance: number, budgetMs: number): number {
  if (budgetMs <= 0 || distance < 2) return 0
  const fitts = Math.log2(1 + distance / 40) / Math.log2(1 + 1000 / 40)
  return Math.round(budgetMs * Math.min(1, 0.33 + 0.67 * fitts))
}

/** Minimum-jerk position along the way at time fraction t (0–1): slow, fast, slow, with no snap. */
export function minimumJerk(t: number): number {
  const u = Math.min(1, Math.max(0, t))
  return u * u * u * (10 - 15 * u + 6 * u * u)
}

/**
 * The samples from `from` to `to` (both exclusive of the start, inclusive of the end) over `durationMs`.
 * The bow is at most 6% of the distance and 18 points, always to the same side of the travel direction,
 * and the last sample is exactly the target.
 */
export function pointerPath(from: Point, to: Point, durationMs: number): PathStep[] {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const distance = Math.hypot(dx, dy)
  if (durationMs <= 0 || distance < 2) return [{ x: to.x, y: to.y, waitMs: 0 }]
  const steps = Math.max(2, Math.round(durationMs / STEP_MS))
  const bow = Math.min(distance * 0.06, 18)
  // Unit normal to the travel direction.
  const nx = -dy / distance
  const ny = dx / distance
  const path: PathStep[] = []
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const s = minimumJerk(t)
    const lift = i === steps ? 0 : bow * Math.sin(Math.PI * s)
    path.push({
      x: from.x + dx * s + nx * lift,
      y: from.y + dy * s + ny * lift,
      waitMs: durationMs / steps
    })
  }
  return path
}
