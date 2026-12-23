import {
  IconArrowUpRight,
  IconCheck,
  IconAlertCircle,
  IconChevronRight,
  IconClock,
  IconListCheck,
  IconMessageCircle,
  IconRotateClockwise,
  IconSearch,
  IconTrash
} from '@tabler/icons-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { RunRecord, RunStep } from '@shared/runs'
import { getBridge } from '../bridge'
import { Button, CloseButton, EmptyState, IconButton } from '../components/ui'
import { TextField } from '../affectui/TextField'
import { useI18n, useOptionalT, useT, type LooseT } from '../i18n'
import { describeAction, formatDuration, formatElapsed } from '../lib/format'
import { reuseRequest } from '../lib/recall'
import { errorKey, localizeSessionText } from '../lib/session-text'
import { useAppStore } from '../store/app-store'
import { openSettings } from '../store/settings-section'

type Filter = 'all' | 'own' | 'allowed' | 'missed'
/** `asked` ended with a question to you: that is an answer, not a failure. */
const missed = (run: RunRecord): boolean => run.end === 'failed' || run.end === 'stopped'
const IN: Record<Filter, (run: RunRecord) => boolean> = {
  all: () => true,
  own: (run) => run.allowed === 0 && !missed(run),
  allowed: (run) => run.allowed > 0,
  missed
}
const FILTERS = Object.keys(IN) as Filter[]

const icons = new Map<string, string | null>()
/** The app's own icon, as in affectUI Agent / Activity; its first letter where there is none, a bubble when no app was used. */
function AppIcon({ name }: { name?: string }): React.JSX.Element {
  const [url, setUrl] = useState(name ? icons.get(name) : null)
  useEffect(() => {
    if (!name) return setUrl(null)
    const known = icons.get(name)
    setUrl(known)
    if (known !== undefined) return
    let gone = false
    void getBridge()
      .invoke('apps.icon', name)
      .catch(() => null)
      .then((found) => {
        icons.set(name, found)
        if (!gone) setUrl(found)
      })
    return () => {
      gone = true
    }
  }, [name])
  return (
    <span className="run-app" data-own={Boolean(url) || undefined} aria-hidden="true">
      {url ? <img src={url} alt="" /> : name ? [...name][0] : <IconMessageCircle size={14} />}
    </span>
  )
}

const midnight = (at: number): number => new Date(at).setHours(0, 0, 0, 0)

function dayName(day: number, locale: string): string {
  const ago = Math.round((midnight(Date.now()) - day) / 86_400_000)
  const name =
    ago < 2
      ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-ago, 'day')
      : new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(day)
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)
}

function stepName(step: RunStep, t: LooseT): string {
  return step.chars === undefined ? describeAction(step.action, t as never) : t('session', 'activityTypeCount', { count: step.chars })
}

/** Who let it: a blue dot when it went ahead by itself, amber when you were asked. */
function Leave({ run }: { run: RunRecord }): React.JSX.Element {
  const t = useT()
  return (
    <span className="run-leave" data-asked={run.allowed > 0 || undefined}>
      {t('activity', run.allowed > 0 ? 'allowed' : 'own')}
    </span>
  )
}

