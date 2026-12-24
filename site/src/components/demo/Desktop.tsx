import { IconArchive, IconCornerUpLeft, IconSearch, IconTrash } from '@tabler/icons-react'
import type { Dict } from '@/i18n'
import { cx } from '@/lib/cx'
import type { Scene } from './script'

function Lights(): React.JSX.Element {
  return (
    <span className="flex gap-1.5">
      <i className="size-2.5 rounded-full bg-[#ff5f57]" />
      <i className="size-2.5 rounded-full bg-[#febc2e]" />
      <i className="size-2.5 rounded-full bg-[#28c840]" />
    </span>
  )
}

export function MailWindow({ t, scene, reply }: { t: Dict['demo']['mail']; scene: Scene; reply: string }): React.JSX.Element {
  const rows = [{ from: t.from, initial: t.initial, subject: t.subject, preview: t.preview }, ...t.others]
  return (
    <div className="win win-mail" data-front={scene.front === 'mail' ? '' : undefined}>
      <div className="win-bar">
        <Lights />
        <b>{t.app}</b>
        <span className="ml-auto flex items-center gap-1 text-muted">
          <i className="win-tool" data-t="archive">
            <IconArchive size={16} />
          </i>
          <i className="win-tool">
            <IconTrash size={16} />
          </i>
          <i className="win-tool">
            <IconCornerUpLeft size={16} />
          </i>
          <i className="win-tool win-wide">
            <IconSearch size={16} />
          </i>
        </span>
      </div>
      <div className="mail">
        <ul className="mail-list">
          {rows.map((row, i) => (
            <li key={row.from} className="mail-row" data-on={i === 0 && scene.open ? '' : undefined} data-t={i === 0 ? 'row' : undefined}>
              <span className="avatar" data-tone={i}>
                {row.initial}
              </span>
              <span className="min-w-0">
                <b>{row.from}</b>
                <em>{row.subject}</em>
                <small>{row.preview}</small>
              </span>
            </li>
          ))}
        </ul>
        <div className="mail-pane">
          {scene.open ? (
            <div className="mail-open">
              <h4>{t.subject}</h4>
              <p className="mail-from">{t.from}</p>
              <p className="mail-body">
                {t.body[0]}
                <br />
                {t.body[1]} <mark>{t.body[2]}</mark> {t.body[3]}
              </p>
              <div className="mail-reply" data-on={reply || scene.sent ? '' : undefined} data-sent={scene.sent ? '' : undefined}>
                <span data-t="field" className={cx('mail-field', reply && !scene.sent && 'caret')}>
                  {reply || t.reply}
                </span>
                <span className="mail-send" data-t="send">
                  {scene.sent ? t.sent : t.send}
                </span>
              </div>
            </div>
          ) : (
            <div className="mail-empty">
              <i />
              <i />
              <i />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Which day and which part of it (in % of the day's height) is taken already. */
const BUSY = [
  { day: 0, top: 8, height: 14 },
  { day: 2, top: 30, height: 24 },
  { day: 4, top: 62, height: 18 }
] as const

export function CalendarWindow({ t, scene }: { t: Dict['demo']['cal']; scene: Scene }): React.JSX.Element {
  return (
    <div className="win win-cal" data-front={scene.front === 'cal' ? '' : undefined}>
      <div className="win-bar">
        <Lights />
        <b>{t.app}</b>
      </div>
      <div className="cal">
        {t.days.map((day, i) => (
          <div key={day} className="cal-day" data-today={i === 1 ? '' : undefined}>
            <b>{day}</b>
            <div className="cal-lane">
              {BUSY.map((slot, n) =>
                slot.day === i ? (
                  <span key={n} className="cal-busy" style={{ top: `${slot.top}%`, height: `${slot.height}%` }}>
                    {t.busy[n]}
                  </span>
                ) : null
              )}
              {i === 3 && (
                <span className="cal-slot" data-t="slot" data-on={scene.event ? '' : undefined}>
                  <span className="cal-event">
                    <b>{t.event}</b>
                    <small>{t.time}</small>
                  </span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
