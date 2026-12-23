// A resident Claude Code process (osmodive keeps one too): `claude -p` with stream-json input stays open
// and takes one user message per step, answering each with its own `result` event and structured output.
// Measured on this Mac 2026-12-20 (Claude Code 2.1.332, Freedive's arguments): a step on a process that has
// already answered once took 2.0-2.2 s, against 4.2-5.3 s for the warm one-shot spare (cli-pool.ts); the
// first message on a process took ~5 s. So, like Codex's threads, a process serves 6 steps and the next
// one is opened and primed with one tiny message while the fifth runs.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { childAsAcp, type AcpChild } from './antigravity-acp'
import { spawnCliChild } from './cli-runner'
import { sanitizeCliError } from './common'

export const CLAUDE_STEPS_PER_PROCESS = 6
/**
 * A stopped step asks the process to stop its turn (stream-json `control_request` "interrupt", what the Agent
 * SDK's interrupt() sends) and keeps it. Measured 2026-12-21 on Claude Code 2.1.332: acknowledged in 13 ms,
 * the turn's `result` (error_during_execution) right after, and the same process answered the next message.
 * One that has not ended its turn within this long is ended as before.
 */
export const CLAUDE_INTERRUPT_GRACE_MS = 2_000
let interrupts = 0
const interruptLine = (): string =>
  JSON.stringify({ type: 'control_request', request_id: `freedive-interrupt-${++interrupts}`, request: { subtype: 'interrupt' } })
export const CLAUDE_IDLE_TIMEOUT_MS = 30 * 60_000
const PRIME_TIMEOUT_MS = 60_000
const PRIMER = 'This is a warm-up message, not a request. Return an empty plan: no say, and actions [].'

/** The process could not start or answer at all (no output): nothing was billed, use the one-shot path. */
export class ClaudeResidentUnavailableError extends Error {}

export interface ClaudeResidentOptions {
  spawn: () => AcpChild
  /** One stream-json user message line, for the primer. */
  primerLine: (text: string) => string
  stepsPerProcess?: number
  idleTimeoutMs?: number
  interruptGraceMs?: number
}

export interface ClaudeStepInput {
  /** The full stream-json user message line (used on the first step of a process). */
  line: string
  /** Compact user-only stream-json line reused on steps 2..N when systemPrompt is unchanged. */
  compactLine?: string
  /** Compact user-only line without the image block when the screenshot matches the prior step. */
  compactNoImageLine?: string
  /** Content hash of the frame attached to this step for resident unchanged-frame dedup. */
  frameHash?: string
  /** Static system prompt key for resident deduplication. */
  systemPrompt?: string
  signal: AbortSignal
  timeoutMs: number
  /** Each stdout line of this step, as it arrives. */
  onLine?: (line: string) => void
}

interface Slot {
  child: AcpChild
  steps: number
  /** Any output seen: from then on a failure may have been billed and is never retried. */
  spoke: boolean
  dead: boolean
  lastSystemPrompt?: string
  lastFrameHash?: string
  listener?: (line: string) => void
  onDeath?: (reason: string) => void
  /** A stopped turn still ending: the next step waits for it. */
  draining?: Promise<void>
  /** Its last turn was interrupted: the next message says that the request in it stands. */
  cut?: boolean
}

/**
 * Claude Code notes an interrupted turn in the conversation as "interrupted by user". When Freedive itself cut a
 * reply short (the rest of it no longer fit the screen), Claude read that as "stop" and gave the request up:
 * "Stopped as you asked" (goal bench 12-22, 3 requests). The user may as well have stopped it, so the note does not say
 * who did, only that the request below stands and the cut one does not. The Codex thread gets a note like it.
 */
const CUT_NOTE =
  'Your last reply was cut short, and a note above may call that an interruption by the user. It does not apply to the request below, which came after it and stands: carry out that one, and nothing left over from the reply that was cut.\n\n'

/** The message line with the note before its first text; a line it cannot read goes as it is. */
function withCutNote(line: string): string {
  try {
    const event = JSON.parse(line) as { message?: { content?: Array<{ type?: string; text?: string }> } }
    const first = event.message?.content?.find((part) => part.type === 'text' && typeof part.text === 'string')
    if (!first) return line
    first.text = `${CUT_NOTE}${first.text}`
    return `${JSON.stringify(event)}\n`
  } catch {
    return line
  }
}

/** Stop pressed while the process is still opening: nothing is sent, and the caller hears at once. */
function unlessStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const stopped = (): void => reject(new Error('Claude CLI request was cancelled'))
    signal.addEventListener('abort', stopped, { once: true })
    work.then((value) => (signal.aborted ? stopped() : resolve(value)), reject).finally(() => signal.removeEventListener('abort', stopped))
  })
}

