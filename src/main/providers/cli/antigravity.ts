import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { ANTIGRAVITY_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { ANTIGRAVITY_CLI_DESCRIPTOR }
import type { Provider, ProviderRequest, ProviderResponse, ProviderUsage } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { AcpUnavailableError, antigravityAcp, antigravityOptions, askAcpOnce, drainAntigravityAcp, type AntigravityAcpClient } from './antigravity-acp'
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
  /**
   * The resident ACP connection (default). `false` runs one `agy --print`
   * process per step, the path used when `agy acp` is not available.
   */
  acp?: AntigravityAcpClient | false
}

/** CLI paths whose `agy acp` did not start; they keep the one-shot path for this app run. */
const acpUnavailable = new Set<string>()

/** Start the resident connection and its first session before the first step. */
export function prewarmAntigravity(config: { cliPath?: string; model?: string }): void {
  const cliPath = config.cliPath ?? 'agy'
  if (acpUnavailable.has(cliPath)) return
  antigravityAcp({ cliPath, model: normalizeCliModel(config.model) }).warm()
}

/**
 * Prompt for the resident path: the screenshot is attached as an image block,
 * so there is nothing to open, and no tool may run.
 */
export function buildAntigravityAcpPrompt(prompt: string, hasFrame: boolean): string {
  return [
    ...(hasFrame ? ['The attached image is a screenshot of the current screen.'] : []),
    'Do not use any tools, read files or run commands. Reply with only the JSON object.',
    // No --json-schema on this path: show the shape the schema would have enforced.
    'Put "actions" before "say" for streaming. Prefer numbered #N controls: click{element}, type{element,text,submit}.',
    'Example: {"actions":[{"type":"click","element":3},{"type":"type","element":4,"text":"hello","submit":true},{"type":"done","summary":"Done"}],"say":"Done."}',
    // Without it Codex never gave `when`: 9 of its 29 calls on real sites only said "done" (2026-12-22).
    'With a click that opens the page asked for: {"actions":[{"type":"click","element":3},{"type":"done","summary":"Opened the releases.","when":"Releases"}]}',
    // This path opens a new session for every step: what it does not write down is gone.
    'With a fact a later screen needs: {"actions":[{"type":"click","element":7}],"note":"Order number: 4417"}',
    '',
    prompt
  ].join('\n')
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

  warm(): void {
    if (this.config.acp === false) return
    prewarmAntigravity({ cliPath: this.cliPath, model: this.config.model })
  }

  jot(prompt: string, signal: AbortSignal, model = this.config.model): Promise<{ text: string; usage?: ProviderUsage }> {
    return askAcpOnce('freedive-agy-', (dir) => antigravityOptions({ cliPath: this.cliPath, model: normalizeCliModel(model) }, dir), { prompt, signal, timeoutMs: this.timeoutMs })
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    if (this.config.acp !== false && !acpUnavailable.has(this.cliPath)) {
      try {
        return await this.planOverAcp(request, this.config.acp ?? antigravityAcp({ cliPath: this.cliPath, model: normalizeCliModel(this.config.model) }))
      } catch (error) {
        if (!(error instanceof AcpUnavailableError)) throw error
        // An agy without a working `acp` (older build): one-shot runs from now on.
        acpUnavailable.add(this.cliPath)
        if (!this.config.acp) drainAntigravityAcp()
      }
    }
    return this.planOneShot(request)
  }

  private async planOverAcp(request: ProviderRequest, client: AntigravityAcpClient): Promise<ProviderResponse> {
    const started = Date.now()
    const result = await client.prompt({
      text: buildAntigravityAcpPrompt(request.prompt, Boolean(request.frame)),
      frame: request.frame,
      signal: request.signal,
      timeoutMs: this.timeoutMs,
      onText: request.onText
    })
    if (!result.text.trim()) throw new Error('Antigravity returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: result.text,
      latency: { inferenceMs: Date.now() - started },
      usage: result.usage
    })
  }

  private async planOneShot(request: ProviderRequest): Promise<ProviderResponse> {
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
