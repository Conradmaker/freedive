import type { FramePayload, Provider, ProviderDescriptor, ProviderRequest, ProviderResponse } from '@shared/provider'
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'

export const GEMINI_DESCRIPTOR: ProviderDescriptor = {
  id: 'gemini',
  label: 'Google Gemini (API key)',
  kind: 'turn',
  transport: 'http',
  description: 'Gemini generateContent with JSON response mode.',
  defaultModel: 'gemini-2.5-flash',
  models: ['gemini-2.5-flash', 'gemini-2.5-pro'],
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
  docsUrl: 'https://ai.google.dev/api/generate-content'
}

export interface GeminiConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

export function buildGeminiRequest(input: { prompt: string; frame?: FramePayload; maxOutputTokens?: number }): Record<string, unknown> {
  const parts: unknown[] = []
  if (input.frame) {
    parts.push({ inline_data: { mime_type: input.frame.mimeType, data: input.frame.dataBase64 } })
  }
  parts.push({ text: input.prompt })
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0,
      maxOutputTokens: input.maxOutputTokens ?? 1200
    }
  }
}

export function parseGeminiResponse(json: unknown): { text: string; usage?: { inputTokens?: number; outputTokens?: number } } {
  if (typeof json !== 'object' || json === null) throw new Error('Empty Gemini response')
  const record = json as Record<string, unknown>
  const candidates = Array.isArray(record['candidates']) ? (record['candidates'] as Array<Record<string, unknown>>) : []
  const first = candidates[0]
  const content = first?.['content'] as Record<string, unknown> | undefined
  const parts = Array.isArray(content?.['parts']) ? (content['parts'] as Array<Record<string, unknown>>) : []
  const text = parts
    .filter((part) => typeof part['text'] === 'string')
    .map((part) => part['text'] as string)
    .join('\n')
  if (!text) {
    const blocked = first?.['finishReason']
    throw new Error(`Gemini response did not include text${blocked ? ` (finishReason: ${String(blocked)})` : ''}`)
  }
  const usageRaw = record['usageMetadata'] as Record<string, unknown> | undefined
  return {
    text,
    usage: usageRaw
      ? {
          inputTokens: typeof usageRaw['promptTokenCount'] === 'number' ? usageRaw['promptTokenCount'] : undefined,
          outputTokens: typeof usageRaw['candidatesTokenCount'] === 'number' ? usageRaw['candidatesTokenCount'] : undefined
        }
      : undefined
  }
}

export class GeminiProvider implements Provider {
  readonly descriptor = GEMINI_DESCRIPTOR
  private readonly model: string
  private readonly baseUrl: string

  constructor(private readonly config: GeminiConfig) {
    if (!config.apiKey) throw new Error('Gemini provider requires an API key')
    this.model = config.model ?? GEMINI_DESCRIPTOR.defaultModel ?? 'gemini-2.5-flash'
    this.baseUrl = (config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')
  }

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    const started = Date.now()
    const body = buildGeminiRequest({
      prompt: request.prompt,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens
    })
    const response = await postJson(
      `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`,
      { 'x-goog-api-key': this.config.apiKey },
      body,
      { signal: request.signal, fetchImpl: this.config.fetchImpl }
    )
    const parsed = parseGeminiResponse(response.json)
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
