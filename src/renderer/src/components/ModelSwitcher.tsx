import { IconChevronDown } from '@tabler/icons-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useT } from '../i18n'
import { deciderName, quickestDecider } from '../lib/deciders'
import { comboGroups } from '../lib/model-combos'
import { useComboInput } from '../lib/use-combos'
import { brainGroups, chosenModel, quickGroups, type ModelRow } from '../lib/model-list'
import { providerLabel, shortProviderLabel } from '../lib/provider-ui'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'
import { openSettings } from '../store/settings-section'
import { ModelRows } from './ModelRows'
import { ProviderLogo } from './ProviderLogo'
import { Kbd, Segmented, Spinner, cx } from './ui'

type View = 'combos' | 'brain' | 'quick'

const VIEW_LABEL = { combos: 'modelViewCombos', brain: 'modelViewBrain', quick: 'modelViewQuick' } as const
const VIEW_ROLE = { combos: 'modelCombosRole', brain: 'modelBrainRole', quick: 'modelQuickRole' } as const

/** Saves a picked row and says so when it could not be. */
export function useSaveModel(): (row: ModelRow) => Promise<void> {
  const t = useT()
  const updateSettingsV2 = useSetupStore((state) => state.updateSettingsV2)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const pushToast = useAppStore((state) => state.pushToast)
  return useCallback(
    async (row) => {
      const { view, warnings } = await updateSettingsV2(row.patch)
      if (!view && warnings.length > 0) {
        pushToast(t('common', 'toastSettingsSaveFailed', { error: typeof warnings[0] === 'string' ? warnings[0] : '' }), 'error')
        return
      }
      // One's own server is only ready if it serves the chosen model.
      if (row.patch.provider?.providerId === 'openai-compatible') void checkProviderV2('openai-compatible')
    },
    [checkProviderV2, pushToast, t, updateSettingsV2]
  )
}

/** The brain in use now and the name of its model, for the buttons that open the list. */
export function useCurrentModel(): { id: string; provider: string; model: string } {
  const t = useT()
  const providers = useAppStore((state) => state.providers)
  const settings = useAppStore((state) => state.settings)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const activeId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const status = useSetupStore((state) => state.statusesV2[activeId])
  const provider = providers.find((candidate) => candidate.id === activeId)
  if (!provider) return { id: activeId, provider: activeId, model: '' }
  const name = shortProviderLabel(provider, t as never)
  if (provider.kind === 'demo') return { id: activeId, provider: name, model: '' }
  // The older view keeps one model for whichever provider is on; it only counts until the newer one is in.
  const saved = settingsV2 ? settingsV2.providers?.[activeId]?.model : settings?.model
  const id = chosenModel(provider, status, saved)
  if (id === '') return { id: activeId, provider: name, model: t('session', 'cliDefaultModel') }
  if (id === undefined) return { id: activeId, provider: name, model: t('session', 'defaultModel') }
  return { id: activeId, provider: name, model: status?.models?.find((model) => model.id === id)?.label || id }
}

/** The quick click's choice now, in a few words. */
function useCurrentQuick(): string {
  const t = useT()
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const mode = settingsV2?.decider ?? 'auto'
  if (mode === 'off') return t('providers', 'quickOff')
  const model = settingsV2?.deciderServices?.[mode]?.model?.trim()
  return model || deciderName(mode, t)
}

/**
 * Every model of every connected provider in one searchable list. "Brain" plans and carries out the task; "Quick click"
 * is the decision model beside it; "Recommended" sets both, by plan or by model. Picking a row saves at once.
 */
