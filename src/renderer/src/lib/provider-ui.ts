import type { ProviderHealth, ProviderStatusV2 } from '@shared/provider-status'
import type { Tone } from '../components/ui'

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

export function layerStateText(value: boolean | null, t: (ns: 'providers', key: string) => string): string {
  if (value === null) return t('providers', 'layerUnknown')
  return value ? t('providers', 'layerOn') : t('providers', 'layerOff')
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

