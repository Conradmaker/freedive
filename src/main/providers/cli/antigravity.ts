import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { checkCliBinary, runCli } from './cli-runner'
import { collectResponseTexts, findPlanObject, parseJsonLines, sanitizeCliError } from './common'

export const ANTIGRAVITY_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-antigravity',
  label: 'Antigravity CLI (Google subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed agy CLI in plan mode with JSON schema output.',
  defaultModel: 'antigravity-cli',
  models: ['antigravity-cli'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: true
  }
}

export interface AntigravityCliConfig {
  cliPath?: string
  model?: string
  timeoutMs?: number
}

export function buildAntigravityArgs(input: { prompt?: string; hasFrame?: boolean }): string[] {
  const base = [
    '--json-schema',
    JSON.stringify(ACTION_PLAN_JSON_SCHEMA),
    '--mode',
    'plan',
    '--disable-slash-commands',
    '--sandbox'
  ]
  if (input.hasFrame) {
    return ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', ...base]
  }
  return ['-p', input.prompt ?? '', '--output-format', 'json', ...base]
}

/** JSONL user message for agy's stream-json input, with optional inline image. */
export function buildAntigravityInput(prompt: string, frame?: FramePayload): string {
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

export interface AntigravityParseResult {
  text: string
  planObject?: unknown
}

export function parseAntigravityOutput(stdout: string): AntigravityParseResult {
  const values = parseJsonLines(stdout)
  let planObject: unknown
  for (const value of values) {
    const found = findPlanObject(value)
    if (found !== undefined) {
      planObject = found
      break
    }
  }
  const texts = collectResponseTexts(values)
  const text = texts.join('\n') || (stdout.trim().startsWith('{') ? stdout.trim() : '')
  return { text, planObject }
}

export class AntigravityCliProvider implements Provider {
  readonly descriptor = ANTIGRAVITY_CLI_DESCRIPTOR
  private readonly cliPath: string
  private readonly timeoutMs: number

  constructor(config: AntigravityCliConfig = {}) {
    this.cliPath = config.cliPath ?? 'agy'
    this.timeoutMs = config.timeoutMs ?? 90_000
  }

  static async check(cliPath = 'agy') {
    const result = await checkCliBinary(cliPath, ['--version'])
    return { ...result, providerId: ANTIGRAVITY_CLI_DESCRIPTOR.id }
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const hasFrame = Boolean(request.frame)
    const args = buildAntigravityArgs({ prompt: request.prompt, hasFrame })
    const result = await runCli({
      binary: this.cliPath,
      args,
      stdin: hasFrame ? buildAntigravityInput(request.prompt, request.frame) : undefined,
      timeoutMs: this.timeoutMs,
      signal: request.signal
    })
    if (result.aborted) throw new Error('Antigravity CLI request was cancelled')
    if (result.errorMessage) {
      throw new Error(`Antigravity CLI could not start: ${result.errorMessage}`)
    }
    if (result.timedOut) throw new Error('Antigravity CLI timed out')
    if (result.code !== 0) {
      throw new Error(
        `Antigravity CLI failed (exit ${result.code}): ${sanitizeCliError(result.stderr || result.stdout)}`
      )
    }
    const parsed = parseAntigravityOutput(result.stdout)
    const latency = { inferenceMs: Date.now() - started }
    if (parsed.planObject !== undefined) {
      return toProviderResponse({
        providerId: this.descriptor.id,
        model: this.descriptor.defaultModel,
        rawText: JSON.stringify(parsed.planObject),
        latency
      })
    }
    if (!parsed.text) throw new Error('Antigravity CLI returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.descriptor.defaultModel,
      rawText: parsed.text,
      latency
    })
  }
}
