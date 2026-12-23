import { BEST_QUICK, MODEL_COMBOS, type ComboQuick, type ComboRun, type ModelCombo, type ModelComboId } from '@shared/model-combos'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsViewV2 } from '@shared/settings-v2'
import { deciderConnected, quickestDecider } from './deciders'
import { chosenModel, connectedProviders, defaultModelOf, offeredModels, type ModelGroup, type ModelRow } from './model-list'
import { screenRecipient } from './provider-ui'

type StatusMap = Record<string, ProviderStatusV2>

/** What the list needs to say in the person's language. */
export interface ComboNames {
  /** The one that fits what is connected best. */
  best: string
  more: string
  /** Plans to connect: with none connected, and beside what is. */
  subscribe: string
  subscribeMore: string
  name: (id: ModelComboId) => string
  /** The plan it needs, or what is special about it. */
  note: (id: ModelComboId) => string
  /** "Claude Sonnet, quick click clef-2", or the brain alone. */
  parts: (brain: string, quick: string | undefined) => string
  result: (run: ComboRun) => string
  /** The quick click is another company's: what it gets. */
  shares: (company: string) => string
  provider: (provider: ProviderDescriptor) => string
  /** Connected, but not among those we measured. */
  untried: string
  cliDefault: string
}

/** For a need of its own, never the general answer. */
const SPECIAL: readonly ModelComboId[] = ['unbroken', 'private']
const MOST_PLANS = 3

interface ComboInput {
  providers: readonly ProviderDescriptor[]
  statuses: StatusMap
  settings: SettingsViewV2 | undefined
  names: ComboNames
}

/** The brain, the quick click beside it and who takes over, as one row; picking it sets all three. */
function pairRow(
  base: Pick<ModelRow, 'key' | 'name' | 'result'> & { brain: string; note: string },
  provider: ProviderDescriptor,
  model: string | undefined,
  wanted: ComboQuick | undefined,
  routing: ModelCombo['routing'],
  { statuses, settings, names }: ComboInput & { settings: SettingsViewV2 }
): ModelRow {
  const { brain, note, ...row } = base
  // Without its key the quick click is left to choose for itself: the brain does the rest either way.
  const mode = wanted?.mode ?? 'auto'
  const service = wanted?.model !== undefined ? { [mode]: { ...settings.deciderServices?.[mode as keyof NonNullable<SettingsViewV2['deciderServices']>], model: wanted.model } } : undefined
  const saved = settings.providers?.[provider.id]
  const inUse = settings.providerId === provider.id && chosenModel(provider, statuses[provider.id], saved?.model) === model
  const sameQuick = (settings.decider ?? 'auto') === mode && (!service || (settings.deciderServices?.[mode as keyof typeof settings.deciderServices]?.model?.trim() || wanted?.model) === wanted?.model)
  return {
    ...row,
    id: names.parts(brain, wanted?.name),
    note: wanted?.company ? `${note} · ${names.shares(wanted.company)}` : note,
    current: inUse && sameQuick && (settings.brainRouting ?? 'fixed') === routing,
    patch: {
      providerId: provider.id,
      provider: { providerId: provider.id, model: model || null },
      decider: mode,
      ...(service ? { deciderServices: service } : {}),
      brainRouting: routing
    }
  }
}

