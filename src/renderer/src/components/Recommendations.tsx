import { IconCheck, IconChevronDown, IconPlus } from '@tabler/icons-react'
import { useId, useMemo, useState } from 'react'
import { useT } from '../i18n'
import { modelPairs, planCards, type PairRow, type PlanCard } from '../lib/model-combos'
import { useComboInput } from '../lib/use-combos'
import { PageGroup } from './Page'
import { ProviderLogo } from './ProviderLogo'
import { Button, Segmented, cx } from './ui'

/** So many models are shown before "show all"; the ones that work right now come first. */
const PAIRS = 6

/** Beside a decision model, or the second best: a brain that finds every button itself. */
type Mode = 'with' | 'alone'

interface Actions {
  /** A run is on: nothing may change under it. */
  disabled: boolean
  onUse: (row: PairRow) => void
  onConnect: (providerId: string, from: HTMLElement) => void
}

/** "Claude Sonnet 5.6 + clef": the brain leads, the decision model is said quietly. */
function PairName({ row }: { row: PairRow }): React.JSX.Element {
  return (
    <span className="combo-name">
      {row.brain}
      {row.quick && <span> + {row.quick}</span>}
    </span>
  )
}

/** One subscription or two in one line; the pairs they are good for unfold under it (affectUI Settings / Models). */
function PlanSetRow({ card, open, some, onToggle, disabled, onUse, onConnect }: { card: PlanCard; open: boolean; some: boolean; onToggle: () => void } & Actions): React.JSX.Element {
  const t = useT()
  const id = useId()
  const missing = card.plans.filter((plan) => !plan.ready)
  return (
    <div role="listitem" className="combo-set" data-testid={`plan-set-${card.id}`}>
      <button type="button" className="provider-select" aria-expanded={open} aria-controls={id} onClick={onToggle}>
        <span className="combo-marks">
          {card.plans.map(({ provider }) => (
            <ProviderLogo key={provider.id} id={provider.id} label={provider.label} size={28} />
          ))}
        </span>
        <span className="provider-text">
          <span className="provider-name">{card.plans.map((plan) => plan.name).join(' + ')}</span>
          <span className="provider-desc">{card.line}</span>
        </span>
        <span className="provider-side">
          {card.rows.some((row) => row.current) ? (
            <span className="provider-check">
              <IconCheck size={12} aria-hidden="true" />
              {t('session', 'comboInUse')}
            </span>
          ) : (
            // With nothing connected yet, saying so on every line tells nobody anything.
            some && missing.length > 0 && (missing.length < card.plans.length ? t('session', 'comboNeeds', { name: missing[0]!.name }) : t('session', 'modelNotConnected'))
          )}
          <IconChevronDown size={14} aria-hidden="true" />
        </span>
      </button>
      <div id={id} className="combo-pairs" hidden={!open}>
        {card.rows.map((row) => (
          <button key={row.key} type="button" className="combo-pair" disabled={disabled || !row.ready} aria-pressed={row.current} onClick={() => onUse(row)}>
            <PairName row={row} />
            <small>{row.result}</small>
            {row.current ? <IconCheck size={14} aria-hidden="true" /> : <i aria-hidden="true" />}
          </button>
        ))}
        {missing.length > 0 && (
          <div className="combo-connect">
            {missing.map((plan) => (
              <Button key={plan.provider.id} size="sm" variant="secondary" onClick={(event) => onConnect(plan.provider.id, event.currentTarget)}>
                {t('session', 'comboConnect', { name: plan.name })}
              </Button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Subscriptions worth having, by what is connected already. The first one, or the one in use, is open. */
function RecommendedPlans({ cards, ...actions }: { cards: PlanCard[] } & Actions): React.JSX.Element {
  const t = useT()
  const [chosen, setChosen] = useState<string | null>()
  const first = cards.find((card) => card.rows.some((row) => row.current)) ?? cards[0]
  const open = chosen === undefined ? first?.id : chosen
  const some = cards.some((card) => card.plans.some((plan) => plan.ready))
  return (
    <PageGroup title={t('session', 'comboPlans')} hint={t('session', 'comboPlansHint')} testId="recommended-plans">
      <div className="page-card" role="list">
        {cards.map((card) => (
          <PlanSetRow key={card.id} card={card} open={card.id === open} some={some} onToggle={() => setChosen(card.id === open ? null : card.id)} {...actions} />
        ))}
      </div>
    </PageGroup>
  )
}

/** Popular models with what is known of each: a mark, a name, where it comes from, two numbers. The row is the button. */
function RecommendedPairs({ rows, disabled, onUse, onConnect }: { rows: PairRow[] } & Actions): React.JSX.Element {
  const t = useT()
  const [all, setAll] = useState(false)
  const head = rows.slice(0, PAIRS)
  const current = rows.find((row) => row.current)
  const shown = all ? rows : current && !head.includes(current) ? [...head, current] : head
  return (
    <PageGroup title={t('session', 'comboModels')} hint={t('session', 'comboModelsHint')} testId="recommended-pairs">
      <div className="page-card combo-table">
        <table>
          <thead>
            <tr>
              <th scope="col">{t('session', 'comboColModel')}</th>
              <th scope="col" title={t('session', 'modelComboTitle')}>
                {t('session', 'comboColTime')}
              </th>
              <th scope="col" title={t('session', 'comboColScoreTitle')}>
                OSWorld 2.1
              </th>
              <th aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.key} className={cx(row.ready && disabled && 'is-off')}>
                <th scope="row">
                  <div>
                    <ProviderLogo id="" model={row.brain} label={row.brain} size={28} />
                    <div>
                      <button
                        type="button"
                        disabled={row.ready && disabled}
                        aria-pressed={row.ready ? row.current : undefined}
                        onClick={(event) => (row.ready ? onUse(row) : row.connect && onConnect(row.connect, event.currentTarget))}
                      >
                        <PairName row={row} />
                      </button>
                      <small>{row.id}</small>
                    </div>
                  </div>
                </th>
                <td title={row.ranOn && t('session', 'comboRanOn', { name: row.ranOn })}>{row.result}</td>
                <td title={row.osworld && [t('session', 'comboScoreTitle', { by: row.osworld.by }), row.osworld.part && t('session', 'comboPartOffline')].filter(Boolean).join(' · ')}>
                  {row.osworld?.score.toFixed(1)}
                </td>
                <td aria-hidden="true">{row.current ? <IconCheck size={14} /> : !row.ready && <IconPlus size={14} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!all && rows.length > shown.length && (
          <button type="button" className="combo-more" onClick={() => setAll(true)}>
            {t('session', 'comboShowPairs', { count: rows.length })}
            <IconChevronDown size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="combo-foot">{t('session', 'comboFoot')}</p>
    </PageGroup>
  )
}

/** What goes well together: one choice (with a decision model or without) over the plans and the models. */
export function Recommendations(actions: Actions): React.JSX.Element | null {
  const t = useT()
  const input = useComboInput()
  const [mode, setMode] = useState<Mode>('with')
  const cards = useMemo(() => planCards(input, mode === 'with'), [input, mode])
  const rows = useMemo(() => modelPairs(input, mode === 'with'), [input, mode])
  if (rows.length === 0) return null
  return (
    <>
      <div className="combo-bar">
        <Segmented<Mode>
          size="sm"
          value={mode}
          onChange={setMode}
          ariaLabel={t('session', 'comboModeLabel')}
          options={[
            { value: 'with', label: t('session', 'comboWith') },
            { value: 'alone', label: t('session', 'comboAlone') }
          ]}
        />
        <span>{t('session', mode === 'with' ? 'comboWithHint' : 'comboAloneHint')}</span>
      </div>
      {cards.length > 0 && <RecommendedPlans key={mode} cards={cards} {...actions} />}
      <RecommendedPairs rows={rows} {...actions} />
    </>
  )
}
