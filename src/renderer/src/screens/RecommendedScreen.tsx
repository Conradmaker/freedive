import { ERRANDS, FIRST_CLICK, MODEL_PAIRS, COMBO_BRAINS, type ComboBrain } from '@shared/model-combos'
import { IconCheck, IconChevronDown, IconPlus } from '@tabler/icons-react'
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Page, PageGroup } from '../components/Page'
import { ProviderLogo } from '../components/ProviderLogo'
import { Meter, PairName, UseButton } from '../components/Recommendations'
import { Button, Segmented, cx } from '../components/ui'
import { useProviderDialog } from '../components/use-provider-dialog'
import { useT } from '../i18n'
import { modelPairs, planCards, type PairOrder, type PairRow, type PlanCard } from '../lib/model-combos'
import { useRunBusy } from '../lib/run-state'
import { useComboInput } from '../lib/use-combos'
import { useAppStore } from '../store/app-store'
import { useSetupStore } from '../store/setup-store'

/** Beside a decision model, or the second best: a brain that finds every button itself. */
type Mode = 'beside' | 'alone'

interface Actions {
  /** A run is on: nothing may change under it. */
  disabled: boolean
  onConnect: (providerId: string, from: HTMLElement) => void
}

const RUNS = MODEL_PAIRS.flatMap(({ brain }) => (COMBO_BRAINS[brain] as ComboBrain).errands ?? [])
/** The bars of one kind share one scale, so any two can be compared. */
const SLOWEST = Math.max(...RUNS.map((run) => run.seconds))
const SLOWEST_ERRAND = Math.max(...RUNS.flatMap((run) => run.each ?? []))

const ERRAND_KEY = { vat: 'comboErrandVat', files: 'comboErrandFiles', six: 'comboErrandSix', growth: 'comboErrandGrowth', total: 'comboErrandTotal' } as const

const useSeconds = (): ((seconds: number) => string) => {
  const t = useT()
  return (seconds) => t('session', 'comboSeconds', { seconds: seconds.toFixed(1) })
}

/** The one choice over the page, as two cards (affectUI Card, "Replies"), each with what it was measured to do. */
function ModeCards({ mode, onMode }: { mode: Mode; onMode: (mode: Mode) => void }): React.JSX.Element {
  const t = useT()
  const id = useId()
  return (
    <>
      <div className="rec-modes" role="radiogroup" aria-label={t('session', 'comboModeLabel')} data-testid="recommended-mode">
        {(['beside', 'alone'] as const).map((one) => (
          <label key={one} className={cx('rec-mode', mode === one && 'is-on')}>
            <input type="radio" name={id} checked={mode === one} onChange={() => onMode(one)} aria-labelledby={`${id}-${one}`} aria-describedby={`${id}-${one}-more`} />
            <b id={`${id}-${one}`}>{t('session', one === 'beside' ? 'comboWith' : 'comboAlone')}</b>
            <i aria-hidden="true">{mode === one && <IconCheck size={12} />}</i>
            <span id={`${id}-${one}-more`}>
              <small>{t('session', one === 'beside' ? 'comboWithHint' : 'comboAloneHint')}</small>
              <span className="rec-mode-time">
                <Meter value={FIRST_CLICK[one]} max={FIRST_CLICK.alone} strong={one === 'beside'} />
                <span>{t('session', 'comboFirstClick', { seconds: FIRST_CLICK[one].toFixed(1) })}</span>
              </span>
            </span>
          </label>
        ))}
      </div>
      <p className="rec-note">{t('session', 'comboClickNote', { model: FIRST_CLICK.model, count: FIRST_CLICK.pairs, whole: FIRST_CLICK.whole })}</p>
    </>
  )
}

