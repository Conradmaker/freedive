// Resident Codex connection over `codex app-server` (JSON-RPC, one JSON object per line).
// `codex exec` starts a process, loads the person's whole Codex setup (MCP servers, hooks)
// and opens a thread for every step: 7-18 s a step on codex-cli 0.172. Here one process
// stays up while Codex is the active provider, with hooks and MCP servers off, and a thread
// serves a few steps before the next one (already opened and primed) takes over.
// Measured on a ChatGPT plan, 1280 px JPEG: first turn on a fresh thread ~5.8 s (2026-12-20); later turns, first
// action p50 1.6-1.8 s with gpt-6-luna on the normal tier (2026-12-22).
import { createHash } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { picturesOf, type FramePayload } from '@shared/provider'
import { childAsAcp, type AcpChild } from './antigravity-acp'
import { runCli, spawnCliChild } from './cli-runner'
import { dropTempDir, sanitizeCliError } from './common'

/** A resident process stays this long after its last step, then exits. */
export const CODEX_IDLE_TIMEOUT_MS = 30 * 60_000
/** A codex that does not answer `initialize` in time is treated as having no app-server. */
export const CODEX_INIT_TIMEOUT_MS = 15_000
/** Steps one thread serves before the next takes over (each step adds a screenshot to its context). */
export const CODEX_TURNS_PER_THREAD = 6

/**
 * Codex features that would let a planning turn act or reach out, or that add start-up
 * work; all off. `hooks` alone cost ~3.7 s a turn with an ordinary user setup.
 */
export const CODEX_DISABLED_FEATURES = [
  'hooks',
  'shell_tool',
  'unified_exec',
  'apps',
  'plugins',
  'memories',
  'browser_use',
  'computer_use',
  'image_generation',
  'multi_agent',
  'goals'
] as const

export function buildCodexAppServerArgs(): string[] {
  return ['app-server', ...CODEX_DISABLED_FEATURES.flatMap((feature) => ['--disable', feature]), '-c', 'web_search="disabled"']
}

/** Thrown when `codex app-server` cannot start or answer `initialize` (older codex, missing binary). */
export class CodexAppServerUnavailableError extends Error {}

export interface CodexTurnInput {
  text: string
  /** Static rulebook sent once per resident thread; omitted on turns 2..N when unchanged. */
  systemPrompt?: string
  /** Dynamic per-step prompt used on turns 2..N of the same thread. */
  userPrompt?: string
  frame?: FramePayload
  outputSchema?: unknown
  signal: AbortSignal
  timeoutMs: number
  onText?: (delta: string) => void
}

export interface CodexTurnResult {
  text: string
  usage?: { inputTokens?: number; outputTokens?: number }
}

export interface McpServerEntry {
  name: string
  enabled?: boolean
  transport?: { url?: unknown }
}

/**
 * Thread config that turns off each MCP server the person enabled for Codex. Codex merges
 * this over their config.toml; `{enabled:false}` alone fails its transport check, so each
 * entry keeps a transport of its own kind.
 */
export function mcpServersOff(servers: McpServerEntry[]): Record<string, unknown> {
  const config: Record<string, unknown> = {}
  for (const server of servers) {
    if (!server.enabled || typeof server.name !== 'string') continue
    const url = server.transport?.url
    config[`mcp_servers.${server.name}`] =
      typeof url === 'string' ? { url, enabled: false } : { command: 'false', enabled: false }
  }
  return config
}

