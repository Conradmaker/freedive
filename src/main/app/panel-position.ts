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
/** The card and room for its shadow. It never changes: the island folds and opens inside it, so nothing jumps sideways. */
export const PANEL_WIDTH = 468
const MIN_HEIGHT = 64
const MAX_HEIGHT = 680

export const panelHeight = (wanted: number): number => Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, Math.round(wanted)))

/** The parts of the panel window that show something, checked: they come from the page. Junk or nothing: the whole window. */
export function seenParts(value: unknown): Area[] {
  if (!Array.isArray(value) || value.length > 8) return []
  const parts = value.map((one) => {
    const { x, y, width, height } = (one ?? {}) as Record<string, unknown>
    return { x: Number(x), y: Number(y), width: Number(width), height: Number(height) }
  })
  return parts.every((one) => Object.values(one).every((n) => Number.isFinite(n) && Math.abs(n) < 10_000) && one.width > 0 && one.height > 0) ? parts : []
}

/** Where those parts are on the screen; the whole window until the page has told. */
export const seenOnScreen = (window: Area, seen: readonly Area[]): Area[] =>
  seen.length === 0 ? [window] : seen.map((one) => ({ x: window.x + one.x, y: window.y + one.y, width: one.width, height: one.height }))

/** Top-center by default; a dragged spot is kept, clamped inside the work area. */
export function panelPosition(area: Area, size: { width: number; height: number }, offset?: PanelOffset): { x: number; y: number } {
  if (!offset) return { x: Math.round(area.x + (area.width - size.width) / 2), y: area.y + TOP_GAP }
  const clamp = (v: number, min: number, max: number): number => Math.min(Math.max(v, min), Math.max(min, max))
  return {
    x: clamp(area.x + offset.dx, area.x, area.x + area.width - size.width),
    y: clamp(area.y + offset.dy, area.y, area.y + area.height - size.height)
  }
}

/** Out of the agent's way: the top corner on the far side of the point it aimed at. */
export function asidePosition(area: Area, size: { width: number }, point: { x: number }): { x: number; y: number } {
  const left = point.x > area.x + area.width / 2
  return { x: left ? area.x + TOP_GAP : area.x + area.width - size.width - TOP_GAP, y: area.y + TOP_GAP }
}

export function panelOffset(area: Area, bounds: { x: number; y: number }): PanelOffset {
  return { dx: bounds.x - area.x, dy: bounds.y - area.y }
}

/**
 * The offset to remember after a window move, or undefined when the window
 * only sits where Freedive placed it (Electron reports its own setPosition
 * as a move on macOS, and Linux has no separate "moved" event).
 */
export function draggedOffset(
  area: Area,
  bounds: { x: number; y: number },
  placed: { x: number; y: number } | undefined
): PanelOffset | undefined {
  if (placed && bounds.x === placed.x && bounds.y === placed.y) return undefined
  return panelOffset(area, bounds)
}
