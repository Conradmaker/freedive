import { IconArrowRight, IconCheck, IconSparkles } from '@tabler/icons-react'
import { useMemo } from 'react'
import { useT } from '../i18n'
import { comboHighlight, modelPairs, type PairRow } from '../lib/model-combos'
import { useComboInput } from '../lib/use-combos'
import { useAppStore } from '../store/app-store'
import { useSaveModel } from './ModelSwitcher'
import { ProviderLogo } from './ProviderLogo'
import { Button, cx } from './ui'

/** A thin bar from zero: how much of `max` it is. The number always stands beside it. */
export function Meter({ value, max, strong = false }: { value: number; max: number; strong?: boolean }): React.JSX.Element {
  return (
    <span className={cx('rec-meter', strong && 'is-strong')} aria-hidden="true">
      <i style={{ width: `${Math.max(2, (100 * value) / max)}%` }} />
    </span>
  )
}

/** "Claude Sonnet 5.6 + clef": the brain leads, the decision model is said quietly. */
export function PairName({ row }: { row: Pick<PairRow, 'brain' | 'quick'> }): React.JSX.Element {
  return (
    <span className="rec-name">
      {row.brain}
      {row.quick && <> <span>+ {row.quick}</span></>}
    </span>
  )
}

/** Sets the main model and the quick click at once; then it says that they are in use, and keeps the focus. */
export function UseButton({ row, disabled }: { row: PairRow; disabled: boolean }): React.JSX.Element {
  const t = useT()
  const save = useSaveModel()
  const label = t('session', row.current ? 'comboInUse' : 'comboUse')
  return (
    <Button
      size="sm"
      variant={row.current ? 'ghost' : 'secondary'}
      className={cx('rec-use', row.current && 'is-current')}
      icon={row.current ? <IconCheck size={14} aria-hidden="true" /> : undefined}
      aria-pressed={row.current}
      aria-label={`${label}: ${row.name}`}
      title={disabled ? t('session', 'modelRunning') : undefined}
      disabled={disabled}
      onClick={() => {
        if (!row.current) void save(row)
      }}
    >
      {label}
    </Button>
  )
}

/** So many models are compared on the card: the quickest, and the one it speaks of. */
const COMPARED = 4

/**
 * The way from Models to the recommendations (affectUI Latency Range: a tinted frame with a title and "Open", a white
 * card with one thing to say and a small chart): what fits this person best, and how quick it is among the others.
 */
export function RecommendedCard({ disabled }: { disabled: boolean }): React.JSX.Element | null {
  const t = useT()
  const input = useComboInput()
  const setScreen = useAppStore((state) => state.setScreen)
  const highlight = useMemo(() => comboHighlight(input), [input])
  const quickest = useMemo(() => {
    const timed = modelPairs(input)
      .filter((row) => row.errands)
      .sort((a, b) => a.errands!.seconds - b.errands!.seconds)
    const own = highlight && highlight.kind !== 'start' ? highlight.row : undefined
    const head = timed.slice(0, COMPARED)
    // Its own time, in its place among the quickest.
    return own?.errands && !head.some((row) => row.brain === own.brain) ? [...head.slice(0, COMPARED - 1), own] : head
  }, [highlight, input])
  if (!highlight) return null
  const row = highlight.kind === 'start' ? undefined : highlight.row
  const most = Math.max(...quickest.map((one) => one.errands!.seconds))
  return (
    <section className="rec-card" aria-label={t('common', 'recommended')} data-testid="recommended-card">
      <div className="rec-card-head">
        <span className="rec-card-icon">
          <IconSparkles size={16} aria-hidden="true" />
        </span>
        <h2>{t('common', 'recommended')}</h2>
        <Button size="sm" variant="secondary" iconRight={<IconArrowRight size={14} aria-hidden="true" />} onClick={() => setScreen('recommended')} data-testid="open-recommended">
          {t('session', 'comboSeeAll')}
        </Button>
      </div>
      <div className="rec-card-body">
        <div className="rec-card-say">
          <small>{t('session', highlight.kind === 'current' ? 'comboCurrent' : highlight.kind === 'best' ? 'comboBest' : 'comboStart')}</small>
          {row ? (
            <>
              <strong>{row.brain}</strong>
              {row.quick && <span>+ {row.quick}</span>}
              {!row.current && <UseButton row={row} disabled={disabled} />}
            </>
          ) : (
            highlight.kind === 'start' && (
              <>
                <strong>{highlight.card.plans.map((plan) => plan.name).join(' + ')}</strong>
                <span>{highlight.card.line}</span>
              </>
            )
          )}
        </div>
        <div className="rec-card-chart">
          <small>{t('session', 'comboColTime')}</small>
          <ul>
            {quickest.map((one) => (
              <li key={one.key} className={cx(one.brain === row?.brain && 'is-own')}>
                <ProviderLogo id="" model={one.brain} label={one.brain} size={16} bare />
                <span>{one.brain}</span>
                <Meter value={one.errands!.seconds} max={most} strong={one.brain === row?.brain} />
                <b>{t('session', 'comboSeconds', { seconds: one.errands!.seconds.toFixed(1) })}</b>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