export function ModelList({
  start = 'brain',
  onPicked,
  onProviders,
  onRecommended,
  onQuickSettings
}: {
  /** The view it opens with. */
  start?: View
  onPicked: () => void
  /** Leaves for the Providers screen, to connect more. */
  onProviders: () => void
  /** Leaves for the Recommended screen, where there is one to go to. */
  onRecommended?: () => void
  /** Leaves for the quick click's settings (keys and accounts of its services). */
  onQuickSettings: () => void
}): React.JSX.Element {
  const t = useT()
  const [view, setView] = useState<View>(start)
  const providers = useAppStore((state) => state.providers)
  const settings = useAppStore((state) => state.settings)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const statuses = useSetupStore((state) => state.statusesV2)
  const speeds = useSetupStore((state) => state.modelSpeeds)
  const asking = useSetupStore((state) => state.asking > 0)
  const prepareModels = useSetupStore((state) => state.prepareModels)
  const save = useSaveModel()
  const activeId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'

  useEffect(() => {
    void prepareModels(providers)
  }, [prepareModels, providers])

  const brains = useMemo(
    () =>
      brainGroups({
        providers,
        statuses,
        settings: settingsV2,
        activeId,
        ...(!settingsV2 && settings?.model ? { activeModel: settings.model } : {}),
        speeds,
        label: (provider) => providerLabel(provider, t as never),
        cliDefaultName: t('session', 'cliDefaultModel')
      }),
    [activeId, providers, settings?.model, settingsV2, speeds, statuses, t]
  )
  const quickRows = useMemo(
    () =>
      quickGroups(settingsV2, statuses, {
        howToChoose: t('session', 'modelQuickHow'),
        auto: t('settings', 'deciderAuto'),
        autoNote: t('session', 'modelQuickAuto'),
        connected: t('settings', 'deciderConnected'),
        connectedNote: (name) => (name ? t('settings', 'deciderConnectedNow', { name }) : t('settings', 'deciderConnectedNone')),
        off: t('settings', 'deciderOff'),
        notConnected: t('session', 'modelNotConnected'),
        mode: (mode) => deciderName(mode, t)
      }),
    [settingsV2, statuses, t]
  )
  const combos = useComboInput()
  const comboRows = useMemo(() => comboGroups(combos), [combos])
  const onlyDemo = brains.every((group) => group.key === 'demo')
  const quickest = quickestDecider(settingsV2, statuses)

  // The list may grow, but it does not shrink while one types: the search field stays where it is.
  const root = useRef<HTMLDivElement | null>(null)
  const [held, setHeld] = useState(0)
  useLayoutEffect(() => {
    const height = root.current?.offsetHeight ?? 0
    if (height > held) setHeld(height)
  }, [brains, comboRows, quickRows, view, held])

  // A click on a segment goes on to the search field; the arrow keys stay among the segments.
  const byPointer = useRef(true)

  const pick = (row: ModelRow): void => {
    onPicked()
    if (row.connect) onProviders()
    else if (!row.current) void save(row)
  }

  return (
    <div ref={root} className="model-list" style={held > 0 ? { minHeight: `min(${held}px, var(--model-room, 100vh))` } : undefined}>
      <div className="model-list-top" onPointerDown={() => (byPointer.current = true)} onKeyDown={() => (byPointer.current = false)}>
        <Segmented<View>
          size="sm"
          fullWidth
          value={view}
          onChange={setView}
          ariaLabel={t('session', 'modelViewLabel')}
          options={[
            { value: 'combos', label: t('session', 'modelViewCombos') },
            { value: 'brain', label: t('session', 'modelViewBrain') },
            { value: 'quick', label: t('session', 'modelViewQuick') }
          ]}
        />
        <p className="model-list-role">{t('session', VIEW_ROLE[view])}</p>
      </div>
      <ModelRows
        key={view}
        groups={view === 'combos' ? comboRows : view === 'brain' ? brains : quickRows}
        label={t('session', VIEW_LABEL[view])}
        onPick={pick}
        search
        autoFocus={byPointer.current}
      />
      {!asking && (view === 'brain' ? onlyDemo : view === 'quick' && !quickest) && (
        <p className="model-list-empty">{t('session', 'modelNoneConnected')}</p>
      )}
      <div className="model-list-foot">
        <button type="button" className="model-list-link" onClick={view === 'quick' ? onQuickSettings : view === 'combos' && onRecommended ? onRecommended : onProviders}>
          {t('session', view === 'quick' ? 'modelQuickMore' : view === 'combos' && onRecommended ? 'comboMore' : 'modelConnectMore')}
        </button>
        {asking ? (
          <span className="model-list-asking" role="status">
            <Spinner size={12} />
            {t('session', 'modelChecking')}
          </span>
        ) : (
          <span className="model-list-keys" aria-hidden="true">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            <Kbd>↵</Kbd>
          </span>
        )}
      </div>
    </div>
  )
}

const GAP = 6
const EDGE = 12
const WIDTH = 420
const TALLEST = 560
/** With less room than this beside the button, the list may cover it, as a menu on a Mac does. */
const ROOMY = 460
const TOP_LAYER = 'showPopover' in HTMLElement.prototype

