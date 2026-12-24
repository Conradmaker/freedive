'use client'

import { IconApps, IconCheck, IconClick, IconCursorText, IconEye, IconHandStop } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '@/lib/cx'
import type { Mark } from './script'

const MARKS = {
  press: [IconClick, '#1090ff'],
  write: [IconCursorText, '#f0862a'],
  open: [IconApps, '#12a58c'],
  good: [IconCheck, 'var(--aui-success)'],
  look: [IconEye, 'var(--aui-muted)'],
  hand: [IconHandStop, 'var(--aui-muted)']
} as const

export function StepMark({ mark, size = 16 }: { mark: Mark; size?: number }): React.JSX.Element {
  const [Icon, color] = MARKS[mark]
  return <Icon size={size} color={color} className="flex-none" aria-hidden="true" />
}

export function VoiceBars({ count = 7 }: { count?: number }): React.JSX.Element {
  return (
    <span className="voice" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ animationDelay: `${(i * 137) % 700}ms`, animationDuration: `${620 + ((i * 83) % 340)}ms` }} />
      ))}
    </span>
  )
}

export interface Line {
  /** A new id melts the old line into the new one; under the same id the words change in place. */
  id: string
  text: string
  mark?: Mark
  voice?: boolean
  busy?: boolean
}

function Words({ line, gone = false }: { line: Line; gone?: boolean }): React.JSX.Element {
  return (
    <span className={cx('isle-line', gone && 'is-gone', line.voice && 'is-live')} aria-hidden={gone || undefined}>
      {line.voice ? <VoiceBars /> : line.mark ? <StepMark mark={line.mark} /> : null}
      <span className={cx('isle-text', line.busy && 'shimmer')} data-text={line.text}>
        {line.text || '\u00a0'}
      </span>
    </span>
  )
}

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/**
 * The app's panel: one surface that grows around what is in it with a small overshoot, a line of status or a whole card
 * (src/renderer/src/components/island/).
 */
export function Island({ line, card, className }: { line: Line; card?: ReactNode; className?: string }): React.JSX.Element {
  const inside = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number }>()
  const [old, setOld] = useState<Line | null>(null)
  const before = useRef(line)

  useEffect(() => {
    const was = before.current
    before.current = line
    if (was.id === line.id) return
    setOld(was)
    const timer = setTimeout(() => setOld(null), 260)
    return () => clearTimeout(timer)
  }, [line])

  useIsoLayout(() => {
    const el = inside.current
    if (!el) return
    const read = (): void => setSize({ width: el.offsetWidth, height: el.offsetHeight })
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div className={cx('isle', className)} data-card={card ? '' : undefined} data-live={line.voice ? '' : undefined} style={size}>
      <div ref={inside} className="isle-in">
        {card ?? (
          <div className="isle-pill">
            {old && old.id !== line.id && <Words key={`old-${old.id}`} line={old} gone />}
            <Words key={line.id} line={line} />
          </div>
        )}
      </div>
    </div>
  )
}
