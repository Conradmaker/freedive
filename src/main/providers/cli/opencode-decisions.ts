import type { ChildProcess } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NOT_MEASURED, type DecisionModel } from '@shared/decision-models'
import { postJson, ProviderHttpError, type FetchLike } from '../http'
import type { ChoiceAnswer, DecisionAsker } from '../turn/system-one-picker'
import { childAsAcp } from './antigravity-acp'
import { spawnCliChild } from './cli-runner'
import { dropTempDir } from './common'

/**
 * OpenCode Go's decision models with the sign-in OpenCode already has: no key to paste, and its credential file is
 * never read. OpenCode's own server asks them (`POST /api/experimental/generate/decisions`, opencode.ai/docs/server,
 * seen in 2.5.1). Freedive starts one of its own, on this computer only, behind a random password; with `--stdio` it
 * ends when Freedive does. Measured 2026-12-22: up in 0.13 s, models listed after 2 s, an answer in 0.30-0.50 s, 146 MB.
 */
const START_TIMEOUT_MS = 10_000
const SETTLE_TIMEOUT_MS = 15_000
const IDLE_MS = 30 * 60_000
/** Not installed, signed out or too old: not started again for this long. */
const REST_MS = 10 * 60_000
/** The one free model anybody signed in or not can ask, after those of the subscription. */
export const OPENCODE_FREE_DECISION = 'opencode/jev-1.13-free'

export class OpenCodeDecisionsUnavailable extends Error {}

interface Server {
  url: string
  headers: Record<string, string>
  models: string[]
}

type DecisionCall = Parameters<DecisionAsker['ask']>[0]
/** The smallest question there is: whether the model answers yet. */
const HELLO: Pick<DecisionCall, 'state' | 'questions'> = {
  state: 'OK',
  questions: { ready: { type: 'choice', instructions: 'Is this OK?', criteria: { yes: 'Yes', no: 'No' } } }
}

export interface OpenCodeDecisionsConfig {
  cliPath?: string
  /** Go's models in the order they are preferred; the first the sign-in has is asked. */
  prefer: readonly DecisionModel[]
  fetchImpl?: FetchLike
  spawn?: (password: string) => ChildProcess
  pollMs?: number
}

export class OpenCodeDecisions implements DecisionAsker {
  private child: ChildProcess | undefined
  private server: Promise<Server> | undefined
  private ready: Server | undefined
  private dir: string | undefined
  private idle: NodeJS.Timeout | undefined
  private restingUntil = 0

  constructor(private readonly config: OpenCodeDecisionsConfig) {}

  get available(): boolean {
    return Date.now() >= this.restingUntil
  }

  /** Of the model in use, once the server has said what the sign-in has. */
  get sureAt(): number | undefined {
    return this.ready && this.choose(this.ready.models)?.sureAt
  }

  warm(): void {
    if (!this.available) return
    void this.start().catch(() => undefined)
  }

  async ask(call: DecisionCall, signal: AbortSignal): Promise<Record<string, ChoiceAnswer> | undefined> {
    // Still starting: this question is the brain's. The next one finds it ready.
    if (!this.ready) {
      this.warm()
      return undefined
    }
    this.touch()
    return this.send(this.ready, call, signal)
  }

  private async send(server: Server, call: Pick<DecisionCall, 'state' | 'questions'>, signal: AbortSignal): Promise<Record<string, ChoiceAnswer> | undefined> {
    const model = this.choose(server.models)
    if (!model) return undefined
    const [providerID, ...id] = model.id.split('/')
    try {
      const { json } = await postJson(
        `${server.url}/api/experimental/generate/decisions`,
        server.headers,
        {
          model: { providerID, id: id.join('/') },
          input: [{ type: 'text', text: call.state }],
          questions: Object.entries(call.questions).map(([name, question]) => ({
            type: 'choice',
            name,
            instructions: question.instructions,
            choices: Object.entries(question.criteria).map(([value, description]) => ({ value, description }))
          }))
        },
        { signal, fetchImpl: this.config.fetchImpl, timeoutMs: 5000, maxRetries: 0 }
      )
      const answers = (json as { data?: { answers?: Array<{ name?: string; choice?: unknown; probabilities?: Array<{ value?: unknown; probability?: unknown }> }> } } | undefined)?.data?.answers
      return Object.fromEntries(
        (answers ?? []).map((answer) => [
          String(answer.name),
          { choice: answer.choice, probabilities: Object.fromEntries((answer.probabilities ?? []).map((one) => [String(one.value), one.probability])) }
        ])
      )
    } catch (error) {
      // It reloads its models now and then and knows none for a moment: not the plan's refusal, so no long rest.
      if (error instanceof ProviderHttpError && error.status === 404) return undefined
      throw error
    }
  }

