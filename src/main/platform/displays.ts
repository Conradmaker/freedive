import type { DisplaySnapshot, Rect } from '@shared/bridge'

// Pure display/source matching helpers shared by the capture pipeline and
// window-placement code. No Electron imports so tests and both callers can use
// them without a display server.

export interface CaptureDisplay {
  id: number
  label?: string
  bounds: Rect
  workArea: Rect
  scaleFactor: number
}

export interface CaptureSourceLike {
  name: string
  display_id?: string
}

export interface PointLike {
  x: number
  y: number
}

export interface TargetDisplayCandidate {
  id: number
  bounds: Rect
  primary?: boolean
}

export const MAX_CAPTURE_THUMBNAIL_WIDTH = 3840
export const MAX_CAPTURE_THUMBNAIL_HEIGHT = 2160

/** Convert an Electron-like display into the snapshot stored on frames. */
export function toDisplaySnapshot(
  display: CaptureDisplay,
  primaryId?: number
): DisplaySnapshot {
  return {
    id: display.id,
    name: display.label || undefined,
    bounds: { ...display.bounds },
    workArea: { ...display.workArea },
    scaleFactor: display.scaleFactor,
    primary: primaryId !== undefined && display.id === primaryId
  }
}

/** True when a DIP point lies inside the display bounds (half-open far edge). */
export function displayContainsPoint(
  display: { bounds: Rect } | Rect,
  point: PointLike
): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false
  const bounds = 'bounds' in display ? display.bounds : display
  return (
    point.x >= bounds.x &&
    point.x < bounds.x + bounds.width &&
    point.y >= bounds.y &&
    point.y < bounds.y + bounds.height
  )
}

function distanceToBoundsSquared(bounds: Rect, point: PointLike): number {
  const dx =
    point.x < bounds.x
      ? bounds.x - point.x
      : point.x > bounds.x + bounds.width
        ? point.x - (bounds.x + bounds.width)
        : 0
  const dy =
    point.y < bounds.y
      ? bounds.y - point.y
      : point.y > bounds.y + bounds.height
        ? point.y - (bounds.y + bounds.height)
        : 0
  return dx * dx + dy * dy
}

/**
 * Pick the display under a DIP point, falling back to the nearest display by
 * distance to its bounds (covers cursor points in gaps between displays).
 */
export function nearestDisplayToPoint<T extends TargetDisplayCandidate>(
  displays: readonly T[],
  point: PointLike
): T | undefined {
  if (displays.length === 0 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return undefined
  }
  const containing = displays.find((display) => displayContainsPoint(display.bounds, point))
  if (containing) return containing
  let best: T | undefined
  let bestDistance = Number.POSITIVE_INFINITY
  for (const display of displays) {
    const distance = distanceToBoundsSquared(display.bounds, point)
    if (distance < bestDistance || (distance === bestDistance && display.primary && !best?.primary)) {
      best = display
      bestDistance = distance
    }
  }
  return best
}

/**
 * Target display selector shared by capture and overlay/panel placement:
 * explicit preferred id, then the display under `point` (cursor), then the
 * primary display, then the first display.
 */
export function selectTargetDisplay<T extends TargetDisplayCandidate>(
  displays: readonly T[],
  options: { preferredId?: number; point?: PointLike; primaryId?: number } = {}
): T | undefined {
  if (displays.length === 0) return undefined
  if (options.preferredId !== undefined) {
    const preferred = displays.find((display) => display.id === options.preferredId)
    if (preferred) return preferred
  }
  if (options.point && Number.isFinite(options.point.x) && Number.isFinite(options.point.y)) {
    const near = nearestDisplayToPoint(displays, options.point)
    if (near) return near
  }
  if (options.primaryId !== undefined) {
    const primary = displays.find((display) => display.id === options.primaryId)
    if (primary) return primary
  }
  return displays.find((display) => display.primary) ?? displays[0]
}

/**
 * desktopCapturer thumbnail request size for a display: bounds × scaleFactor,
 * clamped proportionally to the max thumbnail box. Thumbnail size must come
 * from the selected display, not always the primary display.
 */
export function thumbnailSizeForDisplay(
  display: Pick<CaptureDisplay, 'bounds' | 'scaleFactor'>,
  limits: { maxWidth?: number; maxHeight?: number } = {}
): { width: number; height: number } {
  const scale =
    Number.isFinite(display.scaleFactor) && display.scaleFactor > 0 ? display.scaleFactor : 1
  const maxWidth = Math.max(1, Math.round(limits.maxWidth ?? MAX_CAPTURE_THUMBNAIL_WIDTH))
  const maxHeight = Math.max(1, Math.round(limits.maxHeight ?? MAX_CAPTURE_THUMBNAIL_HEIGHT))
  const rawWidth = Math.max(1, Math.round(display.bounds.width * scale))
  const rawHeight = Math.max(1, Math.round(display.bounds.height * scale))
  const factor = Math.min(1, maxWidth / rawWidth, maxHeight / rawHeight)
  return {
    width: Math.max(1, Math.round(rawWidth * factor)),
    height: Math.max(1, Math.round(rawHeight * factor))
  }
}