export interface CodexAppServerOptions {
  spawn: () => AcpChild
  cwd: string
  model?: string
  effort?: string
  /**
   * Service tier asked for each turn ("priority": ChatGPT's Fast tier, faster replies for more of the plan's
   * usage; Opensky's Fast setting). Sent only when the live model catalog lists it for the model in use.
   */
  serviceTier?: string
  /** When no model is chosen: the first of these the plan's live catalog lists (else Codex's own default). */
  defaultModels?: readonly string[]
  /** MCP servers to turn off in every thread (from `codex mcp list --json`). */
  mcpServers?: () => Promise<McpServerEntry[]>
  idleTimeoutMs?: number
  initTimeoutMs?: number
  turnsPerThread?: number
  secondAskMs?: number
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

interface ThreadSlot {
  id: string
  turns: number
  lastSystemPrompt?: string
  lastFrameHash?: string
  /** Its last turn was stopped: the next one says so, so the model does not carry the old request on. */
  interrupted?: boolean
}

interface SpareThread {
  opening: Promise<ThreadSlot>
  /** Set once it is open and primed. */
  ready?: ThreadSlot
}

const UNCHANGED_FRAME_NOTE =
  'Fresh screenshot is unchanged from the previous image in this thread.\n\n'
const INTERRUPTED_NOTE = 'The previous request in this thread was cancelled before it finished: answer only the request below.\n\n'

/**
 * How long a stopped turn may take to end before its thread cannot be asked again (it takes no new turn until
 * then; measured 1–4 ms).
 */
export const CODEX_INTERRUPT_DRAIN_MS = 1500

/**
 * Primed threads kept ready. A stopped turn's thread is left for one (see `turn`), and stops come close
 * together: a plan asked at a pause is dropped when a word pick answers first, then the next request's pause plan
 * is dropped for a misheard word ("…loop" / "…look"), while a new thread takes 2.5–3.5 s to open and prime.
 * Live voice test 12-21 (last sound to first action, p50): English model click 2.65 s with two spares (the third
 * request found none ready and asked the stopped thread again), 1.78 s with three; Korean 1.69 s.
 */
export const CODEX_SPARE_THREADS = 3

/**
 * With no word by now, the same step is asked on a primed spare too, and the first to speak is taken. Of 213 steps
 * measured live, 95% had begun by 4.4 s and five had not by 6 s; two of those said nothing for 33-34 s (TASK-62), so it
 * costs about one step in forty. Higher efforts think that long as a matter of course: they are left alone.
 */
export const CODEX_SECOND_ASK_MS = 6000
/** Asked on this many threads at most, one more for each such silence. */
const CODEX_MOST_ASKS = 3
const SPARE_LOOK_MS = 500
const QUICK_EFFORTS = new Set(['none', 'minimal', 'low', 'medium'])

function frameHash(frame: FramePayload | undefined): string | undefined {
  // With a close-up beside it the picture is never "the same as before".
  if (!frame?.dataBase64 || frame.closeUp) return undefined
  const digest = createHash('sha1').update(frame.dataBase64).digest('base64url')
  return `${frame.mimeType}:${frame.width}x${frame.height}:${frame.dataBase64.length}:${digest}`
}

type TurnListener = (method: string, params: Record<string, unknown>) => void

const BASE_INSTRUCTIONS =
  'You plan computer actions for Freedive, a voice assistant that operates this computer for the person. ' +
  'You never run commands or use tools; you answer each request with the JSON plan its schema asks for, and nothing else.'

const PRIMER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ok'],
  properties: { ok: { type: 'boolean' } }
}

export class CodexAppServerClient {
  private child: AcpChild | undefined
  private ready: Promise<void> | undefined
  private current: ThreadSlot | undefined
  private spares: SpareThread[] = []
  /** The thread whose turn was just stopped: asked again (saying so) only while no spare is ready. */
  private stopped: ThreadSlot | undefined
  /** Threads whose stopped turn has not ended yet: true once it has, false if not in time. */
  private readonly draining = new Map<string, Promise<boolean>>()
  private threadConfig: Promise<Record<string, unknown>> | undefined
  private readonly pending = new Map<number, Pending>()
  private readonly turns = new Map<string, TurnListener>()
  private nextId = 1
  private idleTimer: ReturnType<typeof setTimeout> | undefined
  private readonly idleTimeoutMs: number
  private readonly turnsPerThread: number

