import { isLoopbackUrl } from '@shared/base-url'
import { DECISION_SERVICES, type DeciderMode } from '@shared/decision-models'
import { classifyModelSpeedTier, type ModelSpeedTier } from '@shared/model-advisor'
import { planProvider } from '@shared/plan-providers'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderModelInfo, ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsUpdateInputV2, SettingsViewV2 } from '@shared/settings-v2'
import { canDoSideJobs, cheapModel, chosenSide, sideModelNow, sideRun, type SideModel, type SideRun } from '@shared/side-models'
import { deciderConnected, quickestDecider } from './deciders'
import { screenRecipient } from './provider-ui'

/** One line of the model list, for a brain or for the quick click. */
export interface ModelRow {
  key: string
  name: string
  /** The model's id, when the name does not already say it. */
  id?: string
  /** A quiet line under the name. */
  note?: string
  recommended?: boolean
  /** Known to take no images. */
  blind?: boolean
  /** Middle answer time measured on this computer (ms). */
  ms?: number
  /** What our own runs with it came to, in a few words, and what they were. */
  result?: string
  resultTitle?: string
  /** Not connected yet: picking it leads to where this provider is connected. */
  connect?: string
  tier?: Exclude<ModelSpeedTier, 'balanced'>
  current: boolean
  /** What saving this row changes. */
  patch: SettingsUpdateInputV2
}

export interface ModelGroup {
  key: string
  label: string
  /** Everything a search may find this group by, besides its rows. */
  words: string
  rows: ModelRow[]
}

/** Empty model id: a CLI chooses its own model (no --model flag). */
export const CLI_DEFAULT_MODEL = ''

type StatusMap = Record<string, ProviderStatusV2>

/** The models a provider offers, from its last check, else the ones the app knows of. */
export function offeredModels(provider: ProviderDescriptor, status: ProviderStatusV2 | undefined): ProviderModelInfo[] {
  if (status?.models && status.models.length > 0) return status.models
  const known = provider.models ?? []
  if (known.length > 0) return known.map((id) => ({ id }))
  return provider.defaultModel ? [{ id: provider.defaultModel }] : []
}

/**
 * The model that answers when none was chosen. A plan's own list comes with the preferred ones first, and the main
 * process takes the first that does not cost extra for speed.
 */
export function defaultModelOf(provider: ProviderDescriptor, models: readonly ProviderModelInfo[]): string | undefined {
  if (provider.kind === 'cli') return CLI_DEFAULT_MODEL
  if (planProvider(provider.id)) {
    return models.find((model) => model.vision !== false && !/(?:high|ultra)-?speed|[-_]fast$/i.test(model.id))?.id ?? provider.defaultModel
  }
  return provider.defaultModel
}

/** The model a provider answers with now: the saved one, else its default. */
export function chosenModel(provider: ProviderDescriptor, status: ProviderStatusV2 | undefined, saved: string | undefined): string | undefined {
  return saved?.trim() || defaultModelOf(provider, offeredModels(provider, status))
}

export interface BrainRowsInput {
  provider: ProviderDescriptor
  status: ProviderStatusV2 | undefined
  /** The model saved for this provider. */
  saved: string | undefined
  speeds?: Record<string, number>
  cliDefaultName: string
  /** Picking a row also makes this provider the brain. */
  switches: boolean
  /** This provider's chosen model is the one in use (always true for a list of one provider). */
  inUse: boolean
}

