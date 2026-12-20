import { IconCheck, IconChevronDown, IconCursorText } from '@tabler/icons-react'
import { classifyModelSpeedTier, speedTierLabel } from '@shared/model-advisor'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { useEffect, useRef, useState } from 'react'
import { useOptionalT } from '../../i18n'
import { providerLabel, shortProviderLabel } from '../../lib/provider-ui'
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

/** The letter on a model's tile, as affectUI Model Picker draws one; CSS draws it so it stays out of the button's name. */
const glyph = (label: string): string => label.slice(0, 1).toUpperCase()

/**
 * affectUI Model Picker (Clean): a 320px menu with a quiet uppercase head, rows
 * with a letter tile and a short line under the name, arrow keys, and a foot.
 * Switching provider is the Providers screen's job, so only the active one's
 * models are listed here.
 */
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
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const shown = activeProviderId ? groups.filter((group) => group.providerId === activeProviderId) : groups
  const current = (shown.length > 0 ? shown : groups)
    .flatMap((group) => group.models.map((model) => ({ ...model, providerLabel: providerLabel({ id: group.providerId, label: group.label }, t as never) })))
    .find((model) => model.id === value)
  const optionLabel = (model: ModelOption): string =>
    model.id === CLI_DEFAULT_MODEL_ID ? t('session', 'cliDefaultModel') : model.label || model.id
  const triggerLabel = current ? optionLabel(current) : value || t('session', 'defaultModel')

  useEffect(() => {
    if (!open) return
    // Open on the picked model so the arrows start from it.
    const rows = [...(rootRef.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])]
    ;(rows.find((row) => row.getAttribute('aria-checked') === 'true') ?? rows[0])?.focus()
    const onDoc = (event: MouseEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const onListKey = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    const next = ({ ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 } as Record<string, number>)[event.key]
    if (next === undefined || rows.length === 0) return
    event.preventDefault()
    rows[(next + rows.length) % rows.length]?.focus()
  }

  const submitCustom = (): void => {
    const model = custom.trim()
    if (!model) return
    onChange(model)
    setCustom('')
    setOpen(false)
  }

  return (
    <div ref={rootRef} className={cx('model-picker', open && 'is-open')} data-testid="model-picker">
      <button
        ref={triggerRef}
        type="button"
        className="model-picker-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('session', 'modelAria', { model: triggerLabel })}
        title={current ? `${current.providerLabel} · ${optionLabel(current)}` : triggerLabel}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="model-picker-glyph" data-glyph={glyph(triggerLabel)} aria-hidden="true" />
        <span className="model-picker-value">{triggerLabel}</span>
        <IconChevronDown className="model-picker-chevron" size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="model-picker-pop" role="menu" aria-label={t('session', 'modelsLabel')}>
          <div className="model-picker-list" onKeyDown={onListKey}>
            {shown.map((group) => (
              <div key={group.providerId} className="model-picker-group">
                <div className="model-picker-head">{shortProviderLabel({ id: group.providerId, label: group.label }, t as never)}</div>
                {shownModels(group.models, value, showAll).map((model) => {
                  const selected = model.id === value
                  const tierTag = model.id ? speedTierLabel(classifyModelSpeedTier(model.id)) : undefined
                  const baseDesc = model.hint ?? (model.tested ? t('session', 'testedModel') : undefined)
                  const desc = baseDesc && tierTag ? `${tierTag} · ${baseDesc}` : (baseDesc ?? tierTag)
                  return (
                    <button
                      key={`${group.providerId}:${model.id || '__default__'}`}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className="model-picker-row"
                      onClick={() => {
                        onChange(model.id, group.providerId)
                        setOpen(false)
                      }}
                    >
                      <span className="model-picker-glyph" data-glyph={glyph(optionLabel(model))} aria-hidden="true" />
                      <span className="model-picker-meta">
                        <span className="model-picker-name">
                          <span className="model-picker-name-text">{optionLabel(model)}</span>
                          {selected && <IconCheck className="model-picker-check" size={16} aria-hidden="true" />}
                        </span>
                        {desc && <span className="model-picker-hint">{desc}</span>}
                      </span>
                    </button>
                  )
                })}
                {!showAll && shownModels(group.models, value, false).length < group.models.length && (
                  <button type="button" className="model-picker-more" onClick={() => setShowAll(true)}>
                    {t('session', 'showAllModels', { count: group.models.length })}
                  </button>
                )}
              </div>
            ))}
            {shown.length === 0 && <div className="model-picker-empty">{t('session', 'noReadyModels')}</div>}
          </div>
          <div className="model-picker-custom">
            <IconCursorText size={16} aria-hidden="true" />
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
            <button type="button" className="model-picker-enter" aria-label={t('session', 'useModel')} onClick={submitCustom} disabled={!custom.trim()}>
              ↵
            </button>
          </div>
          <div className="model-picker-foot">
            {onOpenProviders ? (
              <button
                type="button"
                className="model-picker-link"
                onClick={() => {
                  setOpen(false)
                  onOpenProviders()
                }}
              >
                {t('session', 'setupProviderLink')}
              </button>
            ) : (
              <span className="model-picker-spacer" />
            )}
            <span className="model-picker-keys" aria-hidden="true">
              <kbd>↑↓</kbd>
              <kbd>↵</kbd>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
