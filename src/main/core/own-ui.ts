import type { Bounds } from './coordinates'

/** Keep a small margin around Freedive controls so edge hits are blocked too. */
export const OWN_UI_GUARD_MARGIN_PX = 8

/** Extra 1 px guard on fractional HiDPI scales (e.g. 1.25 / 1.5) against sub-pixel rounding. */
export function scaleAwareMargin(scaleFactor?: number, baseMargin = OWN_UI_GUARD_MARGIN_PX): number {
  if (!scaleFactor || !Number.isFinite(scaleFactor) || Number.isInteger(scaleFactor)) return baseMargin
  return baseMargin + 1
}

/** True when a display-DIP point lands on or within margin of an own-UI rect. */
export function hitsOwnUi(
  point: { x: number; y: number },
  rects: readonly Bounds[],
  margin = OWN_UI_GUARD_MARGIN_PX,
  scaleFactor?: number
): boolean {
  const effectiveMargin = scaleAwareMargin(scaleFactor, margin)
  for (let i = 0; i < rects.length; i += 1) {
    const rect = rects[i]!
    if (
      point.x >= rect.x - effectiveMargin &&
      point.x <= rect.x + rect.width + effectiveMargin &&
      point.y >= rect.y - effectiveMargin &&
      point.y <= rect.y + rect.height + effectiveMargin
    ) {
      return true
    }
  }
  return false
}
