import { planProvider } from '@shared/plan-providers'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderHealth, ProviderStatusV2 } from '@shared/provider-status'
import { IconCheck, IconChevronRight, IconPlus, IconRefresh, IconSearch, IconSparkles } from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { TextField } from '../affectui/TextField'
import { ModelSwitcher, useSaveModel } from '../components/ModelSwitcher'
import { Page, PageGroup } from '../components/Page'
import { ProviderDialog } from '../components/ProviderDialog'
import { ProviderLogo } from '../components/ProviderLogo'
import { Recommendations } from '../components/Recommendations'
import { Badge, Button, EmptyState, IconButton, cx } from '../components/ui'
import { useT } from '../i18n'
import { bestPair } from '../lib/model-combos'
import { connectedProviders } from '../lib/model-list'
import { detailTextFor, healthLabel, healthTone, providerDescription, providerLabel, shortProviderLabel } from '../lib/provider-ui'
import { useRunBusy } from '../lib/run-state'
import { useComboInput } from '../lib/use-combos'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

type GroupId = 'plan' | 'api' | 'live' | 'own'

const GROUPS = [
  { id: 'plan', title: 'groupPlans', hint: 'groupPlansHint' },
  { id: 'api', title: 'groupApiKeys', hint: 'groupApiKeysHint' },
  { id: 'live', title: 'groupRealtime', hint: 'groupRealtimeHint' },
  { id: 'own', title: 'groupOwn', hint: 'groupOwnHint' }
] as const satisfies ReadonlyArray<{ id: GroupId; title: string; hint: string }>

function groupOf(provider: ProviderDescriptor): GroupId {
  const plan = planProvider(provider.id)
  if (provider.kind === 'cli' || (plan && !plan.metered)) return 'plan'
  if (provider.kind === 'realtime') return 'live'
  return provider.kind === 'demo' || provider.id === 'openai-compatible' ? 'own' : 'api'
}

const FAILING: ReadonlySet<ProviderHealth | undefined> = new Set(['unauthenticated', 'unreachable', 'unverified', 'error'])

/**
 * Models (affectUI Settings / Models over Integrations): what does the work now, what is connected, and what can be
 * added. One provider's own settings open in a dialog over the list. Settings persist per provider, so switching
 * never overwrites another one.
 */
