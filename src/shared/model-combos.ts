import type { DeciderMode } from './decision-models'

/**
 * What to use together: subscriptions with the pairs inside them, and popular models with a decision model beside them,
 * whichever plan or key they come from. Two kinds of number, never mixed: `errands` are our own runs, `osworld` is a
 * published score.
 */

/** Runs of one kind: how many reached the goal, and the mean seconds until it said it was done. */
export interface ComboRun {
  reached: number
  of: number
  seconds: number
  /** Seconds of each errand, in the order of ERRANDS. */
  each?: readonly [number, number, number, number, number]
}

/** The five errands: taking the VAT off, sorting nine files, six fields of a form, the fastest growth, an invoice total. */
export const ERRANDS = ['vat', 'files', 'six', 'growth', 'total'] as const

/**
 * What a decision model saves: seconds to the first click where `jev-1.16` was sure which control was meant, against the
 * same requests without one, and the median gain over a whole request (docs/benchmarks.md, "Decision models").
 */
export const FIRST_CLICK = { model: 'jev-1.16', beside: 1.2, alone: 2.7, pairs: 47, whole: 0.4 } as const

/** OSWorld 2.1, percent, partial credit. */
export interface PublicScore {
  score: number
  /** Whose page we read it on: a model maker's (its own or a rival's model), else a site that collects scores. */
  by: string
  /** Only the tasks that need no internet. Left out where the page does not say. */
  part?: 'offline'
}

/** One place a model comes from. `models`: its ids there, best first; none: what that program picks by itself. */
export interface Way {
  providerId: string
  models?: readonly string[]
  /** Our runs through this one, where they are not the brain's own (those went through its first way). */
  errands?: ComboRun
}

export interface ComboBrain {
  name: string
  /** Best first: the ones we ran, then plans, then keys paid by use. */
  ways: readonly Way[]
  errands?: ComboRun
  osworld?: PublicScore
}

/** A decision model and where it comes from. The company gets the request and the names of the controls, never the picture. */
export interface ComboDecider {
  name: string
  ways: ReadonlyArray<{ mode: DeciderMode; model?: string; company: string }>
}

const openrouter = (...models: string[]): Way => ({ providerId: 'api-openrouter', models })
const go = (...models: string[]): Way => ({ providerId: 'cli-opencode', models: models.map((id) => `opencode-go/${id}`) })
const ollama = (...models: string[]): Way => ({ providerId: 'plan-ollama', models })

/**
 * The errands: five over two Mac apps (VAT, sorting files, six fields, growth, an invoice total), one round, normal speed
 * tier, low or no reasoning, 2026-12-24 (docs/dev/records/TASK-83.md). The scores were read that day on the page
 * each one names; where that is llm-stats.com, the maker's own page with the number could not be opened.
 */
