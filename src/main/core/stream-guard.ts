import type { Action } from '@shared/actions'

const NON_DEDUP_TYPES = new Set<Action['type']>(['scroll', 'key', 'wait', 'move', 'say', 'annotate'])

/**
 * Guards streamed action deltas against duplicate or diverged emissions
 * (adapted from Freefall `brain/stream_guard.py`).
 *
 * - Rejects immediate back-to-back duplicate click/type/open-app/done actions
 *   caused by stream replays or model stutter.
 * - Reconciles the final parsed plan against what was already streamed so
 *   diverged plans never re-run already-dispatched actions.
 */
export class StreamGuard {
  private readonly emitted: string[] = []
  private lastSignature = ''

  /** Returns true when a streamed action is safe to emit; false when it is a duplicate stutter. */
  accept(action: Action): boolean {
    const sig = JSON.stringify(action)
    if (!NON_DEDUP_TYPES.has(action.type) && sig === this.lastSignature) {
      return false
    }
    this.emitted.push(sig)
    this.lastSignature = sig
    return true
  }

  /**
   * Returns only the tail of `finalActions` that has not yet been emitted,
   * or `[]` when the final plan diverged from the streamed prefix.
   */
  reconcile(finalActions: readonly Action[]): Action[] {
    if (finalActions.length <= this.emitted.length) return []
    for (let i = 0; i < this.emitted.length; i += 1) {
      if (JSON.stringify(finalActions[i]) !== this.emitted[i]) {
        return []
      }
    }
    return finalActions.slice(this.emitted.length)
  }

  get count(): number {
    return this.emitted.length
  }
}