/** affectUI Agent / Run Detail: where the time went. What was neither done nor waited for is looking and thinking. */
function RunTime({ run }: { run: RunRecord }): React.JSX.Element | null {
  const t = useT()
  if (run.ms < 1000 || !run.steps.some((step) => step.to !== undefined)) return null
  const doing = Math.min(run.ms, run.steps.reduce((sum, step) => sum + (step.to ?? 0) - (step.from ?? 0), 0))
  const waited = Math.min(run.ms - doing, run.waited ?? 0)
  const parts = [
    { name: 'thinking', ms: run.ms - doing - waited },
    { name: 'doing', ms: doing },
    { name: 'waiting', ms: waited }
  ] as const
  return (
    <div className="run-time" data-testid="run-time">
      <div className="run-time-bar" aria-hidden="true">
        {parts.map((part) => part.ms > 0 && <i key={part.name} data-part={part.name} style={{ flexGrow: part.ms }} />)}
      </div>
      <dl>
        {parts.map((part) => part.ms > 0 && (
          <div key={part.name}>
            <dt data-part={part.name}>{t('activity', part.name)}</dt>
            <dd>{formatDuration(part.ms)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function Details({ run, onClose, onAgain, onForget }: { run: RunRecord; onClose: () => void; onAgain: () => void; onForget: () => void }): React.JSX.Element {
  const t = useT()
  const loose = useOptionalT()
  const { locale } = useI18n()
  const code = errorKey(run.error)
  const said = localizeSessionText(run.result, (key, params) => loose('session', key, params))
  const result = said ?? (code ? loose('errors', code) : undefined)
  const rows = [
    { name: t('activity', 'when'), icon: <IconClock size={14} />, value: new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(run.at) },
    { name: t('activity', 'took'), icon: <IconListCheck size={14} />, value: run.ms < 1000 ? formatDuration(run.ms) : formatElapsed(run.ms) }
  ]
  const lasted = run.steps.map((step, index) => (step.to ?? 0) - (run.steps[index - 1]?.to ?? 0))
  const slowest = lasted.indexOf(Math.max(...lasted))
  return (
    <aside className="run-details" aria-label={t('activity', 'details')} data-testid="run-details">
      <div className="run-details-bar">
        <IconButton label={t('activity', 'forget')} variant="ghost" size="md" onClick={onForget} data-testid="run-forget">
          <IconTrash size={16} aria-hidden="true" />
        </IconButton>
        <CloseButton onClick={onClose} label={t('common', 'close')} />
      </div>
      <div className="run-details-body">
        <header className="run-details-head">
          <AppIcon name={run.apps[0]} />
          <div>
            <h2>{run.request}</h2>
            {run.apps.length > 0 && <p>{run.apps.join(', ')}</p>}
          </div>
        </header>
        <dl className="details-rows">
          {rows.map((row) => (
            <div className="details-row" key={row.name}>
              <dt>
                <span className="details-row-mark" aria-hidden="true">
                  {row.icon}
                </span>
                {row.name}
              </dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        {(result || missed(run)) && (
          <section className="run-part">
            <h3>{t('activity', 'result')}</h3>
            <p className="run-result" data-missed={missed(run) || undefined}>
              {result ?? t('session', run.end === 'failed' ? 'statusError' : 'doneStopped')}
            </p>
          </section>
        )}
        <section className="run-part">
          <h3>{t('activity', 'did')}</h3>
          {run.steps.length === 0 ? (
            <p className="details-none">{t('activity', 'didNothing')}</p>
          ) : (
            <>
            <RunTime run={run} />
            <ol className="details-steps">
              {run.steps.map((step, index) => (
                <li key={index} data-status={step.missed ? 'error' : 'done'} data-missed={step.missed} data-slowest={(run.steps.length > 1 && index === slowest) || undefined}>
                  <span className="details-step-mark" aria-hidden="true">
                    {step.missed ? <IconAlertCircle size={16} /> : <IconCheck size={10} stroke={3} />}
                  </span>
                  <span className="run-step">
                    {stepName(step, loose)}
                    {step.missed && <span className="sr-only"> · {t('session', 'statusError')}</span>}
                    {step.to !== undefined && step.from !== undefined && run.ms >= 1000 && (
                      <span className="run-axis" aria-hidden="true">
                        <i style={{ left: `${(Math.min(step.from, run.ms) / run.ms) * 100}%`, width: `${(Math.max(0, Math.min(step.to, run.ms) - step.from) / run.ms) * 100}%` }} />
                      </span>
                    )}
                  </span>
                  {/* From the step before to this one done: what you waited for it. */}
                  {step.to !== undefined && <span className="run-step-time">{formatDuration(lasted[index]!)}</span>}
                </li>
              ))}
            </ol>
            </>
          )}
        </section>
        <section className="run-part">
          <h3>{t('activity', 'leave')}</h3>
          <div className="run-card">
            <Leave run={run} />
            <p>
              {run.allowed + run.refused === 0
                ? t('activity', 'askedNothing')
                : [run.allowed > 0 && t('activity', 'allowedCount', { count: run.allowed }), run.refused > 0 && t('activity', 'refusedCount', { count: run.refused })].filter(Boolean).join(' · ')}
            </p>
            <button type="button" className="run-link" onClick={() => openSettings('safety')}>
              {t('activity', 'whenToAsk')}
              <IconChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </section>
        <Button variant="secondary" size="md" className="run-again" icon={<IconRotateClockwise size={14} aria-hidden="true" />} onClick={onAgain} data-testid="run-again">
          {t('activity', 'again')}
        </Button>
      </div>
    </aside>
  )
}

/** What Freedive did, request by request, under the day it was asked (affectUI Agent / Activity). */
export function ActivityScreen(): React.JSX.Element {
  const t = useT()
  const { locale } = useI18n()
  const setScreen = useAppStore((state) => state.setScreen)
  const phase = useAppStore((state) => state.phase)
  const [runs, setRuns] = useState<RunRecord[]>()
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string>()

  const load = useCallback(() => {
    void getBridge()
      .invoke('runs.list')
      .then(setRuns)
      .catch(() => setRuns([]))
  }, [])
  // A request that ends while this is open joins the list.
  useEffect(load, [load, phase])

  const found = useMemo(() => {
    const words = query.normalize('NFC').toLocaleLowerCase().split(/\s+/).filter(Boolean)
    return (runs ?? []).filter((run) => {
      const text = [run.request, run.result ?? '', ...run.apps].join(' ').normalize('NFC').toLocaleLowerCase()
      return words.every((word) => text.includes(word))
    })
  }, [runs, query])
  const shown = useMemo(() => found.filter(IN[filter]), [found, filter])
  const days = useMemo(() => {
    const groups = new Map<number, RunRecord[]>()
    for (const run of shown) groups.set(midnight(run.at), [...(groups.get(midnight(run.at)) ?? []), run])
    return [...groups]
  }, [shown])
  const open = shown.find((run) => run.id === picked)
  const clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

  useEffect(() => {
    if (!picked) return
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setPicked(undefined)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [picked])

  const again = (run: RunRecord): void => {
    setScreen('session')
    reuseRequest(run.request)
  }
  const forget = (run: RunRecord): void => {
    setPicked(undefined)
    setRuns((list) => list?.filter((one) => one.id !== run.id))
    void getBridge().invoke('runs.forget', run.id)
  }

  return (
    <div className="runs" data-open={open ? true : undefined} data-testid="activity-screen">
      <div className="runs-main">
        <header className="session-header runs-header">
          <h1 className="screen-title">
            <IconListCheck size={16} aria-hidden="true" />
            {t('common', 'activity')}
          </h1>
          {runs !== undefined && runs.length > 0 && (
            <>
              <div className="runs-filter" role="group" aria-label={t('activity', 'filter')}>
                {FILTERS.map((one) => (
                  <button key={one} type="button" aria-pressed={filter === one} onClick={() => setFilter(one)} data-testid={`runs-${one}`}>
                    {t('activity', one)}
                    <span>{found.filter(IN[one]).length}</span>
                  </button>
                ))}
              </div>
              <div className="models-search runs-search">
                <IconSearch size={14} aria-hidden="true" />
                <TextField className="fd-text-input" value={query} placeholder={t('common', 'search')} aria-label={t('activity', 'search')} onChange={(event) => setQuery(event.target.value)} spellCheck={false} data-testid="runs-search" />
              </div>
            </>
          )}
        </header>
        <div className="runs-list">
          {runs !== undefined && shown.length === 0 && (
            <EmptyState
              bare
              icon={<IconListCheck size={20} aria-hidden="true" />}
              title={t('activity', runs.length === 0 ? 'emptyTitle' : 'noMatch')}
              description={runs.length === 0 ? t('activity', 'emptyText') : undefined}
            />
          )}
          {days.map(([day, list]) => (
            <section key={day} aria-labelledby={`day-${day}`}>
              <h2 className="runs-day" id={`day-${day}`}>
                {dayName(day, locale)}
                <span>{list.length}</span>
              </h2>
              <ul>
                {list.map((run) => (
                  <li key={run.id} className="run-row" data-open={run.id === picked || undefined} data-testid="run-row">
                    <button type="button" className="run-pick" aria-expanded={run.id === picked} onClick={() => setPicked(run.id === picked ? undefined : run.id)}>
                      <time dateTime={new Date(run.at).toISOString()}>{clock.format(run.at)}</time>
                      <AppIcon name={run.apps[0]} />
                      <span className="run-text">
                        <b>{run.request}</b>
                        <span>
                          {missed(run) ? (
                            <span className="run-leave" data-end={run.end}>
                              {t('session', run.end === 'failed' ? 'statusError' : 'doneStopped')}
                            </span>
                          ) : (
                            <Leave run={run} />
                          )}
                          {run.apps.length > 0 && <i>{run.apps.join(', ')}</i>}
                          {run.steps.length > 0 && <i>{t('session', 'stepsDone', { count: run.steps.length })}</i>}
                          {run.ms >= 1000 && <i>{formatElapsed(run.ms)}</i>}
                        </span>
                      </span>
                    </button>
                    <Button variant="ghost" size="sm" className="run-row-again" icon={<IconArrowUpRight size={14} aria-hidden="true" />} onClick={() => again(run)} aria-label={`${t('activity', 'again')}: ${run.request}`}>
                      {t('activity', 'again')}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {open && <Details key={open.id} run={open} onClose={() => setPicked(undefined)} onAgain={() => again(open)} onForget={() => forget(open)} />}
    </div>
  )
}
