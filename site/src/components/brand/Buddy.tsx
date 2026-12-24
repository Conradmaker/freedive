'use client'

import { useEffect, useId, useRef, type CSSProperties } from 'react'
import { cx } from '@/lib/cx'
import { POSES } from './poses'

export type Mood = 'rest' | 'listening' | 'thinking' | 'acting' | 'speaking' | 'asking' | 'paused' | 'done' | 'error'

const POSE: Record<Mood, keyof typeof POSES> = {
  rest: 'rest',
  listening: 'swell',
  thinking: 'rest',
  acting: 'rest',
  speaking: 'swell',
  asking: 'swell',
  paused: 'tuck',
  done: 'swell',
  error: 'tuck'
}

/**
 * Freedive's cloud, drawn as in the app (its styles are the app's buddy.css).
 * @param look   where it looks, -1..1 each way
 * @param follow looks at the visitor's pointer instead
 */
export function Buddy({
  mood = 'rest',
  look,
  follow = false,
  size = 72,
  className
}: {
  mood?: Mood
  look?: { x: number; y: number }
  follow?: boolean
  size?: number
  className?: string
}): React.JSX.Element {
  const id = useId()
  const root = useRef<HTMLSpanElement>(null)
  const url = (name: string): string => `url(#${id}${name})`
  const pose = { d: `path('${POSES[POSE[mood]]}')` } as CSSProperties

  useEffect(() => {
    if (!follow) return
    let frame = 0
    const turn = (event: PointerEvent): void => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = root.current
        if (!el) return
        const box = el.getBoundingClientRect()
        const dx = event.clientX - (box.left + box.width / 2)
        const dy = event.clientY - (box.top + box.height / 2)
        const far = Math.max(1, Math.hypot(dx, dy) / 260)
        el.style.setProperty('--buddy-x', String(Math.max(-1, Math.min(1, dx / 260 / far))))
        el.style.setProperty('--buddy-y', String(Math.max(-1, Math.min(1, dy / 260 / far))))
      })
    }
    window.addEventListener('pointermove', turn, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', turn)
    }
  }, [follow])

  const gaze: Record<string, string> = follow ? {} : { '--buddy-x': (look?.x ?? 0).toFixed(2), '--buddy-y': (look?.y ?? 0).toFixed(2) }
  return (
    <span ref={root} className={cx('buddy', className)} data-mood={mood} aria-hidden="true" style={{ width: size, height: size, ...({ '--buddy-level': 0, ...gaze } as CSSProperties) }}>
      <svg viewBox="0 0 120 120" width={size} height={size} overflow="visible">
        <defs>
          <radialGradient id={`${id}core`} cx="0.5" cy="0.6" r="0.6">
            <stop offset="0.05" className="buddy-core" />
            <stop offset="0.6" className="buddy-mid" />
            <stop offset="1" className="buddy-edge" />
          </radialGradient>
          <filter id={`${id}rim`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.8" />
          </filter>
          <filter id={`${id}shine`} x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
          <clipPath id={`${id}clip`}>
            <path className="buddy-shape" d={POSES[POSE[mood]]} style={pose} />
          </clipPath>
        </defs>
        <g className="buddy-float">
          <g className="buddy-body">
            <path className="buddy-shape" d={POSES[POSE[mood]]} style={pose} fill={url('core')} />
            <g clipPath={url('clip')}>
              <ellipse className="buddy-shine" cx="52" cy="28" rx="21" ry="9" filter={url('shine')} />
              <path className="buddy-shape buddy-rim" d={POSES[POSE[mood]]} style={pose} filter={url('rim')} />
            </g>
          </g>
          <g className="buddy-face">
            <g className="buddy-eyes">
              <rect className="buddy-eye" x="43" y="50" width="11" height="21" rx="5.5" />
              <rect className="buddy-eye" x="66" y="50" width="11" height="21" rx="5.5" />
            </g>
            <path className="buddy-line is-glad" d="M41.5 63.5Q48.5 52 55.5 63.5M64.5 63.5Q71.5 52 78.5 63.5" />
            <path className="buddy-line is-sorry" d="M42.5 54L54 60.5L42.5 67M77.5 54L66 60.5L77.5 67" />
            <path className="buddy-line is-shut" d="M42 61Q48.5 66.5 55 61M65 61Q71.5 66.5 78 61" />
            <ellipse className="buddy-mouth" cx="60" cy="79" rx="5" ry="4" />
          </g>
        </g>
      </svg>
    </span>
  )
}