/** Who gives what: the plan's mark on a tile, and under it the model it brings (affectUI Integration Picker's art). */
function PlanStage({ card }: { card: PlanCard }): React.JSX.Element {
  const t = useT()
  return (
    <div className="rec-stage">
      <span className="rec-rings" aria-hidden="true" />
      {card.gives.map(({ provider, model, as }, at) => (
        <Fragment key={`${provider.id}/${as}`}>
          {at > 0 && <IconPlus size={14} aria-hidden="true" />}
          <div>
            <ProviderLogo id={provider.id} label={provider.label} size={44} />
            <b>{model}</b>
            <small>{t('session', as === 'brain' ? 'modelViewBrain' : 'modelViewQuick')}</small>
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/** Subscriptions worth having: the list at the start, the chosen one beside it (affectUI Integration Picker). */
function RecommendedPlans({ cards, disabled, onConnect }: { cards: PlanCard[] } & Actions): React.JSX.Element {
  const t = useT()
  const seconds = useSeconds()
  const id = useId()
  const tabs = useRef<HTMLDivElement>(null)
  const [chosen, setChosen] = useState<PlanCard['id']>()
  const card = cards.find((one) => one.id === chosen) ?? cards.find((one) => one.rows.some((row) => row.current)) ?? cards[0]!
  const some = cards.some((one) => one.plans.some((plan) => plan.ready))
  const missing = card.plans.filter((plan) => !plan.ready)

  const state = (one: PlanCard): React.ReactNode => {
    const lacks = one.plans.filter((plan) => !plan.ready)
    if (one.rows.some((row) => row.current)) return t('session', 'comboInUse')
    if (lacks.length === 0) return t('providers', 'connected')
    // With nothing connected yet, saying so on every line tells nobody anything.
    return some && (lacks.length < one.plans.length ? t('session', 'comboNeeds', { name: lacks[0]!.name }) : t('session', 'modelNotConnected'))
  }
  const onKeyDown = (event: React.KeyboardEvent): void => {
    const at = cards.indexOf(card)
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: cards.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const next = (to + cards.length) % cards.length
    setChosen(cards[next]!.id)
    tabs.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus()
  }

  return (
    <PageGroup title={t('session', 'comboPlans')} hint={t('session', 'comboPlansHint')} testId="recommended-plans">
      <div className="page-card rec-plans">
        <div ref={tabs} role="tablist" aria-orientation="vertical" aria-label={t('session', 'comboPlans')} onKeyDown={onKeyDown}>
          {cards.map((one) => (
            <button
              key={one.id}
              type="button"
              role="tab"
              id={`${id}-${one.id}`}
              aria-selected={one === card}
              aria-controls={`${id}-panel`}
              tabIndex={one === card ? 0 : -1}
              onClick={() => setChosen(one.id)}
              data-testid={`plan-set-${one.id}`}
            >
              <span className="rec-marks">
                {one.plans.map(({ provider }) => (
                  <ProviderLogo key={provider.id} id={provider.id} label={provider.label} size={24} />
                ))}
              </span>
              <span>
                <b>{one.plans.map((plan) => plan.name).join(' + ')}</b>
                {state(one) && <small className={cx(one.ready && 'is-ready')}>{state(one)}</small>}
              </span>
            </button>
          ))}
        </div>
        <div key={card.id} role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${card.id}`} className="rec-plan" data-testid="plan-set">
          <PlanStage card={card} />
          <p>{card.line}</p>
          <ul>
            {card.rows.map((row) => (
              <li key={row.key}>
                <div>
                  <PairName row={row} />
                  {row.errands && <b>{seconds(row.errands.seconds)}</b>}
                  {row.errands && <Meter value={row.errands.seconds} max={SLOWEST} strong={row.current} />}
                </div>
                {card.ready && <UseButton row={row} disabled={disabled} />}
              </li>
            ))}
          </ul>
          {missing.length > 0 && (
            <div className="rec-connect">
              {missing.map((plan, at) => (
                <Button key={plan.provider.id} size="sm" variant={at === 0 ? 'primary' : 'secondary'} onClick={(event) => onConnect(plan.provider.id, event.currentTarget)}>
                  {t('session', 'comboConnect', { name: plan.name })}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>
    </PageGroup>
  )
}

/** What is known of one model: each errand, every place it comes from, and whose numbers these are. */
function PairDetails({ row, onConnect }: { row: PairRow } & Pick<Actions, 'onConnect'>): React.JSX.Element {
  const t = useT()
  const seconds = useSeconds()
  const said = [
    row.errands && row.ranOn && t('session', 'comboRanOn', { name: row.ranOn }),
    row.osworld && `OSWorld 2.1: ${t('session', 'comboScoreTitle', { by: row.osworld.by })}${row.osworld.part ? `, ${t('session', 'comboPartOffline')}` : ''}`
  ].filter(Boolean)
  return (
    <div className="rec-details">
      {row.errands?.each && (
        <div>
          <h3>{t('session', 'comboEach')}</h3>
          <ul className="rec-errands">
            {ERRANDS.map((errand, at) => (
              <li key={errand}>
                <span>{t('session', ERRAND_KEY[errand])}</span>
                <Meter value={row.errands!.each![at]!} max={SLOWEST_ERRAND} />
                <b>{seconds(row.errands!.each![at]!)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3>{t('session', 'comboWhere')}</h3>
        <ul className="rec-from">
          {row.from.map((place) => (
            <li key={place.id}>
              <ProviderLogo id={place.id} label={place.name} size={16} bare />
              <span>{place.name}</span>
              {place.ready ? (
                <small>{t('providers', 'connected')}</small>
              ) : (
                <button type="button" aria-label={t('session', 'comboConnect', { name: place.name })} onClick={(event) => onConnect(place.id, event.currentTarget)}>
                  {t('onboarding', 'connect')}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
      {!row.errands ? <p>{t('session', 'comboUntried')}</p> : said.length > 0 && <p>{said.join(' · ')}</p>}
    </div>
  )
}

/** Popular models with two numbers each, as thin bars (affectUI Agent / Model Usage); a row unfolds to what is behind them. */
function RecommendedPairs({ mode, disabled, onConnect }: { mode: Mode } & Actions): React.JSX.Element {
  const t = useT()
  const seconds = useSeconds()
  const id = useId()
  const input = useComboInput()
  const [order, setOrder] = useState<PairOrder>('time')
  const [open, setOpen] = useState<string>()
  const rows = useMemo(() => modelPairs(input, mode === 'beside', order), [input, mode, order])
  const ready = rows.filter((row) => row.ready)
  // With all of them on one side there is nothing to tell apart.
  const groups = ready.length > 0 && ready.length < rows.length ? [ready, rows.slice(ready.length)] : [rows]
  return (
    <PageGroup
      title={t('session', 'comboModels')}
      hint={t('session', 'comboModelsHint')}
      testId="recommended-pairs"
      aside={
        <Segmented<PairOrder>
          size="sm"
          value={order}
          onChange={setOrder}
          ariaLabel={t('session', 'comboSort')}
          options={[
            { value: 'time', label: t('session', 'comboSortTime') },
            { value: 'score', label: t('session', 'comboSortScore') }
          ]}
        />
      }
    >
      <div className="page-card rec-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('session', 'comboColModel')}</th>
              <th scope="col" title={t('session', 'modelComboTitle')} aria-sort={order === 'time' ? 'ascending' : undefined}>
                {t('session', 'comboColTime')}
              </th>
              <th scope="col" title={t('session', 'comboColScoreTitle')} aria-sort={order === 'score' ? 'descending' : undefined}>
                OSWorld 2.1
              </th>
              <td />
            </tr>
          </thead>
          {groups.map((group, side) => (
            <tbody key={side}>
              {groups.length > 1 && (
                <tr className="rec-group">
                  <th scope="rowgroup" colSpan={4}>
                    {t('session', side === 0 ? 'comboReadyNow' : 'comboAfterConnect')}
                  </th>
                </tr>
              )}
              {group.map((row) => (
                <Fragment key={row.key}>
                  <tr className={cx('rec-row', open === row.key && 'is-open')}>
                    <th scope="row">
                      <div>
                        <ProviderLogo id="" model={row.brain} label={row.brain} size={28} />
                        <div>
                          <button type="button" aria-expanded={open === row.key} aria-controls={open === row.key ? `${id}-${row.key}` : undefined} onClick={() => setOpen(open === row.key ? undefined : row.key)}>
                            <PairName row={row} />
                            <IconChevronDown size={14} aria-hidden="true" />
                          </button>
                          <small>{row.id}</small>
                        </div>
                      </div>
                    </th>
                    <td>
                      {row.errands ? (
                        <span className="rec-value">
                          <Meter value={row.errands.seconds} max={SLOWEST} strong={row.current} />
                          <b>{seconds(row.errands.seconds)}</b>
                        </span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td>
                      {row.osworld ? (
                        <span className="rec-value">
                          <Meter value={row.osworld.score} max={100} strong={row.current} />
                          <b>{row.osworld.score.toFixed(1)}</b>
                        </span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td>
                      {row.ready ? (
                        <UseButton row={row} disabled={disabled} />
                      ) : (
                        <Button size="sm" variant="secondary" aria-label={`${t('onboarding', 'connect')}: ${row.name}`} onClick={(event) => onConnect(row.connect!, event.currentTarget)}>
                          {t('onboarding', 'connect')}
                        </Button>
                      )}
                    </td>
                  </tr>
                  {open === row.key && (
                    <tr id={`${id}-${row.key}`}>
                      <td colSpan={4}>
                        <PairDetails row={row} onConnect={onConnect} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <p className="rec-note">{t('session', 'comboFoot')}</p>
    </PageGroup>
  )
}

/**
 * Recommended: what goes well together, by our own runs and published scores. One choice (with a decision model or
 * without) stands over the plans and the models; a click sets the main model and the quick click together.
 */
export function RecommendedScreen(): React.JSX.Element {
  const t = useT()
  const input = useComboInput()
  const providers = useAppStore((state) => state.providers)
  const pushToast = useAppStore((state) => state.pushToast)
  const checkProviderV2 = useSetupStore((state) => state.checkProviderV2)
  const prepareModels = useSetupStore((state) => state.prepareModels)
  const refreshSettingsV2 = useSetupStore((state) => state.refreshSettingsV2)
  const refreshStatusesV2 = useSetupStore((state) => state.refreshStatusesV2)
  const disabled = useRunBusy()
  const [mode, setMode] = useState<Mode>('beside')
  const cards = useMemo(() => planCards(input, mode === 'beside'), [input, mode])
  const { open, dialog } = useProviderDialog((id) => checkProviderV2(id).then(() => undefined, () => pushToast(t('providers', 'checkError'), 'error')))

  useEffect(() => {
    void refreshSettingsV2()
    void refreshStatusesV2()
  }, [refreshSettingsV2, refreshStatusesV2])
  useEffect(() => {
    void prepareModels(providers)
  }, [prepareModels, providers])

  return (
    <>
      <Page title={t('common', 'recommended')} subtitle={t('session', 'comboPageHint')}>
        <ModeCards mode={mode} onMode={setMode} />
        {cards.length > 0 && <RecommendedPlans key={mode} cards={cards} disabled={disabled} onConnect={open} />}
        <RecommendedPairs mode={mode} disabled={disabled} onConnect={open} />
      </Page>
      {dialog}
    </>
  )
}
