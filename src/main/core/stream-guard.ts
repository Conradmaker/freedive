import type { Action } from '@shared/actions'
import { assessAction } from './risk'

const NON_DEDUP_TYPES = new Set<Action['type']>(['scroll', 'key', 'wait', 'move', 'say', 'annotate'])

/**
 * "＋" four times is four presses, as the prompt asks for: dropping them set a 9-minute timer to 6 and took five more
 * replies to mend (goal bench 12-22). A button that sends, deletes or pays is never pressed twice, and an unnamed
 * point cannot be told from a stutter. A switch pressed twice is stopped in the action loop, which knows its role.
 */
const mayRepeat = (action: Action): boolean =>
  NON_DEDUP_TYPES.has(action.type) ||
  (action.type === 'click' && (action.label !== undefined || action.element !== undefined) && assessAction(action).risk === 'safe')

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
    if (sig === this.lastSignature && !mayRepeat(action)) {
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
    // The same stutters are in the final plan: without them the two compare.
    const full = finalActions.filter((action, i) => i === 0 || mayRepeat(action) || JSON.stringify(action) !== JSON.stringify(finalActions[i - 1]))
    if (full.length <= this.emitted.length) return []
    for (let i = 0; i < this.emitted.length; i += 1) {
      if (JSON.stringify(full[i]) !== this.emitted[i]) {
        return []
      }
    }
    return full.slice(this.emitted.length)
  }

  get count(): number {
    return this.emitted.length
  }
}
