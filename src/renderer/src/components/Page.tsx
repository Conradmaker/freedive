import { useId, type ReactNode, type Ref } from 'react'
import { cx } from './ui'

/**
 * The page every tool screen shares (affectUI Settings / Models): one 760px column, a 24px title with one line under it,
 * then groups. Each group is a 14/500 head over a white card of rows. Styles: styles/page.css.
 */
export function Page({
  title,
  badge,
  subtitle,
  action,
  className,
  children
}: {
  title: string
  badge?: ReactNode
  subtitle?: string
  action?: ReactNode
  className?: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <div className="screen">
      <div className={cx('screen-body page-body', className)}>
        <header className="page-head">
          <div>
            <h1 className="screen-title">
              {title}
              {badge}
            </h1>
            {subtitle && <p className="screen-subtitle">{subtitle}</p>}
          </div>
          {action}
        </header>
        {children}
      </div>
    </div>
  )
}

/**
 * One row of a card (affectUI Settings, 60px): a name with one line under it, its control at the end. `stack` puts a
 * wide control below instead.
 */
export function PageRow({
  label,
  hint,
  stack = false,
  live = false,
  testId,
  children
}: {
  label: ReactNode
  hint?: ReactNode
  stack?: boolean
  /** The hint changes with what the control did, and is read out. */
  live?: boolean
  testId?: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <div className={cx('page-row', stack && 'is-stacked')} data-testid={testId}>
      <div className="page-row-text">
        <b>{label}</b>
        {hint && <span aria-live={live ? 'polite' : undefined}>{hint}</span>}
      </div>
      {children}
    </div>
  )
}

export function PageGroup({
  title,
  hint,
  sub,
  aside,
  sectionRef,
  className,
  testId,
  children
}: {
  title: string
  /** A few muted words after the title. */
  hint?: ReactNode
  /** One line under the title, when the group has no other place to say it. */
  sub?: ReactNode
  /** One quiet action at the far end of the head. */
  aside?: ReactNode
  sectionRef?: Ref<HTMLElement>
  className?: string
  testId?: string
  children?: ReactNode
}): React.JSX.Element {
  const id = useId()
  return (
    <section ref={sectionRef} className={cx('page-group', className)} aria-labelledby={id} data-testid={testId}>
      <div className="page-group-head">
        <div className="page-group-title">
          <h2 id={id}>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {hint && <span>{hint}</span>}
        {aside && <div className="page-group-aside">{aside}</div>}
      </div>
      {children}
    </section>
  )
}
