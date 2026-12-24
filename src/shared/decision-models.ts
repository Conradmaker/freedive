/**
 * Services with models that only decide (a choice with probabilities, no text), used for the fast click beside the
 * brain. Addresses and models are from each vendor's own pages, read 2026-12-22. All of these speak the System One
 * format (main/providers/turn/system-one-picker.ts); Google's and OpenAI's own APIs have a format of their own.
 */
export type DecisionServiceId = 'opencode' | 'typesafe' | 'clef' | 'cloudflare' | 'openrouter' | 'perplexity' | 'systemone'

/**
 * Who picks the control for the fast click. 'auto': a quick model of the brain's own company, or a decision service
 * whose key was saved for just this. 'connected': the quickest of all that are connected, whichever company.
 */
export type DeciderMode = 'auto' | 'connected' | 'claude' | 'gemini' | 'openai' | DecisionServiceId | 'compat' | 'off'
export const DECIDER_MODES: readonly DeciderMode[] = [
  'auto', 'connected', 'opencode', 'typesafe', 'gemini', 'clef', 'claude', 'openai', 'cloudflare', 'openrouter', 'perplexity', 'systemone', 'compat', 'off'
]

/** For 'connected': quickest first, as measured (below), then those not measured; OpenAI's was rarely sure enough. */
export const QUICKEST_DECIDERS = ['typesafe', 'opencode', 'gemini', 'clef', 'cloudflare', 'perplexity', 'openrouter', 'systemone', 'claude', 'openai'] as const satisfies readonly DeciderMode[]

/** What a person can set for one service: another model, their Cloudflare account, their own server's address. */
export interface DecisionServiceSettings {
  model?: string
  accountId?: string
  baseUrl?: string
}

export interface DecisionModel {
  id: string
  /**
   * How sure it has to be before its click is taken: each model gives its own kind of number. Measured 2026-12-22 on
   * 40 requests, 18 of which no click should answer (tests/live/decider-live); NOT_MEASURED where it was not.
   */
  sureAt: number
}
/** Nothing is known of how this model's numbers run: only when it is very sure. */
export const NOT_MEASURED = 0.9

export interface DecisionService {
  id: DecisionServiceId
  label: string
  /** Where a question goes; `{account}` and `{model}` are filled in. Empty: the person's own server. */
  url: string
  /** The saved key it uses: Ollama Cloud's is the plan's own, the rest are kept for deciding only. */
  keyId: string
  /** A brain's key for the same service, used when none was saved for deciding. */
  brainKeyId?: string
  keyEnv: readonly string[]
  keyUrl: string
  /** The first is the default. */
  models: readonly DecisionModel[]
  /** Usable without paying: a daily allowance, or models that cost nothing. */
  free?: true
}

