import type { Action } from '@shared/actions'
import { MAX_ACTIONS_PER_TURN, typedActions } from '@shared/action-schema'
import { onlyNamesTheLast, validateActionPlan } from './action-validation'
import { StreamGuard } from './stream-guard'

/**
 * Pull complete actions out of a `{"actions": [...], "say": ...}` plan while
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
  /** The last action as it was written. */
  private last: unknown
  private count = 0
  private closed = false
  private sayEmitted = false

  constructor(
    private readonly onAction: (action: Action) => void,
    private readonly onSay?: (say: string) => void
  ) {}

  /**
   * The plan's top-level `say` text, once its JSON string has fully arrived.
   * Scans top-level JSON structure (depth === 1) so nested `"say":` text inside
   * a `type.text` payload can never be mistaken for the plan's spoken reply.
   */
  get say(): string | undefined {
    return this.topLevelText('say')
  }

  /** The plan's top-level `note` (facts for the next steps), once it has fully arrived. */
  get note(): string | undefined {
    return this.topLevelText('note')
  }

  private topLevelText(name: string): string | undefined {
    const src = this.text
    let i = 0
    let depth = 0
    let inStr = false
    let esc = false
    let strStart = -1
    let rootStarted = false
    while (i < src.length) {
      const ch = src[i]!
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') {
          inStr = false
          if (rootStarted && depth === 1 && src.slice(strStart + 1, i) === name) {
            let j = i + 1
            while (j < src.length && /\s/.test(src[j]!)) j += 1
            if (src[j] === ':') {
              j += 1
              while (j < src.length && /\s/.test(src[j]!)) j += 1
              if (src[j] === '"') {
                // Scan until the closing quote of that string.
                let k = j + 1
                let valEsc = false
                while (k < src.length) {
                  const vch = src[k]!
                  if (valEsc) valEsc = false
                  else if (vch === '\\') valEsc = true
                  else if (vch === '"') {
                    try {
                      return JSON.parse(src.slice(j, k + 1)) as string
                    } catch {
                      return undefined
                    }
                  }
                  k += 1
                }
                return undefined
              }
            }
          }
        }
      } else if (ch === '"') {
        if (rootStarted) {
          inStr = true
          strStart = i
        }
      } else if (ch === '{') {
        rootStarted = true
        depth += 1
      } else if (ch === '}') {
        if (rootStarted) {
          depth = Math.max(0, depth - 1)
          if (depth === 0) rootStarted = false
        }
      }
      i += 1
    }
    return undefined
  }

  /**
   * Find `"actions" : [` outside of JSON string values (so `"say": "running \"actions\": [...]"`
   * cannot fool it, and leading prose before the JSON root object is ignored).
   */
  private findActionsArrayStart(): number {
    let i = 0
    let depth = 0
    let inStr = false
    let esc = false
    let strStart = -1
    let rootStarted = false
    const src = this.text
    while (i < src.length) {
      const ch = src[i]!
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') {
          inStr = false
          // Check if this top-level object key (depth === 1) is `"actions"` followed by `: [`
          if (rootStarted && depth === 1 && src.slice(strStart + 1, i) === 'actions') {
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
        if (rootStarted) {
          inStr = true
          strStart = i
        }
      } else if (ch === '{') {
        rootStarted = true
        depth += 1
      } else if (ch === '}') {
        if (rootStarted) {
          depth = Math.max(0, depth - 1)
          if (depth === 0) rootStarted = false
        }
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
        // {"type":"drag",…}}: one too many closes nothing. Counted, it made {"element":11} of the next drag a click (gemma4:31b, 12-24).
        if (this.depth === 0) continue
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
      this.closed = true
      return
    }
    if (onlyNamesTheLast(this.last, value)) return
    this.last = value
    const action = validateActionPlan(typedActions({ actions: [value] })).actions[0]
    if (!action) {
      // What follows was written on top of it: "Done" was pressed although none of the drags before it could run (TASK-65).
      // A mark that cannot be drawn changes nothing.
      if ((value as { type?: unknown } | null)?.type !== 'annotate') this.closed = true
      return
    }
    this.count += 1
    this.onAction(action)
  }
}

/** Before the click these change nothing on the screen, and after it they come too late. */
const ONLY_SHOWS = new Set<Action['type']>(['say', 'annotate', 'move', 'wait'])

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
  private opening: ((action: Action) => boolean) | undefined
  private shut = false
  private other = false
  private waiters: Array<() => void> = []
  private markStarted!: () => void

  /** `settle`: what a reply leaves to Freedive (a sum) is put in as an action comes in. */
  constructor(onSay?: (say: string) => void, private readonly settle: (action: Action) => Action = (action) => action) {
    this.parser = new ActionStream((action) => {
      if (!this.guard.accept(action)) return
      this.take(action)
      this.wake()
    }, onSay)
    this.started = new Promise((resolve) => (this.markStarted = resolve))
  }

  get say(): string | undefined {
    return this.parser.say
  }

  get note(): string | undefined {
    return this.parser.note
  }

  get isEnded(): boolean {
    return this.ended
  }

  push(delta: string): void {
    this.parser.push(delta)
  }

  /**
   * A click that a quicker model chose goes first, and the reply still being written goes on from it: its own `same` click is
   * left out, and what only the brain knows stays, the next steps or what the page it opens will be called. A reply that
   * begins with anything else had something else in mind: none of it runs.
   */
  lead(click: Action, same: (action: Action) => boolean): void {
    const written = this.actions.splice(0)
    this.actions.push(click)
    this.opening = same
    for (const action of written) this.take(action)
    this.wake()
  }

  /** The reply began with something else than the click it was given to follow. */
  get isOther(): boolean {
    return this.other
  }

  /** End here with this action, whatever else is being written. */
  finish(action: Action): void {
    this.actions.push(action)
    this.shut = true
    this.ended = true
    this.wake()
  }

  /** The note stood before the first action: what is done was chosen with it in mind. */
  get noteFirst(): boolean {
    return this.thought
  }
  private thought = false

  private take(written: Action): void {
    if (this.shut) return
    if (this.actions.length === 0) this.thought = this.note !== undefined
    const action = this.settle(written)
    if (!this.opening) {
      this.actions.push(action)
      return
    }
    if (ONLY_SHOWS.has(action.type)) return
    if (!this.opening(action)) this.other = this.shut = this.ended = true
    this.opening = undefined
  }

  /**
   * Finish with the provider's full plan; what the stream missed at the end is
   * appended via StreamGuard. If the two disagree, what already ran stands and
   * the next step replans: an action is never run twice (Freefall 0.2.0).
   */
  end(final: readonly Action[] = []): void {
    const tail = this.guard.reconcile(final)
    for (const action of tail) this.take(action)
    this.ended = true
    this.wake()
  }

  /** The reply's note, waited for to its end when it was not written first. */
  async noted(): Promise<string | undefined> {
    while (this.note === undefined && !this.ended) await new Promise<void>((resolve) => this.waiters.push(resolve))
    return this.note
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
