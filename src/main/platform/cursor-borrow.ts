export interface ScreenPoint {
  x: number
  y: number
}

export interface DisplayBounds {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Computes where to restore the cursor after temporarily borrowing it for a click
 * (adapted from Opensky `app/pointer.js`).
 *
 * If the user's hand moved slightly while Freedive was at `target`, that hand delta
 * (`current - target`) is added back to `home` so the cursor lands where the user
 * naturally expected it rather than snapping backward.
 */
export function computeRestoredCursor(params: {
  home: ScreenPoint
  target: ScreenPoint
  current: ScreenPoint | null
  bounds?: DisplayBounds
}): ScreenPoint {
  const { home, target, current, bounds } = params
  const dx = current ? current.x - target.x : 0
  const dy = current ? current.y - target.y : 0
  let x = home.x + dx
  let y = home.y + dy
  if (bounds && bounds.width > 0 && bounds.height > 0) {
    x = Math.min(bounds.x + bounds.width - 1, Math.max(bounds.x, x))
    y = Math.min(bounds.y + bounds.height - 1, Math.max(bounds.y, y))
  }
  return { x, y }
}

export interface CursorBorrowDeps {
  readPosition(): ScreenPoint | null
  moveTo(point: ScreenPoint): Promise<void>
}

/**
 * Runs `action()` at `target`, then restores the cursor to the user's home position
 * adjusted for any hand movement during the action.
 */
export async function withBorrowedCursor<T>(
  target: ScreenPoint,
  bounds: DisplayBounds | undefined,
  deps: CursorBorrowDeps,
  action: () => Promise<T>
): Promise<T> {
  const home = deps.readPosition()
  try {
    return await action()
  } finally {
    if (home) {
      const current = deps.readPosition()
      const restored = computeRestoredCursor({ home, target, current, bounds })
      await deps.moveTo(restored).catch(() => undefined)
    }
  }
}
