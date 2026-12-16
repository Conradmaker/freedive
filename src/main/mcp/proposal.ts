import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'
import { COORDINATE_SPACE, type Action, type ScrollDirection } from '@shared/actions'
import type { ProposalCommand } from '@shared/bridge'
import { validateActionPlan } from '../core/action-validation'

// Voice shortcuts can rewrite punctuation, repeat prior input and clamp values.
// A reviewed proposal must preserve its text and reject out-of-range arguments.
function parseCommand(text: string): Action | null {
  const scroll = /^scroll\s+(up|down|left|right)(?:\s+(\d{1,2}))?$/i.exec(text)
  if (scroll) {
    const amount = Number(scroll[2] ?? 3)
    if (amount < 1 || amount > 50) return null
    return { type: 'scroll', direction: scroll[1]!.toLowerCase() as ScrollDirection, amount }
  }
  const click = /^click(?:\s+at)?\s+(\d{1,4})[,\s]+(\d{1,4})$/i.exec(text)
  if (click) {
    const x = Number(click[1])
    const y = Number(click[2])
    return x <= COORDINATE_SPACE && y <= COORDINATE_SPACE ? { type: 'click', x, y } : null
  }
  const wait = /^wait\s+(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds)?$/i.exec(text)
  if (wait) {
    const ms = Number(wait[1]) * ((wait[2] ?? 'ms').toLowerCase() === 'ms' ? 1 : 1000)
    return ms <= 60_000 ? { type: 'wait', ms: Math.round(ms) } : null
  }
  const value = /^type\s+(.+)$/i.exec(text)?.[1]?.trim()
  return value && value.length <= 4000 ? { type: 'type', text: value } : null
}

function parseStep(command: unknown): Action | null {
  if (typeof command !== 'string' || command.length > 4005) return null
  if (/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(command)) return null
  const action = parseCommand(command.trim())
  if (!action) return null
  const validated = validateActionPlan([action])
  return validated.ok ? validated.actions[0] ?? null : null
}

export function parseProposal(command: unknown): { command: ProposalCommand; actions: Action[] } | null {
  if (typeof command === 'string') {
    const action = parseStep(command)
    return action ? { command, actions: [action] } : null
  }
  if (!Array.isArray(command) || command.length < 2 || command.length > MAX_ACTIONS_PER_TURN) return null
  const actions: Action[] = []
  let waitMs = 0
  for (const line of command) {
    if (typeof line !== 'string' || line.length > 64) return null
    const action = parseStep(line)
    if (!action || action.type === 'type') return null
    if (action.type === 'click' && actions.length !== command.length - 1) return null
    if (action.type === 'wait') waitMs += action.ms
    if (waitMs > 15_000) return null
    actions.push(action)
  }
  return { command, actions }
}
