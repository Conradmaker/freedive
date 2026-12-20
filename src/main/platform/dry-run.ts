import type { Action } from '@shared/actions'
import type { DispatchContext, DispatchResult } from '../core/orchestrator'
import type { PlatformDriver } from './types'

/**
 * Records actions without injecting any OS input. Used for dry-run mode, tests
 * and self-test scenarios, and as a guarded fallback when native drivers fail.
 */
export class DryRunDriver implements PlatformDriver {
  readonly id: string
  readonly label: string
  readonly available = true
  readonly executed: Array<{ action: Action; dryRun: boolean }> = []
  releaseCalls = 0
  private pointer: { x: number; y: number } = { x: 0, y: 0 }

  constructor(id = 'dry-run', label = 'Dry-run (no input injected)') {
    this.id = id
    this.label = label
  }

  async execute(action: Action, ctx: DispatchContext): Promise<DispatchResult> {
    this.executed.push({ action, dryRun: ctx.dryRun })
    if (action.type === 'wait') {
      const waitMs = Math.min(action.ms, 200)
      if (waitMs > 0 && !ctx.signal.aborted) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, waitMs)
          ctx.signal.addEventListener('abort', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
    }
    if (action.type === 'click' || action.type === 'move' || action.type === 'double-click' || action.type === 'triple-click' || action.type === 'right-click') {
      this.pointer = {
        x: ctx.display.bounds.x + (action.x / 1000) * ctx.display.bounds.width,
        y: ctx.display.bounds.y + (action.y / 1000) * ctx.display.bounds.height
      }
      ctx.onAnchor(this.pointer)
    }
    return {
      ok: true,
      detail: ctx.dryRun ? 'Dry run: input not injected' : 'Recorded by dry-run driver'
    }
  }

  async releaseKeys(): Promise<void> {
    this.releaseCalls += 1
  }

  pointerPosition(): { x: number; y: number } {
    return this.pointer
  }

  pressedInputs(): string[] {
    return []
  }

  isSecureFieldFocused(): boolean {
    return false
  }
}
