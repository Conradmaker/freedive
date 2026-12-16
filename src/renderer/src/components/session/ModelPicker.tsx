import { IconCheck, IconChevronDown, IconPlus, IconSparkles } from '@tabler/icons-react'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { useEffect, useRef, useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { providerLabel } from '../../lib/provider-ui'
import { cx } from '../ui'

export interface ModelOption {
  id: string
  label: string
  hint?: string
  tested?: boolean
}

export interface ModelProviderGroup {
  providerId: string
  label: string
  kind: ProviderDescriptor['kind']
  models: ModelOption[]
}

/** Empty id is the CLI default option: selecting it clears the stored model so no --model flag is passed. */
export const CLI_DEFAULT_MODEL_ID = ''

/**
 * Paseo-style curation: show tested models plus the selected one and the CLI
 * default; fold the rest of a long `/models` list behind "Show all".
 */
export function shownModels(models: ModelOption[], value: string, showAll: boolean): ModelOption[] {
  if (showAll) return models
  const picked = models.filter((m) => m.tested || m.id === value || m.id === CLI_DEFAULT_MODEL_ID)
  return picked.length > 0 ? picked : models
}

/**
 * Builds ModelPicker groups from real status evidence: only providers whose
 * health is `ready` are selectable (when statuses are supplied), CLI providers
 * expose CLI default + their actual catalog, and BYOK providers use the
 * `/models` probe when available. No placeholder model ids are invented.
 */
export function buildModelGroups(
  providers: ProviderDescriptor[],
  statuses?: Record<string, ProviderStatusV2>
): ModelProviderGroup[] {
  return providers
    .map((provider) => {
      const status = statuses?.[provider.id]
      if (statuses && status?.health !== 'ready') return null
      if (provider.kind === 'cli') {
        const catalog = status?.models ?? []
        return {
          providerId: provider.id,
          label: provider.label,
          kind: provider.kind,
          models: [
            { id: CLI_DEFAULT_MODEL_ID, label: '' },
            ...catalog.map((model) => ({
              id: model.id,
              label: model.label ?? model.id,
              ...(model.tested ? { tested: true } : {})
            }))
          ]
        }
      }
      const probed = status?.models ?? []
      const models: ModelOption[] =
        probed.length > 0
          ? probed.map((model) => ({
              id: model.id,
              label: model.label ?? model.id,
              ...(model.tested ? { tested: true } : {})
            }))
          : (provider.models ?? []).length > 0
            ? (provider.models ?? []).map((id) => ({ id, label: id }))
            : provider.defaultModel
              ? [{ id: provider.defaultModel, label: provider.defaultModel }]
              : []
      if (models.length === 0) return null
      return {
        providerId: provider.id,
        label: provider.label,
        kind: provider.kind,
        models
      }
    })
    .filter((group): group is ModelProviderGroup => group !== null)
}

function useOptionalT(): (ns: 'session' | 'hud' | 'common' | 'providers', key: string, params?: Record<string, string | number>) => string {
  // eslint-disable-next-line react-hooks/rules-of-hooks -- single unconditional try/catch hook call, same pattern as ApprovalCard
  const i18n = ((): ReturnType<typeof useI18n> | null => {
    try {
      return useI18n()
    } catch {
      return null
    }
  })()
  return (ns, key, params) => (i18n ? i18n.t(ns as never, key as never, params) : translate('en', ns, key, params ?? {}))
}

export function ModelPicker({
  value,
  groups,
  onChange,
  onOpenProviders,
  activeProviderId,
  disabled = false
}: {
  value: string
  groups: ModelProviderGroup[]
  onChange: (model: string, providerId?: string) => void
  onOpenProviders?: () => void
  activeProviderId?: string
  disabled?: boolean
}): React.JSX.Element {
  const t = useOptionalT()
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const [showAll, setShowAll] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const activeGroups = activeProviderId
    ? groups.filter((group) => group.providerId === activeProviderId)
    : groups
  const current = (activeGroups.length > 0 ? activeGroups : groups)
    .flatMap((group) => group.models.map((model) => ({ ...model, providerId: group.providerId, providerLabel: providerLabel({ id: group.providerId, label: group.label }, t as never) })))
    .find((model) => model.id === value)
  const optionLabel = (model: ModelOption): string =>
    model.id === CLI_DEFAULT_MODEL_ID ? t('session', 'cliDefaultModel') : model.label || model.id
  const triggerLabel = current ? optionLabel(current) : value || t('session', 'defaultModel')

  useEffect(() => {
    if (!open) return
    const onDoc = (event: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const submitCustom = (): void => {
    const model = custom.trim()
    if (!model) return
    onChange(model)
    setCustom('')
    setOpen(false)
  }

  return (
    <div ref={rootRef} className="model-picker" data-testid="model-picker">
      <button
        type="button"
        className="model-picker-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('session', 'modelAria', { model: triggerLabel })}
        title={current ? `${current.providerLabel} · ${optionLabel(current)}` : triggerLabel}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <IconSparkles size={14} aria-hidden="true" />
        <span className="model-picker-value">{triggerLabel}</span>
        <IconChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="model-picker-pop" role="menu" aria-label={t('session', 'modelsLabel')}>
          <div className="model-picker-head">
            <span>{t('providers', 'model')}</span>
          </div>
          <div className="model-picker-list">
            {groups.map((group) => {
              const isOtherProvider = Boolean(activeProviderId && group.providerId !== activeProviderId)
              return (
                <div key={group.providerId} className="model-picker-group">
                  <div className="model-picker-group-label">{providerLabel({ id: group.providerId, label: group.label }, t as never)}</div>
                  {(isOtherProvider ? [] : shownModels(group.models, value, showAll)).map((model) => {
                    const selected = model.id === value
                    return (
                      <button
                        key={`${group.providerId}:${model.id || '__default__'}`}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className={cx('model-picker-row', selected && 'is-selected')}
                        onClick={() => {
                          onChange(model.id, group.providerId)
                          setOpen(false)
                        }}
                      >
                        <span className="model-picker-initial" aria-hidden="true">
                          {optionLabel(model).slice(0, 1).toUpperCase()}
                        </span>
                        <span className="model-picker-meta">
                          <span className="model-picker-name">
                            {optionLabel(model)}
                            {selected && <IconCheck size={14} aria-hidden="true" />}
                            {model.tested && (
                              <span className="model-picker-tag">{t('session', 'testedModel')}</span>
                            )}
                          </span>
                          {model.hint && <span className="model-picker-hint">{model.hint}</span>}
                        </span>
                      </button>
                    )
                  })}
                  {!isOtherProvider && !showAll && shownModels(group.models, value, false).length < group.models.length && (
                    <button type="button" className="model-picker-more" onClick={() => setShowAll(true)}>
                      {t('session', 'showAllModels', { count: group.models.length })}
                    </button>
                  )}
                  {isOtherProvider && (
                    <div className="model-picker-other-hint">{t('session', 'useProviderFirstHint')}</div>
                  )}
                </div>
              )
            })}
            {groups.length === 0 && (
              <div className="model-picker-empty">{t('session', 'noReadyModels')}</div>
            )}
          </div>
          <div className="model-picker-custom">
            <input
              className="model-picker-custom-input"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submitCustom()
              }}
              placeholder={t('session', 'customModelPlaceholder')}
              aria-label={t('session', 'customModel')}
            />
            <button type="button" className="model-picker-custom-btn" onClick={submitCustom} disabled={!custom.trim()}>
              {t('session', 'useModel')}
            </button>
          </div>
          {onOpenProviders && (
            <button
              type="button"
              className="model-picker-footer-link"
              onClick={() => {
                setOpen(false)
                onOpenProviders()
              }}
            >
              <IconPlus size={14} aria-hidden="true" />
              {t('session', 'setupProviderLink')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