export type CaptureMatchMode = 'display-id' | 'index'

export type CaptureResolutionReason =
  | 'no-displays'
  | 'no-sources'
  | 'target-unmatched'
  | 'source-unresolved'

export interface CaptureSourceMatch<T extends CaptureSourceLike> {
  source: T
  /** The display the chosen source actually captures (never assumed primary). */
  display: DisplaySnapshot
  /** How the source was tied to that display. */
  matchedBy: CaptureMatchMode
  /** The display requested by the selector/cursor. */
  target: DisplaySnapshot
  /** True when the chosen display differs from the requested target. */
  fallback: boolean
}

export interface CaptureSourceResolution<T extends CaptureSourceLike> {
  target?: DisplaySnapshot
  match?: CaptureSourceMatch<T>
  /** Sources whose display identity could not be resolved. */
  unmatchedSources: T[]
  reason?: CaptureResolutionReason
}

function normalizedDisplayId(value: string | undefined): string {
  return typeof value === 'string' ? value.trim() : ''
}

function displayIdSet(displays: readonly DisplaySnapshot[]): Set<string> {
  return new Set(displays.map((display) => String(display.id)))
}

/**
 * Match capture sources to real displays.
 *
 * Rules:
 * 1. Exact `display_id` match with the target display.
 * 2. If every source lacks `display_id` and the counts match, positional
 *    mapping in `getAllDisplays()` order (legacy/limited platforms).
 * 3. Otherwise fall back to another source whose `display_id` matches a known
 *    display (primary first), labeled with that real display and flagged
 *    `fallback: true` — never relabeled as the target/primary.
 * 4. If no source can be tied to any known display, return no match; callers
 *    must skip the frame rather than claim primary display metadata.
 */
export function resolveCaptureSource<T extends CaptureSourceLike>(
  displays: readonly DisplaySnapshot[],
  sources: readonly T[],
  options: { targetId?: number; primaryId?: number } = {}
): CaptureSourceResolution<T> {
  const primaryId =
    options.primaryId ?? displays.find((display) => display.primary)?.id ?? displays[0]?.id
  const target = selectTargetDisplay(displays, {
    preferredId: options.targetId,
    primaryId
  })
  if (!target) return { unmatchedSources: [...sources], reason: 'no-displays' }
  if (sources.length === 0) return { target, unmatchedSources: [], reason: 'no-sources' }

  const knownIds = displayIdSet(displays)
  const isUnresolvedSource = (source: T): boolean => {
    const id = normalizedDisplayId(source.display_id)
    return id === '' || !knownIds.has(id)
  }
  const unmatchedSources = sources.filter(isUnresolvedSource)
  const findById = (display: DisplaySnapshot): T | undefined =>
    sources.find((source) => normalizedDisplayId(source.display_id) === String(display.id))

  const targetMatch = findById(target)
  if (targetMatch) {
    return {
      target,
      match: {
        source: targetMatch,
        display: target,
        matchedBy: 'display-id',
        target,
        fallback: false
      },
      unmatchedSources: sources.filter(
        (source) =>
          source !== targetMatch &&
          normalizedDisplayId(source.display_id) !== '' &&
          !knownIds.has(normalizedDisplayId(source.display_id))
      )
    }
  }

  const allEmpty = sources.every((source) => normalizedDisplayId(source.display_id) === '')
  if (allEmpty && sources.length === displays.length) {
    const displayIndex = displays.findIndex((display) => display.id === target.id)
    const source = displayIndex >= 0 ? sources[displayIndex] : undefined
    if (source) {
      return {
        target,
        match: {
          source,
          display: target,
          matchedBy: 'index',
          target,
          fallback: false
        },
        unmatchedSources: []
      }
    }
  }

  const ordered = [...displays].sort(
    (a, b) => Number(b.id === primaryId) - Number(a.id === primaryId)
  )
  for (const display of ordered) {
    const source = findById(display)
    if (!source) continue
    return {
      target,
      match: {
        source,
        display,
        matchedBy: 'display-id',
        target,
        fallback: display.id !== target.id
      },
      unmatchedSources,
      reason: 'target-unmatched'
    }
  }

  return { target, unmatchedSources: [...sources], reason: 'source-unresolved' }
}

/**
 * A display change that moves what is on screen: a screen added or removed, or its size, scale or rotation.
 * The Dock or taskbar making room only changes the work area, and nothing on the display moves (Opensky ACT-7).
 */
export function displayChangeMoves(changedMetrics?: readonly string[]): boolean {
  return !changedMetrics || changedMetrics.some((metric) => metric !== 'workArea')
}
