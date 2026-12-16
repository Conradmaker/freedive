export interface Area {
  x: number
  y: number
  width: number
  height: number
}

/** Where the user dragged the panel, relative to the display's work area. */
export interface PanelOffset {
  dx: number
  dy: number
}

const TOP_GAP = 12

/** Top-center by default; a dragged spot is kept, clamped inside the work area. */
export function panelPosition(area: Area, size: { width: number; height: number }, offset?: PanelOffset): { x: number; y: number } {
  if (!offset) return { x: Math.round(area.x + (area.width - size.width) / 2), y: area.y + TOP_GAP }
  const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), Math.max(min, max))
  return {
    x: clamp(area.x + offset.dx, area.x, area.x + area.width - size.width),
    y: clamp(area.y + offset.dy, area.y, area.y + area.height - size.height)
  }
}

export function panelOffset(area: Area, bounds: { x: number; y: number }): PanelOffset {
  return { dx: bounds.x - area.x, dy: bounds.y - area.y }
}
