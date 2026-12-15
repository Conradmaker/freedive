import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

export const ANTHROPIC_DESCRIPTOR: ProviderDescriptor = {
  id: 'anthropic',
  label: 'Anthropic (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Anthropic Messages API with a JSON action plan response.',
  defaultModel: 'claude-sonnet-4-5',
  models: ['claude-sonnet-4-5', 'claude-haiku-4-5', 'claude-opus-4-5'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: true,
    requiresCli: false
  },
  docsUrl: 'https://docs.anthropic.com/en/api/messages'
}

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
    max_tokens: input.maxOutputTokens ?? 1200,
    system: ANTHROPIC_SYSTEM,
    messages: [{ role: 'user', content }]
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
    this.model = config.model ?? ANTHROPIC_DESCRIPTOR.defaultModel ?? 'claude-sonnet-4-5'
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
    const response = await postJson(
      `${this.baseUrl}/messages`,
      {
        'x-api-key': this.config.apiKey,
        'anthropic-version': '2023-06-01'
      },
      body,
      { signal: request.signal, fetchImpl: this.config.fetchImpl }
    )
    const parsed = parseAnthropicResponse(response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
