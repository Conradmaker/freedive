export interface PointerSample {
  x: number
  y: number
  at: number
}

export interface TakeoverOptions {
  /** Movement within this many pixels is treated as noise (trackpads, analog sticks). */
  tolerancePx?: number
  /** Consecutive samples beyond tolerance needed before taking over. */
  samplesToTrigger?: number
}

/**
 * Detects when the user physically takes over the pointer or keyboard while
 * the agent is acting. Uses a pixel tolerance and hysteresis so tiny drift from
 * trackpads or game controllers never triggers a false "you took control".
 */
export class TakeoverDetector {
  private readonly tolerancePx: number
  private readonly samplesToTrigger: number
  private anchor: { x: number; y: number } | null = null
  private last: { x: number; y: number } | null = null
  private beyondCount = 0
  private triggered = false

  constructor(options: TakeoverOptions = {}) {
    this.tolerancePx = Math.max(0, options.tolerancePx ?? 3)
    this.samplesToTrigger = Math.max(1, options.samplesToTrigger ?? 1)
  }

  /** Anchor the pointer position the agent expects after its own action. */
  anchorAt(point: { x: number; y: number }): void {
    this.anchor = { x: point.x, y: point.y }
    this.last = { x: point.x, y: point.y }
    this.beyondCount = 0
    this.triggered = false
  }

  reset(): void {
    this.anchor = null
    this.last = null
    this.beyondCount = 0
    this.triggered = false
  }

  static distance(
    a: { x: number; y: number },
    b: { x: number; y: number }
  ): number {
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  /** Feed a pointer sample; returns true once the user has taken over. */
  samplePointer(sample: PointerSample): boolean {
    if (this.triggered) return true
    if (!this.anchor) {
      this.anchorAt(sample)
      return false
    }
    const distance = TakeoverDetector.distance(this.anchor, sample)
    if (distance > this.tolerancePx) {
      this.beyondCount += 1
      this.last = { x: sample.x, y: sample.y }
      if (this.beyondCount >= this.samplesToTrigger) {
        this.triggered = true
        return true
      }
      return false
    }
    // Small drift: track the latest point but keep the original anchor so
    // gradual drift still accumulates relative to where the agent left it.
    this.last = { x: sample.x, y: sample.y }
    this.beyondCount = 0
    return false
  }

  /** Any key down while the agent is acting is an immediate takeover. */
  sampleKeys(pressed: readonly string[]): boolean {
    if (this.triggered) return true
    if (pressed.length > 0) {
      this.triggered = true
      return true
    }
    return false
  }

  get isTriggered(): boolean {
    return this.triggered
  }

  get anchored(): boolean {
    return this.anchor !== null
  }

  get lastPoint(): { x: number; y: number } | null {
    return this.last
  }
}
