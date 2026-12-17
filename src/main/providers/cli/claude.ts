import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { CLAUDE_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { CLAUDE_CLI_DESCRIPTOR }
import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { prewarmCli, runPooledCli } from './cli-pool'
import { checkCliBinary } from './cli-runner'
import { cliUsage, collectResponseTexts, findPlanObject, parseJsonLines, sanitizeCliError } from './common'


export interface ClaudeCliConfig {
  cliPath?: string
  model?: string
  timeoutMs?: number
}

export function buildClaudeArgs(input: { model?: string } = {}): string[] {
  const args = [
    '-p',
    // stream-json output is only accepted together with --verbose in --print mode.
    '--verbose',
    // `--bare` skips keychain reads, which breaks subscription sign-in; load no
    // settings sources instead so user hooks and plugins stay out of the run.
    '--setting-sources',
    '',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--input-format',
    'stream-json',
    '--output-format',
    'stream-json',
    // Stream the plan as it is written so the first action can start early.
    '--include-partial-messages',
    '--json-schema',
    JSON.stringify(ACTION_PLAN_JSON_SCHEMA),
    '--tools',
    '',
    // Without --mcp-config, strict mode means no user/project MCP servers.
    '--strict-mcp-config'
  ]
  const model = normalizeCliModel(input.model)
  if (model) args.push('--model', model)
  return args
}

/** Start a warm Claude CLI spare for the next plan (no prompt is sent). */
export function prewarmClaudeCli(config: ClaudeCliConfig = {}): void {
  prewarmCli({
    binary: config.cliPath ?? 'claude',
    args: buildClaudeArgs({ model: config.model })
  })
}

/** Single JSONL user message for claude's stream-json input, with optional inline image. */
export function buildClaudeInput(prompt: string, frame?: FramePayload): string {
  const content: unknown[] = []
  if (frame) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: frame.mimeType, data: frame.dataBase64 }
    })
  }
  content.push({ type: 'text', text: prompt })
  return `${JSON.stringify({ type: 'user', message: { role: 'user', content } })}\n`
}

export interface ClaudeParseResult {
  text: string
  planObject?: unknown
  resultEvent?: Record<string, unknown>
}

export function parseClaudeOutput(stdout: string): ClaudeParseResult {
  const events = parseJsonLines(stdout)
  let planObject: unknown
  let resultEvent: Record<string, unknown> | undefined
  let structured = ''
  const assistantTexts: string[] = []
  for (const event of events) {
    if (typeof event !== 'object' || event === null) continue
    const record = event as Record<string, unknown>
    if (record['type'] === 'result') {
      resultEvent = record
      const structuredOutput = record['structured_output'] ?? record['structuredOutput']
      if (structuredOutput !== undefined) {
        const found = findPlanObject(structuredOutput)
        if (found !== undefined) planObject = found
        structured = JSON.stringify(structuredOutput)
      }
      if (typeof record['result'] === 'string') structured = structured || record['result']
    }
    if (record['type'] === 'assistant') {
      const message = record['message'] as Record<string, unknown> | undefined
      const content = Array.isArray(message?.['content']) ? (message['content'] as Array<Record<string, unknown>>) : []
      for (const block of content) {
        if (typeof block['text'] === 'string') assistantTexts.push(block['text'])
      }
    }
    const found = findPlanObject(record)
    if (found !== undefined && planObject === undefined) planObject = found
  }
  const text = structured || assistantTexts.join('\n') || collectResponseTexts(events).join('\n')
  return { text, planObject, resultEvent }
}

/**
 * Turn stream-json stdout into plan text pieces: the structured-output tool's
 * `input_json_delta` events carry the plan JSON as it is written.
 */
export function planDeltas(onText: (delta: string) => void): (chunk: string) => void {
  let pending = ''
  return (chunk) => {
    const lines = (pending + chunk).split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.includes('input_json_delta')) continue
      try {
        const delta = (JSON.parse(line) as { event?: { delta?: { type?: string; partial_json?: unknown } } }).event?.delta
        if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string') onText(delta.partial_json)
      } catch {
        // not a complete JSON line
      }
    }
  }
}

export class ClaudeCliProvider implements Provider {
  readonly descriptor = CLAUDE_CLI_DESCRIPTOR
  private readonly cliPath: string
  private readonly timeoutMs: number

  constructor(private readonly config: ClaudeCliConfig = {}) {
    this.cliPath = config.cliPath ?? 'claude'
    this.timeoutMs = config.timeoutMs ?? 90_000
  }

  static async check(cliPath = 'claude') {
    const result = await checkCliBinary(cliPath, ['--version'])
    return { ...result, providerId: CLAUDE_CLI_DESCRIPTOR.id }
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const result = await runPooledCli({
      binary: this.cliPath,
      args: buildClaudeArgs({ model: this.config.model }),
      stdin: buildClaudeInput(request.prompt, request.frame),
      timeoutMs: this.timeoutMs,
      signal: request.signal,
      onStdout: request.onText ? planDeltas(request.onText) : undefined
    })
    if (result.aborted) throw new Error('Claude CLI request was cancelled')
    if (result.errorMessage) throw new Error(`Claude CLI could not start: ${result.errorMessage}`)
    if (result.timedOut) throw new Error('Claude CLI timed out')
    if (result.code !== 0) {
      // stream-json failures (rate limits, auth) arrive as a result event on
      // stdout; prefer its short message over the raw JSONL event stream.
      const failure = parseClaudeOutput(result.stdout)
      const detail = failure.resultEvent?.['result']
      const message =
        typeof detail === 'string' && detail.trim().length > 0 ? detail : result.stderr || result.stdout
      throw new Error(`Claude CLI failed (exit ${result.code}): ${sanitizeCliError(message)}`)
    }
    const parsed = parseClaudeOutput(result.stdout)
    const latency = { inferenceMs: Date.now() - started }
    if (parsed.resultEvent && parsed.resultEvent['is_error'] === true) {
      throw new Error(`Claude CLI reported an error: ${sanitizeCliError(parsed.text)}`)
    }
    if (parsed.planObject !== undefined) {
      return toProviderResponse({
        providerId: this.descriptor.id,
        model: normalizeCliModel(this.config.model),
        rawText: JSON.stringify(parsed.planObject),
        latency,
        usage: cliUsage(result.stdout)
      })
    }
    if (!parsed.text) throw new Error('Claude CLI returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: parsed.text,
      latency,
      usage: cliUsage(result.stdout)
    })
  }
}
