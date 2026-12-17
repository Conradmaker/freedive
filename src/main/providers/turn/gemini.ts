import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'

import { GEMINI_DESCRIPTOR } from '@shared/provider-descriptors'

export { GEMINI_DESCRIPTOR }
import { postJson, type FetchLike } from '../http'
import { toProviderResponse } from '../plan'


export interface GeminiConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

function thinkingConfigFor(model?: string): Record<string, unknown> | undefined {
  if (!model) return undefined
  const lower = model.trim().toLowerCase()
  if (lower.startsWith('gemini-2.5-flash')) return { thinkingBudget: 0 }
  if (lower.startsWith('gemini-2.5-pro')) return { thinkingBudget: 1024 }
  if (lower.startsWith('gemini-3') || lower.startsWith('gemini-4')) return { thinkingLevel: 'low' }
  return undefined
}

export function buildGeminiRequest(input: {
  prompt: string
  frame?: FramePayload
  maxOutputTokens?: number
  model?: string
  includeThinkingConfig?: boolean
}): Record<string, unknown> {
  const parts: unknown[] = []
  if (input.frame) {
    parts.push({ inline_data: { mime_type: input.frame.mimeType, data: input.frame.dataBase64 } })
  }
  parts.push({ text: input.prompt })
  const thinkingConfig =
    input.includeThinkingConfig === false ? undefined : thinkingConfigFor(input.model)
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0,
      maxOutputTokens: input.maxOutputTokens ?? 2400,
      ...(thinkingConfig ? { thinkingConfig } : {})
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
  const answerParts = parts.filter((part) => typeof part['text'] === 'string' && part['thought'] !== true)
  const fallbackParts = answerParts.length > 0 ? answerParts : parts.filter((part) => typeof part['text'] === 'string')
  const text = fallbackParts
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
    // Streamed: each SSE event is a partial response; thought parts are skipped.
    let text = ''
    let usageMetadata: unknown
    const onEvent = request.onText
      ? (data: unknown): void => {
          const chunk = data as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: unknown; thought?: unknown }> } }>
            usageMetadata?: unknown
          }
          for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
            if (typeof part.text !== 'string' || part.thought) continue
            text += part.text
            request.onText?.(part.text)
          }
          usageMetadata = chunk.usageMetadata ?? usageMetadata
        }
      : undefined
    const method = onEvent ? 'streamGenerateContent?alt=sse' : 'generateContent'
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:${method}`
    const headers = { 'x-goog-api-key': this.config.apiKey }
    const body = buildGeminiRequest({
      prompt: request.prompt,
      frame: request.frame,
      maxOutputTokens: this.config.maxOutputTokens,
      model: this.model
    })
    let response
    try {
      response = await postJson(url, headers, body, {
        signal: request.signal,
        fetchImpl: this.config.fetchImpl,
        onEvent
      })
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      const genConfig = body['generationConfig'] as Record<string, unknown> | undefined
      if (genConfig?.['thinkingConfig'] && /400|thinking/i.test(msg)) {
        const retryBody = buildGeminiRequest({
          prompt: request.prompt,
          frame: request.frame,
          maxOutputTokens: this.config.maxOutputTokens,
          model: this.model,
          includeThinkingConfig: false
        })
        response = await postJson(url, headers, retryBody, {
          signal: request.signal,
          fetchImpl: this.config.fetchImpl,
          onEvent
        })
      } else {
        throw error
      }
    }
    const parsed = parseGeminiResponse(
      text ? { candidates: [{ content: { parts: [{ text }] } }], usageMetadata } : response.json
    )
    return toProviderResponse({
      providerId: this.descriptor.id,
      model: this.model,
      rawText: parsed.text,
      usage: parsed.usage,
      latency: { inferenceMs: Date.now() - started }
    })
  }
}
