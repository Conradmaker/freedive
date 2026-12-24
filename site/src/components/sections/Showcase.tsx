'use client'

import { motion, useScroll, useTransform } from 'motion/react'
import Image from 'next/image'
import { useRef, useState, type KeyboardEvent } from 'react'
import type { Dict } from '@/i18n'
import type { Locale } from '@/i18n/config'
import { fill } from '@/lib/fill'
import { useReduced } from '@/lib/hooks'

/** The real app, photographed in the visitor's language and theme by scripts/shots.mjs. */
export function Showcase({ t, locale }: { t: Dict['showcase']; locale: Locale }): React.JSX.Element {
  const [at, setAt] = useState(0)
  const frame = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const reduced = useReduced()
  const { scrollYProgress } = useScroll({ target: frame, offset: ['start 1', 'start 0.35'] })
  const scale = useTransform(scrollYProgress, [0, 1], [0.92, 1])
  const y = useTransform(scrollYProgress, [0, 1], [60, 0])

  const key = (event: KeyboardEvent): void => {
    const last = t.tabs.length - 1
    const next = { ArrowRight: at === last ? 0 : at + 1, ArrowLeft: at === 0 ? last : at - 1, Home: 0, End: last }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setAt(next)
    tabs.current?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <section className="showcase panel">
      <div className="wrap section pb-0!">
        <div className="flex flex-col items-center text-center">
          <h2 className="display-2 max-w-[760px]">{t.title}</h2>
          <p className="lead mt-4 max-w-[560px]">{t.sub}</p>
          <div ref={tabs} role="tablist" aria-label={t.title} className="seg mt-9" onKeyDown={key}>
            {t.tabs.map((tab, i) => (
              <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`} aria-selected={i === at} aria-controls="shot" tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}>
                {i === at && <motion.span layoutId="seg" className="seg-on" transition={reduced ? { duration: 0 } : { type: 'spring', bounce: 0.18, duration: 0.5 }} />}
                <span>{tab.title}</span>
              </button>
            ))}
          </div>
        </div>
        <motion.div ref={frame} className="shot" style={reduced ? undefined : { scale, y }}>
          <div id="shot" role="tabpanel" aria-labelledby={`tab-${t.tabs[at]?.id}`} className="shot-view">
            {t.tabs.map((tab, i) =>
              (['light', 'dark'] as const).map((theme) => (
                <Image
                  key={tab.id + theme}
                  src={`/app/${locale}/${tab.id}-${theme}.webp`}
                  alt={i === at ? fill(t.alt, { name: tab.title }) : ''}
                  width={2160}
                  height={1360}
                  sizes="(min-width: 1200px) 1080px, 92vw"
                  data-theme-only={theme}
                  data-on={i === at ? '' : undefined}
                />
              ))
            )}
          </div>
        </motion.div>
        <p key={at} className="enter mx-auto max-w-[520px] py-8 text-center text-[15px] text-soft md:py-10">
          {t.tabs[at]?.text}
        </p>
      </div>
    </section>
  )
}
