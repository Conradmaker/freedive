import type { DeciderMode } from '@shared/decision-models'
import {
  COMBO_BRAINS,
  COMBO_DECIDERS,
  MODEL_PAIRS,
  PLAN_NAMES,
  PLAN_SETS,
  type ComboBrain,
  type ComboDecider,
  type ComboDeciderId,
  type ComboPair,
  type ComboRun,
  type PlanSet,
  type PublicScore,
  type Way
} from '@shared/model-combos'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsViewV2 } from '@shared/settings-v2'
import { deciderConnected } from './deciders'
import { chosenModel, connectedProviders, defaultModelOf, offeredModels, type ModelGroup, type ModelRow } from './model-list'
import { screenRecipient } from './provider-ui'

type StatusMap = Record<string, ProviderStatusV2>

/** What the lists need to say in the person's language. */
export interface ComboNames {
  /** The headings of the two sections, and of a connected brain that is in neither. */
  plans: string
  models: string
  own: string
  /** What a set of plans is good for, in one line. */
  set: (id: PlanSet['id']) => string
  parts: (brain: string, quick: string | undefined) => string
  result: (run: ComboRun) => string
  /** The brain works, but no decision model is connected. */
  without: string
  /** "A, B or C": the places a model can be had from. */
  either: (places: string[]) => string
  provider: (provider: ProviderDescriptor) => string
  /** Connected, but not among those we measured. */
  untried: string
  /** Where a model of one's own runs. */
  local: string
  cliDefault: string
}

export interface ComboInput {
  providers: readonly ProviderDescriptor[]
  statuses: StatusMap
  settings: SettingsViewV2 | undefined
  names: ComboNames
}
type Filled = ComboInput & { settings: SettingsViewV2 }

/** A pair as a row: what it is called, what is known of it, and what picking it sets. */
export interface PairRow extends ModelRow {
  brain: string
  /** The decision model, when it is one: Claude Haiku answers in words. */
  quick?: string
  errands?: ComboRun
  /** The connection those errands ran through. */
  ranOn?: string
  osworld?: PublicScore
  /** Where to get the brain, best first, and which of these are connected. */
  from: Array<{ id: string; name: string; ready: boolean }>
  /** Everything it needs is there. */
  ready: boolean
}

export interface PlanCard {
  id: PlanSet['id']
  line: string
  plans: Array<{ provider: ProviderDescriptor; name: string; ready: boolean }>
  ready: boolean
  /** Which plan gives what. */
  gives: Array<{ provider: ProviderDescriptor; model: string; as: 'brain' | 'quick' }>
  rows: PairRow[]
}

interface Found {
  provider: ProviderDescriptor
  model: string
  way: Way
}
interface Quick {
  mode: DeciderMode
  model?: string
  name: string
  company: string
}

/** The same company as the brain's gets nothing new. */
const OWN_QUICK: Readonly<Record<string, DeciderMode>> = {
  'cli-claude': 'claude',
  'cli-opencode': 'opencode',
  'plan-ollama': 'clef',
  gemini: 'gemini',
  'api-openrouter': 'openrouter'
}

const nameOf = (provider: ProviderDescriptor, names: ComboNames): string =>
  provider.id === 'openai-compatible' ? names.local : (PLAN_NAMES as Record<string, string>)[provider.id] ?? names.provider(provider)

const modelInUse = (provider: ProviderDescriptor, { settings, statuses }: Filled): string | undefined =>
  settings.providerId === provider.id ? chosenModel(provider, statuses[provider.id], settings.providers?.[provider.id]?.model) : undefined

