import type { DeciderMode } from './decision-models'
import type { BrainRouting } from './settings-v2'

/**
 * Models that work well together, by what one wants from them. Every number is from our own runs on one build
 * (2026-12-23, normal speed tier, low or no reasoning, one round; docs/dev/records/TASK-75.md), never a vendor's.
 */
export type ModelComboId = 'sure' | 'chatgpt' | 'quickest' | 'step' | 'minimax' | 'opencode' | 'unbroken' | 'private'

/** Runs of one kind: how many reached the goal, and the mean seconds until it was met. */
export interface ComboRun {
  reached: number
  of: number
  seconds: number
}

/** A decision model, with its own model where the service has several. */
export interface ComboQuick {
  mode: DeciderMode
  model?: string
  name?: string
  /** Another company than the brain's: it gets the request and the names of the controls on screen, never the picture. */
  company?: string
}

export interface ModelCombo {
  id: ModelComboId
  /** The brain: the first of these models its provider has; none: the provider's own default. */
  providerId: string
  models?: readonly string[]
  /** What to call the model. */
  modelName: string
  /** The quick click beside it; 'best': the best measured one that is connected. */
  quick: ComboQuick | 'best'
  routing: BrainRouting
  /** Five errands over two Mac apps (VAT, sorting files, six fields, growth, an invoice total); the mean time until it said it was done. */
  errands?: ComboRun
}

/** Best first, by how often they were sure and how much sooner the first click came then (decision-models.ts). */
export const BEST_QUICK: readonly ComboQuick[] = [
  { mode: 'opencode', model: 'jev-1.16', name: 'jev-1.16', company: 'OpenCode' },
  { mode: 'clef', model: 'clef', name: 'clef', company: 'Ollama' }
]

/**
 * In the order they are recommended: what finished most of all our runs, then the quicker. Claude 24 of 24, Codex 28 of 28,
 * Step 29 of 30, Ollama 30 of 33 but in half the time of MiniMax (26 of 27). The last two are for a need of their own.
 */
export const MODEL_COMBOS: readonly ModelCombo[] = [
  { id: 'sure', providerId: 'cli-claude', modelName: 'Claude Sonnet', quick: 'best', routing: 'fixed', errands: { reached: 5, of: 5, seconds: 5.7 } },
  { id: 'chatgpt', providerId: 'cli-codex', models: ['gpt-6.1-terra'], modelName: 'GPT-6.1 Terra', quick: 'best', routing: 'fixed', errands: { reached: 5, of: 5, seconds: 6.5 } },
  { id: 'step', providerId: 'plan-step', models: ['step-5'], modelName: 'Step 5', quick: 'best', routing: 'fixed', errands: { reached: 5, of: 5, seconds: 6.5 } },
  // The same key does both, and the quick click gains it little: it is that quick itself.
  { id: 'quickest', providerId: 'plan-ollama', models: ['gemma4:31b'], modelName: 'Gemma 4 31B', quick: { mode: 'clef', model: 'clef', name: 'clef' }, routing: 'fixed', errands: { reached: 5, of: 5, seconds: 3.5 } },
  { id: 'minimax', providerId: 'plan-minimax', models: ['DeepSeek-Flash'], modelName: 'DeepSeek Flash', quick: 'best', routing: 'fixed', errands: { reached: 5, of: 5, seconds: 9.3 } },
  // Not sold everywhere: without it the plan's own default (GPT-6 Luna) stays, under its own name.
  { id: 'opencode', providerId: 'cli-opencode', models: ['opencode-go/muse-ember-1.1'], modelName: 'Muse Ember 1.1', quick: { mode: 'opencode', model: 'jev-1.16', name: 'jev-1.16' }, routing: 'fixed', errands: { reached: 5, of: 5, seconds: 5.9 } },
  { id: 'unbroken', providerId: 'cli-claude', modelName: 'Claude Sonnet', quick: { mode: 'connected' }, routing: 'backup' },
  { id: 'private', providerId: 'openai-compatible', modelName: 'Qwen 3.5 4B', quick: { mode: 'off' }, routing: 'fixed' }
]
