import type { Bounds } from './coordinates'

/** Keep a small margin around Freedive controls so edge hits are blocked too. */
export const OWN_UI_GUARD_MARGIN_PX = 8

/** True when a display-DIP point lands on or within margin of an own-UI rect. */
export function hitsOwnUi(
  point: { x: number; y: number },
  rects: readonly Bounds[],
  margin = OWN_UI_GUARD_MARGIN_PX
): boolean {
  return rects.some(
    (rect) =>
      point.x >= rect.x - margin &&
      point.x <= rect.x + rect.width + margin &&
      point.y >= rect.y - margin &&
      point.y <= rect.y + rect.height + margin
  )
}
