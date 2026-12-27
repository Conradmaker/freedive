import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Action } from '@shared/actions'
import type { EngineEvent, SessionPhase } from '@shared/events'
import type { RunRecord, RunStep } from '@shared/runs'
import { maskSecrets } from '../core/event-log'
import { parseKeyCombo } from '../core/risk'

const KEPT = 100
const STEPS = 60
const WORDS = 400
/** So many sentences begun before their end are remembered. */
const EARLY = 4
type ActionEvent = Extract<EngineEvent, { type: 'action' }>
/** Looking, waiting and talking change nothing on the screen. */
const NO_STEP = new Set<Action['type']>(['say', 'ask', 'done', 'wait', 'inspect', 'read', 'move'])

const BUSY = new Set<SessionPhase>(['thinking', 'acting', 'awaiting_approval', 'paused'])

const words = (text: string, max = WORDS): string => maskSecrets(text).replace(/\s+/g, ' ').trim().slice(0, max)

/** The step without what was typed; a single letter pressed is typing too. */
function kept(action: Action): Pick<RunStep, 'action' | 'chars'> {
  if (action.type === 'type') return { action: { type: 'type', text: '', ...(action.submit ? { submit: true } : {}) }, chars: [...action.text].length }
  if (action.type === 'key') {
    const combo = parseKeyCombo(action.keys)
    return !combo.hasModifier && [...combo.key].length <= 1 ? { action: { type: 'type', text: '' }, chars: 1 } : { action }
  }
  if (action.type === 'open-app') return { action: { type: 'open-app', app: words(action.app, 200) } }
  if (action.type === 'install-app') return { action: { type: 'install-app', app: words(action.app, 60), ...(action.from ? { from: words(action.from, 80) } : {}) } }
  if (action.type === 'annotate') return { action: { type: 'annotate', annotation: { ...action.annotation, ...('label' in action.annotation && action.annotation.label ? { label: words(action.annotation.label, 80) } : {}), ...('text' in action.annotation ? { text: words(action.annotation.text, 80) } : {}) } } as Action }
  return { action: 'label' in action && action.label ? { ...action, label: words(action.label, 80) } : action }
}

