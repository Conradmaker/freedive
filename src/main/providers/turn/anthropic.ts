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
  content.push({ type: 'text', text: input.prompt })
  return {
    model: input.model,
    // Thinking shares this cap on the 5-series models, so leave room for the plan.
    max_tokens: input.maxOutputTokens ?? 2400,
    system: ANTHROPIC_SYSTEM,
    messages: [{ role: 'user', content }],
    // Short steps, like OpenAI's reasoning 'low' and Gemini's thinkingLevel 'low'.
    // 5-series only: effort is an error on Haiku 4.5.
    ...(/^claude-(\w+-5|fable|mythos)/.test(input.model) ? { output_config: { effort: 'low' } } : {})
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

  constructor(private readonly config: AnthropicConfig) {
    if (!config.apiKey) throw new Error('Anthropic provider requires an API key')
    this.model = config.model ?? ANTHROPIC_DESCRIPTOR.defaultModel ?? 'claude-sonnet-5-5'
    this.baseUrl = (config.baseUrl ?? 'https://api.anthropic.com/v1').replace(/\/$/, '')
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildAnthropicRequest({
      model: this.model,
      prompt: request.prompt,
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
