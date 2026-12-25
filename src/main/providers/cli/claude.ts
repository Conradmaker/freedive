import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import { normalizeCliModel } from '@shared/cli-providers'

import { CLAUDE_CLI_DESCRIPTOR } from '@shared/provider-descriptors'

export { CLAUDE_CLI_DESCRIPTOR }
import { createHash } from 'node:crypto'
import { picturesOf, type FramePayload, type Provider, type ProviderRequest, type ProviderResponse, type ProviderUsage } from '@shared/provider'
import { toProviderResponse } from '../plan'
import { prewarmCli, runPooledCli } from './cli-pool'
import { checkCliBinary, runCli } from './cli-runner'
import { claudeResident, ClaudeResidentUnavailableError, type ClaudeResidentClient } from './claude-resident'
import { cliUsage, collectResponseTexts, findPlanObject, jsonLineReader, parseJsonLines, sanitizeCliError } from './common'


export interface ClaudeCliConfig {
  cliPath?: string
  model?: string
  /** `--effort`; Claude Code's own default when absent. */
  effort?: string
  /**
   * false: the plan through `--json-schema`. The default is plain text with the shape told in the system prompt: the
   * schema is a tool call of Claude Code's own, whose input arrives late and in lumps. Measured 2026-12-22 (Haiku, the
   * same ten steps): first action p50 1.90 s with it, 0.82-0.87 s without; whole reply 2.20 s and 0.95-1.04 s.
   */
  plainPlan?: boolean
  timeoutMs?: number
  /** The resident process (claude-resident.ts); false uses only the one-shot spare (tests). */
  resident?: ClaudeResidentClient | false
}

/** Argument lists whose resident process could not start: those use the one-shot path for this app run. */
const residentUnavailable = new Set<string>()

function residentFor(config: ClaudeCliConfig): ClaudeResidentClient | undefined {
  if (config.resident === false) return undefined
  if (config.resident) return config.resident
  const binary = config.cliPath ?? 'claude'
  const args = buildClaudeArgs(config)
  if (residentUnavailable.has(JSON.stringify([binary, args]))) return undefined
  return claudeResident({ binary, args, primerLine: (text) => buildClaudeInput(text).trimEnd() })
}

/**
 * The model that plans when none is chosen, at low effort. Measured 2026-12-22 on goals not tuned on, one round each:
 * eight in made-up apps and seven on real sites in a real Chrome window, Sonnet at low effort reached 15 of 15 in 90 s,
 * Haiku 13 of 15 in 93 s. Haiku starts sooner (first action p50 1.1 s against 1.7 s) but takes a step more now and then.
 */
export const CLAUDE_PLAN_MODEL = 'sonnet'

/**
 * For small side jobs, and the planner until 2026-12-22. Like Freefall's and open-skydive's default planner (Haiku 5.5): measured
 * 12-20 on five spoken clicks with Freedive's own frame and numbered controls, Claude Code's default took
 * 2.5-3.8 s a warm step and missed one (4/5), `haiku` 1.8-2.3 s and hit 5/5 (tests/live/brains-live.test.ts).
 */
export const CLAUDE_FAST_MODEL = 'haiku'

/** Claude Code's own system prompt is about writing code; the rules of the plan itself come with the first message. */
const PLAIN_PLAN_RULES = [
  'You plan the next actions of a computer-control app. You have no tools.',
  'Answer every message with exactly one JSON object and nothing before or after it: no prose, no code fence.',
  // Told that a question may go inside the JSON too, Haiku asked back on 2 of 8 goals it could simply have done.
  'The person is waiting for it to be done: act on what the message shows, one step at a time when the target is not in view yet, and ask only when two readings would do different things.',
  'Its shape: {"actions":[...],"say":"...","note":"..."}, "actions" first. Prefer numbered #N controls: {"type":"click","element":3}, {"type":"type","element":4,"text":"hello","submit":true}, {"type":"done","summary":"Done"}. A whole answer: {"actions":[{"type":"click","element":3},{"type":"done","summary":"Opened the releases.","when":"Releases"}]}.'
].join('\n')

const NOT_A_PLAN = 'That was not the JSON object. Answer the same request again with only the JSON object.'

/** The stream of the second try, as `onLine` gives it. */
const againDeltas = (onText: (delta: string) => void): ((line: string) => void) => {
  const read = planDeltas(onText, true)
  return (line) => read(`${line}\n`)
}

export function buildClaudeArgs(input: { model?: string; effort?: string; plainPlan?: boolean } = {}): string[] {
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
    ...(input.plainPlan === false ? ['--json-schema', JSON.stringify(ACTION_PLAN_JSON_SCHEMA)] : []),
    '--tools',
    '',
    // Without --mcp-config, strict mode means no user/project MCP servers.
    '--strict-mcp-config'
  ]
  const model = normalizeCliModel(input.model) ?? CLAUDE_PLAN_MODEL
  args.push('--model', model)
  // Left alone, Claude Code's own default effort makes every step think at length. Haiku is quick as it is.
  const effort = input.effort ?? (/haiku/i.test(model) ? undefined : 'low')
  if (effort) args.push('--effort', effort)
  if (input.plainPlan !== false) args.push('--system-prompt', PLAIN_PLAN_RULES)
  return args
}

/**
 * Get Claude ready for the next plan: the resident process (opened and primed with one tiny message), or
 * the warm one-shot spare when the resident one could not start.
 */
