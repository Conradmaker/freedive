import type { Action } from '@shared/actions'
import type { ExecutionMode } from '@shared/events'
import type { DecisionAnswers } from './decision'
import { assessAction, parseKeyCombo } from './risk'

/**
 * Streaming early-start gate (TASK-8, plan §6, promise R6).
 *
 * While the user is still speaking, partial transcripts arrive about once a
 * second. When the decision layer is confident the speech is addressed to
 * the agent and already a complete request (both >= 0.7), planning may
 * start before the utterance ends — but only in Drive mode, only when the
 * streaming-intent setting allows it, and only reversible, non-send
 * actions may execute before the final transcript lands. If the final
 * transcript diverges (or the user cancels), the orchestrator bumps its
 * epoch and discards the provisional plan.
 */

export const EARLY_START_THRESHOLD = 0.7

export interface EarlyStartGateInput {
  enabled: boolean
  mode: ExecutionMode
  answers: DecisionAnswers
}

/** Fail-closed gate: every condition must be proven true. */
export function canEarlyStart(input: EarlyStartGateInput): boolean {
  if (!input.enabled) return false
  if (input.mode !== 'drive') return false
  const addressed = input.answers.addressed_to_agent
  const intent = input.answers.intent_complete
  if (addressed === null || intent === null) return false
  return addressed >= EARLY_START_THRESHOLD && intent >= EARLY_START_THRESHOLD
}

const NAVIGATION_KEYS = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'up',
  'down',
  'left',
  'right',
  'home',
  'end',
  'pageup',
  'pagedown',
  'escape'
])

const SUBMIT_KEYS = new Set(['enter', 'return', 'numpadenter'])

export interface EarlyActionClassification {
  reversible: boolean
  reason: string
}

/**
 * Classify whether an action is safe to execute on a *partial* transcript.
 * Only observation/navigation/annotation class actions qualify. Anything
 * that can type, submit, send, activate controls, move data, or is
 * destructive per the rule-based assessment is deferred to the final turn.
 */
export function classifyEarlyAction(action: Action): EarlyActionClassification {
  const assessment = assessAction(action)
  if (assessment.risk === 'destructive') {
    return { reversible: false, reason: 'destructive action deferred until final transcript' }
  }
  switch (action.type) {
    case 'scroll':
      return { reversible: true, reason: 'scrolling is reversible' }
    case 'move':
      return { reversible: true, reason: 'pointer move is reversible' }
    case 'annotate':
      return { reversible: true, reason: 'annotation does not change app state' }
    case 'wait':
      return { reversible: true, reason: 'waiting has no side effects' }
    case 'say':
      return { reversible: true, reason: 'speaking has no external side effects' }
    case 'ask':
      return { reversible: true, reason: 'asking the user has no external side effects' }
    case 'done':
      return { reversible: true, reason: 'done only ends the provisional plan' }
    case 'open-app':
      return { reversible: true, reason: 'opening an app is closable; policy scope rules still apply' }
    case 'key': {
      const combo = parseKeyCombo(action.keys)
      if (combo.hasModifier) {
        return { reversible: false, reason: 'keyboard shortcuts may change application state' }
      }
      if (SUBMIT_KEYS.has(combo.key)) {
        return { reversible: false, reason: 'Enter may submit or confirm' }
      }
      if (NAVIGATION_KEYS.has(combo.key)) {
        return { reversible: true, reason: 'plain navigation key' }
      }
      return { reversible: false, reason: 'character-producing key deferred (typing)' }
    }
    case 'type':
      return { reversible: false, reason: 'typing may send, save or submit content' }
    case 'click':
    case 'double-click':
    case 'right-click':
      return { reversible: false, reason: 'clicks may activate send/delete controls' }
    case 'drag':
      return { reversible: false, reason: 'drag may move or delete items' }
    default:
      return { reversible: false, reason: 'unknown action deferred' }
  }
}

export function isReversibleAction(action: Action): boolean {
  return classifyEarlyAction(action).reversible
}

export interface DeferredEarlyAction {
  action: Action
  reason: string
}

/** Split a provisional plan into executable vs deferred actions, preserving order. */
export function partitionEarlyActions(actions: readonly Action[]): {
  executable: Action[]
  deferred: DeferredEarlyAction[]
} {
  const executable: Action[] = []
  const deferred: DeferredEarlyAction[] = []
  for (const action of actions) {
    const classification = classifyEarlyAction(action)
    if (classification.reversible) {
      executable.push(action)
    } else {
      deferred.push({ action, reason: classification.reason })
    }
  }
  return { executable, deferred }
}

/** Normalize a transcript for provisional-vs-final comparison. */
export function normalizeTranscript(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[.!?,;:]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * True when the final transcript still carries the partial intent: equal,
 * a continuation of it, or containing its words in order. Anything else
 * means the user changed their mind mid-sentence and the provisional plan
 * must be discarded.
 */
export function transcriptMatchesPartial(partial: string, final: string): boolean {
  const p = normalizeTranscript(partial)
  const f = normalizeTranscript(final)
  if (!p) return false
  if (!f) return false
  if (f === p || f.startsWith(p)) return true
  const partialWords = p.split(' ').filter(Boolean)
  const finalWords = f.split(' ')
  let cursor = 0
  for (const word of partialWords) {
    const found = finalWords.indexOf(word, cursor)
    if (found === -1) return false
    cursor = found + 1
  }
  return true
}

/**
 * True when a newer partial is still compatible with the plan started from
 * an older partial (same prefix or word-subsequence so far). Used to abort
 * a provisional plan as soon as the user visibly changes direction.
 */
export function isProvisionalPrefix(earlierPartial: string, newerPartial: string): boolean {
  const earlier = normalizeTranscript(earlierPartial)
  const newer = normalizeTranscript(newerPartial)
  if (!earlier) return true
  if (!newer) return false
  if (newer.startsWith(earlier)) return true
  return transcriptMatchesPartial(earlier, newer)
}

/**
 * Crude frame-change estimate (fraction of differing payload bytes) used by
 * the decision layer's step_done/needs_replan heuristics. JPEG re-encoding
 * noise inflates the ratio, so callers must treat it as a coarse signal.
 * Returns null when either frame is missing.
 */
export function estimateFrameChangeRatio(
  previousBase64: string | null | undefined,
  nextBase64: string | null | undefined
): number | null {
  if (!previousBase64 || !nextBase64) return null
  let a: Buffer
  let b: Buffer
  try {
    a = Buffer.from(previousBase64, 'base64')
    b = Buffer.from(nextBase64, 'base64')
  } catch {
    return null
  }
  if (a.length === 0 || b.length === 0) return null
  const common = Math.min(a.length, b.length)
  let differing = 0
  for (let i = 0; i < common; i += 1) {
    if (a[i] !== b[i]) differing += 1
  }
  const ratio = (differing + Math.abs(a.length - b.length)) / Math.max(a.length, b.length)
  return Math.min(1, Math.max(0, ratio))
}
