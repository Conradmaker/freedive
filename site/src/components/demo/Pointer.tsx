import { cx } from '@/lib/cx'

/** Freedive's own pointer: not the visitor's, and it never pretends to be. */
export function Pointer({ className, tone = 'agent' }: { className?: string; tone?: 'agent' | 'quiet' }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" className={cx('pointer', className)} data-tone={tone} aria-hidden="true">
      <path d="M5.2 3.6c-.9-.4-1.8.5-1.4 1.4l6 14.6c.4 1 1.8.9 2.1-.1l1.5-5a1.5 1.5 0 0 1 1-1l5-1.5c1-.3 1.1-1.7.1-2.1L5.2 3.6Z" />
    </svg>
  )
}
