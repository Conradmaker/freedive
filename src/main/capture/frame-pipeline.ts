import { createHash } from 'node:crypto'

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

export interface FrameGateOptions {
  /** Minimum time between emitted frames for a changed screen. */
  minIntervalMs?: number
  /** Maximum number of frames emitted per session (0 = unlimited). */
  maxFrames?: number
}

/**
 * Change-hash gate: emits a frame only when its hash differs from the last
 * emitted frame, at most once per minIntervalMs. Unchanged screens cost nothing.
 */
export class FrameGate {
  private lastHash: string | null = null
  private lastAt = 0
  private emitted = 0
  private readonly minIntervalMs: number
  private readonly maxFrames: number

  constructor(options: FrameGateOptions = {}) {
    this.minIntervalMs = Math.max(0, options.minIntervalMs ?? 250)
    this.maxFrames = Math.max(0, options.maxFrames ?? 0)
  }

  /** Returns true when the frame should be sent. */
  consider(hash: string, now: number): boolean {
    if (hash === this.lastHash) return false
    if (this.lastAt !== 0 && now - this.lastAt < this.minIntervalMs) return false
    if (this.maxFrames > 0 && this.emitted >= this.maxFrames) return false
    this.lastHash = hash
    this.lastAt = now
    this.emitted += 1
    return true
  }

  reset(): void {
    this.lastHash = null
    this.lastAt = 0
    this.emitted = 0
  }

  get emittedCount(): number {
    return this.emitted
  }

  get lastEmittedAt(): number {
    return this.lastAt
  }
}
