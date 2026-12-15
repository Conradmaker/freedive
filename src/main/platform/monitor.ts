import type { InputMonitorLike, PlatformDriver } from './types'

export interface MonitorHandlers {
  onPointer(point: { x: number; y: number; at: number }): void
  onKeys(pressed: string[]): void
}

/**
 * Polls the platform for pointer position and held inputs while a session is
 * active. The orchestrator's TakeoverDetector applies tolerance and hysteresis
 * so jitter or analog-stick drift never counts as a takeover.
 */
export class InputMonitor implements InputMonitorLike {
  private timer: ReturnType<typeof setInterval> | undefined
  private lastPointer: { x: number; y: number } | null = null
  private lastKeys: string[] = []

  constructor(
    private readonly driver: PlatformDriver,
    private readonly handlers: MonitorHandlers,
    private readonly intervalMs = 50,
    private readonly now: () => number = Date.now
  ) {}

  get running(): boolean {
    return this.timer !== undefined
  }

  start(): void {
    if (this.timer !== undefined) return
    this.timer = setInterval(() => this.poll(), this.intervalMs)
    ;(this.timer as { unref?: () => void }).unref?.()
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    this.lastPointer = null
    this.lastKeys = []
  }

  private poll(): void {
    try {
      const pointer = this.driver.pointerPosition?.() ?? null
      if (pointer) {
        const moved =
          !this.lastPointer ||
          Math.abs(pointer.x - this.lastPointer.x) > 0.001 ||
          Math.abs(pointer.y - this.lastPointer.y) > 0.001
        if (moved) {
          this.lastPointer = pointer
          this.handlers.onPointer({ x: pointer.x, y: pointer.y, at: this.now() })
        }
      }
      const keys = this.driver.pressedInputs?.() ?? []
      const changed =
        keys.length !== this.lastKeys.length ||
        keys.some((key) => !this.lastKeys.includes(key))
      if (changed) {
        this.lastKeys = keys
        if (keys.length > 0) this.handlers.onKeys(keys)
      }
    } catch {
      // Polling must never crash the engine.
    }
  }
}
