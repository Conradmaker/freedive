// Perceptual change gate adapted from Freefall `capture/gate.py` (MIT) — see
// THIRD_PARTY_NOTICES.md.
import { createHash } from 'node:crypto'
import { FRAME_CHANGE_THRESHOLD, meanAbsDiff, type GrayThumb } from '../core/frame-compare'

export interface Size {
  width: number
  height: number
}

/** Hash raw frame bytes so unchanged screens can be skipped. */
export function hashFrame(data: Buffer | Uint8Array | string): string {
  return createHash('sha1').update(data).digest('hex')
}

/**
 * Downscale dimensions so the longest edge is at most maxEdge while preserving
 * aspect ratio. Never upscales.
 */
export function targetSize(width: number, height: number, maxEdge: number): Size {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 }
  const longest = Math.max(width, height)
  if (longest <= maxEdge) return { width: Math.round(width), height: Math.round(height) }
  const scale = maxEdge / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale))
  }
}

export interface PerceptualGateOptions {
  /** Mean gray-thumbnail difference that counts as a change (Freefall 1.5). */
  threshold?: number
  /** Emit an unchanged frame after this long so the view is never stale. */
  heartbeatMs?: number
}

export interface FrameGateOptions {
  /** Minimum time between emitted frames for a changed screen. */
  minIntervalMs?: number
  /** Maximum number of frames emitted per session (0 = unlimited). */
  maxFrames?: number
  /**
   * Perceptual gate (TASK-26 §6.3 #1, Freefall `ChangeGate`). When provided
   * and a gray thumbnail is supplied, tiny pixel/JPEG noise is ignored while
   * a screen change at/above the threshold or a heartbeat emits immediately.
   */
  perceptual?: PerceptualGateOptions
}

/**
 * Change gate: emits a frame when its hash differs from the last emitted
 * frame (hash-only legacy mode), or — when a perceptual thumbnail is supplied
 * — when the gray thumbnail differs enough or the heartbeat elapsed. A
 * changed screen still waits at most once per minIntervalMs.
 */
export class FrameGate {
  private lastHash: string | null = null
  private lastAt = 0
  private lastThumb: GrayThumb | null = null
  private emitted = 0
  private readonly minIntervalMs: number
  private readonly maxFrames: number
  private readonly perceptual: { threshold: number; heartbeatMs: number } | null

  constructor(options: FrameGateOptions = {}) {
    this.minIntervalMs = Math.max(0, options.minIntervalMs ?? 250)
    this.maxFrames = Math.max(0, options.maxFrames ?? 0)
    this.perceptual = options.perceptual
      ? {
          threshold: options.perceptual.threshold ?? FRAME_CHANGE_THRESHOLD,
          heartbeatMs: Math.max(1, options.perceptual.heartbeatMs ?? 2000)
        }
      : null
  }

  /** Returns true when the frame should be sent. */
  consider(hash: string, now: number, thumb?: GrayThumb): boolean {
    if (this.maxFrames > 0 && this.emitted >= this.maxFrames) return false
    if (this.lastAt !== 0 && now - this.lastAt < this.minIntervalMs) return false
    let keep: boolean
    if (this.lastHash === null) {
      keep = true
    } else if (this.perceptual && thumb && this.lastThumb) {
      const changed = meanAbsDiff(this.lastThumb, thumb) >= this.perceptual.threshold
      const heartbeat = now - this.lastAt >= this.perceptual.heartbeatMs
      keep = changed || heartbeat
    } else {
      keep = hash !== this.lastHash
    }
    if (!keep) return false
    this.lastHash = hash
    this.lastAt = now
    this.lastThumb = thumb ?? null
    this.emitted += 1
    return true
  }

  reset(): void {
    this.lastHash = null
    this.lastAt = 0
    this.lastThumb = null
    this.emitted = 0
  }

  get emittedCount(): number {
    return this.emitted
  }

  get lastEmittedAt(): number {
    return this.lastAt
  }
}

export interface PixelRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Map a window rect (global DIP) onto a frame of `size` pixels that shows
 * `display` (global DIP). Returns the clipped pixel rect, or null when the
 * window is not on this display.
 */
export function windowRectInFrame(window: PixelRect, display: PixelRect, size: Size): PixelRect | null {
  const sx = size.width / display.width
  const sy = size.height / display.height
  const left = Math.max(0, Math.floor((window.x - display.x) * sx))
  const top = Math.max(0, Math.floor((window.y - display.y) * sy))
  const right = Math.min(size.width, Math.ceil((window.x + window.width - display.x) * sx))
  const bottom = Math.min(size.height, Math.ceil((window.y + window.height - display.y) * sy))
  if (right <= left || bottom <= top) return null
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/** Paint every pixel outside `keep` black in a 4-byte-per-pixel bitmap, in place. */
export function maskOutside(bitmap: Buffer, width: number, keep: PixelRect): Buffer {
  const height = bitmap.length / 4 / width
  for (let y = 0; y < height; y++) {
    const inRow = y >= keep.y && y < keep.y + keep.height
    for (let x = 0; x < width; x++) {
      if (inRow && x >= keep.x && x < keep.x + keep.width) continue
      const i = (y * width + x) * 4
      bitmap[i] = 0
      bitmap[i + 1] = 0
      bitmap[i + 2] = 0
    }
  }
  return bitmap
}