export const COMBO_BRAINS = {
  sonnet: {
    name: 'Claude Sonnet 5.6',
    // Claude Code's own default here is Sonnet (cli/claude.ts).
    ways: [{ providerId: 'cli-claude' }, { providerId: 'anthropic', models: ['claude-sonnet-5-6'] }, openrouter('anthropic/claude-sonnet-5.6')],
    errands: { reached: 5, of: 5, seconds: 5.7, each: [2.7, 13.9, 3.7, 4.1, 3.9] },
    osworld: { score: 89.1, by: 'llm-stats.com', part: 'offline' }
  },
  terra: {
    name: 'GPT-6.1 Terra',
    ways: [{ providerId: 'cli-codex', models: ['gpt-6.1-terra'] }, { providerId: 'openai', models: ['gpt-6.1-terra'] }, openrouter('openai/gpt-6.1-terra')],
    errands: { reached: 5, of: 5, seconds: 6.5, each: [2.8, 14.2, 4.2, 6.4, 4.9] },
    osworld: { score: 74.2, by: 'Google', part: 'offline' }
  },
  gemma: {
    name: 'Gemma 4 31B',
    ways: [ollama('gemma4:31b'), openrouter('google/gemma-4-31b-it')],
    errands: { reached: 5, of: 5, seconds: 3.5, each: [1.3, 8.1, 2.9, 2, 3.3] }
  },
  glmFlash: {
    name: 'GLM-5.3 Flash',
    ways: [ollama('glm-5.3-flash'), { providerId: 'api-zai', models: ['glm-5.3-flash'] }, go('glm-5.3-flash'), openrouter('z-ai/glm-5.3-flash'), { providerId: 'api-nvidia', models: ['z-ai/glm-5.3-flash'] }],
    errands: { reached: 5, of: 5, seconds: 4.7, each: [1.3, 13, 2.6, 3.4, 3.3] }
  },
  deepseek: {
    name: 'DeepSeek V4.1 Flash',
    ways: [
      ollama('deepseek-v4.1-flash:1214', 'deepseek-v4.1-flash'),
      { providerId: 'plan-minimax', models: ['DeepSeek-Flash'], errands: { reached: 5, of: 5, seconds: 9.3 } },
      { providerId: 'api-deepseek', models: ['deepseek-flash'] },
      go('deepseek-v4.1-flash'),
      openrouter('deepseek/deepseek-v4.1-flash-1214', 'deepseek/deepseek-v4.1-flash')
    ],
    errands: { reached: 5, of: 5, seconds: 5.4, each: [1.8, 16, 2.6, 4, 2.8] }
  },
  ember: {
    name: 'Muse Ember 1.1',
    ways: [go('muse-ember-1.1'), { providerId: 'api-meta', models: ['muse-ember-1.1'] }, { providerId: 'cli-muse', models: ['muse-ember-1.1'] }, openrouter('meta/muse-ember-1.1')],
    errands: { reached: 5, of: 5, seconds: 5.9, each: [2.9, 12.6, 4.2, 5, 5] },
    osworld: { score: 75.7, by: 'Meta' }
  },
  step: {
    name: 'Step 5',
    ways: [{ providerId: 'plan-step', models: ['step-5'] }, go('step-5'), openrouter('stepfun/step-5')],
    errands: { reached: 5, of: 5, seconds: 6.5, each: [3.4, 12.6, 4.6, 6.8, 4.9] }
  },
  opus: {
    name: 'Claude Opus 5.6',
    ways: [{ providerId: 'cli-claude', models: ['opus', 'claude-opus-5-6'] }, { providerId: 'anthropic', models: ['claude-opus-5-6'] }, openrouter('anthropic/claude-opus-5.6')],
    errands: { reached: 5, of: 5, seconds: 5.8, each: [2.2, 13.4, 4.1, 4.5, 4.6] },
    osworld: { score: 89.9, by: 'llm-stats.com', part: 'offline' }
  },
  haiku: {
    name: 'Claude Haiku 5.5',
    ways: [{ providerId: 'cli-claude', models: ['haiku', 'claude-haiku-5-5'] }, { providerId: 'anthropic', models: ['claude-haiku-5-5'] }, go('claude-haiku-5-5'), openrouter('anthropic/claude-haiku-5.5')],
    errands: { reached: 5, of: 5, seconds: 8, each: [3.2, 22.6, 4, 4.5, 5.7] },
    osworld: { score: 72.4, by: 'Anthropic', part: 'offline' }
  },
  sol: {
    name: 'GPT-6.2 Sol',
    ways: [{ providerId: 'cli-codex', models: ['gpt-6.2-sol'] }, { providerId: 'openai', models: ['gpt-6.2-sol'] }, openrouter('openai/gpt-6.2-sol')],
    errands: { reached: 5, of: 5, seconds: 11.9, each: [9.4, 17.8, 9.7, 11.7, 10.8] }
  },
  argon: {
    name: 'Gemini 4 Argon',
    ways: [go('gemini-4-argon'), { providerId: 'gemini', models: ['gemini-4-argon'] }, openrouter('google/gemini-4-argon')],
    errands: { reached: 5, of: 5, seconds: 13.8, each: [8.7, 23.1, 15.8, 13, 8.4] },
    osworld: { score: 74.7, by: 'Google', part: 'offline' }
  },
  kimi: {
    name: 'Kimi K3.2 Flash',
    ways: [go('kimi-k3.2-flash'), { providerId: 'plan-kimi', models: ['k3.2-flash'] }],
    errands: { reached: 5, of: 5, seconds: 10, each: [11, 21.1, 5.3, 7.8, 4.7] }
  },
  hy: {
    name: 'Hy4 Flash',
    ways: [go('hy4-flash'), openrouter('tencent/hy4-flash')],
    errands: { reached: 5, of: 5, seconds: 10.2, each: [8.9, 19, 4.4, 9.4, 9.3] },
    osworld: { score: 68.1, by: 'llm-stats.com' }
  },
  minimax: {
    name: 'MiniMax M3.1 Flash',
    ways: [go('minimax-m3.1-flash'), { providerId: 'plan-minimax', models: ['MiniMax-M3.1-Flash'] }, ollama('minimax-m3.1-flash'), openrouter('minimax/minimax-m3.1-flash')],
    errands: { reached: 5, of: 5, seconds: 15.5, each: [11.5, 28.6, 5.6, 9.3, 22.8] }
  },
  local: {
    name: 'Qwen 3.5 4B',
    ways: [{ providerId: 'openai-compatible' }]
  }
} as const satisfies Record<string, ComboBrain>

export type ComboBrainId = keyof typeof COMBO_BRAINS

/**
 * In the order to take the place of one that is not connected: how often they were sure, and how much sooner the first
 * click came then (decision-models.ts).
 */
export const COMBO_DECIDERS = {
  jev: {
    name: 'jev-1.16',
    ways: [
      { mode: 'opencode', model: 'jev-1.16', company: 'OpenCode' },
      { mode: 'typesafe', model: 'jev-1.16.0', company: 'TypeSafe' },
      { mode: 'openrouter', model: 'typesafe/jev-1.16', company: 'OpenRouter' }
    ]
  },
  gemini: {
    name: 'gemini-decision-2',
    ways: [
      { mode: 'gemini', company: 'Google' },
      { mode: 'opencode', model: 'gemini-decision-2', company: 'OpenCode' },
      { mode: 'openrouter', model: 'google/gemini-decision-2', company: 'OpenRouter' }
    ]
  },
  clef: {
    name: 'clef',
    ways: [
      { mode: 'clef', model: 'clef', company: 'Ollama' },
      { mode: 'cloudflare', model: 'clef', company: 'Cloudflare' }
    ]
  },
  // No decision model: Claude's quick one, asked the same question. Slower (0.8 s) but in the same plan.
  haiku: { name: 'Claude Haiku', ways: [{ mode: 'claude', company: 'Anthropic' }] }
} as const satisfies Record<string, ComboDecider>

