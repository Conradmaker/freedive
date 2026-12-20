import {
  ACTION_PLAN_JSON_SCHEMA,
  stripNullValues,
  toStrictJsonSchema
} from '@shared/action-schema'
import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'

import { OPENAI_DESCRIPTOR } from '@shared/provider-descriptors'

export { OPENAI_DESCRIPTOR }
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

const STRICT_ACTION_PLAN_SCHEMA = toStrictJsonSchema(ACTION_PLAN_JSON_SCHEMA)

function isReasoningModel(model: string): boolean {
  return /^(?:gpt-5|gpt-6|o1|o3|o4)/i.test(model.trim())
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
  maxOutputTokens?: number
}): Record<string, unknown> {
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  const content: unknown[] = [{ type: 'input_text', text: promptText }]
  if (input.frame) {
    content.push({
      type: 'input_image',
      image_url: `data:${input.frame.mimeType};base64,${input.frame.dataBase64}`
    })
  }
  return {
    model: input.model,
    ...(input.systemPrompt ? { instructions: input.systemPrompt } : {}),
    input: [{ role: 'user', content }],
    store: false,
    ...(input.sessionId ? { prompt_cache_key: `freedive-${input.sessionId}` } : {}),
    ...(isReasoningModel(input.model) ? { reasoning: { effort: 'low' } } : {}),
    text: {
      format: {
        type: 'json_schema',
        name: 'freedive_action_plan',
        strict: true,
        schema: STRICT_ACTION_PLAN_SCHEMA
      }
    },
    max_output_tokens: input.maxOutputTokens ?? 2400
  }
}

export function parseOpenAIResponsesResponse(json: unknown): { text: string; usage?: { inputTokens?: number; outputTokens?: number } } {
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
  if (!text) throw new Error('OpenAI response did not include output text')
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  return {
    text: normalizeStrictOutput(text),
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['input_tokens'] === 'number' ? usageRaw['input_tokens'] : undefined,
          outputTokens: typeof usageRaw['output_tokens'] === 'number' ? usageRaw['output_tokens'] : undefined
        }
      : undefined
  }
}

export class OpenAiProvider implements Provider {
  readonly descriptor = OPENAI_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string
  private warmedAt = -Infinity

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
    const fetchImpl = this.config.fetchImpl ?? fetch
    void fetchImpl(`${this.baseUrl}/models?limit=1`, {
      headers: { authorization: `Bearer ${this.config.apiKey}` },
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    })
      .then((res) => res.arrayBuffer())
      .catch(() => undefined)
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildOpenAIResponsesRequest({
      model: this.model,
      prompt: request.prompt,
      systemPrompt: request.systemPrompt,
      userPrompt: request.userPrompt,
      sessionId: request.sessionId,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens
    })
    // Streamed: text deltas go to onText; the completed event carries the full response.
    let completed: unknown
    const onEvent = request.onText
      ? (data: unknown): void => {
          const event = data as { type?: string; delta?: unknown; response?: unknown }
          if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') request.onText?.(event.delta)
          if (event.type === 'response.completed') completed = event.response
        }
      : undefined
    if (onEvent) body['stream'] = true
    const response = await postJson(
      `${this.baseUrl}/responses`,
      { authorization: `Bearer ${this.config.apiKey}` },
      body,
      { signal: request.signal, fetchImpl: this.config.fetchImpl, onEvent }
    )
    const parsed = parseOpenAIResponsesResponse(completed ?? response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
