import type { OperationProgress, Rect } from '@shared/bridge'
import type { Point } from '@shared/actions'
import { displayPoint } from '../core/coordinates'
import { requiresWindow } from '../core/windows-input'

/** Share the driver's exact pixel, then translate it into the taskbar-free overlay. */
export function operationMarker(point: Point, display: { bounds: Rect; workArea: Rect; scaleFactor: number }): Point {
  const pixel = displayPoint(point.x, point.y, display)
  const { workArea, scaleFactor } = display
  const x = pixel.x / scaleFactor - workArea.x
  const y = pixel.y / scaleFactor - workArea.y
  if (!(x >= 0 && y >= 0 && x < workArea.width && y < workArea.height)) {
    throw new Error('Target is outside the work area')
  }
  return { x, y }
}

type Step = Omit<OperationProgress, 'id' | 'stage'>
type Target = () => boolean

interface Controls {
  shortcuts: {
    register(key: string, callback: () => void): boolean
    unregister(key: string): void
    isRegistered(key: string): boolean
  }
  capture(): Target | null
  visible(): boolean
  show(progress?: OperationProgress): void
  stop(reason: string): void
}

export class WindowsOperations {
  private escape = false
  private serial = 0
  private target?: Target
  private guard?: Target
  private watch?: ReturnType<typeof setInterval>
  private pending?: { id: number; finish(error?: string): void }

  constructor(private readonly controls: Controls) {}

  setActive(active: boolean): void {
    const { shortcuts } = this.controls
    if (active) {
      if (!this.escape) {
        try {
          this.escape = shortcuts.register('Escape', () => this.cancel('escape'))
        } catch {
          this.escape = false
        }
      }
      return
    }
    this.pending?.finish('Operation cancelled')
    this.target = undefined
    this.guard = undefined
    clearInterval(this.watch)
    this.watch = undefined
    if (this.escape) {
      this.escape = false
      shortcuts.unregister('Escape')
      this.controls.show()
    }
  }

  cancel(reason: string): void {
    if (!this.escape) return
    this.setActive(false)
    this.controls.stop(reason)
  }

  private intact(): boolean {
    return this.escape && this.controls.shortcuts.isRegistered('Escape') &&
      this.controls.visible() && (!this.target || this.target())
  }

  ready(id: number, preparePointer?: () => void): boolean {
    if (!(id > 0 && this.pending?.id === id && this.intact())) return false
    try {
      preparePointer?.()
    } catch {
      this.pending.finish('Cancel button unavailable')
      return false
    }
    this.pending.finish()
    return true
  }

  private waitFor(id: number, signal: AbortSignal, target: boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted()
      if (this.pending) throw new Error('Another operation is waiting')
      const { shortcuts } = this.controls
      let armed = false
      const finish = (error?: string): void => {
        if (this.pending?.finish !== finish) return
        this.pending = undefined
        clearTimeout(timer)
        signal.removeEventListener('abort', cancel)
        if (armed) shortcuts.unregister('F8')
        if (error) reject(new Error(error))
        else resolve()
      }
      const cancel = () => finish('Operation cancelled')
      const timer = setTimeout(() => finish(target ? 'F8 confirmation expired' : 'Overlay unavailable'), target ? 30_000 : 5000)
      signal.addEventListener('abort', cancel, { once: true })
      this.pending = { id, finish }
      if (!target) return
      try {
        armed = shortcuts.register('F8', () => {
          if (this.pending?.finish !== finish) return
          try {
            const selected = this.target ?? this.controls.capture()
            if (!selected || !selected() || !this.intact()) return finish('Select an application window outside Freedive')
            this.target = selected
            this.guard = () => !signal.aborted && selected === this.target && this.intact()
            finish()
          } catch {
            finish('Could not verify the target window')
          }
        })
      } catch {
        armed = false
      }
      if (!armed) finish('F8 is unavailable')
    })
  }

  private async paint(step: Step, stage: OperationProgress['stage'], signal: AbortSignal): Promise<void> {
    const id = ++this.serial
    const painted = this.waitFor(id, signal, false)
    try {
      this.controls.show({ ...step, stage, id })
    } catch (error) {
      this.pending?.finish(error instanceof Error ? error.message : 'Overlay unavailable')
    }
    await painted
    signal.throwIfAborted()
    if (!this.intact()) throw new Error('Operation controls or target unavailable')
    if (!this.watch) {
      this.watch = setInterval(() => {
        if (!this.intact()) this.cancel('operation interrupted')
      }, 75)
    }
  }

  async beforeStep(step: Step, signal: AbortSignal): Promise<Target | undefined> {
    signal.throwIfAborted()
    if (!this.escape || !this.controls.shortcuts.isRegistered('Escape')) throw new Error('Escape is unavailable')
    if (this.target && !this.target()) throw new Error('Target window changed')
    const needsTarget = step.mode === 'drive' && requiresWindow(step.action)
    if (needsTarget && (!this.target || step.point || step.action === 'click')) {
      await this.paint(step, 'target', signal)
      // A duplicate frame receipt cannot acknowledge a physical keypress.
      await this.waitFor(-1, signal, true)
      signal.throwIfAborted()
    }
    await this.paint(step, 'running', signal)
    if (needsTarget && !this.target) throw new Error('Target window unavailable')
    return this.guard
  }
}