// Right clicks of 22, wrong clicks, median: jev-1.16 20, 0, 0.32 s; gemini-decision-2 20, 0, 0.36 s; gemini-decision-1
// 18, 0, 0.40 s; jev-1.14 15, 0, 0.33 s; gpt-6-luna-decision 6, 0, 0.40 s; clef-2 17, 0, 0.52 s; clef 19, 0, 0.52 s.
// For comparison Claude Haiku, no decision model: 19, 1, 0.79 s. On 24 requests written after these marks were set: jev-1.16
// 12 of 14, gemini-decision-2 14, clef-2 12, Haiku 13, none pressed wrongly; clef-2 at 0.8 had pressed two, so its mark is 0.9.
// Jev comes before Gemini, which stalled in 3 of 64 answers and does not promise to keep nothing (opencode.ai's model list,
// `zdr`, read again 2026-12-23). Clef comes before Clef 2: beside ten brains it was sure in 12 of 23 pairs and sooner in all 12
// (first action 2.95 → 1.4 s), Clef 2 in 34 of 94, sooner in 30 (3.8 → 1.7 s); no wrong click by either (TASK-75).
const JEV_1_16 = 0.6
const CLEF_2 = 0.9
export const DECISION_SERVICES: readonly DecisionService[] = [
  {
    // With a key, or without one through the OpenCode program's own sign-in (cli/opencode-decisions.ts).
    id: 'opencode',
    label: 'OpenCode Go',
    url: 'https://opencode.ai/inference/go/systemone/v1/systemone',
    keyId: 'decider-opencode',
    keyEnv: ['OPENCODE_API_KEY'],
    keyUrl: 'https://opencode.ai/auth',
    models: [
      { id: 'jev-1.16', sureAt: JEV_1_16 },
      { id: 'gemini-decision-2', sureAt: 0.7 },
      { id: 'gemini-decision-1', sureAt: 0.6 },
      { id: 'jev-1.14', sureAt: 0.7 },
      { id: 'gpt-6-luna-decision', sureAt: 0.8 }
    ]
  },
  {
    id: 'typesafe',
    label: 'TypeSafe (Jev)',
    url: 'https://api.typesafe.ai/v1/systemone',
    keyId: 'decider-typesafe',
    keyEnv: ['TYPESAFE_API_KEY'],
    keyUrl: 'https://docs.typesafe.ai',
    models: [
      { id: 'jev-1.16.0', sureAt: JEV_1_16 },
      { id: 'jev-1.14.0', sureAt: 0.7 }
    ]
  },
  {
    id: 'clef',
    label: 'Ollama Cloud (Clef)',
    url: 'https://ollama.com/v1/systemone',
    keyId: 'plan-ollama',
    keyEnv: ['OLLAMA_API_KEY'],
    keyUrl: 'https://ollama.com/settings/keys',
    models: [
      { id: 'clef', sureAt: 0.5 },
      { id: 'clef-2', sureAt: CLEF_2 }
    ]
  },
  {
    id: 'cloudflare',
    label: 'Cloudflare (Clef)',
    url: 'https://api.cloudflare.com/client/v4/accounts/{account}/ai/run/@cf/cloudflare/{model}',
    keyId: 'decider-cloudflare',
    keyEnv: ['CLOUDFLARE_API_TOKEN'],
    keyUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    models: [
      { id: 'clef-2', sureAt: CLEF_2 },
      { id: 'clef-flash', sureAt: NOT_MEASURED },
      { id: 'clef', sureAt: 0.5 }
    ],
    free: true
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1/systemone',
    keyId: 'decider-openrouter',
    brainKeyId: 'api-openrouter',
    keyEnv: ['OPENROUTER_API_KEY'],
    keyUrl: 'https://openrouter.ai/settings/keys',
    models: [
      { id: 'perplexity/pplx-decider-flash-v1.3:free', sureAt: NOT_MEASURED },
      { id: 'perplexity/pplx-decider-v1.3:free', sureAt: NOT_MEASURED },
      { id: 'nvidia/nemotron-3.5-decision-8b:free', sureAt: NOT_MEASURED },
      { id: 'typesafe/jev-1.16', sureAt: JEV_1_16 },
      { id: 'google/gemini-decision-2', sureAt: 0.7 },
      { id: 'cloudflare/clef-2', sureAt: CLEF_2 }
    ],
    free: true
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    url: 'https://api.perplexity.ai/v1/decisions',
    keyId: 'decider-perplexity',
    keyEnv: ['PERPLEXITY_API_KEY'],
    keyUrl: 'https://docs.perplexity.ai/docs/decisions/decisions',
    models: [
      { id: 'pplx-decider-v1.3', sureAt: NOT_MEASURED },
      { id: 'pplx-decider-flash-v1.3', sureAt: NOT_MEASURED }
    ]
  },
  {
    // NVIDIA's, llama.cpp's, vLLM's, or Ollama on this computer (`ollama pull clef-flash`, 11 GB).
    id: 'systemone',
    label: 'System One',
    url: '',
    keyId: 'decider-systemone',
    keyEnv: [],
    keyUrl: '',
    models: []
  }
]

export const decisionService = (id: string): DecisionService | undefined => DECISION_SERVICES.find((service) => service.id === id)

/** The model asked, and how sure it has to be: another one may be typed in, and then nothing is known of it. */
export function decisionModel(service: DecisionService, chosen?: string): DecisionModel | undefined {
  const id = chosen?.trim() || service.models[0]?.id
  return id ? (service.models.find((model) => model.id === id) ?? { id, sureAt: NOT_MEASURED }) : undefined
}

/** The full address of a service, or none while something it needs is missing. */
export function decisionUrl(service: DecisionService, model: string, settings: DecisionServiceSettings = {}): string | undefined {
  if (!service.url) {
    const own = settings.baseUrl?.trim().replace(/\/+$/, '')
    return own ? (/\/(?:systemone|decisions)$/.test(own) ? own : `${own}/systemone`) : undefined
  }
  const account = settings.accountId?.trim() ?? ''
  if (service.url.includes('{account}') && !/^[0-9a-f]{32}$/i.test(account)) return undefined
  return service.url.replace('{account}', account).replace('{model}', encodeURIComponent(model))
}
