import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'
import type { Action } from '@shared/actions'
import type { ProposalCommand } from '@shared/bridge'
import { validateActionPlan } from '../core/action-validation'
import { parseLocalCommand } from '../core/local-commands'

function parseStep(command: unknown): Action | null {
  if (typeof command !== 'string' || command.length > 4005) return null
  if (/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(command)) return null
  const local = parseLocalCommand(command, { strict: true })
  if (local?.actions.length !== 1) return null
  const [action] = validateActionPlan(local.actions).actions
  if (!action || !['click', 'scroll', 'wait', 'type'].includes(action.type)) return null
  return action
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
