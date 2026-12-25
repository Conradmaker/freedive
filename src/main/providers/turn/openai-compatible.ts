import { PlanWatch } from './plan-watch'
import { picturesOf, type FramePayload, type Provider, type ProviderDescriptor, type ProviderRequest, type ProviderResponse, type ProviderUsage } from '@shared/provider'

import { OPENAI_COMPATIBLE_DESCRIPTOR } from '@shared/provider-descriptors'

export { OPENAI_COMPATIBLE_DESCRIPTOR }
import { checkBaseUrl, postJson, ProviderHttpError, warmHost, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'
import { LeadingThoughts, withoutLeadingThoughts } from './leading-thoughts'

/** How long a server on this computer may take to start answering (loading the model included). */
const LOCAL_FIRST_ANSWER_MS = 180_000

export interface OpenAICompatibleConfig {
  apiKey?: string
  model?: string
  baseUrl: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
  /** A subscription that speaks this API under its own name (`shared/plan-providers.ts`). */
  plan?: PlanRequestStyle
}

export interface PlanRequestStyle {
  descriptor: ProviderDescriptor
  /** Parameters for as little thinking as possible, best first; the next one is used when the plan refuses one. None: by the address. */
  thinking?: ReadonlyArray<Record<string, unknown>>
  fixedTemperature?: boolean
  /** False where the plan's models have no JSON mode; the prompt asks for JSON anyway. */
  jsonMode?: boolean
  /** JSON mode is only left out so that the answer streams: a reply that turns out to be no plan is asked for once more in it. */
  jsonWhenLost?: boolean
}

/** A plan with nothing left says so with the same 429 as a short rush. Asking again only delays the next brain. */
const PLAN_USED_UP = /(?<!rate or )\b(?:usage|session|hourly|daily|weekly|monthly|plan) (?:limit|quota|allowance)|\bquota\b|\binsufficient (?:balance|quota|credits?|funds)|\bbilling\b/i

/** Thinking counts as output: a plan's model that cannot stop thinking needs room for both. */
const THINKING_MAX_TOKENS = 8000

function isLocalEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]'
  } catch {
    return false
  }
}

function isOllamaEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const parsed = new URL(baseUrl)
    return parsed.port === '11434' || parsed.pathname.toLowerCase().includes('ollama')
  } catch {
    return false
  }
}

function isOpenRouterEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'openrouter.ai' || hostname.endsWith('.openrouter.ai')
  } catch {
    return false
  }
}

function isDeepSeekEndpoint(baseUrl?: string, model?: string): boolean {
  if (model && /deepseek-reasoner/i.test(model)) return true
  if (!baseUrl) return false
  try {
    const { hostname } = new URL(baseUrl)
    return hostname === 'api.deepseek.com' || hostname.endsWith('.deepseek.com')
  } catch {
    return false
  }
}

