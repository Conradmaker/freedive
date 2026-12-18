import type { Action } from '@shared/actions'
import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'
import { validateActionPlan } from './action-validation'

/**
 * Pull complete actions out of a `{"say": ..., "actions": [...]}` plan while
 * the model is still writing it, so the first click can run before the last
 * action is generated (freefall: "commands run as they stream").
 */
export class ActionStream {
  private text = ''
  private pos = -1
  private depth = 0
  private inString = false
  private escaped = false
  private objectStart = 0
  private count = 0
  private closed = false

  constructor(private readonly onAction: (action: Action) => void) {}

  /** The plan's `say` text, once its string has fully arrived. */
  get say(): string | undefined {
    const match = /"say"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(this.text)
    if (!match) return undefined
    try {
      return JSON.parse(`"${match[1]}"`) as string
    } catch {
      return undefined
    }
  }

  push(delta: string): void {
    this.text += delta
    if (this.pos < 0) {
      const start = /"actions"\s*:\s*\[/.exec(this.text)
      if (!start) return
      this.pos = start.index + start[0].length
    }
    for (; this.pos < this.text.length && !this.closed; this.pos += 1) {
      const ch = this.text[this.pos]
      if (this.inString) {
        if (this.escaped) this.escaped = false
        else if (ch === '\\') this.escaped = true
        else if (ch === '"') this.inString = false
      } else if (ch === '"') {
        this.inString = true
      } else if (ch === '{') {
        if (this.depth === 0) this.objectStart = this.pos
        this.depth += 1
      } else if (ch === '}') {
        this.depth -= 1
        if (this.depth === 0) this.emit(this.text.slice(this.objectStart, this.pos + 1))
      } else if (ch === ']' && this.depth === 0) {
        this.closed = true
      }
    }
  }

  private emit(json: string): void {
    if (this.count >= MAX_ACTIONS_PER_TURN) return
    let value: unknown
    try {
      // Strict structured output writes unused fields as null.
      value = JSON.parse(json, (_key, field: unknown) => (field === null ? undefined : field))
    } catch {
      return
    }
    const action = validateActionPlan({ actions: [value] }).actions[0]
    if (!action) return
    this.count += 1
    this.onAction(action)
  }
}

/**
 * A plan that fills while the model streams it. The action loop asks `has(i)`
 * and waits for action i until the provider finishes.
 */
export class LivePlan {
  readonly actions: Action[] = []
  /** Resolves when the first streamed action arrives. */
  readonly started: Promise<void>
  private readonly parser = new ActionStream((action) => {
    this.actions.push(action)
    this.wake()
  })
  private ended = false
  private waiters: Array<() => void> = []
  private markStarted!: () => void

  constructor() {
    this.started = new Promise((resolve) => (this.markStarted = resolve))
  }

  get say(): string | undefined {
    return this.parser.say
  }

  push(delta: string): void {
    this.parser.push(delta)
  }

  /**
   * Finish with the provider's full plan; what the stream missed at the end is
   * appended. If the two disagree, what already ran stands and the next step
   * replans: an action is never run twice (Freefall 0.2.0).
   */
  end(final: readonly Action[] = []): void {
    const ranAsPlanned = this.actions.every((action, i) => JSON.stringify(action) === JSON.stringify(final[i]))
    if (ranAsPlanned) this.actions.push(...final.slice(this.actions.length))
    this.ended = true
    this.wake()
  }

  async has(index: number): Promise<boolean> {
    while (index >= this.actions.length && !this.ended) {
      await new Promise<void>((resolve) => this.waiters.push(resolve))
    }
    return index < this.actions.length
  }

  private wake(): void {
    if (this.actions.length > 0) this.markStarted()
    const waiters = this.waiters
    this.waiters = []
    waiters.forEach((resolve) => resolve())
  }
}