/** Where this brain can be had right now: the connection in use before the others, else the best one. */
function findBrain(brain: ComboBrain, input: Filled, only?: readonly string[]): Found | undefined {
  const { providers, statuses, settings } = input
  const connected = connectedProviders(providers, statuses, '')
  const found = brain.ways.flatMap((way): Found[] => {
    const provider = connected.find((one) => one.id === way.providerId && (!only || only.includes(one.id)))
    if (!provider) return []
    if (provider.id === 'openai-compatible') {
      const saved = settings.providers?.[provider.id]
      // Only a server on this computer, with the model the person chose there.
      return saved?.model?.trim() && screenRecipient(provider.id, saved.baseUrl)?.kind === 'local' ? [{ provider, model: saved.model.trim(), way }] : []
    }
    const offered = offeredModels(provider, statuses[provider.id])
    const model = way.models ? way.models.find((id) => offered.some((one) => one.id === id)) : defaultModelOf(provider, offered)
    return model === undefined ? [] : [{ provider, model, way }]
  })
  return found.find(({ provider, model }) => modelInUse(provider, input) === model) ?? found[0]
}

const quickWays = (id: ComboDeciderId): Quick[] => {
  const { name, ways }: ComboDecider = COMBO_DECIDERS[id]
  return ways.map((way) => ({ ...way, name }))
}

/** The decision model asked for, else the best one that is connected. */
function findQuick(id: ComboDeciderId, { settings, statuses }: Filled, exact = false): Quick | undefined {
  const order = exact ? [id] : [id, ...(Object.keys(COMBO_DECIDERS) as ComboDeciderId[]).filter((other) => other !== id && other !== 'haiku')]
  return order.flatMap(quickWays).find((way) => deciderConnected(way.mode, settings, statuses))
}

/** What picking it changes, and whether that is what is set now. */
function choice({ provider, model }: Pick<Found, 'provider' | 'model'>, mode: DeciderMode, quickModel: string | undefined, input: Filled): Pick<ModelRow, 'patch' | 'current'> {
  const { settings } = input
  const services = settings.deciderServices ?? {}
  const saved = services[mode as keyof typeof services]
  return {
    current: modelInUse(provider, input) === model && (settings.decider ?? 'auto') === mode && (quickModel === undefined || (saved?.model?.trim() || quickModel) === quickModel),
    patch: {
      providerId: provider.id,
      provider: { providerId: provider.id, model: model || null },
      decider: mode,
      ...(quickModel !== undefined ? { deciderServices: { [mode]: { ...saved, model: quickModel } } } : {})
    }
  }
}

function pairRow(key: string, pair: ComboPair, input: Filled, plans?: PlanSet['plans']): PairRow {
  const { providers, names } = input
  const brain: ComboBrain = COMBO_BRAINS[pair.brain]
  const wanted: ComboDecider | undefined = pair.decider ? COMBO_DECIDERS[pair.decider] : undefined
  const found = findBrain(brain, input, plans)
  const quick = found && pair.decider ? findQuick(pair.decider, input, plans !== undefined) : undefined
  const label = (id: string): string | undefined => {
    const provider = providers.find((one) => one.id === id)
    return provider && nameOf(provider, names)
  }
  const connected = connectedProviders(providers, input.statuses, '')
  const from = brain.ways.flatMap(({ providerId: id }) => {
    const name = label(id)
    return name ? [{ id, name, ready: connected.some((one) => one.id === id) }] : []
  })
  const isLocal = found?.provider.id === 'openai-compatible'
  // Our numbers are of one connection: this one's own, else that of the first.
  const way = found?.way ?? brain.ways.find((one) => plans?.some((id) => id === one.providerId))
  const errands = isLocal ? undefined : (way?.errands ?? brain.errands)
  const ranOn = label((way?.errands ? way : brain.ways[0]!).providerId)
  const name = isLocal ? found.model : brain.name
  // Its place says what to get; once the brain is there, what will really be set.
  const quickName = found && !plans ? quick?.name : wanted?.name
  const facts = {
    key,
    name: names.parts(name, quickName),
    brain: name,
    ...(quickName ? { quick: quickName } : {}),
    from,
    ...(errands ? { errands, result: names.result(errands), ...(ranOn ? { ranOn } : {}) } : {}),
    ...(brain.osworld ? { osworld: brain.osworld } : {})
  }
  // Inside a set of plans both have to be there; elsewhere the brain is enough and the quick click chooses for itself.
  if (!found || (plans && wanted && !quick)) {
    return { ...facts, id: names.either(from.slice(0, 2).map((one) => one.name)), ready: false, current: false, connect: brain.ways[0]!.providerId, patch: {} }
  }
  const mode: DeciderMode = quick?.mode ?? (wanted ? 'auto' : 'off')
  // Who hears of the work: the brain's company, and the decision model's when it is another.
  const second = quick ? (OWN_QUICK[found.provider.id] === quick.mode ? undefined : quick.company) : wanted && names.without
  return { ...facts, id: [nameOf(found.provider, names), second].filter(Boolean).join(' · '), ready: true, ...choice(found, mode, quick?.model, input) }
}

