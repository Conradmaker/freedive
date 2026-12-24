import type { ControlPicker } from '../core/quick-pick'
import type { FreediveSettings } from '../core/settings'
import type { FetchLike } from '../providers/http'
import { checkBaseUrl, isLoopbackUrl, withScheme } from '@shared/base-url'
import { DECISION_SERVICES, decisionModel, decisionService, decisionUrl, QUICKEST_DECIDERS, type DeciderMode, type DecisionServiceId } from '@shared/decision-models'
import { ClaudeControlPicker } from '../providers/cli/claude-picker'
import { OpenCodeDecisions } from '../providers/cli/opencode-decisions'
import { CompatControlPicker } from '../providers/turn/compat-picker'
import { GeminiControlPicker } from '../providers/turn/gemini-decisions'
import { OpenAiControlPicker } from '../providers/turn/openai-decisions'
import { isDecisionModel, LOCAL_OPTIONS, SystemOnePicker, systemOneHttp } from '../providers/turn/system-one-picker'

type Source = Exclude<DeciderMode, 'auto' | 'connected' | 'off'>
type Picker = ControlPicker & { close?(): void }

export interface DecisionPickersDeps {
  settings: () => FreediveSettings
  /** What is saved for one brain. */
  brain: (id: string) => Pick<FreediveSettings, 'baseUrl' | 'cliPath' | 'model'>
  /** A key saved in Freedive, or else one from the environment. */
  key: (keyId: string) => string | undefined
  /** Only a key saved in Freedive: one found in the environment was not given to it, and is not used unasked. */
  savedKey: (keyId: string) => string | undefined
  /** Brains checked and signed in. */
  connected: () => readonly string[]
  fetchImpl: () => FetchLike | undefined
}

/** Their keys can have been saved for nothing but deciding. */
const ONLY_FOR_DECIDING = DECISION_SERVICES.filter((service) => service.keyId.startsWith('decider-')).map((service) => service.id)

/**
 * The decision model that picks a named control beside the brain, by the person's choice and what they have connected.
 * One of each is kept, so its connection or process stays warm, and let go when it is no longer the one asked.
 */
export class DecisionPickers {
  private readonly made = new Map<Source, { key: string; picker: Picker; process: boolean }>()

  constructor(private readonly deps: DecisionPickersDeps) {}

  for(brain: string): ControlPicker | undefined {
    const wanted = this.sources(brain)
    let fallback: ControlPicker | undefined
    for (const [source, onlySaved] of wanted) {
      const picker = this.picker(source, onlySaved)
      // One that is resting (plan used up, signed out) leaves its place to the next.
      if (picker?.available) return picker
      fallback ??= picker
    }
    return fallback
  }

  /**
   * The ones with a process of their own take seconds to open: ready before the first request. A connection is opened when
   * the person starts to speak. The ones no longer asked are ended.
   */
  warm(brain: string): void {
    const asked = new Set(this.sources(brain).map(([source]) => source))
    for (const [source, { picker }] of this.made) {
      if (asked.has(source)) continue
      picker.close?.()
      this.made.delete(source)
    }
    const now = this.for(brain)
    if ([...this.made.values()].some(({ picker, process }) => process && picker === now)) now?.warm?.()
  }

  close(): void {
    for (const { picker } of this.made.values()) picker.close?.()
    this.made.clear()
  }

  /** Who may be asked, in order, and whether only with a key saved in Freedive. */
  private sources(brain: string): Array<[Source, boolean]> {
    const mode = this.deps.settings().decider ?? 'auto'
    if (mode === 'off') return []
    if (mode === 'connected') {
      const connected = this.deps.connected()
      const viaCli: Partial<Record<Source, boolean>> = {
        claude: brain === 'cli-claude' || connected.includes('cli-claude'),
        opencode: brain === 'cli-opencode' || connected.includes('cli-opencode') || Boolean(this.deps.savedKey('decider-opencode'))
      }
      return QUICKEST_DECIDERS.filter((source: Source) => viaCli[source] ?? true).map((source) => [source, true] as [Source, boolean])
    }
    if (mode !== 'auto') return [[mode, false]]
    const own = this.ownCompany(brain)
    return own ? [[own, false]] : ONLY_FOR_DECIDING.filter((id) => id !== 'systemone' && this.deps.savedKey(decisionService(id)!.keyId)).map((id) => [id, true])
  }

