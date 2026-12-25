import {
  ACTION_PLAN_JSON_SCHEMA,
  stripNullValues,
  toStrictJsonSchema
} from '@shared/action-schema'
import { picturesOf, type FramePayload, type Provider, type ProviderRequest, type ProviderResponse, type ProviderUsage } from '@shared/provider'

import { OPENAI_DESCRIPTOR } from '@shared/provider-descriptors'

export { OPENAI_DESCRIPTOR }
import { postJson, ProviderHttpError, warmHost, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

const STRICT_ACTION_PLAN_SCHEMA = toStrictJsonSchema(ACTION_PLAN_JSON_SCHEMA)

function isReasoningModel(model: string): boolean {
  return /^(?:gpt-5|gpt-6|o1|o3|o4)/i.test(model.trim())
}

function reasoningEffortFor(model: string): 'minimal' | 'low' {
  return /(?:nano|luna)/i.test(model.trim()) ? 'minimal' : 'low'
}

function normalizeStrictOutput(raw: string): string {
  try {
    return JSON.stringify(stripNullValues(JSON.parse(raw)))
  } catch {
    return raw
  }
}

export interface OpenAiConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  serviceTier?: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

export function buildOpenAIResponsesRequest(input: {
  model: string
  prompt: string
  systemPrompt?: string
  userPrompt?: string
  sessionId?: string
  frame?: FramePayload
  serviceTier?: string
  maxOutputTokens?: number
  includeReasoning?: boolean
  includeCacheKey?: boolean
  includeServiceTier?: boolean
  aside?: boolean
}): Record<string, unknown> {
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  const content: unknown[] = [{ type: 'input_text', text: promptText }]
  for (const picture of picturesOf(input.frame)) {
    content.push({
      type: 'input_image',
      image_url: `data:${picture.mimeType};base64,${picture.dataBase64}`
    })
  }
  return {
    model: input.model,
    ...(input.systemPrompt ? { instructions: input.systemPrompt } : {}),
    input: [{ role: 'user', content }],
    store: false,
    ...(input.serviceTier && input.includeServiceTier !== false
      ? { service_tier: input.serviceTier }
      : {}),
    ...(input.sessionId && input.includeCacheKey !== false
      ? { prompt_cache_key: `freedive-${input.sessionId}` }
      : {}),
    ...(isReasoningModel(input.model) && input.includeReasoning !== false
      ? { reasoning: { effort: reasoningEffortFor(input.model) } }
      : {}),
    text: {
      format: input.aside
        ? { type: 'json_object' }
        : {
            type: 'json_schema',
            name: 'freedive_action_plan',
            strict: true,
            schema: STRICT_ACTION_PLAN_SCHEMA
          }
    },
    max_output_tokens: input.maxOutputTokens ?? 2400
  }
}

export function parseOpenAIResponsesResponse(json: unknown): { text: string; usage?: ProviderUsage } {
  if (typeof json !== 'object' || json === null) throw new Error('Empty OpenAI response')
  const record = json as Record<string, unknown>
  let text = typeof record['output_text'] === 'string' ? record['output_text'] : ''
  if (!text && Array.isArray(record['output'])) {
    const parts: string[] = []
    for (const item of record['output'] as Array<Record<string, unknown>>) {
      if (!Array.isArray(item['content'])) continue
      for (const part of item['content'] as Array<Record<string, unknown>>) {
        if (typeof part['text'] === 'string') parts.push(part['text'])
        if (typeof part['refusal'] === 'string') throw new Error(`Model refused: ${part['refusal']}`)
      }
    }
    text = parts.join('\n')
  }
  if (!text) {
    if (record['status'] === 'incomplete') {
      throw new Error('OpenAI response was truncated (incomplete)')
    }
    throw new Error('OpenAI response did not include output text')
  }
  if (record['status'] === 'incomplete') {
    try {
      JSON.parse(text)
    } catch {
      throw new Error('OpenAI response was truncated (incomplete)')
    }
  }
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  const inputDetails = usageRaw?.['input_tokens_details'] as Record<string, unknown> | undefined
  const cachedInputTokens =
    typeof inputDetails?.['cached_tokens'] === 'number' ? inputDetails['cached_tokens'] : undefined
  return {
    text: normalizeStrictOutput(text),
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['input_tokens'] === 'number' ? usageRaw['input_tokens'] : undefined,
          outputTokens: typeof usageRaw['output_tokens'] === 'number' ? usageRaw['output_tokens'] : undefined,
          ...(cachedInputTokens !== undefined ? { cachedInputTokens } : {})
        }
      : undefined
  }
}