/**
 * The sets of one or two subscriptions, with a decision model in them or without: those that are all there first, then
 * those that lack one. A single plan is no news to someone who has a set with it.
 */
export function planCards(input: ComboInput, withDecider = true): PlanCard[] {
  const { settings, providers, statuses, names } = input
  if (!settings) return []
  // OpenCode may be signed in without its Go plan; its list of models tells.
  const has = (provider: ProviderDescriptor): boolean =>
    connectedProviders([provider], statuses, '').length > 0 &&
    (provider.id !== 'cli-opencode' || offeredModels(provider, statuses[provider.id]).some((model) => model.id.startsWith('opencode-go/')))
  const cards = PLAN_SETS.filter((set) => !set.alone === withDecider).flatMap((set): PlanCard[] => {
    const plans = set.plans.flatMap((id) => {
      const provider = providers.find((one) => one.id === id)
      return provider ? [{ provider, name: PLAN_NAMES[id], ready: has(provider) }] : []
    })
    if (plans.length < set.plans.length) return []
    // Its best pair, plan by plan; where that leaves one of the plans out, the main model each of them brings.
    const planOf = ({ ways }: ComboBrain): PlanCard['plans'][number] | undefined => plans.find((plan) => ways.some((way) => way.providerId === plan.provider.id))
    const brains = set.pairs.flatMap(({ brain }) => {
      const plan = planOf(COMBO_BRAINS[brain])
      return plan ? [{ provider: plan.provider, model: COMBO_BRAINS[brain].name, as: 'brain' as const }] : []
    })
    const decider: ComboDecider | undefined = set.pairs[0]!.decider && COMBO_DECIDERS[set.pairs[0]!.decider]
    const quick = decider && plans.find((plan) => decider.ways.some((way) => way.mode === OWN_QUICK[plan.provider.id]))
    const best: PlanCard['gives'] = [...brains.slice(0, 1), ...(decider && quick ? [{ provider: quick.provider, model: decider.name, as: 'quick' as const }] : [])]
    const gives = plans.every((plan) => best.some((one) => one.provider === plan.provider))
      ? best
      : plans.flatMap((plan) => brains.find((one) => one.provider === plan.provider) ?? [])
    const rows = set.pairs.map((pair) => pairRow(`plans/${set.id}/${pair.brain}${pair.decider ? `+${pair.decider}` : ''}`, pair, { ...input, settings }, set.plans))
    return [{ id: set.id, line: names.set(set.id), plans, ready: plans.every((plan) => plan.ready), gives, rows }]
  })
  const inside = (card: PlanCard): boolean =>
    cards.some((other) => other.ready && other.plans.length > card.plans.length && card.plans.every((plan) => other.plans.some((one) => one.provider.id === plan.provider.id)))
  const lacks = (card: PlanCard): number => (card.ready ? (inside(card) ? 3 : 0) : card.plans.some((plan) => plan.ready) ? 1 : 2)
  return cards.map((card, at) => ({ card, at })).sort((a, b) => lacks(a.card) - lacks(b.card) || a.at - b.at).map(({ card }) => card)
}

/** By how soon they finish our errands, or by the published score. What has no number comes last. */
export type PairOrder = 'time' | 'score'

