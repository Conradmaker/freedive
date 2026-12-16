import type { Bounds } from './coordinates'

/** Keep a small margin around Freedive controls so edge hits are blocked too. */
export const OWN_UI_GUARD_MARGIN_PX = 8

export interface HudDomRect {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * Convert a CSS-pixel HUD rect measured inside the overlay window into screen
 * DIP bounds. Returns null for empty or malformed rects.
 */
export function hudDomRectToBounds(windowBounds: Bounds, rect: HudDomRect): Bounds | null {
  if (![rect.left, rect.top, rect.right, rect.bottom].every((value) => Number.isFinite(value))) {
    return null
  }
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  if (width <= 0 || height <= 0) return null
  return {
    x: windowBounds.x + rect.left,
    y: windowBounds.y + rect.top,
    width,
    height
  }
}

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
