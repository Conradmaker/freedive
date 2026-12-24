'use client'

import { IconCheck, IconLoader2 } from '@tabler/icons-react'
import { useState } from 'react'
import { Pointer } from '@/components/demo/Pointer'
import type { Dict } from '@/i18n'
import { useLive, useReduced } from '@/lib/hooks'

const PACE = 4600

/** Three pictures of one loop. The lit one runs; the line under it says how long it stays. */
export function How({ t }: { t: Dict['how'] }): React.JSX.Element {
  const [ref, live] = useLive<HTMLDivElement>('0px', 0.35)
  const reduced = useReduced()
  const [at, setAt] = useState({ step: 0, run: 0 })
  const [held, setHeld] = useState(false)
  const running = live && !reduced && !held
  const next = (step: number): void => setAt((s) => ({ step, run: s.run + 1 }))
  const v = t.visual

  const pictures = [
    <div key="see" className="pic-win">
      <b>{v.window}</b>
      {v.controls.map((name, i) => (
        <span key={name} className={i === 2 ? 'pic-button' : 'pic-field'}>
          <em>{name}</em>
          <i className="pic-box" data-n={i + 1} style={{ animationDelay: `${500 + i * 420}ms` }} />
        </span>
      ))}
      <span className="pic-scan" />
    </div>,
    <ol key="plan" className="pic-plan">
      <b>{v.planTitle}</b>
      {v.plan.map((line, i) => (
        <li key={line} style={{ animationDelay: `${200 + i * 700}ms` }}>
          <span className="pic-dot" data-first={i === 0 ? '' : undefined}>
            <IconCheck size={11} stroke={3} />
          </span>
          {line}
        </li>
      ))}
      <li className="pic-more">
        <IconLoader2 size={15} className="animate-spin" />
        {v.streaming}
      </li>
    </ol>,
    <div key="act" className="pic-win" data-done="">
      <b>
        <span>{v.window}</span>
        <span>{v.done}</span>
      </b>
      <span className="pic-field">
        <em>{v.name}</em>
      </span>
      <span className="pic-field">
        <em>3</em>
      </span>
      <span className="pic-button">
        <em>{v.controls[2]}</em>
      </span>
      <span className="pic-check">
        <IconCheck size={14} stroke={2.6} />
        {v.checked}
      </span>
      <span className="pic-hand">
        <Pointer />
      </span>
    </div>
  ]

  return (
    <section id="how" className="section wrap">
      <h2 className="display-2 max-w-[760px]">{t.title}</h2>
      <p className="lead mt-4">{t.sub}</p>
      <div ref={ref} className="mt-14 grid gap-5 md:grid-cols-3 md:gap-6">
        {t.steps.map((step, i) => {
          const on = reduced || at.step === i
          return (
            <button
              key={step.title}
              type="button"
              className="step"
              data-on={on ? '' : undefined}
              data-run={live && on ? '' : undefined}
              onClick={() => next(i)}
              onPointerEnter={() => setHeld(true)}
              onPointerLeave={() => setHeld(false)}
            >
              <span key={on ? at.run : 'off'} className="step-pic" aria-hidden="true">
                {pictures[i]}
              </span>
              <span className="step-text">
                <span className="step-num">{i + 1}</span>
                <span className="display-3 block">{step.title}</span>
                <span className="mt-2 step-copy block text-[15px] leading-relaxed text-soft">{step.text}</span>
                <span className="step-bar">
                  {!reduced && at.step === i && (
                    <i
                      key={at.run}
                      style={{ animationDuration: `${PACE}ms`, animationPlayState: running ? 'running' : 'paused' }}
                      onAnimationEnd={() => next((i + 1) % t.steps.length)}
                    />
                  )}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
