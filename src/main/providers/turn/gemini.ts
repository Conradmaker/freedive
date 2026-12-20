import type { FramePayload, Provider, ProviderRequest, ProviderResponse } from '@shared/provider'

import { GEMINI_DESCRIPTOR } from '@shared/provider-descriptors'

export { GEMINI_DESCRIPTOR }
import { postJson, type FetchLike } from '../http'
import { GEMINI_PLAN_SCHEMA } from '../gemini-plan-schema'
import { toProviderResponse } from '../plan'


export interface GeminiConfig {
  apiKey: string
  model?: string
  baseUrl?: string
  maxOutputTokens?: number
  fetchImpl?: FetchLike
}

/**
 * Lowest-latency thinking config per Gemini model family (adapted from Freefall `providers/gemini.py`):
 * - Gemini 2.x Flash: `thinkingBudget: 0` (disables hidden thinking latency)
 * - Gemini 3.0–3.7 Flash (incl. `gemini-3.5-flash-lite`): `thinkingLevel: 'minimal'`
 * - Gemini 3.8+ Flash & Gemini 4.x: `thinkingLevel: 'low'` (minimal rejected on 3.8/4.x)
 */
export function thinkingConfigFor(model?: string): Record<string, unknown> | undefined {
  if (!model) return undefined
  const lower = model.trim().toLowerCase().replace(/^models\//, '')
  const match = /gemini-(\d+)(?:\.(\d+))?/.exec(lower)
  if (!match) return undefined
  const major = Number(match[1])
  const minor = match[2] !== undefined ? Number(match[2]) : 0
  if (major >= 4) {
    if (/(live|image|tts|embedding|decision)/.test(lower)) return undefined
    return { thinkingLevel: 'low' }
  }
  if (!lower.includes('flash')) return undefined
  if (major < 3) return { thinkingBudget: 0 }
  if (major === 3 && minor >= 8) return { thinkingLevel: 'low' }
  return { thinkingLevel: 'minimal' }
}

export function buildGeminiRequest(input: {
  prompt: string
  systemPrompt?: string
  userPrompt?: string
  frame?: FramePayload
  maxOutputTokens?: number
  model?: string
  includeThinkingConfig?: boolean
}): Record<string, unknown> {
  const parts: unknown[] = []
  if (input.frame) {
    parts.push({ inline_data: { mime_type: input.frame.mimeType, data: input.frame.dataBase64 } })
  }
  const promptText = input.systemPrompt ? (input.userPrompt ?? input.prompt) : input.prompt
  parts.push({ text: promptText })
  const thinkingConfig =
    input.includeThinkingConfig === false ? undefined : thinkingConfigFor(input.model)
  const isMinimalThinking =
    thinkingConfig?.['thinkingBudget'] === 0 || thinkingConfig?.['thinkingLevel'] === 'minimal'
  const baseCap = input.maxOutputTokens ?? (isMinimalThinking ? 1200 : 2400)
  return {
    ...(input.systemPrompt ? { systemInstruction: { parts: [{ text: input.systemPrompt }] } } : {}),
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: GEMINI_PLAN_SCHEMA,
      temperature: 0,
      maxOutputTokens: baseCap,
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
  private warmedAt = -Infinity

  constructor(private readonly config: GeminiConfig) {
    if (!config.apiKey) throw new Error('Gemini provider requires an API key')
    this.model = config.model ?? GEMINI_DESCRIPTOR.defaultModel ?? 'gemini-3.5-flash-lite'
    this.baseUrl = (config.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')
  }

  /** Pre-warm 2 TLS + HTTP/2 connections while the user speaks (one for plan, one for quick pick). */
  warm(): void {
    const now = Date.now()
    if (now - this.warmedAt < 3000) return
    this.warmedAt = now
    const fetchImpl = this.config.fetchImpl ?? fetch
    for (let i = 0; i < 2; i += 1) {
      void fetchImpl(`${this.baseUrl}/models?pageSize=1`, {
        headers: { 'x-goog-api-key': this.config.apiKey },
        redirect: 'error',
        signal: AbortSignal.timeout(4000)
      })
        .then((res) => res.arrayBuffer())
        .catch(() => undefined)
    }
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
      systemPrompt: request.systemPrompt,
      userPrompt: request.userPrompt,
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
          systemPrompt: request.systemPrompt,
          userPrompt: request.userPrompt,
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