export class ClaudeResidentClient {
  private current: Slot | undefined
  private spare: Promise<Slot> | undefined
  private taking: Promise<Slot> | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private idleTimer: ReturnType<typeof setTimeout> | undefined
  private closed = false
  private readonly stepsPerProcess: number
  private readonly idleTimeoutMs: number
  private readonly interruptGraceMs: number

  constructor(private readonly options: ClaudeResidentOptions) {
    this.stepsPerProcess = options.stepsPerProcess ?? CLAUDE_STEPS_PER_PROCESS
    this.idleTimeoutMs = options.idleTimeoutMs ?? CLAUDE_IDLE_TIMEOUT_MS
    this.interruptGraceMs = options.interruptGraceMs ?? CLAUDE_INTERRUPT_GRACE_MS
  }

  /** Get a primed process ready for the next step (provider picked, session or speech started). */
  warm(): void {
    if (this.closed) return
    if (!this.usable(this.current) && !this.spare) this.prepareSpare()
    this.touch()
  }

  /** One step; steps run one at a time. Resolves with the step's stdout (JSON lines). */
  step(input: ClaudeStepInput): Promise<string> {
    const run = this.queue.then(() => this.runStep(input))
    this.queue = run.catch(() => undefined)
    return run
  }

  close(): void {
    this.closed = true
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = undefined
    this.retire(this.current)
    this.current = undefined
    const spare = this.spare
    this.spare = undefined
    spare?.then((slot) => this.retire(slot)).catch(() => undefined)
  }

  private usable(slot: Slot | undefined): slot is Slot {
    return Boolean(slot && !slot.dead && slot.steps < this.stepsPerProcess)
  }

  private async runStep(input: ClaudeStepInput): Promise<string> {
    if (this.closed) throw new ClaudeResidentUnavailableError('Claude Code resident process was closed')
    if (input.signal.aborted) throw new Error('Claude CLI request was cancelled')
    this.touch()
    const slot = await unlessStopped(this.takeSlot(), input.signal)
    // The next process opens and primes while this one serves its last steps.
    if (!this.spare && slot.steps >= this.stepsPerProcess - 2) this.prepareSpare()
    try {
      const useCompact =
        slot.steps > 0 &&
        Boolean(input.systemPrompt) &&
        slot.lastSystemPrompt === input.systemPrompt &&
        Boolean(input.compactLine)
      const skipDuplicateFrame =
        useCompact &&
        Boolean(input.frameHash) &&
        slot.lastFrameHash === input.frameHash &&
        Boolean(input.compactNoImageLine)
      const payloadLine = skipDuplicateFrame
        ? input.compactNoImageLine!
        : useCompact
          ? input.compactLine!
          : input.line
      const cut = slot.cut === true
      slot.cut = false
      const out = await this.send(slot, cut ? withCutNote(payloadLine) : payloadLine, input)
      if (!useCompact && input.systemPrompt) slot.lastSystemPrompt = input.systemPrompt
      if (input.frameHash) slot.lastFrameHash = input.frameHash
      return out
    } finally {
      slot.steps += 1
      if (slot.dead || slot.steps >= this.stepsPerProcess) {
        this.retire(slot)
        if (this.current === slot) this.current = undefined
        // A stopped or failed step ended its process: open and prime the next one now, so the step
        // after a barge-in does not pay the ~5 s first message.
        if (!this.spare && !this.closed) this.prepareSpare()
      }
      this.touch()
    }
  }

  /** One at a time: a step stopped while it waits leaves the process for the step after it. */
  private takeSlot(): Promise<Slot> {
    this.taking ??= this.nextSlot().finally(() => (this.taking = undefined))
    return this.taking
  }

  private async nextSlot(): Promise<Slot> {
    if (this.current?.draining) await this.current.draining
    if (this.usable(this.current)) return this.current
    this.retire(this.current)
    this.current = undefined
    const spare = this.spare
    this.spare = undefined
    if (spare) {
      try {
        this.current = await spare
        return this.current
      } catch {
        // A spare that failed to prime: open one for this step below.
      }
    }
    // Cold: no primer, the step itself pays the first-message cost (as the one-shot path would).
    this.current = this.open()
    return this.current
  }

  private prepareSpare(): void {
    const spare = (async () => {
      const slot = this.open()
      try {
        await this.send(slot, this.options.primerLine(PRIMER), { signal: new AbortController().signal, timeoutMs: PRIME_TIMEOUT_MS })
      } catch (error) {
        this.retire(slot)
        throw error
      }
      return slot
    })()
    spare.catch(() => undefined)
    this.spare = spare
  }