  private ownCompany(brain: string): Source | undefined {
    if (brain === 'cli-claude') return 'claude'
    if (brain === 'cli-opencode') return 'opencode'
    if (brain === 'plan-ollama') return 'clef'
    // On the vendor's own address only.
    if ((brain === 'gemini' || brain === 'openai') && !this.deps.brain(brain).baseUrl) return brain
    return undefined
  }

  private picker(source: Source, onlySaved: boolean): Picker | undefined {
    const key = onlySaved ? this.deps.savedKey : this.deps.key
    const fetchImpl = this.deps.fetchImpl()
    if (source === 'claude') {
      const { cliPath } = this.deps.brain('cli-claude')
      return this.keep(source, [cliPath], () => new ClaudeControlPicker(cliPath ? { cliPath } : {}), true)
    }
    if (source === 'gemini' || source === 'openai') {
      const apiKey = key(source)
      if (!apiKey) return undefined
      return this.keep(source, [apiKey], () => new (source === 'gemini' ? GeminiControlPicker : OpenAiControlPicker)({ apiKey, fetchImpl }))
    }
    if (source === 'compat') {
      const saved = this.deps.brain('openai-compatible')
      const [baseUrl, model] = [saved.baseUrl?.trim(), saved.model?.trim()]
      if (!baseUrl || !model) return undefined
      // Clef and the like have no chat, only answers to questions.
      if (isDecisionModel(model)) return this.systemOne('systemone', { baseUrl, model }, key('openai-compatible'), source)
      const apiKey = key('openai-compatible')
      return this.keep(source, [baseUrl, model, apiKey], () => new CompatControlPicker({ baseUrl, model, ...(apiKey ? { apiKey } : {}), fetchImpl }))
    }
    const { keyId, brainKeyId } = decisionService(source)!
    return this.systemOne(source, this.deps.settings().deciderServices?.[source] ?? {}, key(keyId) ?? (brainKeyId ? key(brainKeyId) : undefined))
  }

  private systemOne(source: DecisionServiceId, settings: { model?: string; accountId?: string; baseUrl?: string }, apiKey: string | undefined, as: Source = source): Picker | undefined {
    const service = decisionService(source)!
    const model = decisionModel(service, settings.model)
    if (!model) return undefined
    if (source === 'opencode' && !apiKey) {
      const { cliPath } = this.deps.brain('cli-opencode')
      const prefer = [model, ...service.models.filter((one) => one.id !== model.id)]
      return this.keep(source, [cliPath, model.id], () => new SystemOnePicker({ id: source, model: model.id, sureAt: model.sureAt, asker: new OpenCodeDecisions({ prefer, ...(cliPath ? { cliPath } : {}) }) }), true)
    }
    if (settings.baseUrl && !checkBaseUrl(settings.baseUrl, { allowCleartextLoopback: true }).ok) return undefined
    const url = decisionUrl(service, model.id, settings.baseUrl ? { ...settings, baseUrl: withScheme(settings.baseUrl) } : settings)
    // Only a server of one's own may do without a key.
    if (!url || (!apiKey && source !== 'systemone')) return undefined
    return this.keep(as, [url, model.id, apiKey], () => {
      const options = isLoopbackUrl(url) ? { options: LOCAL_OPTIONS } : {}
      return new SystemOnePicker({ id: source, model: model.id, sureAt: model.sureAt, ...options, asker: systemOneHttp({ url, ...(apiKey ? { apiKey } : {}), fetchImpl: this.deps.fetchImpl() }) })
    })
  }

  private keep(source: Source, parts: readonly unknown[], make: () => Picker, process = false): Picker {
    const key = JSON.stringify(parts)
    const kept = this.made.get(source)
    if (kept?.key === key) return kept.picker
    kept?.picker.close?.()
    const picker = make()
    this.made.set(source, { key, picker, process })
    return picker
  }
}
