import type { Action } from '@shared/actions'
import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'
import { validateActionPlan } from './action-validation'
import { StreamGuard } from './stream-guard'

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
  private sayEmitted = false

  constructor(
    private readonly onAction: (action: Action) => void,
    private readonly onSay?: (say: string) => void
  ) {}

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

  /** Find `"actions" : [` outside of JSON string values (so `"say": "running \"actions\": [...]"` cannot fool it). */
  private findActionsArrayStart(): number {
    let i = 0
    let depth = 0
    let inStr = false
    let esc = false
    let strStart = -1
    const src = this.text
    while (i < src.length) {
      const ch = src[i]!
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') {
          inStr = false
          // Check if this top-level object key (depth === 1) is `"actions"` followed by `: [`
          if (depth === 1 && src.slice(strStart + 1, i) === 'actions') {
            let j = i + 1
            while (j < src.length && /\s/.test(src[j]!)) j += 1
            if (src[j] === ':') {
              j += 1
              while (j < src.length && /\s/.test(src[j]!)) j += 1
              if (src[j] === '[') return j + 1
            }
          }
        }
      } else if (ch === '"') {
        inStr = true
        strStart = i
      } else if (ch === '{') {
        depth += 1
      } else if (ch === '}') {
        depth = Math.max(0, depth - 1)
      }
      i += 1
    }
    return -1
  }

  push(delta: string): void {
    this.text += delta
    if (this.onSay && !this.sayEmitted) {
      const spoken = this.say
      if (spoken !== undefined) {
        this.sayEmitted = true
        this.onSay(spoken)
      }
    }
    if (this.pos < 0) {
      const start = this.findActionsArrayStart()
      if (start < 0) return
      this.pos = start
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
  private readonly guard = new StreamGuard()
  private readonly parser: ActionStream
  private ended = false
  private waiters: Array<() => void> = []
  private markStarted!: () => void

  constructor(onSay?: (say: string) => void) {
    this.parser = new ActionStream((action) => {
      if (!this.guard.accept(action)) return
      this.actions.push(action)
      this.wake()
    }, onSay)
    this.started = new Promise((resolve) => (this.markStarted = resolve))
  }

  get say(): string | undefined {
    return this.parser.say
  }

  get isEnded(): boolean {
    return this.ended
  }

  push(delta: string): void {
    this.parser.push(delta)
  }

  /**
   * Finish with the provider's full plan; what the stream missed at the end is
   * appended via StreamGuard. If the two disagree, what already ran stands and
   * the next step replans: an action is never run twice (Freefall 0.2.0).
   */
  end(final: readonly Action[] = []): void {
    const tail = this.guard.reconcile(final)
    if (tail.length > 0) this.actions.push(...tail)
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
