// Resident Antigravity connection over the Agent Client Protocol (`agy acp`).
// One `agy acp` process stays up while Antigravity is the active provider, so a
// step no longer pays the ~4 s CLI start, and the screenshot goes inline as an
// image block instead of a file the model has to open with an extra tool call.
// Measured on agy 1.6.0, Gemini Helium (Low): ~2 s per step vs ~11 s one-shot.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import type { FramePayload } from '@shared/provider'
import { spawnCliChild } from './cli-runner'
import { dropTempDir, sanitizeCliError } from './common'

/**
 * A resident process stays this long after its last step, then exits. Thirty minutes, not ten: a cold agy
 * start (process + first session) added ~3.7 s to the next request (measured 12-21).
 */
export const ACP_IDLE_TIMEOUT_MS = 30 * 60_000
/** An agy that does not answer `initialize` in time is treated as having no ACP. */
export const ACP_INIT_TIMEOUT_MS = 15_000

/** One line-oriented JSON-RPC channel to the agent process. */
export interface AcpChild {
  write(line: string): void
  onLine(listener: (line: string) => void): void
  onExit(listener: (reason: string) => void): void
  kill(): void
  /** What the agent said is wrong, when its log matched one of the known messages below. */
  hint?(): string | undefined
}

/**
 * Known setup problems an agent only reports in its log. The log itself is never kept (it may
 * hold account details): a line is only tested against these, and the fixed advice is kept.
 */
export const ACP_SETUP_HINTS: ReadonlyArray<{ pattern: RegExp; advice: string }> = [
  {
    // Gemini CLI with a Workspace / Code Assist account (gemini-cli auth docs, "workspace-gca").
    pattern: /requires setting the GOOGLE_CLOUD_PROJECT/i,
    advice:
      'this Google account needs a Google Cloud project. Add GOOGLE_CLOUD_PROJECT=<your project id> to ~/.gemini/.env, then try again.'
  }
]

/** Thrown when `agy acp` cannot start or answer `initialize` (older agy, missing binary). */
export class AcpUnavailableError extends Error {}

export interface AcpPromptInput {
  text: string
  frame?: FramePayload
  signal: AbortSignal
  timeoutMs: number
  onText?: (delta: string) => void
}

export interface AcpPromptResult {
  text: string
  usage?: { inputTokens?: number; outputTokens?: number }
}

export interface AntigravityAcpOptions {
  spawn: () => AcpChild
  cwd: string
  /** Agent name for messages (default "Antigravity"); the same client speaks ACP to any agent. */
  label?: string
  model?: string
  /** Used when no model is chosen, if the agent accepts it (session/set_model); otherwise the agent's own. */
  fastModel?: string
  /** Models to ask for when none is chosen, best first: the first one the session itself lists (ACP `model` option). */
  preferredModels?: readonly string[]
  /** Reasoning efforts to ask for, best first: the first one the model offers (ACP `thought_level` option) is set. */
  efforts?: readonly string[]
  /** A sign-in to name before the first session, if the agent says it has it (Grok Build). */
  authMethod?: string
  idleTimeoutMs?: number
  initTimeoutMs?: number
  /** For one question: no session is opened for a next one. */
  once?: boolean
}

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

type SessionListener = (update: Record<string, unknown>) => void

/**
 * Speaks ACP to one `agy acp` process. Each step runs in a fresh ACP session so
 * no screenshot history piles up; the next session is opened while the current
 * step runs, so its ~2.5 s setup stays off the critical path.
 */
export class AntigravityAcpClient {
  private child: AcpChild | undefined
  private ready: Promise<void> | undefined
  private spare: Promise<string> | undefined
  private readonly pending = new Map<number, Pending>()
  private readonly sessions = new Map<string, SessionListener>()
  private nextId = 1
  private idleTimer: ReturnType<typeof setTimeout> | undefined
  private readonly idleTimeoutMs: number

  private readonly label: string
  /** ACP sends images only to an agent that declared promptCapabilities.image in initialize. */
  private imageInput = false
  private fastModelOk = true

  constructor(private readonly options: AntigravityAcpOptions) {
    this.idleTimeoutMs = options.idleTimeoutMs ?? ACP_IDLE_TIMEOUT_MS
    this.label = options.label ?? 'Antigravity'
  }

  /** Start the process and open a session ahead of the first step. */
  warm(): void {
    // Speech start and the first keystroke warm too: with a spare already open they must still push back
    // the idle close, or the next request after ten quiet minutes paid a cold start (~3.7 s measured 12-21).
    this.touch()
    if (this.spare) return
    this.spare = this.openSession()
    this.spare.catch(() => undefined)
  }

