import { useCallback } from 'react'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderSettingsEntry, SettingsUpdateInputV2 } from '@shared/settings-v2'
import type { ProviderHealth, ProviderStatusV2 } from '@shared/provider-status'
import { useSetupStore, type SettingsUpdateOutcome } from '../store/setup-store'

export type ConnectionPhase =
  | 'idle'
  | 'checking'
  | 'ready'
  | 'needs-install'
  | 'needs-login'
  | 'unverified'
  | 'unsupported-version'
  | 'not-configured'
  | 'error'

export function connectionPhaseFor(
  provider: ProviderDescriptor | undefined,
  status: ProviderStatusV2 | undefined
): ConnectionPhase {
  if (!provider) return 'error'
  if (!status || status.health === 'unknown') return 'idle'
  const health: ProviderHealth = status.health
  if (health === 'ready') return 'ready'
  if (health === 'not-configured') return 'not-configured'
  if (health === 'unverified') return 'unverified'
  if (health === 'unauthenticated') {
    return provider.kind === 'cli' ? 'needs-login' : 'needs-login'
  }
  if (health === 'unreachable') {
    return provider.kind === 'cli' ? 'needs-install' : 'error'
  }
  if (
    health === 'error' &&
    (status.diagnostics?.errorCode === 'unsupported-version' ||
      status.detailKey === 'errors.cliUnsupportedVersion')
  ) {
    return 'unsupported-version'
  }
  return 'error'
}

export function useProviderConnection(provider: ProviderDescriptor | undefined) {
  const providerId = provider?.id ?? ''
  const statusesV2 = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const refreshModelsV2 = useSetupStore((state) => state.refreshModelsV2)
  const browseCli = useSetupStore((state) => state.browseCli)
  const status = providerId ? statusesV2[providerId] : undefined
  const isActive = Boolean(providerId && settingsV2?.providerId === providerId)
  const entry: ProviderSettingsEntry = (providerId && settingsV2?.providers?.[providerId]) || {}

  const saveEntry = useCallback(
    (patch: Partial<ProviderSettingsEntry>): Promise<SettingsUpdateOutcome> => {
      if (!providerId) return Promise.resolve({ warnings: [] })
      return updateSettingsV2({ provider: { providerId, ...patch } })
    },
    [providerId, updateSettingsV2]
  )

  const saveKey = useCallback(
    (value: string): Promise<SettingsUpdateOutcome> => {
      if (!providerId) return Promise.resolve({ warnings: [] })
      return updateSettingsV2({ provider: { providerId }, apiKey: value })
    },
    [providerId, updateSettingsV2]
  )

  const clearKey = useCallback((): Promise<SettingsUpdateOutcome> => {
    if (!providerId) return Promise.resolve({ warnings: [] })
    return updateSettingsV2({ provider: { providerId }, apiKey: null })
  }, [providerId, updateSettingsV2])

  const activate = useCallback(
    (extra?: Partial<ProviderSettingsEntry>): Promise<SettingsUpdateOutcome> => {
      if (!providerId) return Promise.resolve({ warnings: [] })
      return updateSettingsV2({
        providerId,
        provider: { providerId, ...entry, ...extra }
      })
    },
    [entry, providerId, updateSettingsV2]
  )

  const check = useCallback(async (): Promise<ProviderStatusV2 | undefined> => {
    if (!providerId) return undefined
    return checkProviderV2(providerId)
  }, [checkProviderV2, providerId])

  const refreshModels = useCallback(async (): Promise<ProviderStatusV2 | undefined> => {
    if (!providerId) return undefined
    return refreshModelsV2(providerId)
  }, [providerId, refreshModelsV2])

  const browse = useCallback(async (): Promise<string | null> => {
    if (!providerId) return null
    const picked = await browseCli(providerId)
    if (!picked) return null
    await saveEntry({ cliPath: picked })
    await checkProviderV2(providerId)
    return picked
  }, [browseCli, checkProviderV2, providerId, saveEntry])

  return {
    providerId,
    provider,
    status,
    entry,
    isActive,
    phase: connectionPhaseFor(provider, status),
    saveEntry,
    saveKey,
    clearKey,
    activate,
    check,
    refreshModels,
    browse,
    setSettings: (input: SettingsUpdateInputV2) => updateSettingsV2(input)
  }
}
