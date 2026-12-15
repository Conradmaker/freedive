import { IconCheck, IconChevronDown, IconSparkles } from '@tabler/icons-react'
import type { ProviderDescriptor } from '@shared/provider'
import { useEffect, useRef, useState } from 'react'
import { translate, useI18n } from '../../i18n'
import { cx } from '../ui'

export interface ModelOption {
  id: string
  label: string
  hint?: string
}

export interface ModelProviderGroup {
  providerId: string
  label: string
  models: ModelOption[]
}

/**
 * Real provider data only: models come from the provider descriptors.
 * CLI subscription providers expose a single `codex-cli` style entry — we
 * never invent model names for them, and a custom model can be typed in.
 */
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

export function buildModelGroups(providers: ProviderDescriptor[]): ModelProviderGroup[] {
  return providers
    .map((provider) => {
      const ids = provider.models && provider.models.length > 0
        ? provider.models
        : provider.defaultModel
          ? [provider.defaultModel]
          : []
      return {
        providerId: provider.id,
        label: provider.label,
        models: ids.map((id) => ({ id, label: id }))
      }
    })
    .filter((group) => group.models.length > 0)
}

const SEGMENT = 5

function segmentBars(filled: number): React.JSX.Element {
  return (
    <span className="model-picker-bars" aria-hidden="true">
      {Array.from({ length: SEGMENT }).map((_, index) => (
        <span key={index} className={cx('model-picker-seg', index < filled && 'is-filled')} />
      ))}
    </span>
  )
}

export function ModelPicker({
  value,
  groups,
  onChange,
  disabled = false
}: {
  value: string
  groups: ModelProviderGroup[]
  onChange: (model: string, providerId?: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const t = useOptionalT()
  const [open, setOpen] = useState(false)
  const [custom, setCustom] = useState('')
  const [hovered, setHovered] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const current = groups
    .flatMap((g) => g.models.map((m) => ({ ...m, providerId: g.providerId, providerLabel: g.label })))
    .find((m) => m.id === value)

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

  const hoveredModel = hovered ?? value

  return (
    <div ref={rootRef} className="model-picker" data-testid="model-picker">
      <button
        type="button"
        className="model-picker-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('session', 'modelAria', { model: value || t('session', 'defaultModel') })}
        title={current ? `${current.providerLabel} · ${current.label}` : value}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <IconSparkles size={13} stroke={1.9} aria-hidden="true" />
        <span className="model-picker-value">{value || t('session', 'defaultModel')}</span>
        <IconChevronDown size={13} stroke={2} aria-hidden="true" />
      </button>
      {open && (
        <div className="model-picker-pop" role="menu" aria-label={t('session', 'modelsLabel')}>
          <div className="model-picker-head">
            <span>{t('providers', 'model')}</span>
            <span className="model-picker-cols" aria-hidden="true">
              <span>{t('session', 'speedLabel')}</span>
              <span>{t('session', 'qualityLabel')}</span>
              <span>{t('session', 'costLabel')}</span>
            </span>
          </div>
          <div className="model-picker-list">
            {groups.map((group) => (
              <div key={group.providerId} className="model-picker-group">
                <div className="model-picker-group-label">{group.label}</div>
                {group.models.map((model) => {
                  const selected = model.id === value
                  const isHovered = model.id === hoveredModel
                  const speed = isHovered ? 4 : 2
                  const quality = isHovered ? 4 : 2
                  const cost = isHovered ? 2 : 2
                  return (
                    <button
                      key={`${group.providerId}:${model.id}`}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className={cx('model-picker-row', selected && 'is-selected')}
                      onMouseEnter={() => setHovered(model.id)}
                      onFocus={() => setHovered(model.id)}
                      onClick={() => {
                        onChange(model.id, group.providerId)
                        setOpen(false)
                      }}
                    >
                      <span className="model-picker-initial" aria-hidden="true">
                        {model.label.slice(0, 1).toUpperCase()}
                      </span>
                      <span className="model-picker-meta">
                        <span className="model-picker-name">
                          {model.label}
                          {selected && <IconCheck size={13} stroke={2.4} aria-hidden="true" />}
                        </span>
                        {model.hint && <span className="model-picker-hint">{model.hint}</span>}
                      </span>
                      <span className="model-picker-bars-wrap" aria-hidden="true">
                        {segmentBars(speed)}
                        {segmentBars(quality)}
                        {segmentBars(cost)}
                      </span>
                    </button>
                  )
                })}
              </div>
            ))}
            {groups.length === 0 && <div className="model-picker-empty">{t('session', 'noModels')}</div>}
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
        </div>
      )}
    </div>
  )
}
