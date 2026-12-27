import type { Action } from './actions'
import type { SessionDoneVerification } from './events'

/** One step of a finished request, as it is kept: what was typed is only counted. */
export interface RunStep {
  action: Action
  /** Characters typed; the words themselves are never kept. */
  chars?: number
  /** What was typed, only where the request itself has these words. */
  asked?: string
  /** The field that was typed into, by its name. */
  field?: string
  /** What kind of control was pressed ("Button", "Row"), and whether it was on before. */
  role?: string
  on?: boolean
  /** It was refused, blocked or failed. */
  missed?: true
  app?: string
  /** When it began and was over, in ms after the request. */
  from?: number
  to?: number
}

/** A request that ended, for the Activity screen. Kept on this computer only (`runs.json`), cleared with the history. */
export interface RunRecord {
  id: string
  at: number
  ms: number
  request: string
  result?: string
  end: SessionDoneVerification | 'failed'
  /** The engine's error code when it failed. */
  error?: string
  /** How often you allowed a step, and how often you did not. */
  allowed: number
  refused: number
  /** How long it waited for your answer to that, in ms. */
  waited?: number
  apps: string[]
  steps: RunStep[]
  /** How many of its steps Freedive took by itself, because they had worked for this request before. */
  way?: number
  /** More was said while it ran: what it did in the end is not what its first words asked for. */
  steered?: true
}