  async prompt(input: AcpPromptInput): Promise<AcpPromptResult> {
    if (input.signal.aborted) throw new Error(`${this.label} request was cancelled`)
    const sessionId = await this.takeSession()
    // The next step's session opens now, in parallel with this one.
    if (!this.options.once) this.warm()
    let text = ''
    let usage: AcpPromptResult['usage']
    this.sessions.set(sessionId, (update) => {
      const kind = update['sessionUpdate']
      if (kind === 'agent_message_chunk') {
        const content = update['content'] as { type?: string; text?: unknown } | undefined
        if (content?.type === 'text' && typeof content.text === 'string') {
          text += content.text
          input.onText?.(content.text)
        }
      } else if (kind === 'usage_update') {
        usage = readUsage(update) ?? usage
      }
    })
    const blocks: unknown[] = []
    if (input.frame && this.imageInput) blocks.push({ type: 'image', mimeType: input.frame.mimeType, data: input.frame.dataBase64 })
    blocks.push({
      type: 'text',
      text:
        input.frame && !this.imageInput
          ? `(This agent takes no images, so no screenshot is attached: work from the on-screen controls listed below.)\n\n${input.text}`
          : input.text
    })
    let timer: ReturnType<typeof setTimeout> | undefined
    let onAbort: (() => void) | undefined
    try {
      const stopped = new Promise<never>((_, reject) => {
        onAbort = () => {
          this.notify('session/cancel', { sessionId })
          reject(new Error(`${this.label} request was cancelled`))
        }
        input.signal.addEventListener('abort', onAbort, { once: true })
        timer = setTimeout(() => {
          this.notify('session/cancel', { sessionId })
          reject(new Error(`${this.label} timed out`))
        }, input.timeoutMs)
      })
      const result = (await Promise.race([
        this.request('session/prompt', { sessionId, prompt: blocks }),
        stopped
      ])) as { stopReason?: string } | undefined
      if (result?.stopReason === 'refusal') throw new Error(`${this.label} declined this request`)
      if (result?.stopReason === 'cancelled') throw new Error(`${this.label} request was cancelled`)
      return { text, usage }
    } finally {
      if (timer) clearTimeout(timer)
      if (onAbort) input.signal.removeEventListener('abort', onAbort)
      this.sessions.delete(sessionId)
      this.request('session/close', { sessionId }).catch(() => undefined)
      if (!this.spare && this.child && !this.options.once) this.warm()
      this.touch()
    }
  }

  close(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    const child = this.child
    this.reset(`${this.label} connection closed`)
    child?.kill()
  }

  get isRunning(): boolean {
    return this.child !== undefined
  }

  private async takeSession(): Promise<string> {
    const spare = this.spare
    this.spare = undefined
    if (spare) {
      try {
        return await spare
      } catch (error) {
        if (error instanceof AcpUnavailableError) throw error
        // A failed spare (process restarted, session error): open a new one below.
      }
    }
    return this.openSession()
  }