export type ComboDeciderId = keyof typeof COMBO_DECIDERS

/** A brain, and the decision model beside it; none: the brain picks every click itself. */
export interface ComboPair {
  brain: ComboBrainId
  decider?: ComboDeciderId
}

/** The subscription's own name: people buy ChatGPT, not Codex. */
export const PLAN_NAMES = {
  'cli-claude': 'Claude',
  'cli-codex': 'ChatGPT',
  'cli-opencode': 'OpenCode Go',
  'plan-ollama': 'Ollama Cloud',
  'plan-step': 'Step Plan',
  'plan-minimax': 'MiniMax'
} as const

export type PlanId = keyof typeof PLAN_NAMES

export interface PlanSet {
  id: 'claude-ollama' | 'chatgpt-ollama' | 'go' | 'ollama' | 'claude-go' | 'step-ollama' | 'claude' | 'chatgpt' | 'claude-chatgpt' | 'minimax'
  /** One subscription or two, never more. */
  plans: readonly [PlanId] | readonly [PlanId, PlanId]
  /** Two or three pairs that need nothing but these plans, best first. */
  pairs: readonly ComboPair[]
  /** The second best: there is no decision model in these plans. */
  alone?: true
}

export const PLAN_SETS: readonly PlanSet[] = [
  { id: 'claude-ollama', plans: ['cli-claude', 'plan-ollama'], pairs: [{ brain: 'sonnet', decider: 'clef' }, { brain: 'gemma', decider: 'clef' }, { brain: 'opus', decider: 'clef' }] },
  { id: 'chatgpt-ollama', plans: ['cli-codex', 'plan-ollama'], pairs: [{ brain: 'terra', decider: 'clef' }, { brain: 'gemma', decider: 'clef' }, { brain: 'sol', decider: 'clef' }] },
  { id: 'go', plans: ['cli-opencode'], pairs: [{ brain: 'ember', decider: 'jev' }, { brain: 'kimi', decider: 'jev' }, { brain: 'hy', decider: 'jev' }] },
  { id: 'ollama', plans: ['plan-ollama'], pairs: [{ brain: 'gemma', decider: 'clef' }, { brain: 'glmFlash', decider: 'clef' }, { brain: 'deepseek', decider: 'clef' }] },
  { id: 'claude-go', plans: ['cli-claude', 'cli-opencode'], pairs: [{ brain: 'sonnet', decider: 'jev' }, { brain: 'ember', decider: 'jev' }, { brain: 'opus', decider: 'jev' }] },
  { id: 'step-ollama', plans: ['plan-step', 'plan-ollama'], pairs: [{ brain: 'step', decider: 'clef' }, { brain: 'gemma', decider: 'clef' }] },
  { id: 'claude', plans: ['cli-claude'], pairs: [{ brain: 'sonnet', decider: 'haiku' }, { brain: 'opus', decider: 'haiku' }], alone: true },
  { id: 'chatgpt', plans: ['cli-codex'], pairs: [{ brain: 'terra' }, { brain: 'sol' }], alone: true },
  { id: 'claude-chatgpt', plans: ['cli-claude', 'cli-codex'], pairs: [{ brain: 'sonnet', decider: 'haiku' }, { brain: 'terra' }], alone: true },
  { id: 'minimax', plans: ['plan-minimax'], pairs: [{ brain: 'deepseek' }, { brain: 'minimax' }], alone: true }
]

/**
 * Popular models that are easy to get (OpenRouter's use in December 2026, and what the big plans serve), with the
 * decision model that goes with each: only what finished all five errands, the quicker first, then the local one. GPT-6 Luna
 * is popular too, but twice ended at 4 of 5 that day.
 */
export const MODEL_PAIRS: readonly ComboPair[] = [
  { brain: 'gemma', decider: 'clef' },
  { brain: 'glmFlash', decider: 'clef' },
  { brain: 'deepseek', decider: 'clef' },
  { brain: 'sonnet', decider: 'jev' },
  { brain: 'opus', decider: 'jev' },
  { brain: 'ember', decider: 'jev' },
  { brain: 'terra', decider: 'jev' },
  { brain: 'step', decider: 'jev' },
  { brain: 'haiku', decider: 'jev' },
  { brain: 'kimi', decider: 'jev' },
  { brain: 'hy', decider: 'jev' },
  { brain: 'sol', decider: 'jev' },
  { brain: 'argon', decider: 'gemini' },
  { brain: 'minimax', decider: 'jev' },
  { brain: 'local' }
]