/** A provider's models: the current one, then tested and default ones, then as given; blind ones last. */
export function brainRows({ provider, status, saved, speeds = {}, cliDefaultName, switches, inUse }: BrainRowsInput): ModelRow[] {
  const offered = offeredModels(provider, status)
  const byDefault = defaultModelOf(provider, offered)
  const chosen = chosenModel(provider, status, saved)
  const models: ProviderModelInfo[] = [
    ...(provider.kind === 'cli' ? [{ id: CLI_DEFAULT_MODEL, label: cliDefaultName }] : []),
    // A name typed in by hand stays pickable.
    ...(chosen && !offered.some((model) => model.id === chosen) ? [{ id: chosen }] : []),
    ...offered
  ]
  const rows = models.map((model): ModelRow => {
    const isDefault = model.id === byDefault
    const ms = speeds[`${provider.id}/${model.id}`] ?? (isDefault ? speeds[`${provider.id}/`] : undefined)
    const tier = classifyModelSpeedTier(model.id)
    return {
      key: `${provider.id}/${model.id}`,
      name: model.label || model.id,
      ...(model.label && model.id && model.label !== model.id ? { id: model.id } : {}),
      ...(model.tested || isDefault ? { recommended: true } : {}),
      ...(model.vision === false ? { blind: true } : {}),
      ...(ms !== undefined ? { ms } : {}),
      ...(tier !== 'balanced' ? { tier } : {}),
      current: inUse && model.id === chosen,
      patch: {
        ...(switches ? { providerId: provider.id } : {}),
        provider: { providerId: provider.id, model: model.id || null }
      }
    }
  })
  const rank = (row: ModelRow): number => (row.current && switches ? 0 : row.blind ? 3 : row.recommended ? 1 : 2)
  return rows.map((row, at) => ({ row, at })).sort((a, b) => rank(a.row) - rank(b.row) || a.at - b.at).map(({ row }) => row)
}

/** Connected: its last check says so. The one in use is always listed, whatever its state. */
export function connectedProviders(providers: readonly ProviderDescriptor[], statuses: StatusMap, activeId: string): ProviderDescriptor[] {
  const rank = (provider: ProviderDescriptor): number => {
    if (provider.id === activeId) return 0
    if (provider.kind === 'cli') return 1
    const plan = planProvider(provider.id)
    if (plan && !plan.metered) return 2
    return provider.kind === 'realtime' ? 4 : 3
  }
  return providers
    .filter((provider) => provider.id === activeId || (provider.kind !== 'demo' && statuses[provider.id]?.health === 'ready'))
    .map((provider, at) => ({ provider, at }))
    .sort((a, b) => rank(a.provider) - rank(b.provider) || a.at - b.at)
    .map(({ provider }) => provider)
}

export function brainGroups(input: {
  providers: readonly ProviderDescriptor[]
  statuses: StatusMap
  settings: Pick<SettingsViewV2, 'providers'> | undefined
  activeId: string
  /** Saved model of the active provider, when `settings` has none. */
  activeModel?: string
  speeds?: Record<string, number>
  label: (provider: ProviderDescriptor) => string
  cliDefaultName: string
}): ModelGroup[] {
  return connectedProviders(input.providers, input.statuses, input.activeId).map((provider) => {
    const inUse = provider.id === input.activeId
    const label = input.label(provider)
    const entry = input.settings?.providers?.[provider.id]
    const company = screenRecipient(provider.id, entry?.baseUrl)
    const rows = brainRows({
      provider,
      status: input.statuses[provider.id],
      saved: entry?.model ?? (inUse ? input.activeModel : undefined),
      ...(input.speeds ? { speeds: input.speeds } : {}),
      cliDefaultName: input.cliDefaultName,
      switches: true,
      inUse
    })
    return {
      key: provider.id,
      label,
      words: [label, provider.label, provider.id, company && 'name' in company ? company.name : ''].join(' '),
      // Demo has no models: the row is the demo itself.
      rows:
        rows.length > 0
          ? rows
          : [{ key: `${provider.id}/`, name: label, current: inUse, patch: { providerId: provider.id, provider: { providerId: provider.id, model: null } } }]
    }
  })
}

