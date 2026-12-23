import { IconApps, IconClick, IconCreditCard, IconLock, IconSend, IconSquareX, IconTerminal2, IconTrash, IconTypography } from '@tabler/icons-react'
import type { ApprovalMode } from '@shared/events'
import { useLayoutEffect, useRef } from 'react'
import { useT } from '../i18n'
import { asksFirst, AUTONOMY } from '../lib/autonomy'
import { APPROVAL_MODE_KEY } from '../lib/format'
import { APPROVAL_ICON } from './session/ChatComposer'

const MODES = ['ask', 'risky-only', 'full-access'] as const satisfies readonly ApprovalMode[]
const ICON = { click: IconClick, write: IconTypography, open: IconApps, send: IconSend, terminal: IconTerminal2, close: IconSquareX, delete: IconTrash, pay: IconCreditCard }

/**
 * affectUI Autonomy Dial: three stops, and under them what Freedive really does, gliding between "On its own" and
 * "Asks first". A lock marks what asks at every stop.
 */
export function AutonomyDial({ mode: chosen, onChange }: { mode: ApprovalMode; onChange: (mode: ApprovalMode) => void }): React.JSX.Element {
  const t = useT()
  const rows = useRef<HTMLDivElement>(null)
  const were = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const now = new Map<string, number>()
    const still = document.documentElement.dataset['motion'] === 'reduced' || Boolean(rows.current?.closest('[data-motion="reduced"]'))
    for (const row of rows.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []) {
      const id = row.dataset['row']!
      now.set(id, row.offsetTop)
      const from = (were.current.get(id) ?? row.offsetTop) - row.offsetTop
      if (from && !still) row.animate?.([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
    }
    were.current = now
  }, [chosen])
  const groups = [
    { name: 'autonomyOwn', items: AUTONOMY.filter((row) => !asksFirst(row.asks, chosen)) },
    { name: 'autonomyAsks', items: AUTONOMY.filter((row) => asksFirst(row.asks, chosen)) }
  ] as const

  return (
    <div className="page-card autonomy">
      <div
        className="autonomy-tiles"
        role="radiogroup"
        aria-label={t('settings', 'askWhenLabel')}
        style={{ '--at': MODES.indexOf(chosen) } as React.CSSProperties}
        onKeyDown={(event) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
          if (!step) return
          event.preventDefault()
          const next = (MODES.indexOf(chosen) + step + 3) % 3
          onChange(MODES[next] ?? chosen)
          event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus()
        }}
      >
        <span className="autonomy-thumb" aria-hidden="true" />
        {MODES.map((mode) => (
          <button key={mode} type="button" role="radio" className="autonomy-tile" aria-checked={chosen === mode} tabIndex={chosen === mode ? 0 : -1} onClick={() => onChange(mode)}>
            {APPROVAL_ICON[mode]}
            <span>{t('session', APPROVAL_MODE_KEY[mode] as never)}</span>
          </button>
        ))}
      </div>
      <div className="autonomy-rows" ref={rows}>
        {groups.map(({ name, items }) =>
          items.length === 0 ? null : (
            <section key={name} data-testid={name}>
              <h4 className="autonomy-head">
                {t('settings', name)}
                <span className="autonomy-count">{items.length}</span>
              </h4>
              <ul>
                {items.map((row) => {
                  const Icon = ICON[row.id]
                  return (
                    <li key={row.id} className="autonomy-row" data-row={row.id}>
                      <Icon size={16} aria-hidden="true" />
                      <span>{t('settings', row.name)}</span>
                      {row.asks === 'always' && <IconLock className="autonomy-lock" size={16} role="img" aria-label={t('settings', 'autonomyLocked')} />}
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        )}
      </div>
    </div>
  )
}