  private async openSession(): Promise<string> {
    await this.start()
    let result: { sessionId?: unknown }
    try {
      result = (await this.request('session/new', { cwd: this.options.cwd, mcpServers: [] })) as { sessionId?: unknown }
    } catch (error) {
      // "Authentication required" alone does not say what to do; the agent's log may.
      const hint = this.child?.hint?.()
      throw hint ? new Error(`${this.label}: ${hint}`) : error
    }
    const sessionId = typeof result?.sessionId === 'string' ? result.sessionId : undefined
    if (!sessionId) throw new Error(`${this.label} did not open a session`)
    if (this.options.model) {
      await this.request('session/set_model', { sessionId, modelId: this.options.model })
    } else if (this.options.fastModel && this.fastModelOk) {
      // Not the person's choice, only a faster default: if the account does not offer it, agy's own stays.
      try {
        await this.request('session/set_model', { sessionId, modelId: this.options.fastModel })
      } catch {
        this.fastModelOk = false
      }
    }
    // Each model has its own efforts, so the answer to the model change is what the effort is chosen from.
    let session: unknown = result
    const model = this.options.model ? undefined : sessionOption(result, 'model', this.options.preferredModels)
    if (model) session = await this.request('session/set_config_option', { sessionId, ...model }).catch(() => result)
    const effort = sessionOption(session, 'thought_level', this.options.efforts)
    if (effort) await this.request('session/set_config_option', { sessionId, ...effort }).catch(() => undefined)
    return sessionId
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    let child: AcpChild
    try {
      child = this.options.spawn()
    } catch (error) {
      return Promise.reject(new AcpUnavailableError(errorText(error)))
    }
    this.child = child
    child.onLine((line) => this.receive(line))
    child.onExit((reason) => {
      if (this.child === child) this.reset(`${this.label} stopped: ${reason}`)
    })
    let initTimer: ReturnType<typeof setTimeout> | undefined
    const initTimeout = new Promise<never>((_, reject) => {
      initTimer = setTimeout(() => {
        reject(new Error('no answer to initialize'))
        this.close()
      }, this.options.initTimeoutMs ?? ACP_INIT_TIMEOUT_MS)
    })
    const ready = Promise.race([
      this.request('initialize', {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false }
      }),
      initTimeout
    ]).then(
      async (result) => {
        clearTimeout(initTimer)
        const answer = result as { agentCapabilities?: { promptCapabilities?: { image?: unknown } }; authMethods?: unknown } | undefined
        this.imageInput = answer?.agentCapabilities?.promptCapabilities?.image === true
        const { authMethod } = this.options
        if (!authMethod || !Array.isArray(answer?.authMethods) || !answer.authMethods.some((one: { id?: unknown } | null) => one?.id === authMethod)) return
        // Refused: opening the session says so, with what to do.
        await this.request('authenticate', { methodId: authMethod, _meta: { headless: true } }).catch(() => undefined)
      },
      (error: unknown) => {
        clearTimeout(initTimer)
        throw new AcpUnavailableError(errorText(error))
      }
    )
    this.ready = ready
    return ready
  }

  private reset(reason: string): void {
    this.child = undefined
    this.ready = undefined
    this.spare = undefined
    const error = new Error(reason)
    for (const entry of this.pending.values()) entry.reject(error)
    this.pending.clear()
    this.sessions.clear()
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => this.close(), this.idleTimeoutMs)
    ;(this.idleTimer as { unref?: () => void }).unref?.()
  }

  private request(method: string, params: unknown): Promise<unknown> {
    const child = this.child
    if (!child) return Promise.reject(new Error(`${this.label} is not running`))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      try {
        child.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
      } catch (error) {
        this.pending.delete(id)
        reject(new Error(errorText(error)))
      }
    })
  }

  private notify(method: string, params: unknown): void {
    try {
      this.child?.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
    } catch {
      // the process is gone; its exit handler rejects what was waiting
    }
  }

  private reply(id: unknown, payload: { result: unknown } | { error: { code: number; message: string } }): void {
    try {
      this.child?.write(`${JSON.stringify({ jsonrpc: '2.0', id, ...payload })}\n`)
    } catch {
      // ignore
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
    if (method === 'session/update') {
      const params = message['params'] as { sessionId?: unknown; update?: unknown } | undefined
      const listener = typeof params?.sessionId === 'string' ? this.sessions.get(params.sessionId) : undefined
      if (listener && params?.update && typeof params.update === 'object') listener(params.update as Record<string, unknown>)
      return
    }
    if (message['id'] === undefined) return
    // Freedive only plans: every tool permission is declined and no client method is offered.
    if (method === 'session/request_permission') {
      this.reply(message['id'], { result: { outcome: { outcome: 'cancelled' } } })
    } else {
      this.reply(message['id'], { error: { code: -32601, message: 'Not supported by Freedive' } })
    }
  }
}

/** A setting the session offers (OpenCode: its model and `effort`), and the first wanted value it has. */
export function sessionOption(session: unknown, category: 'model' | 'thought_level', wanted: readonly string[] = []): { configId: string; value: string } | undefined {
  const options = (session as { configOptions?: unknown } | undefined)?.configOptions
  if (!Array.isArray(options) || wanted.length === 0) return undefined
  const option = options.find((o: { category?: unknown } | null) => o?.category === category) as { id?: unknown; currentValue?: unknown; options?: unknown } | undefined
  if (typeof option?.id !== 'string' || !Array.isArray(option.options)) return undefined
  const offered = option.options.flatMap((o: { value?: unknown; options?: Array<{ value?: unknown }> }) => (Array.isArray(o?.options) ? o.options : [o])).map((o) => o?.value)
  const value = wanted.find((effort) => offered.includes(effort))
  return value !== undefined && value !== option.currentValue ? { configId: option.id, value } : undefined
}

function readUsage(update: Record<string, unknown>): AcpPromptResult['usage'] | undefined {
  const source = (update['usage'] ?? update) as Record<string, unknown>
  const input = source['inputTokens'] ?? source['input_tokens']
  const output = source['outputTokens'] ?? source['output_tokens']
  if (typeof input !== 'number' && typeof output !== 'number') return undefined
  return {
    ...(typeof input === 'number' ? { inputTokens: input } : {}),
    ...(typeof output === 'number' ? { outputTokens: output } : {})
  }
}