/** What the quick view needs to say in the person's language. */
export interface QuickNames {
  howToChoose: string
  auto: string
  autoNote: string
  connected: string
  /** With the name of the service it would ask now, or none. */
  connectedNote: (name: string | undefined) => string
  off: string
  notConnected: string
  /** The group's name for a mode that is not a listed service, and for services by their own label. */
  mode: (mode: DeciderMode) => string
}

const FIXED_MODEL = { claude: 'Claude Haiku', gemini: 'gemini-decision-2', openai: 'gpt-6-luna' } as const

/** Decision models that work with what is connected: the ways to choose first, then one row per service and model. */
export function quickGroups(settings: SettingsViewV2 | undefined, statuses: StatusMap, names: QuickNames): ModelGroup[] {
  const decider: DeciderMode = settings?.decider ?? 'auto'
  const quickest = quickestDecider(settings, statuses)
  const simple = (mode: DeciderMode, name: string, note?: string): ModelRow => ({
    key: mode,
    name,
    ...(note ? { note } : {}),
    current: decider === mode,
    patch: { decider: mode }
  })
  const groups: ModelGroup[] = [
    {
      key: 'how',
      label: names.howToChoose,
      words: 'auto automatic off',
      rows: [
        simple('auto', names.auto, names.autoNote),
        simple('connected', names.connected, names.connectedNote(quickest && names.mode(quickest))),
        simple('off', names.off)
      ]
    }
  ]
  for (const service of DECISION_SERVICES) {
    const ready = deciderConnected(service.id, settings, statuses)
    if (!ready && decider !== service.id) continue
    const own = settings?.deciderServices?.[service.id] ?? {}
    const saved = own.model?.trim() || service.models[0]?.id
    const ids = service.models.map((model) => model.id)
    if (saved && !ids.includes(saved)) ids.unshift(saved)
    groups.push({
      key: service.id,
      label: names.mode(service.id),
      words: `${names.mode(service.id)} ${service.label} ${service.id}`,
      rows: ids.map((id, at) => ({
        key: `${service.id}/${id}`,
        name: id,
        ...(ready ? {} : { note: names.notConnected }),
        ...(quickest === service.id && at === 0 ? { recommended: true } : {}),
        current: decider === service.id && id === saved,
        patch: { decider: service.id, deciderServices: { [service.id]: { ...own, model: id } } }
      }))
    })
  }
  for (const mode of ['gemini', 'claude', 'openai', 'compat'] as const) {
    const ready = deciderConnected(mode, settings, statuses)
    if (!ready && decider !== mode) continue
    const name = mode === 'compat' ? (settings?.providers?.['openai-compatible']?.model ?? names.mode(mode)) : FIXED_MODEL[mode]
    groups.push({
      key: mode,
      label: names.mode(mode),
      words: `${names.mode(mode)} ${mode}`,
      rows: [
        {
          ...simple(mode, name, ready ? undefined : names.notConnected),
          ...(quickest === mode ? { recommended: true } : {})
        }
      ]
    })
  }
  return groups
}

/** The model that does the side jobs now, with its name for people; undefined when nobody does. */
export function currentSide(
  choice: string | undefined,
  providers: readonly ProviderDescriptor[],
  statuses: StatusMap,
  settings: Pick<SettingsViewV2, 'providers'> | undefined,
  activeId: string
): (SideModel & { name: string }) | undefined {
  const entry = settings?.providers?.[activeId]
  const brain = providers.find((provider) => provider.id === activeId)
  const saved = entry?.model?.trim()
  const side = sideModelNow(
    choice,
    { providerId: activeId, kind: brain?.kind, ...(saved ? { model: saved } : {}), onThisComputer: isLoopbackUrl(entry?.baseUrl) },
    statuses[activeId]?.models?.map((model) => model.id)
  )
  if (!side) return undefined
  const provider = providers.find((one) => one.id === side.providerId)
  const status = statuses[side.providerId]
  const id = side.model ?? (provider ? chosenModel(provider, status, undefined) : undefined) ?? ''
  return { ...side, name: status?.models?.find((model) => model.id === id)?.label || id }
}

