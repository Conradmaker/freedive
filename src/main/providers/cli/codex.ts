import {
  ACTION_PLAN_JSON_SCHEMA,
  stripNullValues,
  toStrictJsonSchema
} from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { CODEX_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { CODEX_CLI_DESCRIPTOR }
import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { checkCliBinary, runCli, type CliRunResult } from './cli-runner'
import { cliUsage, collectResponseTexts, findPlanObject, sanitizeCliError, withTempDir, writePrivateFile } from './common'


export interface CodexConfig {
  cliPath?: string
  model?: string
  timeoutMs?: number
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

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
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
