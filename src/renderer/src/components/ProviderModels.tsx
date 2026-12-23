import type { ProviderDescriptor } from '@shared/provider'
import { IconRefresh } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { TextField } from '../affectui/TextField'
import { useFormat, useT } from '../i18n'
import { brainRows, type ModelRow } from '../lib/model-list'
import { useRunBusy } from '../lib/run-state'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { useSaveModel } from './ModelSwitcher'
import { ModelRows } from './ModelRows'
import { Button, IconButton, cx } from './ui'

/** More than this many get a search field; fewer are read at a glance. */
const SEARCH_FROM = 9

/**
 * One provider's models, on its own page: the same rows as the model switcher, with the names it accepts typed in by
 * hand and a fresh look at the list as quiet actions beside the title.
 */
export function ProviderModels({ provider, inUse }: { provider: ProviderDescriptor; inUse: boolean }): React.JSX.Element {
  const t = useT()
  const { formatTime } = useFormat()
  const status = useSetupStore((state) => state.statusesV2[provider.id])
  const saved = useSetupStore((state) => state.settingsV2?.providers?.[provider.id]?.model) ?? ''
  const speeds = useSetupStore((state) => state.modelSpeeds)
  const refreshModelsV2 = useSetupStore((state) => state.refreshModelsV2)
  const pushToast = useAppStore((state) => state.pushToast)
  const save = useSaveModel()
  const busy = useRunBusy() && inUse
  const [refreshing, setRefreshing] = useState(false)
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState(saved)
  useEffect(() => setDraft(saved), [saved])

  const ready = status?.health === 'ready'
  const isCli = provider.kind === 'cli'
  const isCompatible = provider.id === 'openai-compatible'
  // Before the key is in, what the app knows of a plan says little about what it will offer.
  const known = ready || isCli || (status?.models?.length ?? 0) > 0
  const rows = known
    ? brainRows({ provider, status, saved, speeds, cliDefaultName: t('providers', 'cliDefaultModel'), switches: false, inUse: true })
    : []
  const canList = rows.length > 0
  const hasKey = useSetupStore((state) => (state.settingsV2?.providerKeySource?.[provider.id]?.active ?? 'none') !== 'none')
  const editable = canList || hasKey || isCompatible

  const store = async (model: string): Promise<void> => {
    await save({ key: model, name: model, current: false, patch: { provider: { providerId: provider.id, model: model || null } } })
    pushToast(t('providers', 'modelSavedToast'), 'success')
  }
  const pick = (row: ModelRow): void => {
    if (!row.current || !saved) void store(row.patch.provider?.model ?? '')
  }
  const refresh = async (): Promise<void> => {
    setRefreshing(true)
    try {
      await refreshModelsV2(provider.id)
    } finally {
      setRefreshing(false)
    }
  }

  const refreshed = status?.modelsFetchedAt ? t('providers', 'modelsRefreshed', { time: formatTime(status.modelsFetchedAt) }) : undefined

  return (
    <section className="provider-part" aria-label={t('providers', 'model')} data-testid="provider-models">
      <div className="provider-part-head">
        <h3>{t('providers', 'model')}</h3>
        {editable && (
          <span className="provider-model-actions">
            {canList && (
              <Button
                size="sm"
                variant="ghost"
                aria-expanded={typing}
                disabled={busy}
                onClick={() => setTyping((value) => !value)}
                data-testid="custom-model-toggle"
              >
                {t('providers', 'modelTypeName')}
              </Button>
            )}
            <IconButton
              label={[t('providers', 'refreshModels'), refreshed].filter(Boolean).join(' · ')}
              size="sm"
              disabled={refreshing}
              onClick={() => void refresh()}
              data-testid="models-refresh"
            >
              <IconRefresh size={14} aria-hidden="true" className={cx(refreshing && 'spin')} />
            </IconButton>
          </span>
        )}
      </div>
      {canList ? (
        <div className="provider-model-box">
          <ModelRows
            key={provider.id}
            groups={[{ key: provider.id, label: provider.label, words: '', rows }]}
            label={t('providers', 'model')}
            headings={false}
            search={rows.length >= SEARCH_FROM}
            searchLabel={t('providers', 'modelSearch')}
            disabled={busy}
            onPick={pick}
          />
        </div>
      ) : (
        <p className="field-hint">
          {isCompatible && status?.detailKey === 'errors.providerModelsUnsupported'
            ? t('providers', 'noModelsProbe')
            : t('providers', isCompatible ? 'modelsAfterAddress' : 'modelsAfterKey')}
        </p>
      )}
      {busy && <p className="field-hint">{t('session', 'modelRunning')}</p>}
      {status?.modelsIncomplete && <p className="field-hint field-hint-warn">{t('providers', 'modelsIncomplete')}</p>}
      {editable && (typing || !canList) && (
        <TextField
          className="fd-text-input"
          placeholder={t('providers', 'customModel')}
          spellCheck={false}
          value={draft}
          disabled={busy}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur()
          }}
          onBlur={() => {
            if (draft.trim() !== saved) void store(draft.trim())
          }}
          aria-label={t('providers', 'customModel')}
          data-testid="custom-model-input"
        />
      )}
    </section>
  )
}
