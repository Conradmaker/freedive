import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

export const OPENAI_COMPATIBLE_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai-compatible',
  label: 'OpenAI-compatible (Base URL)',
  kind: 'turn',
  transport: 'http',
  description: 'Any chat-completions compatible endpoint: OpenRouter, Ollama, vLLM, LM Studio and others.',
  defaultModel: 'local-model',
  models: ['local-model', 'openai/gpt-4o-mini', 'llama3.2-vision'],
  capabilities: {
    vision: true,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

export interface OpenAICompatibleConfig {
  apiKey?: string
  model?: string
  baseUrl: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

export function buildChatCompletionsRequest(input: {
  model: string
  prompt: string
  frame?: FramePayload
  maxOutputTokens?: number
}): Record<string, unknown> {
  const content: unknown[] = [{ type: 'text', text: input.prompt }]
  if (input.frame) {
    content.push({
      type: 'image_url',
      image_url: { url: `data:${input.frame.mimeType};base64,${input.frame.dataBase64}` }
    })
  }
  return {
    model: input.model,
    messages: [{ role: 'user', content }],
    response_format: { type: 'json_object' },
    temperature: 0,
    max_tokens: input.maxOutputTokens ?? 1200
  }
}

export function parseChatCompletionsResponse(json: unknown): { text: string; usage?: { inputTokens?: number; outputTokens?: number } } {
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
  if (!text) throw new Error('Chat-completions response did not include text')
  const usageRaw = record['usage'] as Record<string, unknown> | undefined
  return {
    text,
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['prompt_tokens'] === 'number' ? usageRaw['prompt_tokens'] : undefined,
          outputTokens: typeof usageRaw['completion_tokens'] === 'number' ? usageRaw['completion_tokens'] : undefined
        }
      : undefined
  }
}

export class OpenAICompatibleProvider implements Provider {
  readonly descriptor = OPENAI_COMPATIBLE_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string

  constructor(private readonly config: OpenAICompatibleConfig) {
    if (!config.baseUrl) throw new Error('OpenAI-compatible provider requires a base URL')
    this.model = config.model ?? OPENAI_COMPATIBLE_DESCRIPTOR.defaultModel ?? 'local-model'
    this.baseUrl = config.baseUrl.replace(/\/$/, '')
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildChatCompletionsRequest({
      model: this.model,
      prompt: request.prompt,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens
    })
    const headers: Record<string, string> = {}
    if (this.config.apiKey) headers['authorization'] = `Bearer ${this.config.apiKey}`
    const response = await postJson(`${this.baseUrl}/chat/completions`, headers, body, {
      signal: request.signal,
      fetchImpl: this.config.fetchImpl
    })
    const parsed = parseChatCompletionsResponse(response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