export function buildChatCompletionsRequest(input: {
  model: string
  prompt: string
  systemPrompt?: string
  userPrompt?: string
  frame?: FramePayload
  maxOutputTokens?: number
  baseUrl?: string
  useJsonFormat?: boolean
  openRouterReasoning?: 'off' | 'low' | 'omit'
  thinking?: Record<string, unknown>
  fixedTemperature?: boolean
}): Record<string, unknown> {
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  const content: unknown[] = [{ type: 'text', text: promptText }]
  for (const picture of picturesOf(input.frame)) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${picture.mimeType};base64,${picture.dataBase64}` }
    })
  }
  const messages: unknown[] = []
  if (input.systemPrompt) {
    messages.push({ role: 'system', content: input.systemPrompt })
  }
  messages.push({ role: 'user', content })
  const local = isLocalEndpoint(input.baseUrl)
  const ollama = isOllamaEndpoint(input.baseUrl)
  const openRouter = isOpenRouterEndpoint(input.baseUrl)
  const deepSeek = isDeepSeekEndpoint(input.baseUrl, input.model)
  const includeJsonFormat = input.useJsonFormat ?? !local
  const reasoningMode = input.openRouterReasoning ?? (openRouter ? 'off' : 'omit')
  const openRouterReasoningBlock =
    reasoningMode === 'off'
      ? { reasoning: { enabled: false } }
      : reasoningMode === 'low'
        ? { reasoning: { effort: 'low', exclude: true } }
        : {}
  const thinks = input.thinking !== undefined && !/none|false|disabled/.test(JSON.stringify(input.thinking))
  const maxTokens = thinks
    ? Math.max(input.maxOutputTokens ?? 0, THINKING_MAX_TOKENS)
    : reasoningMode === 'low'
      ? Math.max(input.maxOutputTokens ?? 2400, 2400)
      : (input.maxOutputTokens ?? 2400)
  return {
    model: input.model,
    messages,
    ...(includeJsonFormat ? { response_format: { type: 'json_object' } } : {}),
    ...(ollama ? { think: false, keep_alive: '10m' } : {}),
    ...openRouterReasoningBlock,
    ...(deepSeek && !input.thinking ? { thinking: { type: 'disabled' } } : {}),
    ...input.thinking,
    ...(input.fixedTemperature ? {} : { temperature: 0 }),
    max_tokens: maxTokens
  }
}

/** MiniMax's own codes for what others say with an HTTP status. */
const REFUSAL_STATUS: Record<number, number> = { 1002: 429, 1004: 401, 1008: 402, 1041: 429, 2013: 400, 2049: 401, 2056: 429 }

/**
 * A refusal sent as a normal answer (status 200, or in the middle of a stream): `{"error":{…}}`, or MiniMax's
 * `base_resp`. Read as an answer it was only "did not include text", and nobody learned the reason.
 */
function refusalInside(data: unknown): ProviderHttpError | undefined {
  const record = data as { error?: unknown; choices?: unknown[] | null; base_resp?: { status_code?: unknown; status_msg?: unknown } } | null
  if (typeof record !== 'object' || record === null || (record.choices?.length ?? 0) > 0) return undefined
  const code = record.base_resp?.status_code
  if (typeof code === 'number' && code !== 0) {
    const status = REFUSAL_STATUS[code] ?? 500
    return new ProviderHttpError(status, `HTTP ${status}: ${String(record.base_resp?.status_msg ?? 'refused').slice(0, 200)} (${code})`)
  }
  if (!record.error) return undefined
  const error = record.error as { message?: unknown; code?: unknown } | string
  const said = typeof error === 'string' ? error : typeof error.message === 'string' ? error.message : 'refused'
  const status = typeof error === 'object' && typeof error.code === 'number' && error.code >= 400 && error.code < 600 ? error.code : 500
  return new ProviderHttpError(status, `HTTP ${status}: ${said.slice(0, 200)}`)
}

/** Tokens read from the plan's cache; Step writes them one level higher than the others. */
function cachedTokens(usage: Record<string, unknown> | undefined): number | undefined {
  const details = usage?.['prompt_tokens_details'] as Record<string, unknown> | undefined
  const cached = details?.['cached_tokens'] ?? usage?.['cached_tokens']
  return typeof cached === 'number' ? cached : undefined
}

export function parseChatCompletionsResponse(json: unknown): { text: string; usage?: ProviderUsage } {
  if (typeof json !== 'object' || json === null) throw new Error('Empty chat-completions response')
  const record = json as Record<string, unknown>
  const choices = Array.isArray(record['choices']) ? (record['choices'] as Array<Record<string, unknown>>) : []
  const message = choices[0]?.['message'] as Record<string, unknown> | undefined
  let text = ''
  if (typeof message?.['content'] === 'string') text = message['content']
  else if (Array.isArray(message?.['content'])) {
    text = (message['content'] as Array<Record<string, unknown>>)
      .map((part) => (typeof part['text'] === 'string' ? part['text'] : ''))
      .join('\n')
  }
  text = withoutLeadingThoughts(text)
  if (!text) throw new Error('Chat-completions response did not include text')
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  const cachedInputTokens = cachedTokens(usageRaw)
  return {
    text,
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['prompt_tokens'] === 'number' ? usageRaw['prompt_tokens'] : undefined,
          outputTokens: typeof usageRaw['completion_tokens'] === 'number' ? usageRaw['completion_tokens'] : undefined,
          ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
        }
      : undefined
  }
}

/** Text piece of one streamed chat-completions chunk. */
function chatDelta(data: unknown): string {
  const choices = (data as { choices?: Array<{ delta?: { content?: unknown } }> } | null)?.choices
  const content = choices?.[0]?.delta?.content
  return typeof content === 'string' ? content : ''
}

export class OpenAICompatibleProvider implements Provider {
  readonly descriptor: ProviderDescriptor
  private readonly model: string
  private readonly baseUrl: string
  private readonly timeoutMs: number | undefined
  private readonly mandatoryReasoning = new Set<string>()
  private includeStreamOptions = true
  private useJsonFormat: boolean | undefined
  /** Which of the plan's thinking parameters is in use; kept for later requests once one was refused. */
  private thinkingStep = 0
  private fixedTemperature: boolean
  private warmedAt = -Infinity

  constructor(private readonly config: OpenAICompatibleConfig) {
    if (!config.baseUrl) throw new Error('OpenAI-compatible provider requires a base URL')
    const check = checkBaseUrl(config.baseUrl, { allowCleartextLoopback: true })
    if (!check.ok) {
      throw new Error(`OpenAI-compatible base URL is invalid (${check.reason ?? 'invalid'})`)
    }
    this.descriptor = config.plan?.descriptor ?? OPENAI_COMPATIBLE_DESCRIPTOR
    this.useJsonFormat = config.plan?.jsonMode === false ? false : undefined
    this.fixedTemperature = config.plan?.fixedTemperature === true
    this.model = config.model ?? OPENAI_COMPATIBLE_DESCRIPTOR.defaultModel ?? 'local-model'
    this.baseUrl = config.baseUrl.trim().replace(/\/$/, '')
    // Plain http is allowed only on this computer: a local server may first load the model (Ollama on
    // a laptop can take minutes), so it gets longer to start answering than a cloud API.
    this.timeoutMs = /^http:/i.test(this.baseUrl) ? LOCAL_FIRST_ANSWER_MS : undefined
  }

  /** A server on this computer keeps one prompt ready, as a rule: a question in between would have it read all the rules again. */
  get asides(): boolean {
    return !isLocalEndpoint(this.baseUrl)
  }

  /** Pre-warm TLS/TCP connection while the user is speaking (debounced to 3s). */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < 3000) return
    this.warmedAt = now
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers['authorization'] = `Bearer ${this.config.apiKey}`
    warmHost(`${this.baseUrl}/models`, headers, this.config.fetchImpl)
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const openRouter = isOpenRouterEndpoint(this.baseUrl)
    const thinking = this.config.plan?.thinking
    let inJson = this.config.plan?.jsonWhenLost === true && request.strict === true
    const buildBody = () => {
      const currentReasoning = openRouter
        ? this.mandatoryReasoning.has(this.model)
          ? 'low'
          : 'off'
        : 'omit'
      const b = buildChatCompletionsRequest({
        model: this.model,
        prompt: request.prompt,
        systemPrompt: request.systemPrompt,
        userPrompt: request.userPrompt,
        frame: request.frame,
        maxOutputTokens: this.config.maxOutputTokens,
        baseUrl: this.baseUrl,
        openRouterReasoning: currentReasoning,
        ...(thinking ? { thinking: thinking[inJson ? Math.min(this.thinkingStep + 1, thinking.length - 1) : this.thinkingStep] ?? {} } : {}),
        fixedTemperature: this.fixedTemperature,
        ...(this.useJsonFormat !== undefined ? { useJsonFormat: this.useJsonFormat } : {})
      })
      if (onEvent) {
        b['stream'] = true
        if (!isLocalEndpoint(this.baseUrl) && this.includeStreamOptions) {
          b['stream_options'] = { include_usage: true }
        }
      }
      return b
    }
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers['authorization'] = `Bearer ${this.config.apiKey}`
    if (openRouter) {
      headers['HTTP-Referer'] = 'https://freedive.app'
      headers['X-Title'] = 'Freedive'
    }
    // Stream when the caller can act on partial plans; servers that ignore it answer as usual.
    let streamedText = ''
    let thoughts = new LeadingThoughts()
    let streamedUsage: ProviderUsage | undefined
    let refusal: ProviderHttpError | undefined
    const watches = this.config.plan?.jsonWhenLost === true && request.onText !== undefined
    let watch: PlanWatch | undefined
    let lost: 'no plan' | 'broken' | undefined
    let cameEmpty = false
    let hangUp = new AbortController()
    const onEvent = request.onText
      ? (data: unknown): void => {
          refusal ??= refusalInside(data)
          const rec = data as { usage?: Record<string, unknown> } | null
          if (rec?.usage) {
            const cachedInputTokens = cachedTokens(rec.usage)
            streamedUsage = {
              inputTokens: typeof rec.usage['prompt_tokens'] === 'number' ? rec.usage['prompt_tokens'] : undefined,
              outputTokens: typeof rec.usage['completion_tokens'] === 'number' ? rec.usage['completion_tokens'] : undefined,
              ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
            }
          }
          const delta = thoughts.push(chatDelta(data))
          if (!delta || lost) return
          const heard = watch?.push(delta)
          if (heard === 'no plan' || heard === 'broken') {
            // Its first actions may have run already; what is left of it is not worth waiting for.
            lost = heard
            if (heard === 'broken') streamedText += delta
            hangUp.abort()
            return
          }
          streamedText += delta
          if (heard === 'waiting') return
          request.onText?.(delta)
        }
      : undefined
    let response
    const attempts = 4 + (thinking?.length ?? 0)
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      streamedText = ''
      thoughts = new LeadingThoughts()
      streamedUsage = undefined
      refusal = undefined
      lost = undefined
      watch = watches && !inJson ? new PlanWatch() : undefined
      hangUp = new AbortController()
      const body = buildBody()
      if (inJson) Object.assign(body, { response_format: { type: 'json_object' } })
      try {
        response = await postJson(`${this.baseUrl}/chat/completions`, headers, body, {
          signal: watch ? (request.signal ? AbortSignal.any([request.signal, hangUp.signal]) : hangUp.signal) : request.signal,
          fetchImpl: this.config.fetchImpl,
          timeoutMs: this.timeoutMs,
          ...(this.config.plan ? { giveUpOn: PLAN_USED_UP } : {}),
          onEvent
        })
        // All of it had come in one piece, so there was nothing left to hang up on.
        if (lost) throw new Error(`the reply is ${lost}`)
        refusal ??= refusalInside(response.json)
        if (refusal) throw refusal
        // Nothing at all came, once in some hundred replies, and the whole request ended there (step-5, 12-25). Nothing ran, so it is asked again.
        if (onEvent && response.json === undefined && !streamedText && !cameEmpty && !request.signal?.aborted) {
          cameEmpty = true
          inJson ||= this.config.plan?.jsonWhenLost === true
          continue
        }
        break
      } catch (error) {
        if (lost && !request.signal?.aborted) {
          if (lost === 'broken') break
          inJson = true
          continue
        }
        const msg = error instanceof Error ? error.message : String(error)
        let downgraded = false
        if (body['stream_options'] && /stream_options/i.test(msg)) {
          this.includeStreamOptions = false
          downgraded = true
        }
        if (body['response_format'] && /response_format|json_object|json.?mode/i.test(msg)) {
          this.useJsonFormat = false
          downgraded = true
        }
        const refused = error instanceof ProviderHttpError && (error.status === 400 || error.status === 422)
        if (refused && !downgraded && thinking && this.thinkingStep < thinking.length - 1 && /think|reason|effort/i.test(msg)) {
          this.thinkingStep += 1
          downgraded = true
        }
        if (refused && !downgraded && thinking && !this.fixedTemperature && /temperature/i.test(msg)) {
          this.fixedTemperature = true
          downgraded = true
        }
        if (
          openRouter &&
          !this.mandatoryReasoning.has(this.model) &&
          /400|reasoning.*mandatory|cannot.*disable.*reasoning|reasoning/i.test(msg)
        ) {
          this.mandatoryReasoning.add(this.model)
          downgraded = true
        }
        // Once some of the answer has been passed on, its actions may have run: never the same step again.
        if (!downgraded || streamedText || attempt === attempts - 1) throw error
      }
    }
    const parsed = response?.json === undefined && streamedText
      ? { text: streamedText, usage: streamedUsage }
      : parseChatCompletionsResponse(response?.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage ?? streamedUsage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
