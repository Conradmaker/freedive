import type { Action } from '@shared/actions'
import type { LatencyClocks } from '@shared/events'
import type { ProviderResponse } from '@shared/provider'
import { extractSay, validateActionPlan } from '../core/action-validation'
import { typedActions } from '@shared/action-schema'
import { extractJsonPayload } from '../core/plan-json'

/**
 * Turn a raw model text response into a validated ProviderResponse. Throws a
 * descriptive error when the model did not return a usable action plan so the
 * orchestrator can surface a recoverable provider error.
 */
export function toProviderResponse(input: {
  providerId: string
  model?: string
  rawText: string
  latency?: LatencyClocks
  usage?: { inputTokens?: number; outputTokens?: number }
}): ProviderResponse {
  const payload = typedActions(extractJsonPayload(input.rawText))
  if (payload === undefined) {
    throw new Error('Provider returned a response that did not contain a JSON action plan')
  }
  const envelope =
    typeof payload === 'object' && payload !== null
      ? (payload as { actions?: unknown; say?: unknown })
      : undefined
  const validation = validateActionPlan(payload)
  if (!validation.ok) {
    throw new Error(`Provider returned an invalid action plan: ${validation.errors.join('; ')}`)
  }
  const actions: Action[] = validation.actions
  return {
    providerId: input.providerId,
    model: input.model,
    say: typeof envelope?.say === 'string' ? envelope.say : extractSay(payload),
    actions,
    usage: input.usage,
    latency: input.latency,
    rawText: input.rawText
  }
}
