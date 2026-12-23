import type { Action } from '@shared/actions'
import type { LatencyClocks } from '@shared/events'
import type { ProviderResponse } from '@shared/provider'
import { extractSay, validateActionPlan } from '../core/action-validation'
import { typedActions } from '@shared/action-schema'
import { extractJsonPayload } from '../core/plan-json'
import { maskSecrets } from '../core/event-log'

// What a subscription writes in place of an answer once it is used up or signed out.
const SERVICE_NOTICE =
  /\bquota (?:reached|exceeded|exhausted)|\b(?:usage|rate|session|weekly|daily) limit\b|\blimit reached\b|\btoo many requests\b|\bnot (?:logged|signed) in\b|\bplease (?:log|sign) in\b/i

/**
 * Antigravity ends the turn normally with "⚠ Individual quota reached … Resets in 1h44m43s." as its text (12-22).
 * Read as a plan it was asked for twice and shown as "no JSON action plan"; as what it is, the person sees the limit
 * and another connected brain can take over. Only a short text without any JSON counts.
 */
function serviceNotice(rawText: string): string | undefined {
  const text = rawText.replace(/\s+/g, ' ').trim()
  return text.length > 0 && text.length <= 300 && !text.includes('{') && SERVICE_NOTICE.test(text) ? maskSecrets(text) : undefined
}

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
    const notice = serviceNotice(input.rawText)
    if (notice) throw new Error(notice)
    throw new Error('Provider returned a response that did not contain a JSON action plan')
  }
  const envelope =
    typeof payload === 'object' && payload !== null
      ? (payload as { actions?: unknown; say?: unknown; note?: unknown; left?: unknown })
      : undefined
  const validation = validateActionPlan(payload)
  if (!validation.ok) {
    throw new Error(`Provider returned an invalid action plan: ${validation.errors.join('; ')}`)
  }
  const actions: Action[] = validation.actions
  // gpt-6-luna puts it into the done action now and then (two-app bench 2026-12-23).
  const inDone = Array.isArray(envelope?.actions) ? (envelope.actions as Array<{ left?: unknown } | null>).findLast((one) => typeof one?.left === 'string')?.left : undefined
  const left = [envelope?.left, inDone].find((one): one is string => typeof one === 'string' && one.trim() !== '') ?? (typeof envelope?.left === 'string' || typeof inDone === 'string' ? '' : undefined)
  return {
    providerId: input.providerId,
    model: input.model,
    say: typeof envelope?.say === 'string' ? envelope.say : extractSay(payload),
    ...(typeof envelope?.note === 'string' && envelope.note.trim() ? { note: envelope.note.trim() } : {}),
    ...(left !== undefined ? { left: left.trim() } : {}),
    actions,
    usage: input.usage,
    latency: input.latency,
    rawText: input.rawText
  }
}