/** The popular models, each with its decision model or by itself: those that work right now first. */
export function modelPairs(input: ComboInput, withDecider = true, order: PairOrder = 'time'): PairRow[] {
  const { settings } = input
  if (!settings) return []
  const seconds = (row: PairRow): number => row.errands?.seconds ?? Infinity
  const less = (a: number, b: number): number => (a === b ? 0 : a - b)
  const rows = MODEL_PAIRS.map((pair) => pairRow(`models/${pair.brain}`, withDecider ? pair : { brain: pair.brain }, { ...input, settings })).sort(
    (a, b) => (order === 'score' ? less(-(a.osworld?.score ?? -Infinity), -(b.osworld?.score ?? -Infinity)) : 0) || less(seconds(a), seconds(b))
  )
  return [...rows.filter((row) => row.ready), ...rows.filter((row) => !row.ready)]
}

/** A brain that is connected but in no recommendation: its own best model, with the best decision model there is. */
function ownRow(input: Filled): ModelRow | undefined {
  const { providers, statuses, names } = input
  const provider = connectedProviders(providers, statuses, '').find((one) => one.id !== 'openai-compatible')
  if (!provider) return undefined
  const offered = offeredModels(provider, statuses[provider.id])
  const model = defaultModelOf(provider, offered) ?? ''
  const quick = findQuick('jev', input)
  const brain = model ? (offered.find((one) => one.id === model)?.label ?? model) : names.cliDefault
  return { key: `own/${provider.id}`, name: names.provider(provider), id: names.parts(brain, quick?.name), note: names.untried, ...choice({ provider, model }, quick?.mode ?? 'auto', quick?.model, input) }
}

/**
 * The one thing to say about it elsewhere: the recommended pair in use, else what fits best what is connected, else the
 * plans to begin with.
 */
export function comboHighlight(input: ComboInput): { kind: 'current' | 'best'; row: PairRow } | { kind: 'start'; card: PlanCard } | undefined {
  const cards = planCards(input)
  const ready = [...[...cards, ...planCards(input, false)].flatMap((card) => (card.ready ? card.rows : [])), ...modelPairs(input)].filter((row) => row.ready)
  const current = ready.find((row) => row.current)
  if (current) return { kind: 'current', row: current }
  if (ready[0]) return { kind: 'best', row: ready[0] }
  return cards[0] && { kind: 'start', card: cards[0] }
}

/** In the short list: as many sets of plans as fit above the models. */
const MOST_SETS = 4

/** The same two sections for the short list beside the composer: a set of plans is one row there, with its best pair. */
export function comboGroups(input: ComboInput): ModelGroup[] {
  const { settings, names } = input
  if (!settings) return []
  const [withOne, alone] = [planCards(input), planCards(input, false)]
  // What is there already, with a decision model or else without; then what is worth getting.
  const there = withOne.filter((card) => card.ready)
  const cards = there.length > 0 ? withOne : [...alone.filter((card) => card.ready), ...withOne]
  const sets = cards.slice(0, MOST_SETS).map((card): ModelRow => {
    const best = card.rows.find((row) => row.current) ?? card.rows[0]!
    const missing = card.plans.find((plan) => !plan.ready)
    return {
      key: `plans/${card.id}`,
      name: card.plans.map((plan) => plan.name).join(' + '),
      id: best.name,
      ...(best.result ? { result: best.result } : {}),
      current: best.current,
      patch: best.patch,
      ...(best.ready ? {} : { connect: missing?.provider.id ?? best.connect ?? card.plans[0]!.provider.id })
    }
  })
  const models = modelPairs(input)
  const own = cards.some((card) => card.ready) || models.some((row) => row.ready) ? undefined : ownRow({ ...input, settings })
  const group = (key: string, label: string, rows: ModelRow[]): ModelGroup => ({ key, label, words: label, rows })
  return [group('own', names.own, own ? [own] : []), group('plans', names.plans, sets), group('models', names.models, models)].filter((one) => one.rows.length > 0)
}