export class OpenAiProvider implements Provider {
  readonly descriptor = OPENAI_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string
  private warmedAt = -Infinity
  private includeReasoning = true
  private includeCacheKey = true
  private includeServiceTier = true

  constructor(private readonly config: OpenAiConfig) {
    if (!config.apiKey) throw new Error('OpenAI provider requires an API key')
    this.model = config.model ?? OPENAI_DESCRIPTOR.defaultModel ?? 'gpt-6.1-terra'
    this.baseUrl = (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '')
  }

  /** Pre-warm TLS + HTTP/2 connection while the user is still speaking (debounced to 3s). */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < 3000) return
    this.warmedAt = now
    warmHost(
      `${this.baseUrl}/models?limit=1`,
      { authorization: `Bearer ${this.config.apiKey}` },
      this.config.fetchImpl
    )
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    // Streamed: text deltas go to onText; completed or incomplete event carries the full response.
    let completed: unknown
    let streamedText = ''
    const onEvent = request.onText
      ? (data: unknown): void => {
          const event = data as { type?: string; delta?: unknown; response?: unknown }
          if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
            streamedText += event.delta
            request.onText?.(event.delta)
          }
          if (event.type === 'response.completed' || event.type === 'response.incomplete') {
            completed = event.response
          }
        }
      : undefined
    const buildBody = () => {
      const b = buildOpenAIResponsesRequest({
        model: this.model,
        prompt: request.prompt,
        systemPrompt: request.systemPrompt,
        userPrompt: request.userPrompt,
        // Another prefix than the requests': its own cache key would only push theirs out.
        ...(request.aside ? { aside: true } : { sessionId: request.sessionId }),
        frame: request.frame,
        serviceTier: this.config.serviceTier,
        maxOutputTokens: this.config.maxOutputTokens,
        includeReasoning: this.includeReasoning,
        includeCacheKey: this.includeCacheKey,
        includeServiceTier: this.includeServiceTier
      })
      if (onEvent) b['stream'] = true
      return b
    }
    const headers = { authorization: `Bearer ${this.config.apiKey}` }
    let response
    for (let attempt = 0; attempt < 3; attempt += 1) {
      completed = undefined
      streamedText = ''
      const body = buildBody()
      try {
        response = await postJson(`${this.baseUrl}/responses`, headers, body, {
          signal: request.signal,
          fetchImpl: this.config.fetchImpl,
          onEvent
        })
        break
      } catch (error) {
        const is400 = error instanceof ProviderHttpError && error.status === 400
        const msg = error instanceof Error ? error.message : String(error)
        let downgraded = false
        if (is400 && body['service_tier'] && /service_tier|priority|unknown parameter|unsupported/i.test(msg)) {
          this.includeServiceTier = false
          downgraded = true
        }
        if (is400 && body['reasoning'] && /reasoning|effort|unknown parameter|unsupported/i.test(msg)) {
          this.includeReasoning = false
          downgraded = true
        }
        if (is400 && body['prompt_cache_key'] && /prompt_cache_key|unknown parameter|unsupported/i.test(msg)) {
          this.includeCacheKey = false
          downgraded = true
        }
        if (!downgraded || attempt === 2) throw error
      }
    }
    const payload = completed ?? response!.json ?? (streamedText ? { output_text: streamedText } : undefined)
    const parsed = parseOpenAIResponsesResponse(payload)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
