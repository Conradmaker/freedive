import { PLAN_PROVIDERS } from '../../src/shared/plan-providers'

// The subscriptions with their own key (Step, MiniMax, Ollama Cloud), called by Freedive itself. The keys come from
// `with-saved-keys.cjs` (saved in the app) or the shell, and leave this process's environment at once: the browser and
// the CLIs that the benches start do not get them.
const access = new Map<string, { apiKey: string; baseUrl?: string }>()
for (const plan of PLAN_PROVIDERS) {
  const name = plan.keyEnv[0]!
  const apiKey = process.env[name]
  const baseUrl = process.env[`${name}_BASE_URL`]
  delete process.env[name]
  delete process.env[`${name}_BASE_URL`]
  // Alibaba's terms: only with a person in front of it. No bench may use those plans.
  if (apiKey && !plan.interactiveOnly) access.set(plan.id, { apiKey, ...(baseUrl ? { baseUrl } : {}) })
}

export function planAccess(providerId: string): { apiKey?: string; baseUrl?: string } {
  const plan = PLAN_PROVIDERS.find((candidate) => candidate.id === providerId)
  if (plan?.interactiveOnly) throw new Error(`${plan.label}: its terms do not allow scripted use`)
  return access.get(providerId) ?? {}
}