  constructor(private readonly options: CodexAppServerOptions) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? CODEX_IDLE_TIMEOUT_MS
    this.turnsPerThread = options.turnsPerThread ?? CODEX_TURNS_PER_THREAD
  }

  /** Start the process and have a primed thread ready before the first step. */
  warm(): void {
    this.prepareSpares()
    this.touch()
  }

  get isRunning(): boolean {
    return this.child !== undefined
  }

  async turn(input: CodexTurnInput): Promise<CodexTurnResult> {
    if (input.signal.aborted) throw new Error('Codex request was cancelled')
    const thread = await this.takeThread()
    return QUICK_EFFORTS.has(this.options.effort ?? 'low') ? this.askAgainIfSilent(thread, input) : this.ask(thread, input)
  }

  /** The step on its thread, and on a primed spare as well once it has been silent for too long. */
  private askAgainIfSilent(thread: ThreadSlot, input: CodexTurnInput): Promise<CodexTurnResult> {
    return new Promise((resolve, reject) => {
      const legs: AbortController[] = []
      let chosen: AbortController | undefined
      let open = 0
      const stopAll = (): void => legs.forEach((leg) => leg.abort())
      const settled = (): void => {
        clearTimeout(timer)
        input.signal.removeEventListener('abort', stopAll)
      }
      const start = (on: ThreadSlot): void => {
        const mine = new AbortController()
        legs.push(mine)
        if (input.signal.aborted) mine.abort()
        open += 1
        // The first to speak is the reply; the other is stopped, and its words never mix with this one's.
        const speaks = (): boolean => {
          if (chosen) return chosen === mine
          chosen = mine
          clearTimeout(timer)
          if (on !== thread && on.turns < this.turnsPerThread) this.current = on
          for (const leg of legs) if (leg !== mine) leg.abort()
          return true
        }
        this.ask(on, { ...input, signal: mine.signal, onText: (delta) => { if (speaks()) input.onText?.(delta) } }).then(
          (result) => {
            if (!speaks()) return
            settled()
            resolve(result)
          },
          (error: unknown) => {
            open -= 1
            if (chosen ? chosen !== mine : open > 0) return
            settled()
            reject(error instanceof Error ? error : new Error(String(error)))
          }
        )
      }
      const silentFor = this.options.secondAskMs ?? CODEX_SECOND_ASK_MS
      const askSpare = (): void => {
        if (chosen) return
        const spare = this.spares.find((other) => other.ready)
        // None was ready at the one moment it was looked for, and a reply took 18.6 s (TASK-65): look again until one is.
        if (!spare?.ready) {
          timer = setTimeout(askSpare, Math.min(SPARE_LOOK_MS, silentFor))
          return
        }
        this.spares = this.spares.filter((other) => other !== spare)
        start(spare.ready)
        if (legs.length < CODEX_MOST_ASKS) timer = setTimeout(askSpare, silentFor)
      }
      let timer = setTimeout(askSpare, silentFor)
      input.signal.addEventListener('abort', stopAll, { once: true })
      start(thread)
    })
  }

  private async ask(thread: ThreadSlot, input: CodexTurnInput): Promise<CodexTurnResult> {
    thread.turns += 1
    // A thread serves a few steps; primed spares wait meanwhile (topped up here if one failed to open).
    if (thread.turns >= this.turnsPerThread && this.current === thread) this.current = undefined
    this.prepareSpares()
    const useCompact =
      thread.turns > 1 &&
      Boolean(input.systemPrompt) &&
      thread.lastSystemPrompt === input.systemPrompt &&
      Boolean(input.userPrompt)
    const nextFrameHash = frameHash(input.frame)
    const skipDuplicateFrame =
      thread.turns > 1 && Boolean(nextFrameHash) && thread.lastFrameHash === nextFrameHash
    const basePromptText = useCompact ? input.userPrompt! : input.text
    const notes = `${thread.interrupted ? INTERRUPTED_NOTE : ''}${skipDuplicateFrame ? UNCHANGED_FRAME_NOTE : ''}`
    thread.interrupted = false
    const promptText = `${notes}${basePromptText}`
    const items: unknown[] = []
    if (!skipDuplicateFrame) {
      for (const picture of picturesOf(input.frame)) items.push({ type: 'image', url: `data:${picture.mimeType};base64,${picture.dataBase64}` })
    }
    items.push({ type: 'text', text: promptText })
    const sent = { value: false }
    try {
      const result = await this.runTurn(thread.id, items, input.outputSchema, input, sent)
      if (!useCompact && input.systemPrompt) thread.lastSystemPrompt = input.systemPrompt
      if (input.frame) thread.lastFrameHash = nextFrameHash
      return result
    } catch (error) {
      // A thread whose turn failed, or was stopped once sent (a plan dropped at a misheard pause, or because a
      // word pick answered first), is left for a primed spare. Measured live 12-21, first word of the next
      // request: 2.0–4.0 s (p50 2.31) asked again on the stopped thread, as Opensky does, against 0.95–1.23 s
      // (p50 0.98) on a primed spare. A stopped one is still asked again while no spare is ready (a cold
      // thread took 2.9–4.8 s). A turn stopped before it was sent leaves its thread as it was.
      if (!(input.signal.aborted && !sent.value) && this.current === thread) {
        this.current = undefined
        if (input.signal.aborted) {
          thread.interrupted = true
          this.stopped = thread
        }
        this.prepareSpares()
      }
      throw error
    } finally {
      this.touch()
    }
  }

  /**
   * A short question beside the requests: on a thread of its own, opened for it and never used again, so the threads that work keep
   * their context and stay free.
   */
  async jot(text: string, signal: AbortSignal, timeoutMs: number, model?: string): Promise<CodexTurnResult> {
    const thread = await this.openThread(false, model)
    if (signal.aborted) throw new Error('Codex request was cancelled')
    try {
      return await this.runTurn(thread.id, [{ type: 'text', text }], undefined, { signal, timeoutMs, unhurried: true })
    } finally {
      this.touch()
    }
  }

  close(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    const child = this.child
    this.reset('Codex connection closed')
    child?.kill()
  }

  private async takeThread(): Promise<ThreadSlot> {
    if (this.current) return this.current
    let thread: ThreadSlot | undefined
    const ready = this.spares.find((spare) => spare.ready)
    const stopped = this.stopped
    this.stopped = undefined
    if (ready) {
      this.spares = this.spares.filter((spare) => spare !== ready)
      thread = ready.ready
    } else if (stopped) {
      const drained = this.draining.get(stopped.id)
      if (!drained || (await drained)) thread = stopped
    }
    while (!thread) {
      const next = this.spares.shift()
      if (!next) break
      try {
        thread = await next.opening
      } catch (error) {
        if (error instanceof CodexAppServerUnavailableError) throw error
        // A failed spare (process restarted, thread error): the next one, or a new thread below.
      }
    }
    thread ??= await this.openThread(false)
    this.current = thread
    // Other primed threads open at once: the next stop or rotation finds one ready.
    this.prepareSpares()
    return thread
  }

  private prepareSpares(): void {
    while (this.spares.length < CODEX_SPARE_THREADS) {
      const spare: SpareThread = { opening: this.openThread(true) }
      spare.opening.then(
        (slot) => {
          spare.ready = slot
        },
        () => {
          this.spares = this.spares.filter((other) => other !== spare)
        }
      )
      this.spares.push(spare)
    }
  }

  /** A new ephemeral, read-only thread; primed with one tiny turn so its first real step is fast. */
  private async openThread(prime: boolean, wanted?: string): Promise<ThreadSlot> {
    await this.start()
    const config = await this.mcpConfig()
    const model = wanted || (await this.chosenModel())
    const result = (await this.request('thread/start', {
      ephemeral: true,
      sandbox: 'read-only',
      approvalPolicy: 'never',
      cwd: this.options.cwd,
      baseInstructions: BASE_INSTRUCTIONS,
      ...(model ? { model } : {}),
      ...(Object.keys(config).length > 0 ? { config } : {})
    })) as { thread?: { id?: unknown } } | undefined
    const id = typeof result?.thread?.id === 'string' ? result.thread.id : undefined
    if (!id) throw new Error('Codex did not open a thread')
    const slot: ThreadSlot = { id, turns: 0 }
    if (prime) {
      const controller = new AbortController()
      await this.runTurn(id, [{ type: 'text', text: 'Reply {"ok":true}.' }], PRIMER_SCHEMA, {
        signal: controller.signal,
        timeoutMs: 30_000
      }).catch(() => undefined)
    }
    return slot
  }

  private catalog: Promise<unknown> | undefined
  private tierAvailable: Promise<boolean> | undefined

  /** The plan's live model catalog (`model/list`, no model request), once per process. */
  private modelCatalog(): Promise<unknown> {
    this.catalog ??= this.request('model/list', {}).catch(() => undefined)
    return this.catalog
  }

  /** The chosen model; with none, the fast one when this plan offers it (Opensky checks the catalog too). */
  async chosenModel(): Promise<string | undefined> {
    if (this.options.model) return this.options.model
    if (!this.options.defaultModels?.length) return undefined
    const catalog = await this.modelCatalog()
    return this.options.defaultModels.find((model) => codexCatalogHas(catalog, model))
  }

  /** Whether the model in use offers the asked-for tier (checked once per process, from `model/list`). */
  private tierForTurn(): Promise<boolean> {
    const tier = this.options.serviceTier
    if (!tier) return Promise.resolve(false)
    this.tierAvailable ??= Promise.all([this.modelCatalog(), this.chosenModel()])
      .then(([catalog, model]) => codexModelOffersTier(catalog, model, tier))
      .catch(() => false)
    return this.tierAvailable
  }

  private mcpConfig(): Promise<Record<string, unknown>> {
    if (!this.threadConfig) {
      const list = this.options.mcpServers
      this.threadConfig = list ? list().then(mcpServersOff, () => ({})) : Promise.resolve({})
    }
    return this.threadConfig
  }

  private async runTurn(
    threadId: string,
    items: unknown[],
    outputSchema: unknown,
    /** `unhurried`: nobody waits, so the faster tier is not paid for. */
    input: { signal: AbortSignal; timeoutMs: number; onText?: (delta: string) => void; unhurried?: boolean },
    sent: { value: boolean } = { value: false }
  ): Promise<CodexTurnResult> {
    let text = ''
    let streamed = ''
    let usage: CodexTurnResult['usage']
    let turnId: string | undefined
    let settle: ((value: { status: string; error?: string }) => void) | undefined
    const completed = new Promise<{ status: string; error?: string }>((resolve) => {
      settle = resolve
    })
    // Codex retried the model request after the reply had begun streaming (Freefall `willRetry`).
    let retriedAfterText = false
    this.turns.set(threadId, (method, params) => {
      if (method === 'item/agentMessage/delta' && typeof params['delta'] === 'string') {
        streamed += params['delta']
        // The retry writes its reply from the start: streamed on top of the first try, its actions would run twice.
        // What the first try streamed has run; the full reply at the end adds only what is new (StreamGuard).
        if (!retriedAfterText) input.onText?.(params['delta'])
      } else if (method === 'error' && params['willRetry'] === true) {
        if (streamed) retriedAfterText = true
        streamed = ''
      } else if (method === 'item/completed') {
        const item = params['item'] as { type?: unknown; text?: unknown } | undefined
        if (item?.type === 'agentMessage' && typeof item.text === 'string') text = item.text
      } else if (method === 'thread/tokenUsage/updated') {
        const last = (params['tokenUsage'] as { last?: Record<string, unknown> } | undefined)?.last
        if (last) {
          usage = {
            ...(typeof last['inputTokens'] === 'number' ? { inputTokens: last['inputTokens'] } : {}),
            ...(typeof last['outputTokens'] === 'number' ? { outputTokens: last['outputTokens'] } : {})
          }
        }
      } else if (method === 'turn/completed') {
        const turn = params['turn'] as { status?: unknown; error?: { message?: unknown } | null } | undefined
        settle?.({
          status: typeof turn?.status === 'string' ? turn.status : 'completed',
          ...(typeof turn?.error?.message === 'string' ? { error: turn.error.message } : {})
        })
      }
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    let onAbort: (() => void) | undefined
    // Stopped (cancelled or timed out): the turn is interrupted as soon as its id is known.
    let halted = false
    let ended = false
    void completed.then(() => {
      ended = true
    })
    try {
      const stopped = new Promise<never>((_, reject) => {
        const interrupt = (): void => {
          halted = true
          if (turnId) this.request('turn/interrupt', { threadId, turnId }).catch(() => undefined)
        }
        onAbort = () => {
          interrupt()
          reject(new Error('Codex request was cancelled'))
        }
        input.signal.addEventListener('abort', onAbort, { once: true })
        timer = setTimeout(() => {
          interrupt()
          reject(new Error('Codex timed out'))
        }, input.timeoutMs)
      })
      const tier = !input.unhurried && (await Promise.race([this.tierForTurn(), stopped])) ? { serviceTierForTurn: this.options.serviceTier } : {}
      if (input.signal.aborted) throw new Error('Codex request was cancelled')
      sent.value = true
      const start = this.request('turn/start', { threadId, input: items, effort: this.options.effort ?? 'low', outputSchema, ...tier }) as Promise<
        { turn?: { id?: unknown } } | undefined
      >
      // Stopped before Codex named the turn: interrupt it as soon as it does, or it would run on unseen.
      void start.then(
        (started) => {
          if (typeof started?.turn?.id !== 'string') return
          turnId = started.turn.id
          if (halted) this.request('turn/interrupt', { threadId, turnId }).catch(() => undefined)
        },
        () => undefined
      )
      await Promise.race([start, stopped])
      const outcome = await Promise.race([completed, stopped])
      if (outcome.status === 'failed') throw new Error(`Codex failed: ${sanitizeCliError(outcome.error ?? 'turn failed')}`)
      if (outcome.status === 'interrupted') throw new Error('Codex request was cancelled')
      return { text: text || streamed, usage }
    } finally {
      if (timer) clearTimeout(timer)
      if (onAbort) input.signal.removeEventListener('abort', onAbort)
      if (halted && sent.value && !ended) {
        // The thread takes no new turn until the stopped one has ended (its last events still arrive here).
        const mine = this.turns.get(threadId)
        let wait: ReturnType<typeof setTimeout> | undefined
        const drained = Promise.race([
          completed.then(() => true),
          new Promise<boolean>((resolve) => {
            wait = setTimeout(() => resolve(false), CODEX_INTERRUPT_DRAIN_MS)
          })
        ]).then((done) => {
          if (wait) clearTimeout(wait)
          if (this.turns.get(threadId) === mine) this.turns.delete(threadId)
          if (this.draining.get(threadId) === drained) this.draining.delete(threadId)
          return done
        })
        this.draining.set(threadId, drained)
      } else {
        this.turns.delete(threadId)
      }
    }
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    let child: AcpChild
    try {
      child = this.options.spawn()
    } catch (error) {
      return Promise.reject(new CodexAppServerUnavailableError(errorText(error)))
    }
    this.child = child
    child.onLine((line) => this.receive(line))
    child.onExit((reason) => {
      if (this.child === child) this.reset(`Codex stopped: ${reason}`)
    })
    let initTimer: ReturnType<typeof setTimeout> | undefined
    const initTimeout = new Promise<never>((_, reject) => {
      initTimer = setTimeout(() => {
        reject(new Error('no answer to initialize'))
        this.close()
      }, this.options.initTimeoutMs ?? CODEX_INIT_TIMEOUT_MS)
    })
    const ready = Promise.race([
      this.request('initialize', { clientInfo: { name: 'freedive', version: '1' } }),
      initTimeout
    ]).then(
      () => {
        clearTimeout(initTimer)
        this.notify('initialized', {})
      },
      (error: unknown) => {
        clearTimeout(initTimer)
        throw new CodexAppServerUnavailableError(errorText(error))
      }
    )
    this.ready = ready
    return ready
  }

  private reset(reason: string): void {
    this.child = undefined
    this.catalog = undefined
    this.tierAvailable = undefined
    this.ready = undefined
    this.current = undefined
    this.spares = []
    this.stopped = undefined
    const error = new Error(reason)
    for (const entry of this.pending.values()) entry.reject(error)
    this.pending.clear()
    for (const listener of this.turns.values()) listener('turn/completed', { turn: { status: 'failed', error: { message: reason } } })
    this.turns.clear()
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => this.close(), this.idleTimeoutMs)
    ;(this.idleTimer as { unref?: () => void }).unref?.()
  }

  private request(method: string, params: unknown): Promise<unknown> {
    const child = this.child
    if (!child) return Promise.reject(new Error('Codex is not running'))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        child.write(`${JSON.stringify({ id, method, params })}\n`)
      } catch (error) {
        this.pending.delete(id)
        reject(new Error(errorText(error)))
      }
    })
  }

  private notify(method: string, params: unknown): void {
    try {
      this.child?.write(`${JSON.stringify({ method, params })}\n`)
    } catch {
      // the process is gone; its exit handler rejects what was waiting
    }
  }

  private receive(line: string): void {
    let message: Record<string, unknown>
    try {
      message = JSON.parse(line) as Record<string, unknown>
    } catch {
      return
    }
    const method = typeof message['method'] === 'string' ? message['method'] : undefined
    if (method === undefined) {
      const id = message['id']
      const entry = typeof id === 'number' ? this.pending.get(id) : undefined
      if (!entry || typeof id !== 'number') return
      this.pending.delete(id)
      const error = message['error'] as { message?: unknown } | undefined
      if (error) entry.reject(new Error(sanitizeCliError(typeof error.message === 'string' ? error.message : 'request failed')))
      else entry.resolve(message['result'])
      return
    }
    if (message['id'] !== undefined) {
      // Freedive only plans: every approval or tool request from Codex is declined.
      try {
        this.child?.write(`${JSON.stringify({ id: message['id'], result: { decision: 'decline' } })}\n`)
      } catch {
        // ignore
      }
      return
    }
    const params = (message['params'] ?? {}) as Record<string, unknown>
    const threadId = typeof params['threadId'] === 'string' ? params['threadId'] : undefined
    const listener = threadId ? this.turns.get(threadId) : undefined
    listener?.(method, params)
  }
}

