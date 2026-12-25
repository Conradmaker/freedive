import type { MemoryFact } from '@shared/facts'
import { applyChanges, changesIn, factsPrompt, forgetFacts, habitsIn, mayTell, MOST_HEARD, toldOutright, withFact, withHabits, withoutPlaces, type Heard } from './facts'

export interface MemoryKeeperDeps {
  enabled(): boolean
  facts(): readonly MemoryFact[]
  save(facts: MemoryFact[]): void
  /** One question to the brain in use, by a call of its own; undefined when it cannot be asked now. */
  ask(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string | undefined>
  /** What was asked for lately and went well (`run-history.ts`). */
  requests?(): ReadonlyArray<{ text: string; at: number }>
  /** Habits they had forgotten in Settings: "maps:navermap". */
  droppedHabits?(): readonly string[]
  now?(): number
}

/** Quiet for this long after the last request: then nobody waits for the brain. */
const QUIET_MS = 2_500
/** More is not asked in a day; what is told outright is kept without asking. */
const ASKS_A_DAY = 60
const TRIES = 3

/**
 * Keeps the memory beside the work, never in it. A request calls `heard` (a look at the words, some microseconds) and `hold`; when it
 * is over it calls `rest`, and only after a quiet moment are the words that were put aside looked at. The next word the person says
 * calls it off, and what was left is taken up in the next quiet moment.
 */
export class MemoryKeeper {
  private waiting: Array<Heard & { tries: number }> = []
  /** Kept before the model was asked: which fact came from which words. */
  private readonly raw = new Map<string, string>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private asking: AbortController | undefined
  private day = { day: 0, asks: 0 }
  /** Kept, and not on disk yet: writing waits for the quiet as well. */
  private unsaved: readonly MemoryFact[] | undefined

  constructor(
    private readonly deps: MemoryKeeperDeps,
    private readonly quietMs = QUIET_MS
  ) {}

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  /** What is remembered now, what was only just said included. */
  facts(): readonly MemoryFact[] {
    return this.unsaved ?? this.deps.facts()
  }

  /** Something to remember that is certain already. */
  keep(fact: MemoryFact): boolean {
    if (!this.deps.enabled()) return false
    this.unsaved = withFact(this.facts(), fact)
    return true
  }

  forget(query: string): number {
    const { next, removed } = forgetFacts(this.facts(), query)
    if (removed > 0) this.unsaved = next
    return removed
  }

  /** The person changed the list in Settings: that is what counts now. */
  edited(): void {
    this.hold()
    this.unsaved = undefined
    this.raw.clear()
  }

  /** The app closes. */
  close(): void {
    this.hold()
    this.flush()
  }

  /** To disk. */
  private flush(): void {
    const facts = this.unsaved
    this.unsaved = undefined
    if (facts && facts !== this.deps.facts()) this.deps.save([...facts])
  }

  /** What is still to be looked at. */
  get pending(): number {
    return this.waiting.length
  }

  /** Something the person said. `asked` is Freedive's question when it answers one. True when something of it is kept already. */
  heard(said: string, asked?: string): boolean {
    if (!this.deps.enabled() || !mayTell(said, asked)) return false
    const now = this.now()
    this.waiting = [...this.waiting.filter((one) => one.said !== said), { said, ...(asked ? { asked } : {}), at: now, tries: 0 }].slice(-MOST_HEARD)
    const { facts, left } = toldOutright(said, now)
    if (facts.length === 0 && left.length === 0) return false
    for (const fact of facts) this.raw.set(fact.id, said)
    this.unsaved = facts.reduce(withFact, withoutPlaces(this.facts(), left))
    return true
  }

  /** Work begins, or the person starts to speak: their request goes first. */
  hold(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.asking?.abort()
    this.asking = undefined
  }

  /** The work is over: look at what was put aside once it has been quiet for a moment. */
  rest(): void {
    this.hold()
    if (!this.deps.enabled()) this.waiting = []
    this.timer = setTimeout(() => void this.work(), this.quietMs)
    ;(this.timer as { unref?: () => void }).unref?.()
  }

  /** What `rest` does after its moment; by itself for tests and benches. */
  async work(): Promise<void> {
    this.timer = undefined
    if (!this.deps.enabled()) return this.flush()
    const requests = this.deps.requests?.()
    if (requests && requests.length > 0) this.unsaved = withHabits(this.facts(), habitsIn(requests, this.now()), new Set(this.deps.droppedHabits?.() ?? []))
    this.flush()
    const batch = this.waiting
    const day = Math.floor(this.now() / 86_400_000)
    if (this.day.day !== day) this.day = { day, asks: 0 }
    if (batch.length === 0 || this.day.asks >= ASKS_A_DAY) return
    const asking = new AbortController()
    this.asking = asking
    this.day.asks += 1
    const known = this.facts().filter((fact) => !batch.some((one) => one.said === this.raw.get(fact.id)))
    let reply: string | undefined
    try {
      reply = await this.deps.ask(factsPrompt(batch, known, this.now()), asking.signal)
    } catch {
      reply = undefined
    }
    if (this.asking === asking) this.asking = undefined
    if (asking.signal.aborted) return
    if (reply === undefined) {
      // Asked again in the next quiet moment, but not for ever.
      for (const one of batch) one.tries += 1
      this.waiting = this.waiting.filter((one) => one.tries < TRIES)
      return
    }
    this.waiting = this.waiting.filter((one) => !batch.includes(one))
    const changes = changesIn(reply, batch, this.facts(), this.now())
    if (changes.length > 0 && this.deps.enabled()) this.unsaved = applyChanges(this.facts(), changes, this.raw, this.now())
    this.flush()
    for (const [id, said] of this.raw) if (batch.some((one) => one.said === said)) this.raw.delete(id)
  }

  /** Everything that was put aside is let go ("forget everything", the switch turned off). */
  clear(): void {
    this.hold()
    this.waiting = []
    this.raw.clear()
    this.flush()
  }
}
