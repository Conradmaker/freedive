import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { ANTIGRAVITY_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { ANTIGRAVITY_CLI_DESCRIPTOR }
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { checkCliBinary, runCli } from './cli-runner'
import {
  collectResponseTexts,
  findPlanObject,
  jsonLineReader,
  parseJsonLines,
  sanitizeCliError,
  withTempDir,
  writePrivateFile
} from './common'


export interface AntigravityCliConfig {
  cliPath?: string
  model?: string
  timeoutMs?: number
}

export interface AntigravityArgsInput {
  prompt?: string
  hasFrame?: boolean
  /** Directory holding the private screenshot file for the frame path. */
  addDir?: string
  /** Selected model id; empty/legacy placeholders mean "CLI default" (no flag). */
  model?: string
}

export function buildAntigravityArgs(input: AntigravityArgsInput): string[] {
  const base = [
    '--json-schema',
    JSON.stringify(ACTION_PLAN_JSON_SCHEMA),
    '--mode',
    'plan',
    '--disable-slash-commands',
    '--sandbox'
  ]
  const model = normalizeCliModel(input.model)
  if (model) base.push('--model', model)
  if (input.hasFrame) {
    const dir = input.addDir ? ['--add-dir', input.addDir] : []
    // `--print/-p` takes an optional prompt value and otherwise consumes the next
    // argument, so the prompt is attached with `=` and the other flags stay separate.
    return ['--input-format', 'stream-json', '--output-format', 'stream-json', '--print=', ...base, ...dir]
  }
  return [`--print=${input.prompt ?? ''}`, '--output-format', 'json', ...base]
}

/** NDJSON user turn for agy's stream-json input (text content blocks only). */
export function buildAntigravityInput(prompt: string): string {
  return `${JSON.stringify({
    event: 'user',
    message: { content: [{ type: 'text', text: prompt }] }
  })}\n`
}

/**
 * agy's stream-json input only accepts text blocks, so the screenshot is saved
 * inside a private temp directory and referenced for its read-only `view_file`
 * tool. The directory is added to the run's workspace and deleted afterwards.
 */
export function buildAntigravityFramePrompt(prompt: string, imagePath: string): string {
  return [
    `A screenshot of the current screen is saved at ${imagePath}.`,
    'Use the view_file tool to look at that image before planning any action.',
    'Do not modify files or run commands.',
    '',
    prompt
  ].join('\n')
}

export interface AntigravityParseResult {
  text: string
  planObject?: unknown
}

/** Pull the short error message out of agy's result event, if present. */
export function extractAntigravityError(stdout: string): string | undefined {
  for (const value of parseJsonLines(stdout)) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue
    const record = value as Record<string, unknown>
    const result = record['result']
    if (result && typeof result === 'object' && !Array.isArray(result)) {
      const nested = (result as Record<string, unknown>)['error']
      if (typeof nested === 'string' && nested.trim().length > 0) return nested
    }
    const error = record['error']
    if (typeof error === 'string' && error.trim().length > 0) return error
  }
  return undefined
}

/**
 * Turn agy stream-json stdout into plan text pieces: `agent_response` steps
 * carry the reply as `text_delta`. Only text written after agy has opened the
 * screenshot counts, so a guess made before looking never runs.
 */
export function antigravityPlanDeltas(onText: (delta: string) => void): (chunk: string) => void {
  let looked = false
  return jsonLineReader('step_update', (value) => {
    const step = (value as { step_update?: { step_type?: string; state?: string; text_delta?: unknown } }).step_update
    if (step?.step_type === 'tool' && step.state === 'DONE') looked = true
    else if (looked && step?.step_type === 'agent_response' && typeof step.text_delta === 'string') onText(step.text_delta)
  })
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
  private readonly config: AntigravityCliConfig

  constructor(config: AntigravityCliConfig = {}) {
    this.config = config
    this.cliPath = config.cliPath ?? 'agy'
    this.timeoutMs = config.timeoutMs ?? 90_000
  }

  static async check(cliPath = 'agy') {
    const result = await checkCliBinary(cliPath, ['--version'])
    return { ...result, providerId: ANTIGRAVITY_CLI_DESCRIPTOR.id }
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const frame = request.frame
    const outcome = frame
      ? await withTempDir('freedive-agy-', async (dir) => {
          const extension = frame.mimeType === 'image/png' ? 'png' : 'jpg'
          const imagePath = writePrivateFile(dir, `screen.${extension}`, Buffer.from(frame.dataBase64, 'base64'))
          return runCli({
            binary: this.cliPath,
            args: buildAntigravityArgs({ hasFrame: true, addDir: dir, model: this.config.model }),
            stdin: buildAntigravityInput(buildAntigravityFramePrompt(request.prompt, imagePath)),
            cwd: dir,
            timeoutMs: this.timeoutMs,
            signal: request.signal,
            onStdout: request.onText ? antigravityPlanDeltas(request.onText) : undefined
          })
        })
      : await runCli({
          binary: this.cliPath,
          args: buildAntigravityArgs({
            prompt: request.prompt,
            hasFrame: false,
            model: this.config.model
          }),
          timeoutMs: this.timeoutMs,
          signal: request.signal
        })
    if (outcome.aborted) throw new Error('Antigravity CLI request was cancelled')
    if (outcome.errorMessage) {
      throw new Error(`Antigravity CLI could not start: ${outcome.errorMessage}`)
    }
    if (outcome.timedOut) throw new Error('Antigravity CLI timed out')
    if (outcome.code !== 0) {
      const message = extractAntigravityError(outcome.stdout) ?? (outcome.stderr || outcome.stdout)
      throw new Error(
        `Antigravity CLI failed (exit ${outcome.code}): ${sanitizeCliError(message)}`
      )
    }
    const parsed = parseAntigravityOutput(outcome.stdout)
    const latency = { inferenceMs: Date.now() - started }
    if (parsed.planObject !== undefined) {
      return toProviderResponse({
        providerId: this.descriptor.id,
        model: normalizeCliModel(this.config.model),
        rawText: JSON.stringify(parsed.planObject),
        latency
      })
    }
    if (!parsed.text) throw new Error('Antigravity CLI returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: parsed.text,
      latency
    })
  }
}