/** `model/list` lists this model. */
export function codexCatalogHas(result: unknown, model: string): boolean {
  const data = (result as { data?: unknown } | undefined)?.data
  return Array.isArray(data) && data.some((m: { model?: unknown }) => m?.model === model)
}

/** `model/list` says this model (or, with none chosen, the default one) offers `tier`. */
export function codexModelOffersTier(result: unknown, model: string | undefined, tier: string): boolean {
  const data = (result as { data?: unknown } | undefined)?.data
  if (!Array.isArray(data)) return false
  const entry = data.find((m: { model?: unknown; isDefault?: unknown }) => (model ? m?.model === model : m?.isDefault === true)) as
    | { serviceTiers?: unknown }
    | undefined
  const tiers = Array.isArray(entry?.serviceTiers) ? (entry.serviceTiers as Array<{ id?: unknown }>) : []
  return tiers.some((t) => t?.id === tier)
}

function errorText(error: unknown): string {
  return sanitizeCliError(error instanceof Error ? error.message : String(error))
}

let shared: { key: string; client: CodexAppServerClient; dir: string } | undefined

/**
 * The model when none is chosen, the first the plan has. Terra took the place of Luna on 2026-12-23: a single step is as quick
 * (first action p50 1.7-1.8 s, normal tier, effort low), but whole requests end sooner, for it reads small text right and asks
 * less often. Two-app requests on the same data: 9/9 in 41-46 s for three against 58-63 s, small-app ones 7.0 against 8.6 s.
 */