export function prewarmClaudeCli(config: ClaudeCliConfig = {}): void {
  const resident = residentFor(config)
  if (resident) {
    resident.warm()
    return
  }
  prewarmCli({
    binary: config.cliPath ?? 'claude',
    args: buildClaudeArgs(config)
  })
}

/** Single JSONL user message for claude's stream-json input, with optional inline image. */
export function buildClaudeInput(prompt: string, frame?: FramePayload): string {
  const content: unknown[] = []
  for (const picture of picturesOf(frame)) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: picture.mimeType, data: picture.dataBase64 }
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
export function planDeltas(onText: (delta: string) => void, plain = false): (chunk: string) => void {
  // A second message in one request (the CLI retrying the API call, or asking for the plan again) writes the plan
  // from the start: streamed on top of the first, its actions would run twice. What the first one streamed has
  // run; the full result at the end adds only what is new (StreamGuard; Freefall drops a retried attempt's text).
  let sent = false
  let muted = false
  return jsonLineReader('stream_event', (value) => {
    const event = (value as { event?: { type?: string; delta?: { type?: string; partial_json?: unknown; text?: unknown } } }).event
    if (event?.type === 'message_start') {
      if (sent) muted = true
      return
    }
    const delta = event?.delta
    const piece = delta?.type === 'input_json_delta' ? delta.partial_json : plain && delta?.type === 'text_delta' ? delta.text : undefined
    if (!muted && typeof piece === 'string') {
      sent = true
      onText(piece)
    }
  })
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

  warm(): void {
    residentFor(this.config)?.warm()
  }

  /** One process of its own: the resident one answers in turn, and the person's next request must not wait. */
  async write(prompt: string, signal: AbortSignal, model: string = CLAUDE_FAST_MODEL): Promise<{ text: string; usage?: ProviderUsage }> {
    const result = await runCli({
      binary: this.cliPath,
      args: [
        '-p', '--verbose', '--setting-sources', '', '--no-session-persistence', '--disable-slash-commands',
        '--output-format', 'stream-json', '--tools', '', '--strict-mcp-config', ...(model ? ['--model', model] : [])
      ],
      stdin: prompt,
      timeoutMs: this.timeoutMs,
      signal
    })
    if (result.aborted) throw new Error('Claude CLI request was cancelled')
    const parsed = parseClaudeOutput(result.stdout)
    if (result.code !== 0 || result.errorMessage || result.timedOut || parsed.resultEvent?.['is_error'] === true) throw new Error('Claude CLI did not answer')
    return { text: parsed.text, usage: cliUsage(result.stdout) }
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const plain = this.config.plainPlan !== false
    const resident = residentFor(this.config)
    if (resident) {
      let stdout: string | undefined
      try {
        const onChunk = request.onText ? planDeltas(request.onText, plain) : undefined
        // With a close-up beside it the picture is never "the same as before".
        const frameHash = request.frame?.dataBase64 && !request.frame.closeUp
          ? `${request.frame.mimeType}:${request.frame.width}x${request.frame.height}:${request.frame.dataBase64.length}:${createHash('sha1').update(request.frame.dataBase64).digest('base64url')}`
          : undefined
        stdout = await resident.step({
          line: buildClaudeInput(request.prompt, request.frame).trimEnd(),
          compactLine: request.userPrompt ? buildClaudeInput(request.userPrompt, request.frame).trimEnd() : undefined,
          compactNoImageLine:
            request.userPrompt && frameHash
              ? buildClaudeInput(
                  `Fresh screenshot is unchanged from the previous image in this thread.\n\n${request.userPrompt}`,
                  undefined
                ).trimEnd()
              : undefined,
          frameHash,
          systemPrompt: request.systemPrompt,
          signal: request.signal,
          timeoutMs: this.timeoutMs,
          onLine: onChunk ? (line) => onChunk(`${line}\n`) : undefined
        })
      } catch (error) {
        if (!(error instanceof ClaudeResidentUnavailableError)) throw error
        // Never answered: nothing was billed. The one-shot path, now and for the rest of this run.
        residentUnavailable.add(JSON.stringify([this.cliPath, buildClaudeArgs(this.config)]))
      }
      if (stdout !== undefined) {
        const reply = parseClaudeOutput(stdout)
        // Prose in place of the plan (1 of 30 steps measured): ask once more, in the same conversation.
        if (plain && reply.resultEvent?.['is_error'] !== true && reply.text && !reply.text.includes('{')) {
          stdout = await resident.step({
            line: buildClaudeInput(NOT_A_PLAN).trimEnd(),
            signal: request.signal,
            timeoutMs: this.timeoutMs,
            onLine: request.onText ? againDeltas(request.onText) : undefined
          })
        }
        return this.fromOutput(stdout, started)
      }
    }
    const result = await runPooledCli({
      binary: this.cliPath,
      args: buildClaudeArgs(this.config),
      stdin: buildClaudeInput(request.prompt, request.frame),
      timeoutMs: this.timeoutMs,
      signal: request.signal,
      onStdout: request.onText ? planDeltas(request.onText, plain) : undefined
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
    return this.fromOutput(result.stdout, started)
  }

  private fromOutput(stdout: string, started: number): ProviderResponse {
    const parsed = parseClaudeOutput(stdout)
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
        usage: cliUsage(stdout)
      })
    }
    if (!parsed.text) throw new Error('Claude CLI returned no action plan')
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: normalizeCliModel(this.config.model),
      rawText: parsed.text,
      latency,
      usage: cliUsage(stdout)
    })
  }
}