export function ProvidersScreen(): React.JSX.Element {
  const t = useT()
  const providers = useAppStore((state) => state.providers)
  const settings = useAppStore((state) => state.settings)
  const providerFocusId = useAppStore((state) => state.providerFocusId)
  const bridgeKind = useAppStore((state) => state.bridgeKind)
  const statuses = useSetupStore((state) => state.statusesV2)
  const settingsV2 = useSetupStore((state) => state.settingsV2)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const checkAllProvidersV2 = useSetupStore((state) => state.checkAllProvidersV2)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const refreshStatusesV2 = useSetupStore((state) => state.refreshStatusesV2)
  const prepareModels = useSetupStore((state) => state.prepareModels)
  const progress = useSetupStore((state) => state.checkingProgress)
  const running = useRunBusy()

  const [openId, setOpenId] = useState<string>()
  const [query, setQuery] = useState('')
  const [checking, setChecking] = useState<string>()
  const [checkingAll, setCheckingAll] = useState(false)
  /** What to try again: one provider, or all of them. */
  const [failedCheck, setFailedCheck] = useState<{ id?: string }>()
  const opener = useRef<HTMLElement | null>(null)
  const addRef = useRef<HTMLElement>(null)

  const activeId = settingsV2?.providerId ?? settings?.providerId ?? 'demo'
  const active = providers.find((provider) => provider.id === activeId)
  const opened = providers.find((provider) => provider.id === openId)

  useEffect(() => {
    void refreshSettingsV2()
    void refreshStatusesV2()
  }, [refreshSettingsV2, refreshStatusesV2])

  // What may be connected is asked at once, so the list is right without a press.
  useEffect(() => {
    void prepareModels(providers)
  }, [prepareModels, providers])

  // Sent here for one provider ("Fix" elsewhere in the app): its settings are open already.
  useEffect(() => {
    if (providerFocusId && providers.some((provider) => provider.id === providerFocusId)) setOpenId(providerFocusId)
  }, [providerFocusId, providers])

  const save = useSaveModel()
  const combos = useComboInput()
  // What fits these subscriptions best, for as long as none of the recommended pairs is in use.
  const hint = useMemo(() => bestPair(combos), [combos])

  const close = useCallback(() => {
    setOpenId(undefined)
    const back = opener.current
    opener.current = null
    if (back && document.contains(back)) back.focus()
  }, [])

  const open = (id: string, from: HTMLElement): void => {
    opener.current = from
    setOpenId(id)
  }

  const { connected, groups } = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const found = providers.filter(
      (provider) =>
        !needle ||
        [providerLabel(provider, t as never), providerDescription(provider, t as never), provider.label, provider.id].some((text) =>
          text.toLowerCase().includes(needle)
        )
    )
    // Set up by the person but not working now: it stays with the connected ones, where the fix is looked for.
    const broken = (provider: ProviderDescriptor): boolean =>
      FAILING.has(statuses[provider.id]?.health) && (settingsV2?.providerKeySource?.[provider.id]?.active ?? 'none') !== 'none'
    const mine = connectedProviders(found, statuses, activeId)
    mine.push(...found.filter((provider) => !mine.includes(provider) && broken(provider)))
    // Subscriptions that only need a sign-in come before the ones that need a key made first.
    const rest = found.filter((provider) => !mine.includes(provider)).sort((a, b) => Number(b.kind === 'cli') - Number(a.kind === 'cli'))
    return {
      connected: mine,
      groups: GROUPS.map((group) => ({ ...group, items: rest.filter((provider) => groupOf(provider) === group.id) })).filter((group) => group.items.length > 0)
    }
  }, [activeId, providers, query, settingsV2?.providerKeySource, statuses, t])

  if (!settings || !active) {
    return (
      <Page title={t('providers', 'title')}>
          <div className="models-loading" data-testid="providers-loading" role="status" aria-busy="true" aria-label={t('providers', 'loading')}>
            {[0, 1, 2].map((index) => (
              <span key={index} aria-hidden="true" />
            ))}
          </div>
      </Page>
    )
  }

  const check = async (id?: string): Promise<void> => {
    setFailedCheck(undefined)
    if (id) setChecking(id)
    else setCheckingAll(true)
    try {
      await (id ? checkProviderV2(id) : checkAllProvidersV2())
    } catch {
      setFailedCheck(id ? { id } : {})
    } finally {
      if (id) setChecking(undefined)
      else setCheckingAll(false)
    }
  }

  const health = (status: ProviderStatusV2 | undefined): string => healthLabel(status?.health, (ns, key, params) => t(ns, key as never, params))
  const activeStatus = statuses[activeId]
  const activeFails = FAILING.has(activeStatus?.health)
  const busyChecking = checkingAll || Boolean(progress)
  const toAdd = (): void => {
    setQuery('')
    addRef.current?.scrollIntoView?.({ block: 'start' })
  }

  return (
    <>
      <Page
        title={t('providers', 'title')}
        subtitle={t('providers', 'subtitle')}
        badge={
          bridgeKind === 'studio' && (
            <Badge size="sm" tone="warning" className="studio-mock-badge">
              {t('providers', 'studioMock')}
            </Badge>
          )
        }
      >

        {/* affectUI Settings / Models "Defaults": the two choices, each on its own row. */}
        <section className="page-card" aria-label={t('providers', 'inUseTitle')} data-testid="provider-in-use">
          <div className="models-choice">
            <span className="models-choice-text">
              <b>{t('session', 'modelViewBrain')}</b>
              <small>{t('session', 'modelBrainRole')}</small>
            </span>
            <ModelSwitcher look="field" disabled={running} onProviders={toAdd} />
          </div>
          {activeId === 'demo' && <p className="models-note">{t('providers', 'demoInUse')}</p>}
          {activeFails && (
            <div className="models-note is-warning" role="status" data-testid="provider-in-use-problem">
              <span>{detailTextFor(activeStatus, t as never) || health(activeStatus)}</span>
              <Button size="sm" variant="secondary" onClick={(event) => open(activeId, event.currentTarget)}>
                {t('providers', 'fixAction')}
              </Button>
            </div>
          )}
          <div className="models-choice">
            <span className="models-choice-text">
              <b>{t('session', 'modelViewQuick')}</b>
              <small>{t('session', 'modelQuickRole')}</small>
            </span>
            <ModelSwitcher look="field" view="quick" disabled={running} />
          </div>
          {/* affectUI Smart Recommendation, in one line. */}
          {hint && (
            <div className="models-hint" data-testid="combo-hint">
              <IconSparkles size={16} aria-hidden="true" />
              <span>{t('session', 'comboHint', { pair: hint.name })}</span>
              <Button size="sm" variant="secondary" disabled={running} onClick={() => void save(hint)}>
                {t('session', 'comboUse')}
              </Button>
            </div>
          )}
        </section>

        <div className="models-bar">
          <div className="models-search">
            <IconSearch size={14} aria-hidden="true" />
            <TextField
              className="fd-text-input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t('providers', 'searchPlaceholder')}
              aria-label={t('providers', 'searchPlaceholder')}
              spellCheck={false}
              data-testid="provider-search-input"
            />
          </div>
          {progress && (
            <span className="models-progress" role="status">
              {t('providers', 'checkingProgress', { completed: progress.completed, total: progress.total })}
            </span>
          )}
          <IconButton label={t('providers', 'checkAll')} disabled={busyChecking} onClick={() => void check()} data-testid="providers-check-all">
            <IconRefresh size={16} aria-hidden="true" className={cx(busyChecking && 'spin')} />
          </IconButton>
        </div>

        {failedCheck && (
          <div className="models-error" role="alert" data-testid="providers-error">
            <span>{t('providers', 'checkError')}</span>
            <Button size="sm" variant="secondary" onClick={() => void check(failedCheck.id)}>
              {t('providers', 'retryCheck')}
            </Button>
          </div>
        )}

        {connected.length === 0 && groups.length === 0 && (
          <div data-testid="providers-empty">
            <EmptyState
              icon={<IconSearch size={18} aria-hidden="true" />}
              title={t('providers', 'emptyTitle')}
              description={t('providers', 'emptyBody')}
              action={
                <Button size="sm" variant="secondary" onClick={() => setQuery('')}>
                  {t('providers', 'clearSearch')}
                </Button>
              }
            />
          </div>
        )}

        {connected.length > 0 && (
          <PageGroup title={t('providers', 'connected')} testId="providers-connected">
            <div className="page-card" role="list">
              {connected.map((provider) => {
                const status = statuses[provider.id]
                const fails = FAILING.has(status?.health)
                const count = status?.models?.length ?? 0
                return (
                  <div key={provider.id} role="listitem" className="provider-card is-row" data-testid={`provider-${provider.id}`}>
                    <button type="button" className="provider-select" onClick={(event) => open(provider.id, event.currentTarget)}>
                      <ProviderLogo id={provider.id} label={provider.label} size={28} />
                      <span className="provider-name">{shortProviderLabel(provider, t as never)}</span>
                      {provider.id === activeId && (
                        <span className="provider-check">
                          <IconCheck size={12} aria-hidden="true" />
                          {t('providers', 'selected')}
                        </span>
                      )}
                      <span className="provider-side">
                        {fails ? (
                          <Badge size="sm" tone={healthTone(status?.health)}>
                            {health(status)}
                          </Badge>
                        ) : (
                          count > 0 && t('providers', 'modelCount', { count })
                        )}
                        <IconChevronRight size={14} aria-hidden="true" />
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </PageGroup>
        )}

        {!query.trim() && <Recommendations disabled={running} onUse={(row) => void save(row)} onConnect={open} />}

        {/* affectUI Integrations: two columns of plain rows, a mark, a name, one line and a plus. */}
        <section ref={addRef} className="models-add" aria-label={t('providers', 'addTitle')}>
          {groups.map((group) => (
            <PageGroup key={group.id} title={t('providers', group.title)} hint={t('providers', group.hint)}>
              <div className="provider-grid" role="list">
                {group.items.map((provider) => {
                  const status = statuses[provider.id]
                  // Worth a word only when something was found: installed but signed out, too old, not verified.
                  const partly = FAILING.has(status?.health) && status?.health !== 'unreachable'
                  return (
                    <div key={provider.id} role="listitem" className="provider-card" data-testid={`provider-${provider.id}`}>
                      <button type="button" className="provider-select" onClick={(event) => open(provider.id, event.currentTarget)}>
                        <ProviderLogo id={provider.id} label={provider.label} />
                        <span className="provider-text">
                          <span className="provider-name">{shortProviderLabel(provider, t as never)}</span>
                          <span className={cx('provider-desc', partly && 'is-warning')}>
                            {partly ? health(status) : providerDescription(provider, t as never)}
                          </span>
                        </span>
                        <span className="provider-add" aria-hidden="true">
                          <IconPlus size={14} />
                        </span>
                      </button>
                    </div>
                  )
                })}
              </div>
            </PageGroup>
          ))}
        </section>
      </Page>
      {opened && <ProviderDialog key={opened.id} provider={opened} checking={checking === opened.id} onCheck={() => void check(opened.id)} onClose={close} />}
    </>
  )
}
