'use client'

import { animate, motion, useMotionValueEvent, useScroll, useTransform, type MotionValue } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Buddy, type Mood } from '@/components/brand/Buddy'
import type { Dict } from '@/i18n'
import { useReduced } from '@/lib/hooks'
import { REPO } from '@/lib/site'
import { Bubbles, Surface } from './Water'

function Word({ children, at, span, progress }: { children: string; at: number; span: number; progress: MotionValue<number> }): React.JSX.Element {
  const opacity = useTransform(progress, [at, at + span], [0.24, 1])
  return <motion.span style={{ opacity }}>{children}</motion.span>
}

function Count({ value, decimals, locale }: { value: number; decimals: number; locale: string }): React.JSX.Element {
  const ref = useRef<HTMLSpanElement>(null)
  const reduced = useReduced()
  const show = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }), [locale, decimals])
  useEffect(() => {
    const el = ref.current
    if (!el || reduced || value === 0) return
    let run: { stop: () => void } | undefined
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        run = animate(0, value, { duration: 1.4, ease: [0.22, 1, 0.36, 1], onUpdate: (now) => (el.textContent = show.format(now)) })
      },
      { threshold: 0.6 }
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      run?.stop()
      el.textContent = show.format(value)
    }
  }, [value, reduced, show])
  return <span ref={ref}>{show.format(value)}</span>
}

const DEEPEST = 40

/** The dive: the cloud leaves the surface with the reader, holds its breath, and is glad at the bottom. */
export function Shift({ t, locale }: { t: Dict['shift']; locale: string }): React.JSX.Element {
  const panel = useRef<HTMLElement>(null)
  const words = useRef<HTMLParagraphElement>(null)
  const reduced = useReduced()
  const [mood, setMood] = useState<Mood>('rest')
  const { scrollYProgress: dive } = useScroll({ target: panel, offset: ['start 0.32', 'end 0.98'] })
  const { scrollYProgress: read } = useScroll({ target: words, offset: ['start 0.72', 'end 0.36'] })
  const top = useTransform(dive, [0, 0.12, 1], ['0%', '4%', '100%'])
  const depth = useTransform(dive, (v) => `${Math.round(Math.max(0, v) * DEEPEST)} m`)
  useMotionValueEvent(dive, 'change', (v) => setMood(v < 0.06 ? 'rest' : v < 0.93 ? 'paused' : 'done'))

  const parts = useMemo(() => [...new Intl.Segmenter(locale, { granularity: 'word' }).segment(t.text)].map((part) => part.segment), [locale, t.text])
  const step = 1 / parts.length

  return (
    <section ref={panel} className="panel dive" data-theme="dark" data-still={reduced ? '' : undefined}>
      <div className="dive-water" aria-hidden="true">
        <Surface />
        <Bubbles count={16} />
      </div>
      <div className="wrap relative">
        <div className="dive-text">
        <div className="dive-line" aria-hidden="true">
          <motion.div className="dive-buddy" style={reduced ? undefined : { top }}>
            <motion.span className="dive-depth">{depth}</motion.span>
            <Buddy mood={reduced ? 'rest' : mood} size={104} />
          </motion.div>
        </div>
        <p ref={words} className="display-2 max-w-[860px] text-white">
          <span className="sr-only">{t.text}</span>
          <span aria-hidden="true">{reduced ? t.text : parts.map((part, i) => (part.trim() ? <Word key={i} at={i * step} span={step * 2} progress={read}>{part}</Word> : part))}</span>
        </p>
        </div>
        <dl className="grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4">
          {t.stats.map((stat) => (
            <div key={stat.label} className="flex flex-col-reverse justify-end gap-2 rounded-card border border-white/10 bg-white/[0.07] p-5 backdrop-blur-md md:p-7">
              <dt className="text-[14px] leading-snug text-white/70 md:text-[15px]">{stat.label}</dt>
              <dd className="m-0 text-[clamp(2.4rem,4.6vw,3.75rem)] leading-none font-medium tracking-[-0.045em] text-white tabular-nums">
                <Count value={stat.value} decimals={stat.decimals} locale={locale} />
                <span className="text-[0.5em] tracking-[-0.02em] text-white/70">{stat.unit}</span>
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 max-w-[820px] text-[13px] leading-relaxed text-white/60">
          {t.note}{' '}
          <a className="text-white/90 underline decoration-white/30 underline-offset-4 hover:decoration-white" href={`${REPO}#combinations-that-work-well`}>
            {t.link}
          </a>
        </p>
      </div>
    </section>
  )
}
