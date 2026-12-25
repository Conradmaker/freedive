import {
  ACTION_PLAN_JSON_SCHEMA,
  stripNullValues,
  toStrictJsonSchema
} from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { CODEX_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { CODEX_CLI_DESCRIPTOR }
import type { FramePayload, Provider, ProviderRequest, ProviderResponse, ProviderUsage } from '@shared/provider'
import { buildAntigravityAcpPrompt } from './antigravity'
import { toProviderResponse } from '../plan'
import { checkCliBinary, runCli, type CliRunResult } from './cli-runner'
import { cliUsage, collectResponseTexts, findPlanObject, sanitizeCliError, withTempDir, writePrivateFile } from './common'
import {
  CodexAppServerUnavailableError,
  codexAppServer,
  drainCodexAppServer,
  type CodexAppServerClient,
  type CodexTurnResult
} from './codex-app-server'

/** CLI paths whose codex has no working `app-server`: one-shot `codex exec` for them. */
const appServerUnavailable = new Set<string>()

/** Start the resident app-server and prime a thread at session start. */
export function prewarmCodex(config: { cliPath?: string; model?: string; serviceTier?: string }): void {
  const cliPath = config.cliPath ?? 'codex'
  if (appServerUnavailable.has(cliPath)) return
  codexAppServer({ cliPath, model: normalizeCliModel(config.model), ...(config.serviceTier ? { serviceTier: config.serviceTier } : {}) }).warm()
}


export interface CodexConfig {
  cliPath?: string
  model?: string
  /** ChatGPT service tier per turn ("priority" = Fast), when the plan's catalog offers it. */
  serviceTier?: string
  /** Reasoning effort per turn; `low` when absent. */
  effort?: string
  /**
   * false: the plan through `outputSchema`. The default tells its shape in the prompt. Measured 2026-12-22 on
   * gpt-6-luna, the same ten steps twice in turn: first action p50 2.23 s with the schema, 1.59 s without, as often right.
   */
  plainPlan?: boolean
  timeoutMs?: number
  /** The resident app-server client (tests), or false for one-shot `codex exec` only. */
  appServer?: CodexAppServerClient | false
}

export function buildCodexArgs(input: {
  schemaPath: string
  imagePath?: string
  model?: string
}): string[] {
  const args = [
    'exec',
    '--json',
    '--output-schema',
    input.schemaPath,
    '--skip-git-repo-check',
    '--sandbox',
    'read-only',
    '--ephemeral',
    '--ignore-user-config',
    // Like the OpenAI API path: low effort keeps a step near 8 s instead of 11 s (smoke-cli, 2026-12-18).
    '-c',
    'model_reasoning_effort="low"'
  ]
  const model = normalizeCliModel(input.model)
  if (model) args.push('--model', model)
  // `-i/--image <FILE>...` is variadic and would swallow a trailing positional
  // prompt, so the prompt is sent on stdin and the image stays last.
  if (input.imagePath) args.push('-i', input.imagePath)
  return args
}

export interface CodexParseResult {
  text: string
  planObject?: unknown
  messages: string[]
  errors: string[]
}

/** Re-exported from shared action schema for backwards compatibility. */
export const toCodexStrictSchema = toStrictJsonSchema
export { stripNullValues }

function normalizePlanText(rawText: string): string {
  try {
    const parsed = JSON.parse(rawText) as unknown
    if (parsed && typeof parsed === 'object') return JSON.stringify(stripNullValues(parsed))
  } catch {
    // Not pure JSON; leave the text for the shared fenced-JSON extractor.
  }
  return rawText
}

/** Parse `codex exec --json` JSONL output and pull out the final agent message. */
export function parseCodexEvents(stdout: string): CodexParseResult {
  const messages: string[] = []
  const errors: string[] = []
  let planObject: unknown
  for (const line of stdout.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    let event: unknown
    try {
      event = JSON.parse(trimmed)
    } catch {
      continue
    }
    if (typeof event !== 'object' || event === null) continue
    const record = event as Record<string, unknown>
    const type = record['type']
    if (type === 'item.completed') {
      const item = record['item'] as Record<string, unknown> | undefined
      if (item?.['type'] === 'agent_message' && typeof item['text'] === 'string') {
        messages.push(item['text'])
      }
      const found = findPlanObject(item)
      if (found !== undefined) planObject = found
    } else if (type === 'error' || type === 'turn.failed') {
      errors.push(JSON.stringify(record['message'] ?? record['error'] ?? record['type']))
    } else if (type === 'message' && typeof record['text'] === 'string') {
      messages.push(record['text'])
    }
    const found = findPlanObject(record)
    if (found !== undefined && planObject === undefined) planObject = found
  }
  return { text: messages.join('\n'), planObject, messages, errors }
}

export class CodexCliProvider implements Provider {
  readonly descriptor = CODEX_CLI_DESCRIPTOR
  private readonly cliPath: string
  private readonly timeoutMs: number

  constructor(private readonly config: CodexConfig = {}) {
    this.cliPath = config.cliPath ?? 'codex'
    this.timeoutMs = config.timeoutMs ?? 90_000
  }

  static async check(cliPath = 'codex') {
    const result = await checkCliBinary(cliPath, ['--version'])
    return { ...result, providerId: CODEX_CLI_DESCRIPTOR.id }
  }

  /** Start the resident app-server and prime a thread while the person is still talking. */
  warm(): void {
    const client = this.appServerClient()
    client?.warm()
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const client = this.appServerClient()
    if (client) {
      try {
        return await this.planOverAppServer(request, client)
      } catch (error) {
        if (!(error instanceof CodexAppServerUnavailableError)) throw error
        // A codex without a working `app-server` (older build): one-shot runs from now on.
        appServerUnavailable.add(this.cliPath)
        if (!this.config.appServer) drainCodexAppServer()
      }
    }
    return this.planOneShot(request)
  }

  async jot(prompt: string, signal: AbortSignal, model?: string): Promise<{ text: string; usage?: ProviderUsage }> {
    const client = this.appServerClient()
    // Without the resident process every question starts Codex anew: too much for a note.
    if (!client) throw new Error('Codex takes no notes without its app server')
    const { text, usage } = await client.jot(prompt, signal, this.timeoutMs, normalizeCliModel(model))
    return { text, ...(usage ? { usage } : {}) }
  }

  private appServerClient(): CodexAppServerClient | undefined {
    if (this.config.appServer === false || appServerUnavailable.has(this.cliPath)) return undefined
    return (
      this.config.appServer ??
      codexAppServer({
        cliPath: this.cliPath,
        model: normalizeCliModel(this.config.model),
        ...(this.config.serviceTier ? { serviceTier: this.config.serviceTier } : {}),
        ...(this.config.effort ? { effort: this.config.effort } : {})
      })
    )
  }

  private async planOverAppServer(request: ProviderRequest, client: CodexAppServerClient): Promise<ProviderResponse> {
    const started = Date.now()
    const ask = (plain: boolean): Promise<CodexTurnResult> =>
      client.turn({
        text: plain ? buildAntigravityAcpPrompt(request.prompt, Boolean(request.frame)) : request.prompt,
        systemPrompt: request.systemPrompt,
        userPrompt: request.userPrompt,
        frame: request.frame,
        ...(plain ? {} : { outputSchema: toCodexStrictSchema(ACTION_PLAN_JSON_SCHEMA) }),
        signal: request.signal,
        timeoutMs: this.timeoutMs,
        onText: request.onText
      })
    const plain = this.config.plainPlan !== false
    let result = await ask(plain)
    // Prose in place of the plan: once more, held to the schema.
    if (plain && result.text.trim() && !result.text.includes('{')) result = await ask(false)
    if (!result.text.trim()) throw new Error('Codex returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: normalizePlanText(result.text),
      latency: { inferenceMs: Date.now() - started },
      usage: result.usage
    })
  }

  private async planOneShot(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const outcome = await withTempDir('freedive-codex-', async (dir) => {
      const schemaPath = writePrivateFile(
        dir,
        'schema.json',
        JSON.stringify(toCodexStrictSchema(ACTION_PLAN_JSON_SCHEMA))
      )
      let imagePath: string | undefined
      if (request.frame) {
        imagePath = writePrivateFile(
          dir,
          request.frame.mimeType === 'image/png' ? 'screen.png' : 'screen.jpg',
          Buffer.from(request.frame.dataBase64, 'base64')
        )
      }
      const args = buildCodexArgs({
        schemaPath,
        imagePath,
        model: normalizeCliModel(this.config.model)
      })
      return runCli({
        binary: this.cliPath,
        args,
        stdin: request.prompt,
        cwd: dir,
        timeoutMs: this.timeoutMs,
        signal: request.signal
      })
    })
    return this.finish(outcome, started)
  }

  finish(result: CliRunResult, started: number): ProviderResponse {
    if (result.aborted) throw new Error('Codex CLI request was cancelled')
    if (result.errorMessage) throw new Error(`Codex CLI could not start: ${result.errorMessage}`)
    if (result.timedOut) throw new Error('Codex CLI timed out')
    if (result.code !== 0) {
      throw new Error(`Codex CLI failed (exit ${result.code}): ${sanitizeCliError(result.stderr || result.stdout)}`)
    }
    const parsed = parseCodexEvents(result.stdout)
    const latency = { inferenceMs: Date.now() - started }
    if (parsed.planObject !== undefined) {
      return toProviderResponse({
        providerId: this.descriptor.id,
        model: normalizeCliModel(this.config.model),
        rawText: normalizePlanText(JSON.stringify(parsed.planObject)),
        latency,
        usage: cliUsage(result.stdout)
      })
    }
    const candidates = [...parsed.messages, ...collectResponseTexts(result.stdout)]
    const rawText = candidates.find((text) => text.includes('"actions"')) ?? parsed.text
    if (!rawText) {
      throw new Error(
        `Codex CLI returned no action plan${parsed.errors.length ? `: ${sanitizeCliError(parsed.errors.join(' '))}` : ''}`
      )
    }
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: normalizePlanText(rawText),
      latency,
      usage: cliUsage(result.stdout)
    })
  }
}

export type { FramePayload }
