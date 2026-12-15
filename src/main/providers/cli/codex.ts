import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { checkCliBinary, runCli, type CliRunResult } from './cli-runner'
import { collectResponseTexts, findPlanObject, sanitizeCliError, withTempDir, writePrivateFile } from './common'

export const CODEX_CLI_DESCRIPTOR: ProviderDescriptor = {
  id: 'cli-codex',
  label: 'Codex CLI (ChatGPT subscription)',
  kind: 'cli',
  transport: 'cli',
  description: 'Runs the installed codex CLI unchanged with read-only sandbox, ephemeral session and JSON schema output.',
  defaultModel: 'codex-cli',
  models: ['codex-cli'],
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

export interface CodexConfig {
  cliPath?: string
  model?: string
  timeoutMs?: number
}

export function buildCodexArgs(input: {
  schemaPath: string
  prompt: string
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
    '--ignore-user-config'
  ]
  if (input.model) args.push('--model', input.model)
  if (input.imagePath) args.push('-i', input.imagePath)
  args.push(input.prompt)
  return args
}

export interface CodexParseResult {
  text: string
  planObject?: unknown
  messages: string[]
  errors: string[]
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

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const outcome = await withTempDir('freedive-codex-', async (dir) => {
      const schemaPath = writePrivateFile(
        dir,
        'schema.json',
        JSON.stringify(ACTION_PLAN_JSON_SCHEMA)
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
        prompt: request.prompt,
        imagePath,
        model: this.config.model && this.config.model !== 'codex-cli' ? this.config.model : undefined
      })
      return runCli({
        binary: this.cliPath,
        args,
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
        model: this.descriptor.defaultModel,
        rawText: JSON.stringify(parsed.planObject),
        latency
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
      model: this.descriptor.defaultModel,
      rawText,
      latency
    })
  }
}

export type { FramePayload }
