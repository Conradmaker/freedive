import { COORDINATE_SPACE, type Action, type Point } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'

export interface PixelPoint {
  x: number
  y: number
}

export interface DisplayGeometry {
  bounds: Bounds
  scaleFactor?: number
}

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

/** Clamp a normalized coordinate into [0, COORDINATE_SPACE]. */
export function clampNormalized(value: number, max = COORDINATE_SPACE): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(max, Math.max(0, value))
}

/** True when a normalized point lies inside the coordinate space. */
export function isWithinNormalized(x: number, y: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= 0 &&
    x <= COORDINATE_SPACE &&
    y >= 0 &&
    y <= COORDINATE_SPACE
  )
}

/** Map a normalized point to display DIP (device-independent pixels). */
export function normalizedToDip(x: number, y: number, display: DisplayGeometry): PixelPoint {
  return {
    x: display.bounds.x + (clampNormalized(x) / COORDINATE_SPACE) * display.bounds.width,
    y: display.bounds.y + (clampNormalized(y) / COORDINATE_SPACE) * display.bounds.height
  }
}

/** Map a normalized point to physical display pixels (Linux/Windows APIs). */
export function normalizedToPhysical(
  x: number,
  y: number,
  display: DisplayGeometry
): PixelPoint {
  const scale = display.scaleFactor && display.scaleFactor > 0 ? display.scaleFactor : 1
  return {
    x: Math.round(
      (display.bounds.x + (clampNormalized(x) / COORDINATE_SPACE) * display.bounds.width) * scale
    ),
    y: Math.round(
      (display.bounds.y + (clampNormalized(y) / COORDINATE_SPACE) * display.bounds.height) * scale
    )
  }
}

export function displayPoint(x: number, y: number, display: Required<DisplayGeometry>): PixelPoint {
  const point = normalizedToPhysical(x, y, display)
  const { bounds, scaleFactor } = display
  // The far DIP edge is exclusive. A virtual desktop can have another monitor at that pixel.
  return {
    x: Math.min(point.x, Math.round((bounds.x + bounds.width) * scaleFactor) - 1),
    y: Math.min(point.y, Math.round((bounds.y + bounds.height) * scaleFactor) - 1)
  }
}

/** Convert physical pixels back to normalized coordinates (used by tests/telemetry). */
export function physicalToNormalized(point: PixelPoint, display: DisplayGeometry): Point {
  const scale = display.scaleFactor && display.scaleFactor > 0 ? display.scaleFactor : 1
  const dipX = point.x / scale
  const dipY = point.y / scale
  return {
    x: clampNormalized(((dipX - display.bounds.x) / display.bounds.width) * COORDINATE_SPACE),
    y: clampNormalized(((dipY - display.bounds.y) / display.bounds.height) * COORDINATE_SPACE)
  }
}

/** Pick the display a frame belongs to, falling back to the primary display. */
export function pickDisplay(
  displays: readonly DisplaySnapshot[],
  preferredId?: number
): DisplaySnapshot | undefined {
  if (displays.length === 0) return undefined
  if (preferredId !== undefined) {
    const match = displays.find((d) => d.id === preferredId)
    if (match) return match
  }
  return displays.find((d) => d.primary) ?? displays[0]
}

/**
 * Resolve normalized point coordinates in an action for a given display.
 * Returns display DIP by default; pass unit 'physical' for OS pixel APIs.
 */
export function resolveActionPoint(
  point: Point,
  display: DisplayGeometry,
  unit: 'dip' | 'physical' = 'dip'
): PixelPoint {
  return unit === 'physical'
    ? normalizedToPhysical(point.x, point.y, display)
    : normalizedToDip(point.x, point.y, display)
}

export function translatePoint(
  point: Point,
  display: DisplayGeometry,
  unit: 'dip' | 'physical' = 'dip'
): PixelPoint {
  return resolveActionPoint(point, display, unit)
}

/** Move an action's points by an offset (used to test drag mapping). */
export function resolveDrag(
  action: Extract<Action, { type: 'drag' }>,
  display: DisplayGeometry,
  unit: 'dip' | 'physical' = 'dip'
): { from: PixelPoint; to: PixelPoint } {
  return {
    from: resolveActionPoint(action.from, display, unit),
    to: resolveActionPoint(action.to, display, unit)
  }
}

export function boundsOf(display: DisplayGeometry): Bounds {
  return { ...display.bounds }
}
