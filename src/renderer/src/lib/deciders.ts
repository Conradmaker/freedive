import { decisionService, decisionUrl, QUICKEST_DECIDERS, type DeciderMode } from '@shared/decision-models'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsViewV2 } from '@shared/settings-v2'

/** Everything this decider needs is there: a key, a sign-in, an address. */
export function deciderConnected(
  mode: DeciderMode,
  settings: SettingsViewV2 | null | undefined,
  statuses: Record<string, ProviderStatusV2>
): boolean {
  const hasKey = (keyId: string): boolean => (settings?.providerKeySource?.[keyId]?.active ?? 'none') !== 'none'
  const signedIn = (cli: string): boolean => statuses[cli]?.health === 'ready'
  if (mode === 'claude') return signedIn('cli-claude')
  if (mode === 'opencode') return hasKey('decider-opencode') || signedIn('cli-opencode')
  if (mode === 'compat') {
    const compat = settings?.providers?.['openai-compatible']
    return Boolean(compat?.baseUrl?.trim() && compat.model?.trim())
  }
  if (mode === 'gemini' || mode === 'openai') return hasKey(mode)
  const service = decisionService(mode)
  if (!service) return false
  const own = settings?.deciderServices?.[mode] ?? {}
  const model = own.model?.trim() || service.models[0]?.id
  return Boolean(model && decisionUrl(service, model, own)) && (service.id === 'systemone' || hasKey(service.keyId) || (service.brainKeyId !== undefined && hasKey(service.brainKeyId)))
}

/** The one 'connected' would ask first. */
export function quickestDecider(
  settings: SettingsViewV2 | null | undefined,
  statuses: Record<string, ProviderStatusV2>
): DeciderMode | undefined {
  return QUICKEST_DECIDERS.find((mode) => deciderConnected(mode, settings, statuses))
}

const NAME_KEY = {
  auto: 'deciderAuto',
  connected: 'deciderConnected',
  claude: 'deciderClaude',
  gemini: 'deciderGemini',
  openai: 'deciderOpenAi',
  compat: 'deciderCompat',
  systemone: 'deciderOwnServer',
  off: 'deciderOff'
} as const

export function deciderName(mode: DeciderMode, t: (ns: 'settings', key: (typeof NAME_KEY)[keyof typeof NAME_KEY]) => string): string {
  return mode in NAME_KEY ? t('settings', NAME_KEY[mode as keyof typeof NAME_KEY]) : (decisionService(mode)?.label ?? mode)
}