  close(): void {
    clearTimeout(this.idle)
    const child = this.child
    this.child = undefined
    this.server = undefined
    this.ready = undefined
    child?.stdin?.end()
    child?.kill('SIGTERM')
    if (this.dir) dropTempDir(this.dir)
    this.dir = undefined
  }

  private choose(models: readonly string[]): DecisionModel | undefined {
    return [...this.config.prefer.map(({ id, sureAt }) => ({ id: `opencode-go/${id}`, sureAt })), { id: OPENCODE_FREE_DECISION, sureAt: NOT_MEASURED }].find(({ id }) => models.includes(id))
  }

  private touch(): void {
    clearTimeout(this.idle)
    this.idle = setTimeout(() => this.close(), IDLE_MS)
    this.idle.unref?.()
  }

  private start(): Promise<Server> {
    if (this.server) return this.server
    this.touch()
    const starting = this.open()
    this.server = starting
    starting.then(
      (server) => {
        if (this.server === starting) this.ready = server
      },
      () => {
        if (this.server === starting) this.close()
        this.restingUntil = Date.now() + REST_MS
      }
    )
    return starting
  }

  private async open(): Promise<Server> {
    const password = randomBytes(24).toString('hex')
    const child =
      this.config.spawn?.(password) ??
      spawnCliChild({
        binary: this.config.cliPath ?? 'opencode',
        args: ['serve', '--stdio'],
        // A private, empty workspace, and no tool may run: only questions are asked here.
        cwd: (this.dir ??= mkdtempSync(join(tmpdir(), 'freedive-decide-'))),
        extraEnv: { OPENCODE_SERVER_PASSWORD: password, OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { '*': 'deny' } }) }
      })
    this.child = child
    const lines = childAsAcp(child, 'OpenCode')
    const url = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new OpenCodeDecisionsUnavailable('OpenCode did not start in time')), START_TIMEOUT_MS)
      lines.onLine((line) => {
        const said = /"url"\s*:\s*"(http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d+)\/?"/.exec(line)?.[1]
        if (said) resolve(said)
      })
      lines.onExit((reason) => {
        clearTimeout(timer)
        reject(new OpenCodeDecisionsUnavailable(`OpenCode stopped (${reason})`))
        if (this.child === child) this.close()
      })
    })
    const headers = { authorization: `Basic ${Buffer.from(`opencode:${password}`).toString('base64')}` }
    // The list fills up while its providers load: taken once it stays the same. Listed models are still "not found" for a
    // few seconds more (seven questions in a row were lost to that), so one small question has to come through first.
    let before = ''
    for (const until = Date.now() + SETTLE_TIMEOUT_MS; Date.now() < until && this.child === child; ) {
      const models = await this.list(url, headers).catch(() => [])
      const now = models.join()
      const server = { url, headers, models }
      if (now === before && this.choose(models) && (await this.send(server, HELLO, AbortSignal.timeout(5000)))) return server
      before = now
      await new Promise((resolve) => setTimeout(resolve, this.config.pollMs ?? 700))
    }
    throw new OpenCodeDecisionsUnavailable('OpenCode has no decision model (signed out, or too old a version)')
  }

  private async list(url: string, headers: Record<string, string>): Promise<string[]> {
    const response = await (this.config.fetchImpl ?? fetch)(`${url}/api/model?types=decision`, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) })
    const { data } = (await response.json()) as { data?: Array<{ id?: string; providerID?: string; type?: string; enabled?: boolean }> }
    return (data ?? []).filter((model) => model.type === 'decision' && model.enabled !== false).map((model) => `${model.providerID}/${model.id}`)
  }
}