export const CODEX_DEFAULT_MODELS: readonly string[] = ['gpt-6.1-terra', 'gpt-6-luna']

/** The resident client for this CLI path and model; a different pair replaces it. */
export function codexAppServer(config: { cliPath?: string; model?: string; serviceTier?: string; effort?: string }): CodexAppServerClient {
  const key = JSON.stringify([config.cliPath ?? 'codex', config.model ?? '', config.serviceTier ?? '', config.effort ?? ''])
  if (shared?.key === key) return shared.client
  drainCodexAppServer()
  // A private, empty workspace: nothing for the planner to read.
  const dir = mkdtempSync(join(tmpdir(), 'freedive-codex-'))
  const binary = config.cliPath ?? 'codex'
  const client = new CodexAppServerClient({
    cwd: dir,
    model: config.model,
    defaultModels: CODEX_DEFAULT_MODELS,
    ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}),
    ...(config.effort ? { effort: config.effort } : {}),
    spawn: () => childAsAcp(spawnCliChild({ binary, args: buildCodexAppServerArgs(), cwd: dir }), 'Codex'),
    mcpServers: async () => {
      const result = await runCli({ binary, args: ['mcp', 'list', '--json'], cwd: dir, timeoutMs: 10_000 })
      if (result.code !== 0) return []
      const parsed = JSON.parse(result.stdout) as unknown
      return Array.isArray(parsed) ? (parsed as McpServerEntry[]) : []
    }
  })
  shared = { key, client, dir }
  return client
}

/** Stop the resident process (provider switch, app stop). */
export function drainCodexAppServer(): void {
  const current = shared
  shared = undefined
  if (!current) return
  current.client.close()
  try {
    dropTempDir(current.dir)
  } catch {
    // ignore
  }
}
