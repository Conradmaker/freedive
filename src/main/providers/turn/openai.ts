import { ACTION_PLAN_JSON_SCHEMA } from '@shared/action-schema'
import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

export const OPENAI_DESCRIPTOR: ProviderDescriptor = {
  id: 'openai',
  label: 'OpenAI (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'OpenAI Responses API with structured JSON action plans. Bring your own API key.',
  defaultModel: 'gpt-5-mini',
  models: ['gpt-5-mini', 'gpt-5', 'gpt-4.1-mini'],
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
  docsUrl: 'https://platform.openai.com/docs/api-reference/responses'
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
  frame?: FramePayload
  maxOutputTokens?: number
}): Record<string, unknown> {
  const content: unknown[] = [{ type: 'input_text', text: input.prompt }]
  if (input.frame) {
    content.push({
      type: 'input_image',
      image_url: `data:${input.frame.mimeType};base64,${input.frame.dataBase64}`
    })
  }
  return {
    model: input.model,
    input: [{ role: 'user', content }],
    text: {
      format: {
        type: 'json_schema',
        name: 'freedive_action_plan',
        strict: true,
        schema: ACTION_PLAN_JSON_SCHEMA
      }
    },
    max_output_tokens: input.maxOutputTokens ?? 1200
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
    text,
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

  constructor(private readonly config: OpenAiConfig) {
    if (!config.apiKey) throw new Error('OpenAI provider requires an API key')
    this.model = config.model ?? OPENAI_DESCRIPTOR.defaultModel ?? 'gpt-5-mini'
    this.baseUrl = (config.baseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '')
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildOpenAIResponsesRequest({
      model: this.model,
      prompt: request.prompt,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens
    })
    const response = await postJson(
      `${this.baseUrl}/responses`,
      { authorization: `Bearer ${this.config.apiKey}` },
      body,
      { signal: request.signal, fetchImpl: this.config.fetchImpl }
    )
    const parsed = parseOpenAIResponsesResponse(response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