const newRun = (request: string, at: number): RunRecord => ({
  id: `run-${at.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
  at,
  ms: 0,
  request: words(request),
  end: 'unverified',
  allowed: 0,
  refused: 0,
  apps: [],
  steps: []
})

const squeezed = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** The control's kind and its field's name, for the next time the same is asked. */
const madeOf = (onto: ActionEvent['onto']): Pick<RunStep, 'field' | 'role' | 'on'> => ({
  ...(onto?.field ? { field: words(onto.field, 80) } : {}),
  ...(onto?.role ? { role: onto.role.slice(0, 40) } : {}),
  ...(onto?.on === undefined ? {} : { on: onto.on })
})

/**
 * What was asked and done, one entry a request, so that work done without asking can be looked up afterwards (affectUI
 * Agent / Activity). No pictures, no typed words, no window titles; it stays in `runs.json` beside the settings.
 */
export class RunHistory {
  private readonly path: string
  private runs: RunRecord[]
  private open: RunRecord | undefined
  private failed: string | undefined
  private dictating = false
  private busy = false
  /** The step being done now, and the question being waited on: since when. */
  private doing: { id: string; at: number } | undefined
  private askedAt: number | undefined
  /** What was done while the words were still being said, by turn: it belongs to the request they turn out to be. */
  private readonly early = new Map<string, Array<{ event: ActionEvent; app: string | undefined; began: number }>>()
  /** What was said last, and whether the request under way had been corrected before that. */
  private said: { text: string; at: number; steered: true | undefined } | undefined
  /** A request done beside the one under way, by its turn: an entry of its own. */
  private beside: { turnId: string; run: RunRecord } | undefined

  constructor(
    private readonly dir: string,
    private readonly frontApp: () => string | undefined = () => undefined
  ) {
    this.path = join(dir, 'runs.json')
    this.runs = this.read()
  }

  list(): RunRecord[] {
    return this.runs
  }

  note(event: EngineEvent): void {
    switch (event.type) {
      case 'transcript':
        // Dictated sentences are what was typed, not requests.
        if (event.role !== 'user' || !event.final || !event.text.trim() || this.dictating) return
        this.said = { text: event.text, at: event.at, steered: this.open?.steered }
        // Said while it runs, it corrects or answers this request. One that only cleared a mark never ended.
        if (this.open && this.busy) {
          if (squeezed(event.text) !== squeezed(this.open.request)) this.open.steered = true
          return
        }
        this.begin(event.text, event.at)
        return
      case 'session.queue':
        // It was no word on the request under way: that one is as it was before.
        if (this.said && (event.heard || event.beside !== undefined)) {
          if (this.open && this.said.at > this.open.at) this.open.steered = this.said.steered
          if (event.beside !== undefined) this.beside = { turnId: event.beside, run: newRun(this.said.text, this.said.at) }
          this.said = undefined
        }
        if (event.begins !== undefined) this.begin(event.begins, event.at)
        return
      case 'action': {
        if (event.status === 'executing') this.doing = { id: event.actionId, at: event.at }
        const early = this.early.get(event.turnId ?? '')
        const beside = this.beside && event.turnId === this.beside.turnId ? this.beside.run : undefined
        if ((!early && !beside && !this.open) || NO_STEP.has(event.action.type) || !['done', 'blocked', 'error'].includes(event.status)) return
        const app = event.action.type === 'open-app' ? words(event.action.app, 200) : this.frontApp()
        const began = this.doing?.id === event.actionId ? this.doing.at : event.at
        this.doing = undefined
        if (early) early.push({ event, app, began })
        else if (beside) this.aside(beside, event, began)
        else this.add(event, app, began)
        return
      }
      case 'session.earlyStart':
        if (!event.turnId) return
        if (event.phase === 'started') this.early.set(event.turnId, this.early.get(event.turnId) ?? [])
        else if (event.phase === 'committed') for (const { event: done, app, began } of this.early.get(event.turnId) ?? []) this.add(done, app, began)
        if (event.phase === 'committed' || event.phase === 'dropped') this.early.delete(event.turnId)
        // A page opened on half the words may still turn out to be the one that was meant.
        for (const old of [...this.early.keys()].slice(0, -EARLY)) this.early.delete(old)
        return
      case 'dictation':
        this.dictating = event.on
        this.open = undefined
        return
      case 'approval.request':
        this.askedAt = event.at
        return
      case 'approval.resolved':
        if (!this.open) return
        if (this.askedAt !== undefined && event.at > this.askedAt) this.open.waited = (this.open.waited ?? 0) + event.at - this.askedAt
        this.askedAt = undefined
        if (event.decision === 'allow') this.open.allowed += 1
        else this.open.refused += 1
        return
      case 'error':
        if (this.open) this.failed = event.code
        return
      case 'session.state':
        this.busy = BUSY.has(event.state)
        if (this.failed !== undefined && (event.state === 'idle' || event.state === 'error')) this.end(event.at, 'failed')
        return
      case 'session.done':
        this.end(event.at, this.failed === undefined ? (event.verification ?? 'unverified') : 'failed', event.summary)
        return
      default:
    }
  }

  private begin(request: string, at: number): void {
    if (this.failed !== undefined) this.end(at, 'failed')
    this.open = newRun(request, at)
  }

  /** Done and over with its last step; it touches no app. */
  private aside(run: RunRecord, event: ActionEvent, began: number): void {
    const missed = event.status !== 'done'
    run.steps.push({ ...kept(event.action), ...(missed ? { missed } : {}), from: Math.max(0, began - run.at), to: Math.max(0, event.at - run.at) })
    const done: RunRecord = { ...run, ms: Math.max(0, event.at - run.at), end: missed ? 'unverified' : 'verified' }
    this.runs = [done, ...this.runs.filter((one) => one.id !== run.id)].slice(0, KEPT)
    this.write()
  }

  /** One step more of the run under way; one that was done before the words were over began with it. */
  private add(event: ActionEvent, app: string | undefined, began: number): void {
    const run = this.open
    if (!run || run.steps.length >= STEPS) return
    const missed = event.status !== 'done'
    const [from, to] = [Math.max(0, began - run.at), Math.max(0, event.at - run.at)]
    const typed = event.action.type === 'type' ? event.action.text.trim() : ''
    // What came before the first step of a way that was walked was its beginning, done by rule.
    if (event.known && !missed) run.way = (run.way ?? run.steps.filter((step) => !step.missed).length) + 1
    run.steps.push({ ...kept(event.action), ...(typed.length > 1 && run.request.toLowerCase().includes(typed.toLowerCase()) ? { asked: typed } : {}), ...madeOf(event.onto), ...(missed ? { missed } : {}), ...(app ? { app } : {}), ...(to >= from ? { from, to } : {}) })
    if (app && !missed && !run.apps.includes(app)) run.apps.push(app)
    if (!missed) this.failed = undefined
  }

  forget(id: string): void {
    this.runs = this.runs.filter((run) => run.id !== id)
    this.write()
  }

  clear(): void {
    this.runs = []
    rmSync(this.path, { force: true })
    rmSync(`${this.path}.tmp`, { force: true })
  }

  private end(at: number, end: RunRecord['end'], summary?: string): void {
    const run = this.open
    const error = this.failed
    this.open = undefined
    this.failed = undefined
    this.doing = undefined
    this.askedAt = undefined
    if (!run) return
    const result = summary ? words(summary) : ''
    this.runs = [{ ...run, ms: Math.max(0, at - run.at), end, ...(result ? { result } : {}), ...(end === 'failed' && error ? { error } : {}) }, ...this.runs].slice(0, KEPT)
    this.write()
  }

  private read(): RunRecord[] {
    try {
      const saved: unknown = JSON.parse(readFileSync(this.path, 'utf8'))
      return Array.isArray(saved) ? saved.filter(isRun).slice(0, KEPT) : []
    } catch {
      // No file yet, or one that cannot be read: start over.
      return []
    }
  }

  private write(): void {
    try {
      mkdirSync(this.dir, { recursive: true, mode: 0o700 })
      writeFileSync(`${this.path}.tmp`, JSON.stringify(this.runs), { mode: 0o600 })
      renameSync(`${this.path}.tmp`, this.path)
    } catch {
      // A full or read-only disk must not disturb a run.
    }
  }
}

function isRun(one: unknown): one is RunRecord {
  const run = one as Partial<RunRecord> | null
  return typeof run === 'object' && run !== null && typeof run.id === 'string' && typeof run.at === 'number' && typeof run.request === 'string' && Array.isArray(run.steps) && Array.isArray(run.apps)
}
