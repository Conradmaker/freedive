'use client'

import { IconCheck, IconFile } from '@tabler/icons-react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Buddy, type Mood } from '@/components/brand/Buddy'
import { Island } from '@/components/demo/Island'
import { Pointer } from '@/components/demo/Pointer'
import type { Dict } from '@/i18n'
import { useLive, useReduced } from '@/lib/hooks'

type State = 'working' | 'yours' | 'stopped'
const FILES = 8
/** Visits the files out of order, so that the pointer crosses the field. */
const ORDER = [0, 5, 2, 7, 1, 6, 3, 4]
const MOOD: Record<State, Mood> = { working: 'acting', yours: 'paused', stopped: 'rest' }

/** The rule itself, to try: moving in here takes the pointer from Freedive in the same frame, Esc twice ends it. */
export function SafetyPad({ t }: { t: Dict['safety']['pad'] }): React.JSX.Element {
  const [field, live] = useLive<HTMLDivElement>('0px', 0.4)
  const reduced = useReduced()
  const [state, setState] = useState<State>('working')
  const [done, setDone] = useState(0)
  const [esc, setEsc] = useState(0)
  const x = useMotionValue(0.5)
  const y = useMotionValue(0.5)
  const left = useTransform(x, (v) => `${v * 100}%`)
  const top = useTransform(y, (v) => `${v * 100}%`)
  const back = useRef<ReturnType<typeof setTimeout>>(undefined)
  const escAt = useRef(0)
  const runs = useRef<Array<{ stop: () => void }>>([])
  /** Not with the next render: in the event itself. */
  const halt = useCallback(() => {
    for (const run of runs.current) run.stop()
  }, [])

  // One file at a time: over to it, a press, the next. Whatever ends this effect stops the pointer where it is.
  useEffect(() => {
    if (state !== 'working' || !live || reduced) return
    if (done >= FILES) {
      const timer = setTimeout(() => setDone(0), 1500)
      return () => clearTimeout(timer)
    }
    const box = field.current?.getBoundingClientRect()
    const file = field.current?.querySelectorAll('.pad-file')[ORDER[done]!]?.getBoundingClientRect()
    if (!box || !file) return
    const ease = [0.5, 0.02, 0.2, 1] as const
    runs.current = [
      animate(x, (file.left + file.width * 0.5 - box.left) / box.width, { duration: 0.85, ease }),
      animate(y, (file.top + file.height * 0.55 - box.top) / box.height, { duration: 0.85, ease: [0.32, 0.72, 0.24, 1] })
    ]
    const timer = setTimeout(() => setDone((n) => n + 1), 1050)
    return () => {
      halt()
      clearTimeout(timer)
    }
  }, [state, live, reduced, done, field, x, y, halt])

  const take = useCallback(() => {
    halt()
    clearTimeout(back.current)
    setState((s) => (s === 'stopped' ? s : 'yours'))
    back.current = setTimeout(() => setState((s) => (s === 'yours' ? 'working' : s)), 1400)
  }, [halt])

  const press = useCallback(() => {
    const now = performance.now()
    const second = now - escAt.current < 900
    escAt.current = second ? 0 : now
    setEsc(second ? 2 : 1)
    if (second) {
      halt()
      clearTimeout(back.current)
      setState('stopped')
    }
  }, [halt])

  useEffect(() => {
    if (!esc) return
    const timer = setTimeout(() => setEsc(0), 700)
    return () => clearTimeout(timer)
  }, [esc])

  useEffect(() => {
    if (!live) return
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.repeat && !event.defaultPrevented) press()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [live, press])

  useEffect(() => () => clearTimeout(back.current), [])

  const text = { working: t.working, yours: t.yours, stopped: t.stopped }[state]
  return (
    <div className="pad" data-state={state}>
      <div ref={field} className="pad-field" onPointerMove={take} onPointerDown={take}>
        <div className="pad-isle">
          <Buddy mood={MOOD[state]} size={68} className="z-1 -mb-2" />
          <Island line={{ id: state, text, mark: state === 'working' ? 'press' : 'hand', busy: state === 'working' }} />
        </div>
        <div className="pad-files" aria-hidden="true">
          {Array.from({ length: FILES }, (_, i) => (
            <span key={i} className="pad-file" data-on={ORDER.indexOf(i) < done ? '' : undefined}>
              <IconFile size={26} stroke={1.4} />
              <IconCheck size={14} stroke={3} className="pad-tick" />
            </span>
          ))}
        </div>
        <motion.span className="pad-pointer" style={{ left, top }} aria-hidden="true">
          <Pointer tone={state === 'working' ? 'agent' : 'quiet'} />
        </motion.span>
      </div>
      <div className="pad-foot">
        <p aria-live="polite">
          <span className="pad-mouse">{state === 'yours' ? t.back : t.hint}</span>
          <span className="pad-touch">{state === 'yours' ? t.back : t.hintTouch}</span>
        </p>
        <div className="flex items-center gap-2">
          {state === 'stopped' ? (
            <button
              type="button"
              className="pad-again"
              onClick={() => {
                setDone(0)
                setState('working')
              }}
            >
              {t.again}
            </button>
          ) : (
            <button type="button" className="flex gap-1.5 rounded-lg p-1" onClick={press}>
              <span className="key" data-down={esc >= 1 ? '' : undefined}>
                esc
              </span>
              <span className="key" data-down={esc >= 2 ? '' : undefined}>
                esc
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
