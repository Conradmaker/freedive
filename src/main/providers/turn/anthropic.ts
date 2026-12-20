import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'

import { ANTHROPIC_DESCRIPTOR } from '@shared/provider-descriptors'

export { ANTHROPIC_DESCRIPTOR }
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'


export interface AnthropicConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

const ANTHROPIC_SYSTEM =
  'You are a computer-use planner. Reply with ONLY a single JSON object matching the requested action plan schema. No prose outside JSON.'

export function buildAnthropicRequest(input: {
  model: string
  prompt: string
  systemPrompt?: string
  userPrompt?: string
  frame?: FramePayload
  maxOutputTokens?: number
}): Record<string, unknown> {
  const content: unknown[] = []
  if (input.frame) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: input.frame.mimeType, data: input.frame.dataBase64 }
    })
  }
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  content.push({ type: 'text', text: promptText })
  const system = input.systemPrompt
    ? [
        { type: 'text', text: ANTHROPIC_SYSTEM },
        { type: 'text', text: input.systemPrompt, cache_control: { type: 'ephemeral' } }
      ]
    : ANTHROPIC_SYSTEM
  return {
    model: input.model,
    // Thinking shares this cap on the 4.6/5-series models, so leave room for the plan.
    max_tokens: input.maxOutputTokens ?? 2400,
    system,
    messages: [{ role: 'user', content }],
    // Short steps, like OpenAI's reasoning 'low' and Gemini's thinkingLevel 'minimal'/'low'.
    // 4.6/5-series only: effort is an error on Haiku 4.5.
    ...(/^claude-(\w+-(?:4-6|5)|fable|mythos)/.test(input.model) ? { output_config: { effort: 'low' } } : {})
  }
}

export function parseAnthropicResponse(json: unknown): { text: string; usage?: { inputTokens?: number; outputTokens?: number } } {
  if (typeof json !== 'object' || json === null) throw new Error('Empty Anthropic response')
  const record = json as Record<string, unknown>
  const blocks = Array.isArray(record['content']) ? (record['content'] as Array<Record<string, unknown>>) : []
  const text = blocks
    .filter((block) => block['type'] === 'text' && typeof block['text'] === 'string')
    .map((block) => block['text'] as string)
    .join('\n')
  if (!text) throw new Error('Anthropic response did not include text')
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  return {
    text,
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['input_tokens'] === 'number' ? usageRaw['input_tokens'] : undefined,
          outputTokens: typeof usageRaw['output_tokens'] === 'number' ? usageRaw['output_tokens'] : undefined
        }
      : undefined
  }
}

export class AnthropicProvider implements Provider {
  readonly descriptor = ANTHROPIC_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string
  private warmedAt = -Infinity

  constructor(private readonly config: AnthropicConfig) {
    if (!config.apiKey) throw new Error('Anthropic provider requires an API key')
    this.model = config.model ?? ANTHROPIC_DESCRIPTOR.defaultModel ?? 'claude-sonnet-5-5'
    this.baseUrl = (config.baseUrl ?? 'https://api.anthropic.com/v1').replace(/\/$/, '')
  }

  /** Pre-warm TLS + HTTP/2 connection while the user is still speaking (debounced to 3s). */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < 3000) return
    this.warmedAt = now
    const fetchImpl = this.config.fetchImpl ?? fetch
    void fetchImpl(`${this.baseUrl}/models?limit=1`, {
      headers: {
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01'
      },
      redirect: 'error',
      signal: AbortSignal.timeout(4000)
    })
      .then((res) => res.arrayBuffer())
      .catch(() => undefined)
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildAnthropicRequest({
      model: this.model,
      prompt: request.prompt,
      systemPrompt: request.systemPrompt,
      userPrompt: request.userPrompt,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens
    })
    // Streamed: rebuild the message from text deltas and the usage events.
    let text = ''
    const usage: Record<string, unknown> = {}
    const onEvent = request.onText
      ? (data: unknown): void => {
          const event = data as {
            type?: string
            delta?: { type?: string; text?: unknown }
            message?: { usage?: Record<string, unknown> }
            usage?: Record<string, unknown>
          }
          if (event.type === 'content_block_delta' && typeof event.delta?.text === 'string') {
            text += event.delta.text
            request.onText?.(event.delta.text)
          }
          Object.assign(usage, event.message?.usage, event.usage)
        }
      : undefined
    if (onEvent) body['stream'] = true
    const response = await postJson(
      `${this.baseUrl}/messages`,
      {
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body,
      { signal: request.signal, fetchImpl: this.config.fetchImpl, onEvent }
    )
    const parsed = parseAnthropicResponse(text ? { content: [{ type: 'text', text }], usage } : response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
