export interface Spot {
  x: number
  y: number
}

/** How stiff each way is: a little apart, so the way bends like a hand's and is no ruler-straight line. */
const STIFF_X = 210
const STIFF_Y = 160
/** Just short of critical damping (2 × √stiffness): it settles without a wobble. */
const DAMP = 0.94
const STEP = 1 / 240

export interface Glide {
  at: Spot
  speed: Spot
}

/** One frame of the way to `to`: speed carries over, so a new target on the way bends the path instead of restarting it. */
export function glideStep(now: Glide, to: Spot, seconds: number): Glide {
  let { x, y } = now.at
  let { x: vx, y: vy } = now.speed
  // A frame that came late (the window was hidden) must not throw it across the screen.
  for (let left = Math.min(seconds, 0.05); left > 1e-6; left -= STEP) {
    const dt = Math.min(STEP, left)
    vx += ((to.x - x) * STIFF_X - vx * 2 * Math.sqrt(STIFF_X) * DAMP) * dt
    vy += ((to.y - y) * STIFF_Y - vy * 2 * Math.sqrt(STIFF_Y) * DAMP) * dt
    x += vx * dt
    y += vy * dt
  }
  return { at: { x, y }, speed: { x: vx, y: vy } }
}

export const arrived = (now: Glide, to: Spot): boolean =>
  Math.hypot(to.x - now.at.x, to.y - now.at.y) < 0.4 && Math.hypot(now.speed.x, now.speed.y) < 6
