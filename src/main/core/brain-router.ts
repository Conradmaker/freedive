import type { BrainRouting } from '@shared/settings-v2'

/**
 * Which connected brain takes the next step, when the person lets Freedive choose (settings `brainRouting`).
 *
 * - 'fixed' (default): the chosen brain only. Another company's model never sees the screen unasked (Opensky).
 * - 'backup': the chosen brain, and the next connected one when it fails (plan used up, signed out, no answer).
 * - 'fastest': the quickest connected brain, by what it measured on this computer, with the same backup.
 *
 * Pure: the controller says which brains are connected and feeds in how each call went.
 */

/**
 * Time to the first action before this computer has numbers of its own (ms, TASK-55 and TASK-56 goal bench).
 * A brain that is not listed comes after these until it has been used.
 */
const EXPECTED_MS: Readonly<Record<string, number>> = {
  'cli-claude': 1650,
  'cli-codex': 1950,
  'cli-antigravity': 2650
}
const UNMEASURED_MS = 4000
const REMEMBERED = 9
/** Fewer own measurements than this say little: one slow start is not a slow brain. */
const ENOUGH = 3
/** Another brain takes over only when it is clearly quicker: changing costs a cold start. */
const CLEARLY_FASTER = 0.8

/** How long a brain that failed this way is left alone (ms). */
export function restAfter(code: string): number {
  switch (code) {
    // A used-up plan comes back in hours, a rate limit in a minute: look again after ten.
    case 'provider-rate':
      return 10 * 60_000
    // Only the person can fix these; a settings change clears them (`forgive`).
    case 'provider-auth':
    case 'provider-model':
    case 'provider-vision':
      return 60 * 60_000
    default:
      return 60_000
  }
}

export class BrainRouter {
  private readonly times = new Map<string, number[]>()
  private readonly restingUntil = new Map<string, number>()

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** A call that answered: how long until its first action. */
  answered(providerId: string, ms: number): void {
    this.restingUntil.delete(providerId)
    if (!Number.isFinite(ms) || ms <= 0) return
    const kept = this.times.get(providerId) ?? []
    kept.push(ms)
    this.times.set(providerId, kept.slice(-REMEMBERED))
  }

  failed(providerId: string, code: string): void {
    this.restingUntil.set(providerId, this.now() + restAfter(code))
  }

  /** The person changed something (signed in, another model): what failed before says nothing now. */
  forgive(providerId?: string): void {
    if (providerId === undefined) this.restingUntil.clear()
    else this.restingUntil.delete(providerId)
  }

  isResting(providerId: string): boolean {
    return (this.restingUntil.get(providerId) ?? 0) > this.now()
  }

  /** Middle of the last calls here, or what is known of this brain in general. */
  expectedMs(providerId: string): number {
    const own = this.times.get(providerId) ?? []
    if (own.length < ENOUGH) return EXPECTED_MS[providerId] ?? UNMEASURED_MS
    return [...own].sort((a, b) => a - b)[Math.floor(own.length / 2)]!
  }

  /**
   * The brain for the next request. `connected`: brains that are ready to use, the chosen one included or not.
   * `current`: the one used last, kept unless another is clearly faster.
   */
  pick(input: { routing: BrainRouting; chosen: string; connected: readonly string[]; current?: string }): string {
    const { routing, chosen, connected, current } = input
    if (routing === 'fixed') return chosen
    const usable = connected.filter((id) => !this.isResting(id))
    if (routing === 'backup') {
      if (!this.isResting(chosen)) return chosen
      return this.quickest(usable.filter((id) => id !== chosen)) ?? chosen
    }
    // The chosen brain takes part even before its check has come back.
    const field = this.isResting(chosen) || usable.includes(chosen) ? usable : [chosen, ...usable]
    const best = this.quickest(field)
    if (best === undefined) return chosen
    const stay = current !== undefined && field.includes(current) ? current : field.includes(chosen) ? chosen : best
    return this.expectedMs(best) < this.expectedMs(stay) * CLEARLY_FASTER ? best : stay
  }

  /** After `failed`: who takes over this very step, or undefined when nobody is left. `tried`: brains it went through. */
  next(input: { routing: BrainRouting; connected: readonly string[]; tried: readonly string[] }): string | undefined {
    if (input.routing === 'fixed') return undefined
    return this.quickest(input.connected.filter((id) => !input.tried.includes(id) && !this.isResting(id)))
  }

  private quickest(ids: readonly string[]): string | undefined {
    return [...ids].sort((a, b) => this.expectedMs(a) - this.expectedMs(b))[0]
  }
}