/** A button that names the brain in use and opens the list beside it, wherever there is more room. */
export function ModelSwitcher({
  disabled = false,
  look = 'quiet',
  view = 'brain',
  onProviders
}: {
  disabled?: boolean
  look?: 'quiet' | 'field'
  /** Which of the two choices the button shows and opens with. */
  view?: View
  /** Where "connect more" leads; the Providers screen by default. */
  onProviders?: () => void
}): React.JSX.Element {
  const t = useT()
  const current = useCurrentModel()
  const quick = useCurrentQuick()
  const setScreen = useAppStore((state) => state.setScreen)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<React.CSSProperties>({})
  const root = useRef<HTMLDivElement | null>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const pop = useRef<HTMLDivElement | null>(null)

  const close = (focusBack: boolean): void => {
    setOpen(false)
    if (focusBack) trigger.current?.focus({ preventScroll: true })
  }

  // A run that starts while it is open: every step reads the brain anew.
  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useLayoutEffect(() => {
    if (!open) return
    const measure = (): void => {
      const box = trigger.current?.getBoundingClientRect()
      if (!box) return
      const above = box.top - GAP - EDGE
      const below = window.innerHeight - box.bottom - GAP - EDGE
      const up = above > below
      const room = Math.min(window.innerHeight - 2 * EDGE, TALLEST, Math.max(ROOMY, up ? above : below))
      const height = Math.min(pop.current?.offsetHeight ?? 0, room)
      const width = Math.min(WIDTH, window.innerWidth - 2 * EDGE)
      // From the side of the button that is nearer to the window's middle, kept inside the window.
      const wanted = box.left + box.width / 2 > window.innerWidth / 2 ? box.right - width : box.left
      setPlace({
        width,
        left: Math.max(EDGE, Math.min(wanted, window.innerWidth - width - EDGE)),
        top: up ? Math.max(EDGE, box.top - GAP - height) : Math.min(box.bottom + GAP, window.innerHeight - EDGE - height),
        transformOrigin: up ? 'center bottom' : 'center top',
        ['--model-room' as string]: `${room}px`
      })
    }
    // The top layer: no overflow cuts it and nothing covers it.
    const element = pop.current
    if (TOP_LAYER && element && !element.matches(':popover-open')) element.showPopover()
    measure()
    // Its height is only known once its rows are in, and grows when a long provider is unfolded.
    const grows = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    if (element) grows?.observe(element)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    const outside = (event: PointerEvent): void => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    return () => {
      grows?.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
      document.removeEventListener('pointerdown', outside, true)
    }
  }, [open])

  const isQuick = view === 'quick'
  const name = isQuick ? quick : [current.model, current.provider].filter(Boolean).join(' ')
  return (
    <div
      ref={root}
      className={cx('model-picker', `is-${look}`, open && 'is-open')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open || event.nativeEvent.isComposing) return
        // Only the list closes: not the microphone, the drawer or the window behind it.
        event.preventDefault()
        event.stopPropagation()
        close(true)
      }}
      onBlur={(event) => {
        if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="model-picker-trigger"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={isQuick ? `${t('session', 'modelViewQuick')}: ${name}` : t('session', 'modelAria', { model: name })}
        title={disabled ? t('session', 'modelRunning') : name}
        onClick={() => setOpen((value) => !value)}
        data-testid={isQuick ? 'quick-picker' : 'model-picker'}
      >
        {!isQuick && <ProviderLogo bare size={16} id={current.id} label={current.provider} />}
        <span className="model-picker-value">{isQuick ? quick : current.model || current.provider}</span>{' '}
        {!isQuick && current.model && look === 'quiet' && <span className="model-picker-provider">{current.provider}</span>}
        <IconChevronDown className="model-picker-chevron" size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={pop}
          className="model-picker-pop"
          role="dialog"
          aria-label={t('session', 'modelSwitchTitle')}
          popover={TOP_LAYER ? 'manual' : undefined}
          style={place}
          data-testid="model-switcher"
        >
          <ModelList
            start={view}
            onPicked={() => close(true)}
            onProviders={() => {
              close(false)
              if (onProviders) onProviders()
              else setScreen('providers')
            }}
            onRecommended={() => {
              close(false)
              setScreen('recommended')
            }}
            onQuickSettings={() => {
              close(false)
              openSettings('speed')
            }}
          />
        </div>
      )}
    </div>
  )
}