function comboRow(combo: ModelCombo, input: ComboInput & { settings: SettingsViewV2 }): ModelRow | undefined {
  const { providers, statuses, settings, names } = input
  const provider = providers.find((one) => one.id === combo.providerId)
  if (!provider) return undefined
  const saved = settings.providers?.[provider.id]
  const isLocal = combo.id === 'private'
  const offered = offeredModels(provider, statuses[provider.id])
  // A CLI's own default is its best measured one; elsewhere the first of the named models that this account has.
  const model = combo.models?.find((id) => offered.some((one) => one.id === id)) ?? (isLocal ? saved?.model?.trim() || undefined : defaultModelOf(provider, offered))
  const ready = connectedProviders(providers, statuses, '')
  const connected =
    ready.some((one) => one.id === provider.id) &&
    (!isLocal || (Boolean(model) && screenRecipient(provider.id, saved?.baseUrl)?.kind === 'local')) &&
    (combo.routing !== 'backup' || ready.length > 1)
  const key = `combo/${combo.id}`
  const result = combo.errands ? { result: names.result(combo.errands) } : {}
  if (!connected) {
    // What to get is the headline here; what it would be good for comes after.
    const special = SPECIAL.includes(combo.id)
    return {
      key,
      name: special ? names.name(combo.id) : names.note(combo.id),
      id: special ? combo.modelName : `${names.name(combo.id)} · ${combo.modelName}`,
      ...(special ? { note: names.note(combo.id) } : {}),
      ...result,
      current: false,
      connect: provider.id,
      patch: {}
    }
  }
  const quick = combo.quick
  const works = (one: ComboQuick): boolean => one.mode === 'off' || (one.mode === 'connected' ? quickestDecider(settings, statuses) !== undefined : deciderConnected(one.mode, settings, statuses))
  const wanted = quick === 'best' ? BEST_QUICK.find(works) : works(quick) ? quick : undefined
  // An account without the measured model gets the provider's own default, under its own name and without our numbers.
  const other = !isLocal && combo.models !== undefined && !combo.models.includes(model ?? '')
  const brain = isLocal && model ? model : other ? (offered.find((one) => one.id === model)?.label ?? (model || names.cliDefault)) : combo.modelName
  return pairRow({ key, name: names.name(combo.id), brain, note: names.note(combo.id), ...(other ? {} : result) }, provider, model, wanted, combo.routing, input)
}

/** A brain that is connected but not among those we measured: its own best model, with the best quick click there is. */
function untriedRow(input: ComboInput & { settings: SettingsViewV2 }): ModelRow | undefined {
  const { providers, statuses, settings, names } = input
  const provider = connectedProviders(providers, statuses, '').find((one) => one.kind !== 'demo' && one.id !== 'openai-compatible')
  if (!provider) return undefined
  const offered = offeredModels(provider, statuses[provider.id])
  const model = defaultModelOf(provider, offered)
  const brain = model ? (offered.find((one) => one.id === model)?.label ?? model) : names.cliDefault
  return pairRow({ key: `combo/own-${provider.id}`, name: names.provider(provider), brain, note: names.untried }, provider, model, BEST_QUICK.find((one) => deciderConnected(one.mode, settings, statuses)), 'fixed', input)
}

/**
 * The combinations, from what is connected: the one that fits it best, the others that work as well, then the plans
 * worth connecting. With nothing connected those plans come first, and with them what needs no plan at all.
 */
export function comboGroups(input: ComboInput): ModelGroup[] {
  const { settings, names } = input
  if (!settings) return []
  const filled = { ...input, settings }
  const rows = MODEL_COMBOS.flatMap((combo) => {
    const row = comboRow(combo, filled)
    return row ? [{ row, special: SPECIAL.includes(combo.id) }] : []
  })
  const best = rows.find(({ row, special }) => !row.connect && !special)?.row ?? untriedRow(filled)
  const more = rows.filter(({ row }) => !row.connect && row !== best).map(({ row }) => row)
  const plans = rows.filter(({ row, special }) => row.connect && !special).map(({ row }) => row).slice(0, MOST_PLANS)
  const none = !best && more.length === 0
  if (none) plans.push(...rows.filter(({ row }) => row.key === 'combo/private').map(({ row }) => row))
  const group = (key: string, label: string, kept: ModelRow[]): ModelGroup => ({ key, label, words: label, rows: kept })
  return [group('best', names.best, best ? [{ ...best, recommended: true }] : []), group('more', names.more, more), group('subscribe', none ? names.subscribe : names.subscribeMore, plans)].filter((one) => one.rows.length > 0)
}
