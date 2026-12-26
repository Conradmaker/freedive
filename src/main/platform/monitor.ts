import type { InputMonitorLike, PlatformDriver } from './types'

export interface MonitorHandlers {
  onPointer(point: { x: number; y: number; at: number }): void
  onKeys(pressed: string[]): void
  /** Skip reporting user events (e.g. while a Freedive window owns focus). */
  shouldIgnore?: () => boolean
}

/** While nothing runs: often enough that a hand on the mouse is still known when a request begins. */
const RESTING_MS = 250

/**
 * Polls the platform for pointer position and held inputs: quickly while a session is
 * active, four times a second while Freedive rests. The orchestrator's TakeoverDetector applies tolerance and hysteresis
 * so jitter or analog-stick drift never counts as a takeover.
 */
export class InputMonitor implements InputMonitorLike {
  private timer: ReturnType<typeof setInterval> | undefined
  private lastPointer: { x: number; y: number } | null = null
  private lastKeys: string[] = []
  private lastInputAtValue = 0
  private resting = false

  constructor(
    private readonly driver: PlatformDriver,
    private readonly handlers: MonitorHandlers,
    private readonly intervalMs = 50,
    private readonly now: () => number = Date.now
  ) {}

  get running(): boolean {
    return this.timer !== undefined
  }

  /** Timestamp of the last reported user pointer/key activity (0 = none yet). */
  get lastInputAt(): number {
    return this.lastInputAtValue
  }

  isQuiet(quietMs: number, now: number = this.now()): boolean {
    return this.lastInputAtValue === 0 || now - this.lastInputAtValue >= quietMs
  }

  start(): void {
    if (this.timer !== undefined) return
    this.timer = setInterval(() => this.poll(), this.resting ? RESTING_MS : this.intervalMs)
    ;(this.timer as { unref?: () => void }).unref?.()
  }

  /** Nothing runs: look seldom. */
  rest(): void {
    this.pace(true)
  }

  /** Work begins: look now (what moved since the last slow look counts) and quickly from here on. */
  hurry(): void {
    this.pace(false)
  }

  private pace(resting: boolean): void {
    if (this.resting === resting) return
    this.resting = resting
    if (this.timer === undefined) return
    clearInterval(this.timer)
    this.timer = undefined
    if (!resting) this.poll()
    this.start()
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer)
    this.timer = undefined
    this.lastPointer = null
    this.lastKeys = []
    this.lastInputAtValue = 0
  }

  private poll(): void {
    try {
      const ignore = this.handlers.shouldIgnore?.() === true
      const pointer = this.driver.pointerPosition?.() ?? null
      if (pointer) {
        const moved =
          !this.lastPointer ||
          Math.abs(pointer.x - this.lastPointer.x) > 0.001 ||
          Math.abs(pointer.y - this.lastPointer.y) > 0.001
        if (moved) {
          this.lastPointer = pointer
          if (!ignore) {
            this.lastInputAtValue = this.now()
            this.handlers.onPointer({ x: pointer.x, y: pointer.y, at: this.lastInputAtValue })
          }
        }
      }
      const keys = this.driver.pressedInputs?.() ?? []
      const changed =
        keys.length !== this.lastKeys.length ||
        keys.some((key) => !this.lastKeys.includes(key))
      if (changed) {
        this.lastKeys = keys
        if (!ignore && keys.length > 0) {
          this.lastInputAtValue = this.now()
          this.handlers.onKeys(keys)
        }
      }
    } catch {
      // Polling must never crash the engine.
    }
  }
}