/** What the side jobs' view needs to say in the person's language. */
export interface SideNames {
  howToChoose: string
  auto: string
  now: (model: string) => string
  itself: string
  brain: string
  none: string
  result: (run: SideRun) => string
  resultTitle: string
  notConnected: string
  cliDefault: string
  label: (provider: ProviderDescriptor) => string
}

/** Every model that can do the side jobs: the two ways that follow the main model, then each connected provider's, its cheap one first. */
export function sideGroups(input: {
  providers: readonly ProviderDescriptor[]
  statuses: StatusMap
  settings: Pick<SettingsViewV2, 'providers' | 'sideModel'> | undefined
  activeId: string
  names: SideNames
}): ModelGroup[] {
  const { providers, statuses, settings, activeId, names } = input
  const choice = settings?.sideModel ?? 'auto'
  const chosen = chosenSide(choice)
  const auto = currentSide('auto', providers, statuses, settings, activeId)
  const itself = currentSide('brain', providers, statuses, settings, activeId)
  const does = auto && (auto.model === itself?.model ? names.itself : names.now(auto.name))
  const groups: ModelGroup[] = [
    {
      key: 'how',
      label: names.howToChoose,
      words: 'auto automatic',
      rows: [
        { key: 'auto', name: names.auto, note: does ?? names.none, current: choice === 'auto', patch: { sideModel: 'auto' } },
        { key: 'brain', name: names.brain, ...(itself ? {} : { note: names.none }), current: choice === 'brain', patch: { sideModel: 'brain' } }
      ]
    }
  ]
  const able = connectedProviders(providers, statuses, activeId).filter(
    (provider) =>
      canDoSideJobs(provider.kind) &&
      statuses[provider.id]?.health === 'ready' &&
      // A server on this computer that already does the main work would lose the prompt it keeps ready.
      !(provider.id === activeId && isLoopbackUrl(settings?.providers?.[provider.id]?.baseUrl))
  )
  const gone = chosen && !able.some((provider) => provider.id === chosen.providerId) ? providers.find((provider) => provider.id === chosen.providerId) : undefined
  for (const provider of gone ? [gone, ...able] : able) {
    const status = statuses[provider.id]
    const offered = offeredModels(provider, status)
    const saved = settings?.providers?.[provider.id]?.model?.trim()
    const cheap = cheapModel(provider.id, status?.models?.map((model) => model.id))
    const models: ProviderModelInfo[] = [...offered]
    // Its cheap one, the one typed in by hand for the main work and the one chosen here can be picked whatever its list says.
    for (const id of [cheap, saved, chosen?.providerId === provider.id ? chosen.model : undefined]) {
      if (id && !models.some((model) => model.id === id)) models.unshift({ id })
    }
    if (provider.kind === 'cli') models.push({ id: CLI_DEFAULT_MODEL, label: names.cliDefault })
    const rows = models.map((model): ModelRow => {
      const key = `${provider.id}/${model.id}`
      const run = sideRun(provider.id, model.id)
      const tier = classifyModelSpeedTier(model.id)
      return {
        key,
        name: model.label || model.id,
        ...(model.label && model.id && model.label !== model.id ? { id: model.id } : {}),
        ...(provider === gone ? { note: names.notConnected } : {}),
        ...(model.id === cheap ? { recommended: true } : {}),
        ...(run ? { result: names.result(run), resultTitle: names.resultTitle } : {}),
        ...(tier !== 'balanced' ? { tier } : {}),
        current: choice === key,
        patch: { sideModel: key }
      }
    })
    const rank = (row: ModelRow): number => (row.recommended ? 0 : row.result ? 1 : row.tier === 'ultra-fast' || row.tier === 'fast' ? 2 : row.tier === 'deep' ? 4 : 3)
    const label = names.label(provider)
    groups.push({
      key: provider.id,
      label,
      words: `${label} ${provider.label} ${provider.id}`,
      rows: rows.map((row, at) => ({ row, at })).sort((a, b) => rank(a.row) - rank(b.row) || a.at - b.at).map(({ row }) => row)
    })
  }
  return groups
}

