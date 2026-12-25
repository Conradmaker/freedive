/**
 * Who does the small jobs beside the work (what to remember of what was said, what people call a button): 'auto', the
 * main model itself ('brain'), or one model of one provider, "plan-step/deepseek-v4.1-flash" (nothing after the slash:
 * the provider's own default).
 */
export type SideChoice = string

/**
 * The cheap one of each company, for 'auto': the same subscription or key as the main model, so what was said goes to
 * nobody new. By our own run of the memory's questions (`SIDE_RUNS`), or the vendor's own small model where none was
 * made (Claude, OpenAI, Anthropic, Gemini, Kimi, Antigravity, OpenCode Go). A price list alone misleads: Step 3.7 Flash
 * costs less a word than Step 5 and writes twenty times as many, thinking.
 */
const CHEAP: Readonly<Record<string, readonly string[]>> = {
  'cli-codex': ['gpt-6-luna'],
  'cli-claude': ['haiku'],
  'cli-antigravity': ['gemini-4-hydrogen-low'],
  'cli-opencode': ['opencode-go/gpt-6-luna'],
  'plan-step': ['deepseek-v4.1-flash'],
  'plan-ollama': ['deepseek-v4.1-flash:1214', 'deepseek-v4.1-flash'],
  'plan-minimax': ['DeepSeek-Flash'],
  'plan-kimi': ['k3.2-flash'],
  openai: ['gpt-6-luna'],
  anthropic: ['claude-haiku-5-5'],
  gemini: ['gemini-3.5-flash-lite']
}

/** These agents start a process and a session for every question, and some count each one against the plan: only a model known to be cheap, or one the person chose. */
const startsAnew = (providerId: string): boolean => providerId.startsWith('cli-') && providerId !== 'cli-codex' && providerId !== 'cli-claude'

export interface SideRun {
  /** Things worth keeping it kept, of those there were. */
  kept: number
  of: number
  seconds: number
}

/** Our own runs of the memory's questions, 2026-12-25: 15 things in 18 talks, for most 24 more in 31 it had not seen. Median time of a question. */
const SIDE_RUNS: Readonly<Record<string, SideRun>> = {
  'plan-step/deepseek-v4.1-flash': { kept: 39, of: 39, seconds: 0.9 },
  'plan-step/step-5': { kept: 38, of: 39, seconds: 1.2 },
  'plan-step/step-3.7-flash': { kept: 15, of: 15, seconds: 12.6 },
  'plan-ollama/deepseek-v4.1-flash:1214': { kept: 39, of: 39, seconds: 1.0 },
  'plan-ollama/gemma4:31b': { kept: 33, of: 39, seconds: 0.8 },
  'plan-minimax/DeepSeek-Flash': { kept: 39, of: 39, seconds: 1.5 },
  'plan-minimax/MiniMax-M3.1-Flash': { kept: 12, of: 15, seconds: 4.6 },
  'cli-codex/gpt-6-luna': { kept: 39, of: 39, seconds: 3.5 }
}

export const sideRun = (providerId: string, model: string): SideRun | undefined => SIDE_RUNS[`${providerId}/${model}`]

const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase()

/** The provider's cheap model, as it is written in `offered`; with nothing known of what is offered, its usual name. */
export function cheapModel(providerId: string, offered: readonly string[] | undefined): string | undefined {
  const known = CHEAP[providerId] ?? []
  if (!offered || offered.length === 0) return startsAnew(providerId) ? undefined : known[0]
  for (const model of known) {
    const found = offered.find((id) => same(id, model))
    if (found !== undefined) return found
  }
  // Claude Code takes the family's name whatever its list says.
  return providerId === 'cli-claude' ? known[0] : undefined
}

export interface SideModel {
  providerId: string
  /** Absent: the provider's own default. */
  model?: string
}

/** A provider and a model of a saved choice; undefined for 'auto' and 'brain'. */
export function chosenSide(choice: SideChoice | undefined): SideModel | undefined {
  const slash = choice?.indexOf('/') ?? -1
  if (!choice || slash <= 0) return undefined
  const model = choice.slice(slash + 1)
  return { providerId: choice.slice(0, slash), ...(model ? { model } : {}) }
}

/** Live voice holds one conversation and the demo has no model: neither can be asked something beside it. */
export const canDoSideJobs = (kind: string | undefined): boolean => kind === 'turn' || kind === 'cli'

/**
 * Who is asked now. Never a company the person did not choose: without a cheap model of its own the main model does it
 * itself, and where that is not possible or not cheap, nobody does (the memory then keeps to its rules).
 */
export function sideModelNow(
  choice: SideChoice | undefined,
  brain: SideModel & { kind: string | undefined; onThisComputer?: boolean },
  offered: readonly string[] | undefined
): SideModel | undefined {
  const chosen = chosenSide(choice)
  if (chosen) return chosen.providerId === brain.providerId && brain.onThisComputer ? undefined : chosen
  // A server on this computer keeps one prompt ready: a question in between would have it read all the rules again.
  if (!canDoSideJobs(brain.kind) || brain.onThisComputer) return undefined
  const itself = { providerId: brain.providerId, ...(brain.model ? { model: brain.model } : {}) }
  if (choice === 'brain') return itself
  const model = cheapModel(brain.providerId, offered)
  return model ? { providerId: brain.providerId, model } : startsAnew(brain.providerId) ? undefined : itself
}