function errorText(error: unknown): string {
  return sanitizeCliError(error instanceof Error ? error.message : String(error))
}

/** Wrap a spawned `agy acp` child as a line channel. */
export function childAsAcp(child: ChildProcess, label = 'Antigravity'): AcpChild {
  let buffered = ''
  const lineListeners: Array<(line: string) => void> = []
  const exitListeners: Array<(reason: string) => void> = []
  let exited = false
  const exit = (reason: string): void => {
    if (exited) return
    exited = true
    for (const listener of exitListeners) listener(reason)
  }
  child.stdout?.on('data', (chunk: Buffer) => {
    const lines = (buffered + chunk.toString('utf8')).split('\n')
    buffered = lines.pop() ?? ''
    for (const line of lines) if (line.trim()) for (const listener of lineListeners) listener(line)
  })
  // stderr is dropped: agents log there, and logs may hold account details. Only a match against
  // ACP_SETUP_HINTS is remembered, as its fixed advice.
  let hint: string | undefined
  child.stderr?.on('data', (chunk: Buffer) => {
    if (hint) return
    const text = chunk.toString('utf8')
    hint = ACP_SETUP_HINTS.find((known) => known.pattern.test(text))?.advice
  })
  child.stdin?.on('error', () => undefined)
  child.on('error', (error) => exit(error.message))
  child.on('close', (code) => exit(`exit ${code ?? 'signal'}`))
  return {
    write: (line) => {
      if (exited || !child.stdin?.writable) throw new Error(`${label} is not running`)
      child.stdin.write(line)
    },
    onLine: (listener) => lineListeners.push(listener),
    onExit: (listener) => exitListeners.push(listener),
    hint: () => hint,
    kill: () => {
      try {
        child.kill('SIGTERM')
      } catch {
        // ignore
      }
    }
  }
}

/**
 * One question to an agent in a process of its own, for something nobody waits for: the resident one answers in turn, and the
 * person's next request must not wait behind this. Ends with the answer, or at once when the person speaks.
 */
export async function askAcpOnce(
  prefix: string,
  options: (dir: string) => AntigravityAcpOptions,
  input: { prompt: string; signal: AbortSignal; timeoutMs: number }
): Promise<AcpPromptResult> {
  if (input.signal.aborted) throw new Error('The question was called off')
  // A private, empty workspace: the agent has nothing to read or change.
  const dir = mkdtempSync(join(tmpdir(), prefix))
  const client = new AntigravityAcpClient({ ...options(dir), once: true })
  const stop = (): void => client.close()
  input.signal.addEventListener('abort', stop, { once: true })
  try {
    const answer = await client.prompt({ text: `Do not use any tools, read files or run commands.\n\n${input.prompt}`, signal: input.signal, timeoutMs: input.timeoutMs })
    if (!answer.text.trim()) throw new Error('No answer')
    return answer
  } finally {
    input.signal.removeEventListener('abort', stop)
    client.close()
    dropTempDir(dir)
  }
}

let shared: { key: string; client: AntigravityAcpClient; dir: string } | undefined

/**
 * The model when none is chosen. Measured 12-20 over ACP with a screenshot and three click requests:
 * agy's own default 4.6-5.4 s a step, gemini-4-hydrogen-low 2.6-3.3 s and gemini-helium-low 2.6-3.8 s,
 * all three right on every request.
 */
export const ANTIGRAVITY_FAST_MODEL = 'gemini-4-hydrogen-low'

export const antigravityOptions = (config: { cliPath?: string; model?: string }, dir: string): AntigravityAcpOptions => ({
  cwd: dir,
  model: config.model,
  fastModel: ANTIGRAVITY_FAST_MODEL,
  spawn: () => childAsAcp(spawnCliChild({ binary: config.cliPath ?? 'agy', args: ['acp', '--sandbox', '--disable-telemetry'], cwd: dir }))
})

/** The resident client for this CLI path and model; a different pair replaces it. */
export function antigravityAcp(config: { cliPath?: string; model?: string }): AntigravityAcpClient {
  const key = JSON.stringify([config.cliPath ?? 'agy', config.model ?? ''])
  if (shared?.key === key) return shared.client
  drainAntigravityAcp()
  // A private, empty workspace: the agent has nothing to read or change.
  const dir = mkdtempSync(join(tmpdir(), 'freedive-agy-'))
  const client = new AntigravityAcpClient(antigravityOptions(config, dir))
  shared = { key, client, dir }
  return client
}

/** Stop the resident process (provider switch, app stop). */
export function drainAntigravityAcp(): void {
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