  private open(): Slot {
    let child: AcpChild
    try {
      child = this.options.spawn()
    } catch (error) {
      throw new ClaudeResidentUnavailableError(errorText(error))
    }
    const slot: Slot = { child, steps: 0, spoke: false, dead: false }
    child.onLine((line) => {
      slot.spoke = true
      slot.listener?.(line)
    })
    child.onExit((reason) => {
      slot.dead = true
      slot.onDeath?.(reason)
    })
    return slot
  }

  /** Write one message and collect its lines up to the `result` event. */
  private send(slot: Slot, line: string, input: { signal: AbortSignal; timeoutMs: number; onLine?: (line: string) => void }): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const lines: string[] = []
      let timer: ReturnType<typeof setTimeout> | undefined
      const finish = (error?: Error): void => {
        if (timer) clearTimeout(timer)
        input.signal.removeEventListener('abort', onAbort)
        slot.listener = undefined
        slot.onDeath = undefined
        if (error) reject(error)
        else resolve(lines.join('\n'))
      }
      // A stopped step: the caller hears at once; the process ends its turn and stays for the next step.
      const onAbort = (): void => {
        finish(new Error('Claude CLI request was cancelled'))
        this.interrupt(slot)
      }
      slot.listener = (text) => {
        lines.push(text)
        input.onLine?.(text)
        if (isResultLine(text)) finish()
      }
      slot.onDeath = (reason) => {
        finish(
          slot.spoke
            ? new Error(`Claude CLI stopped: ${sanitizeCliError(reason)}`)
            : new ClaudeResidentUnavailableError(`Claude CLI could not start: ${sanitizeCliError(reason)}`)
        )
      }
      if (slot.dead) {
        slot.onDeath('exited')
        return
      }
      input.signal.addEventListener('abort', onAbort, { once: true })
      timer = setTimeout(() => {
        this.kill(slot)
        finish(new Error('Claude CLI timed out'))
      }, input.timeoutMs)
      try {
        slot.child.write(line.endsWith('\n') ? line : `${line}\n`)
      } catch (error) {
        this.kill(slot)
        finish(new ClaudeResidentUnavailableError(errorText(error)))
      }
    })
  }

  /** Ask the process to stop its turn; end it if it has not within the grace time. */
  private interrupt(slot: Slot): void {
    if (slot.dead) return
    slot.cut = true
    slot.draining = new Promise<void>((done) => {
      const end = (): void => {
        clearTimeout(grace)
        slot.listener = undefined
        slot.onDeath = undefined
        slot.draining = undefined
        done()
      }
      const grace = setTimeout(() => {
        this.kill(slot)
        end()
        if (!this.spare && !this.closed) this.prepareSpare()
      }, this.interruptGraceMs)
      slot.listener = (text) => {
        if (isResultLine(text)) end()
      }
      slot.onDeath = () => end()
      try {
        slot.child.write(`${interruptLine()}\n`)
      } catch {
        this.kill(slot)
        end()
      }
    })
  }

  private kill(slot: Slot): void {
    slot.dead = true
    slot.child.kill()
  }

  private retire(slot: Slot | undefined): void {
    if (!slot || slot.dead) return
    this.kill(slot)
  }

  private touch(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer)
    this.idleTimer = setTimeout(() => {
      // Idle: let the processes go; the next step or warm() starts again.
      this.retire(this.current)
      this.current = undefined
      const spare = this.spare
      this.spare = undefined
      spare?.then((slot) => this.retire(slot)).catch(() => undefined)
    }, this.idleTimeoutMs)
    ;(this.idleTimer as { unref?: () => void }).unref?.()
  }
}

function isResultLine(line: string): boolean {
  if (!line.includes('"result"')) return false
  try {
    return (JSON.parse(line) as { type?: unknown }).type === 'result'
  } catch {
    return false
  }
}

function errorText(error: unknown): string {
  return sanitizeCliError(error instanceof Error ? error.message : String(error))
}

let shared: { key: string; client: ClaudeResidentClient; dir: string } | undefined

/** The resident client for this CLI path and argument list; a different pair replaces it. */
export function claudeResident(config: { binary: string; args: string[]; primerLine: (text: string) => string }): ClaudeResidentClient {
  const key = JSON.stringify([config.binary, config.args])
  if (shared?.key === key) return shared.client
  drainClaudeResident()
  // A private, empty workspace: nothing for the planner to read.
  const dir = mkdtempSync(join(tmpdir(), 'freedive-claude-'))
  const client = new ClaudeResidentClient({
    primerLine: config.primerLine,
    spawn: () => childAsAcp(spawnCliChild({ binary: config.binary, args: config.args, cwd: dir }), 'Claude Code')
  })
  shared = { key, client, dir }
  return client
}

/** Stop the resident processes (provider switch, app stop). */
export function drainClaudeResident(): void {
  const current = shared
  shared = undefined
  if (!current) return
  current.client.close()
  try {
    rmSync(current.dir, { recursive: true, force: true })
  } catch {
    // ignore
  }
}
