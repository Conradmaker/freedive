import { planProvider } from '@shared/plan-providers'
import type { ProviderHealth, ProviderStatusV2 } from '@shared/provider-status'
import type { Tone } from '../components/ui'

type ProviderT = (ns: 'providers', key: string, params?: Record<string, string | number>) => string

/**
 * Localized provider label/description. Provider descriptors live in shared
 * code with English labels; the renderer maps each id to `providers.descriptors.<id>.*`
 * so Korean (and any other locale) never shows raw English descriptor text.
 */
export function providerLabel(
  provider: { id: string; label?: string } | undefined,
  t: ProviderT
): string {
  if (!provider) return ''
  const translated = t('providers', `descriptors.${provider.id}.label`)
  if (translated && !translated.startsWith('providers.')) return translated
  return provider.label ?? provider.id
}

/** The label without its "(ChatGPT subscription)" note, for tight spots; CJK labels use full-width brackets. */
export function shortProviderLabel(provider: { id: string; label?: string } | undefined, t: ProviderT): string {
  return providerLabel(provider, t).replace(/\s*[(（][^(（]*[)）]$/, '')
}

export function providerDescription(
  provider: { id: string; description?: string } | undefined,
  t: ProviderT
): string {
  if (!provider) return ''
  const translated = t('providers', `descriptors.${provider.id}.description`)
  if (translated && !translated.startsWith('providers.')) return translated
  return provider.description ?? ''
}

export function healthTone(health: ProviderHealth | undefined): Tone {
  if (health === 'ready') return 'success'
  if (health === 'unauthenticated' || health === 'unreachable') return 'danger'
  if (health === 'error' || health === 'unverified') return 'warning'
  return 'neutral'
}

export function healthLabel(
  health: ProviderHealth | undefined,
  t: (ns: 'providers', key: string, params?: Record<string, string | number>) => string
): string {
  if (health === 'ready') return t('providers', 'ready')
  if (health === 'unauthenticated') return t('providers', 'unauthenticated')
  if (health === 'unreachable') return t('providers', 'unreachable')
  if (health === 'unverified') return t('providers', 'unverified')
  if (health === 'not-configured') return t('providers', 'notConfigured')
  if (health === 'error') return t('providers', 'checkFailed')
  if (health === 'unknown') return t('providers', 'layerUnknown')
  return t('providers', 'notConfigured')
}

export function detailTextFor(
  status: ProviderStatusV2 | undefined,
  t: (ns: 'errors' | 'doctor' | 'providers', key: string, params?: Record<string, string | number>) => string
): string {
  if (!status) return ''
  if (status.detailKey) {
    const [ns, key] = status.detailKey.split('.')
    if (ns === 'errors' || ns === 'doctor' || ns === 'providers') {
      const translated = t(ns as 'errors', key as string, status.detailParams)
      if (translated && translated !== `${ns}.${key}`) return translated
    }
  }
  return status.detail ?? ''
}

export function authLayerLabel(
  status: ProviderStatusV2 | undefined,
  t: (ns: 'providers', key: string) => string
): string {
  if (status && status.authRequired === false && status.layers.authenticated === null) {
    return t('providers', 'noKeyRequired')
  }
  return t('providers', 'layerAuthenticated')
}

export function warningMessageFor(
  warning: string | { code?: string; messageKey?: string },
  t: (ns: 'providers' | 'errors', key: string) => string
): string {
  if (typeof warning === 'string') return warning
  if (warning.code === 'key-storage-unsafe') return t('providers', 'keyStorageUnsafe')
  if (warning.code === 'key-prefix-unexpected') return t('providers', 'keyPrefixUnexpected')
  if (warning.code === 'base-url-changed-key-cleared') return t('providers', 'baseUrlChangedKeyCleared')
  if (warning.messageKey) {
    const [ns, key] = warning.messageKey.split('.')
    if (ns === 'providers' || ns === 'errors') return t(ns, key ?? '')
  }
  return ''
}


const COMPANY: Record<string, string> = {
  openai: 'OpenAI',
  'openai-realtime': 'OpenAI',
  'cli-codex': 'OpenAI',
  anthropic: 'Anthropic',
  'cli-claude': 'Anthropic',
  gemini: 'Google',
  'gemini-live': 'Google',
  'cli-antigravity': 'Google',
  'cli-gemini': 'Google',
  'cli-copilot': 'GitHub',
  'cli-cursor': 'Cursor',
  'cli-kimi': 'Moonshot AI',
  'cli-qwen': 'Alibaba',
  'cli-grok': 'xAI',
  'cli-kiro': 'Amazon',
  'cli-devin': 'Cognition',
  'cli-muse': 'Meta'
}

/**
 * Who gets your screen and words with this brain, named on the page where you pick it (Opensky SET-4; Freefall names
 * every hosted service before the first frame). A set Base URL decides; null when no address is known yet.
 */
export type ScreenRecipient = { kind: 'none' | 'local' } | { kind: 'company'; name: string }

export function screenRecipient(providerId: string, baseUrl?: string): ScreenRecipient | null {
  if (providerId === 'demo') return { kind: 'none' }
  const plan = planProvider(providerId)
  if (plan) return { kind: 'company', name: plan.company }
  let host = ''
  try {
    host = baseUrl ? new URL(baseUrl).hostname : ''
  } catch {
    // an address still being typed
  }
  if (!host) return COMPANY[providerId] ? { kind: 'company', name: COMPANY[providerId] } : null
  return /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(host) ? { kind: 'local' } : { kind: 'company', name: host }
}