/** Names as they are said, so "올라마" finds Ollama and "플래시" finds Flash. */
const SPOKEN: Readonly<Record<string, string>> = {
  올라마: 'ollama', 클로드: 'claude', 코덱스: 'codex', 챗지피티: 'chatgpt', 지피티: 'gpt', 오픈에이아이: 'openai',
  제미나이: 'gemini', 제미니: 'gemini', 젬마: 'gemma', 구글: 'google', 안티그래비티: 'antigravity', 미니맥스: 'minimax',
  키미: 'kimi', 문샷: 'moonshot', 큐원: 'qwen', 큐웬: 'qwen', 알리바바: 'alibaba', 딥시크: 'deepseek', 스텝: 'step',
  스텝펀: 'stepfun', 그록: 'grok', 라마: 'llama', 미스트랄: 'mistral', 앤트로픽: 'anthropic', 코파일럿: 'copilot',
  커서: 'cursor', 오픈코드: 'opencode', 오픈라우터: 'openrouter', 하이쿠: 'haiku', 소네트: 'sonnet', 소넷: 'sonnet',
  오퍼스: 'opus', 플래시: 'flash', 프로: 'pro', 미니: 'mini', 루나: 'luna', 아스트라: 'astra', 솔: 'sol', 테라: 'terra',
  클레프: 'clef', 퍼플렉시티: 'perplexity', 클라우드플레어: 'cloudflare', 클라우드: 'cloud', 실시간: 'realtime live',
  オラマ: 'ollama', クロード: 'claude', コーデックス: 'codex', ジェミニ: 'gemini', ミニマックス: 'minimax', キミ: 'kimi',
  ディープシーク: 'deepseek', フラッシュ: 'flash', ハイク: 'haiku', ソネット: 'sonnet', オーパス: 'opus', グーグル: 'google',
  千问: 'qwen', 通义: 'qwen', 阿里: 'alibaba', 谷歌: 'google', 深度求索: 'deepseek', 阶跃: 'step', 月之暗面: 'kimi moonshot',
  ओलामा: 'ollama', क्लॉड: 'claude', जेमिनी: 'gemini', फ्लैश: 'flash', गूगल: 'google'
}

/** Keeps the rows that have every word asked for, in the model's name or id, or the provider's name. */
export function searchModels(groups: readonly ModelGroup[], query: string): ModelGroup[] {
  const wanted = query.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean)
  if (wanted.length === 0) return [...groups]
  const meanings = wanted.map((word) => [
    word,
    // From the first syllable on; Latin words need no translation.
    ...(/^[\x20-\x7e]*$/.test(word) ? [] : Object.entries(SPOKEN).flatMap(([said, name]) => (said.startsWith(word) ? name.split(' ') : [])))
  ])
  return groups
    .map((group) => ({
      ...group,
      rows: group.rows.filter((row) => {
        const text = `${row.name} ${row.id ?? ''} ${group.words}`.toLowerCase()
        return meanings.every((choices) => choices.some((choice) => text.includes(choice)))
      })
    }))
    .filter((group) => group.rows.length > 0)
}

const FOLDED = 6
/** Up to this many are shown at once: hiding one or two behind a button saves nothing. */
const SHOWN_WHOLE = 8

/** The rows of a long provider that show before "all" is asked for; the current one is always among them. */
export function foldRows(rows: readonly ModelRow[]): ModelRow[] {
  if (rows.length <= SHOWN_WHOLE) return [...rows]
  const head = rows.slice(0, FOLDED)
  const current = rows.find((row) => row.current)
  return current && !head.includes(current) ? [...head, current] : head
}
