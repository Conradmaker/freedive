import React, { useEffect, useState } from 'react'
import { DECIDER_MODES, decisionService, type DeciderMode, type DecisionService } from '@shared/decision-models'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { SettingsUpdateInputV2, SettingsViewV2 } from '@shared/settings-v2'
import { useT } from '../i18n'
import { deciderConnected, deciderName, quickestDecider } from '../lib/deciders'
import { useSetupStore } from '../store/setup-store'
import { Select, TextInput } from './ui'

/**
 * Who picks a named control for the fast click. What is already connected (keys, subscriptions, the OpenCode sign-in)
 * is marked so in the list; a service that is not asks here for what it still needs.
 */
export function DeciderFields({
  settings,
  statuses,
  onChange
}: {
  settings: SettingsViewV2 | null | undefined
  statuses: Record<string, ProviderStatusV2>
  onChange: (patch: SettingsUpdateInputV2) => void
}): React.JSX.Element {
  const t = useT()
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  useEffect(() => {
    // Signed in or not is only known once asked: these two need no key here.
    for (const cli of ['cli-opencode', 'cli-claude']) {
      if ((useSetupStore.getState().statusesV2[cli]?.health ?? 'unknown') === 'unknown') void checkProviderV2(cli)
    }
  }, [checkProviderV2])
  const decider = settings?.decider ?? 'auto'
  const hasKey = (keyId: string): boolean => (settings?.providerKeySource?.[keyId]?.active ?? 'none') !== 'none'
  const own = (id: string) => settings?.deciderServices?.[id] ?? {}
  const connected = (mode: DeciderMode): boolean => deciderConnected(mode, settings, statuses)
  const name = (mode: DeciderMode): string => deciderName(mode, t)
  const service = decisionService(decider)
  const quickest = quickestDecider(settings, statuses)

  const hint = (): string => {
    if (decider === 'connected') return `${t('settings', 'deciderConnectedDesc')} ${quickest ? t('settings', 'deciderConnectedNow', { name: name(quickest) }) : t('settings', 'deciderConnectedNone')}`
    if (service) {
      const parts = [service.id === 'opencode' ? t('settings', 'deciderOpenCodeDesc') : t('settings', 'deciderServiceDesc', { name: name(decider) })]
      if (service.free) parts.push(t('settings', 'deciderFreeNote'))
      if (!connected(decider)) parts.push(t('settings', 'deciderServiceMissing'))
      return parts.join(' ')
    }
    if (decider === 'claude') return t('settings', 'deciderClaudeDesc')
    if (decider === 'gemini') return t('settings', connected('gemini') ? 'deciderGeminiDesc' : 'deciderNoKey')
    if (decider === 'openai') return t('settings', connected('openai') ? 'deciderOpenAiDesc' : 'deciderOpenAiNoKey')
    if (decider === 'compat') return t('settings', connected('compat') ? 'deciderCompatDesc' : 'deciderCompatMissing')
    return t('settings', decider === 'off' ? 'deciderOffDesc' : 'deciderAutoDesc')
  }

  return (
    <>
      <Select
        label={t('settings', 'deciderLabel')}
        hint={hint()}
        value={decider}
        onChange={(value) => onChange({ decider: DECIDER_MODES.find((mode) => mode === value) ?? 'auto' })}
        options={DECIDER_MODES.map((mode) => ({ value: mode, label: connected(mode) ? `${name(mode)} · ${t('settings', 'deciderReady')}` : name(mode) }))}
      />
      {service ? (
        <DecisionServiceFields
          key={service.id}
          service={service}
          name={name(service.id)}
          saved={own(service.id)}
          keyReady={hasKey(service.keyId) || (service.brainKeyId !== undefined && hasKey(service.brainKeyId))}
          onSave={(patch) => onChange({ deciderServices: { [service.id]: { ...own(service.id), ...patch } } })}
          onKey={(apiKey) => onChange({ provider: { providerId: service.keyId }, apiKey })}
        />
      ) : null}
    </>
  )
}

function DecisionServiceFields({
  service,
  name,
  saved,
  keyReady,
  onSave,
  onKey
}: {
  service: DecisionService
  name: string
  saved: { model?: string; accountId?: string; baseUrl?: string }
  keyReady: boolean
  onSave: (patch: { model?: string; accountId?: string; baseUrl?: string }) => void
  onKey: (key: string) => void
}): React.JSX.Element {
  const t = useT()
  const [draft, setDraft] = useState({ model: saved.model ?? '', accountId: saved.accountId ?? '', baseUrl: saved.baseUrl ?? '' })
  const [key, setKey] = useState('')
  useEffect(() => {
    setDraft({ model: saved.model ?? '', accountId: saved.accountId ?? '', baseUrl: saved.baseUrl ?? '' })
  }, [saved.model, saved.accountId, saved.baseUrl])
  const text = (field: 'model' | 'accountId' | 'baseUrl', label: string, placeholder: string): React.JSX.Element => (
    <TextInput
      label={label}
      placeholder={placeholder}
      value={draft[field]}
      onChange={(event) => setDraft({ ...draft, [field]: event.target.value })}
      onBlur={() => draft[field].trim() !== (saved[field] ?? '') && onSave({ [field]: draft[field].trim() })}
    />
  )
  // OpenRouter has dozens, one's own server any: typed in. The others have these.
  const typed = service.id === 'openrouter' || service.id === 'systemone'
  return (
    <>
      {service.id === 'systemone' ? text('baseUrl', t('settings', 'deciderUrlLabel'), 'http://localhost:11434/v1') : null}
      {service.id === 'cloudflare' ? text('accountId', t('settings', 'deciderAccountLabel'), '') : null}
      {typed ? (
        text('model', t('settings', 'deciderModelLabel'), service.models[0]?.id ?? 'clef-flash')
      ) : (
        <Select
          label={t('settings', 'deciderModelLabel')}
          value={saved.model || service.models[0]!.id}
          onChange={(model) => onSave({ model: String(model) })}
          options={service.models.map((model) => ({ value: model.id, label: model.id }))}
        />
      )}
      <TextInput
        label={t('settings', 'deciderKeyLabel', { name })}
        hint={
          <>
            {t('settings', keyReady ? 'sttServerKeyReady' : 'deciderKeyMissing')}{' '}
            {service.keyUrl ? (
              <a href={service.keyUrl} target="_blank" rel="noreferrer">
                {t('settings', 'deciderKeyPage')}
              </a>
            ) : null}
          </>
        }
        type="password"
        autoComplete="off"
        value={key}
        onChange={(event) => setKey(event.target.value)}
        onBlur={() => {
          if (!key.trim()) return
          onKey(key.trim())
          setKey('')
        }}
      />
    </>
  )
}
