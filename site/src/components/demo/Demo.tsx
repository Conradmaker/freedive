'use client'

import { IconPlayerPauseFilled, IconPlayerPlayFilled } from '@tabler/icons-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties } from 'react'
import { Buddy } from '@/components/brand/Buddy'
import { Mark as Symbol } from '@/components/brand/Logo'
import type { Dict } from '@/i18n'
import { useLive, useReduced, useTyped } from '@/lib/hooks'
import { CalendarWindow, MailWindow } from './Desktop'
import { Island, type Line } from './Island'
import { Pointer } from './Pointer'
import { sceneAt, script, targetAt, type Answer } from './script'

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** Freedive at work on a drawn desktop: three requests, one after the other. The visitor answers the question in the second. */
export function Demo({ t }: { t: Dict['demo'] }): React.JSX.Element {
  const reduced = useReduced()
  const [stage, live] = useLive<HTMLDivElement>('0px', 0.05)
  const [state, setState] = useState<{ tab: number; index: number; run: number; answer: Answer }>({ tab: 0, index: 0, run: 0, answer: null })
  // null: nobody pressed play or pause yet, so it plays unless the system asks for less motion.
  const [wish, setWish] = useState<boolean | null>(null)
  const [stopped, setStopped] = useState(false)
  /** The pointer is on the question: it waits for the answer. */
  const [held, setHeld] = useState(false)
  const playing = (wish ?? !reduced) && !stopped
  const running = playing && live && !held

  const { start, frames } = useMemo(() => script(t, state.tab, state.answer), [t, state.tab, state.answer])
  const index = reduced && wish === null ? frames.length - 1 : Math.min(state.index, frames.length - 1)
  const frame = frames[index]!
  const scene = sceneAt(start, frames, index)
  const target = targetAt(frames, index)

  const begin = useCallback((tab: number) => {
    setStopped(false)
    setHeld(false)
    setState((s) => ({ tab, index: 0, run: s.run + 1, answer: null }))
  }, [])

  const answer = useCallback((given: 'allow' | 'deny') => {
    setHeld(false)
    setState((s) => ({ ...s, answer: given, index: frames.findIndex((f) => f.given) + 1 }))
  }, [frames])

  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => {
      if (frame.given) answer('allow')
      else if (index + 1 < frames.length) setState((s) => ({ ...s, index: index + 1 }))
      else begin((state.tab + 1) % t.tabs.length)
    }, frame.ms)
    return () => clearTimeout(timer)
  }, [running, frame, index, frames.length, state.tab, t.tabs.length, answer, begin])

  // The app's own keys work here too: the shortcut starts it, Esc twice stops it.
  useEffect(() => {
    let escAt = 0
    const down = (event: KeyboardEvent): void => {
      if (event.ctrlKey && event.code === 'Space') {
        event.preventDefault()
        setWish(true)
        begin(state.tab)
        stage.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
      } else if (event.key === 'Escape' && live && !event.defaultPrevented) {
        if (event.timeStamp - escAt < 900) setStopped(true)
        escAt = event.timeStamp
      }
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [begin, live, stage, state.tab])

  // Where things are is read from the page, so the pointer finds them at every size and in every language.
  const [spot, setSpot] = useState({ x: 0, y: 0, width: 1 })
  useIsoLayout(() => {
    const el = stage.current
    if (!el) return
    const read = (): void => {
      const box = el.getBoundingClientRect()
      const scale = box.width / el.offsetWidth || 1
      const part = target === 'rest' ? null : el.querySelector(`[data-t="${target}"]`)?.getBoundingClientRect()
      const x = part ? (part.left + part.width * (target === 'field' ? 0.3 : 0.5) - box.left) / scale : el.offsetWidth * 0.7
      const y = part ? (part.top + part.height * 0.55 - box.top) / scale : el.offsetHeight * 0.86
      setSpot({ x, y, width: el.offsetWidth })
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [target, state.run, scene.open, scene.front, stage])

  const said = useTyped(frame.text, frame.ms * 0.78, Boolean(frame.voice))
  const reply = useTyped(t.mail.typed, 2200, scene.typed)
  const mood = stopped ? 'paused' : frame.mood
  const line: Line = stopped
    ? { id: 'stopped', text: t.stopped, mark: 'hand' }
    : { id: `${state.run}:${frame.voice ? 'ask' : frame.text}`, text: frame.voice ? said : frame.text, mark: frame.mark, voice: frame.voice, busy: frame.busy }

  const total = frames.reduce((sum, f) => sum + f.ms, 0)
  const passed = frames.slice(0, index + (running ? 1 : 0)).reduce((sum, f) => sum + f.ms, 0)
  const [before, after = ''] = t.call.split('{key}')

  return (
    <div className="stage-wrap">
      <div ref={stage} className="stage" role="group" aria-label={t.label} data-tab={state.tab}>
        <div className="stage-screen" aria-hidden="true" inert>
          <div className="stage-sky" />
          <div className="stage-menu">
            <Symbol size={13} />
            {t.menu.map((name) => (
              <span key={name}>{name}</span>
            ))}
            <span className="ml-auto">{t.clock}</span>
          </div>
          <MailWindow t={t.mail} scene={scene} reply={reply} />
          <CalendarWindow t={t.cal} scene={scene} />
          {scene.ring && (
            <span className="ring" style={{ left: spot.x, top: spot.y }}>
              <i />
              <b>{t.mail.archive}</b>
            </span>
          )}
          <span className="stage-pointer" data-press={frame.press && !stopped ? '' : undefined} style={{ '--x': `${spot.x}px`, '--y': `${spot.y}px` } as CSSProperties}>
            <span>
              <Pointer tone={stopped ? 'quiet' : 'agent'} />
            </span>
          </span>
        </div>
        <div className="stage-island">
          <Buddy mood={mood} size={84} className="stage-buddy" look={{ x: Math.max(-1, Math.min(1, (spot.x / spot.width - 0.5) * 2.4)), y: frame.mood === 'acting' ? 0.8 : 0 }} />
          <Island
            line={line}
            card={
              frame.ask && !stopped ? (
                <div className="ask" onPointerEnter={(e) => setHeld(e.pointerType === 'mouse')} onPointerLeave={() => setHeld(false)}>
                  <p>
                    <b>{t.askTitle}</b>
                    <span>{t.askWhy}</span>
                  </p>
                  <div>
                    <button type="button" className="ask-no" onClick={() => answer('deny')}>
                      {t.deny}
                    </button>
                    <button type="button" className="ask-yes" data-given={frame.given ? '' : undefined} onClick={() => answer('allow')}>
                      {t.allow}
                    </button>
                  </div>
                </div>
              ) : undefined
            }
          />
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-center">
        <div className="grid flex-1 gap-2 sm:grid-cols-3">
          {t.tabs.map((tab, i) => (
            <button key={tab.title} type="button" className="scene-tab" aria-pressed={i === state.tab} onClick={() => begin(i)}>
              <span className="scene-title">{tab.title}</span>
              <span className="scene-ask">{tab.ask}</span>
              <span className="scene-bar">
                {i === state.tab && <i key={state.run} style={{ transform: `scaleX(${passed / total})`, transitionDuration: running ? `${frame.ms}ms` : '0ms' }} />}
              </span>
            </button>
          ))}
        </div>
        <div className="flex items-center justify-center gap-3 text-[13px] text-muted md:flex-col md:items-end md:gap-1.5">
          <button
            type="button"
            className="order-2 grid size-8 place-items-center rounded-full text-soft transition-colors hover:bg-hover md:order-1"
            aria-label={playing ? t.pause : t.play}
            onClick={() => {
              setStopped(false)
              setWish(!playing)
            }}
          >
            {playing ? <IconPlayerPauseFilled size={14} /> : <IconPlayerPlayFilled size={14} />}
          </button>
          <button
            type="button"
            className="order-1 hidden items-center gap-1.5 rounded-lg md:order-2 md:inline-flex"
            onClick={() => {
              setWish(true)
              begin(state.tab)
            }}
          >
            {before}
            <span className="key">⌃ Space</span>
            {after}
          </button>
        </div>
      </div>
    </div>
  )
}
