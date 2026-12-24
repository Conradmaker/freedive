'use client'

import { motion, useScroll, useTransform } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Dict } from '@/i18n'
import { useReduced } from '@/lib/hooks'
import { AgentsArt, DictateArt, HabitsArt, InstantArt, PointArt, RehearseArt, SteerArt } from './FeatureArt'

const useIsoLayout = typeof window === 'undefined' ? useEffect : useLayoutEffect

/** With a mouse and room for it, the page's own scrolling moves the row; otherwise the row is swiped. */
const PINNED = '(min-width: 1024px) and (min-height: 720px) and (hover: hover)'

export function Features({ t }: { t: Dict['features'] }): React.JSX.Element {
  const section = useRef<HTMLElement>(null)
  const row = useRef<HTMLUListElement>(null)
  const reduced = useReduced()
  const [distance, setDistance] = useState(0)

  useIsoLayout(() => {
    const el = row.current
    if (!el) return
    const media = window.matchMedia(PINNED)
    const read = (): void => setDistance(media.matches && !reduced ? Math.max(0, el.scrollWidth - el.clientWidth) : 0)
    read()
    // The row makes the page longer: an address that ends in a later section is looked up again.
    if (window.location.hash) requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }))
    const observer = new ResizeObserver(read)
    observer.observe(el)
    media.addEventListener('change', read)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', read)
    }
  }, [reduced])

  const { scrollYProgress } = useScroll({ target: section, offset: ['start start', 'end end'] })
  const x = useTransform(scrollYProgress, (v) => -v * distance)

  const cards: Array<[{ title: string; text: string }, ReactNode]> = [
    [t.steer, <SteerArt key="a" t={t.steer} />],
    [t.instant, <InstantArt key="a" t={t.instant} />],
    [t.point, <PointArt key="a" t={t.point} />],
    [t.dictate, <DictateArt key="a" t={t.dictate} />],
    [t.habits, <HabitsArt key="a" t={t.habits} />],
    [t.rehearse, <RehearseArt key="a" t={t.rehearse} />],
    [t.agents, <AgentsArt key="a" t={t.agents} />]
  ]

  return (
    <section ref={section} id="features" className="gallery" data-pinned={distance ? '' : undefined} style={distance ? { height: `calc(100svh + ${distance}px)` } : undefined}>
      <div className="gallery-view">
        <div className="wrap flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h2 className="display-2 max-w-[700px]">{t.title}</h2>
          <p className="lead max-w-[320px] md:text-right">{t.sub}</p>
        </div>
        <motion.ul ref={row} className="gallery-row" style={distance ? { x } : undefined} tabIndex={distance ? undefined : 0} aria-label={t.title}>
          {cards.map(([card, art], i) => (
            <li key={card.title} className="gallery-card">
              <div className="art" data-tint={i % 3} aria-hidden="true">
                {art}
              </div>
              <div className="flex gap-3 pt-5 pr-4">
                <span className="pt-[3px] text-[13px] text-muted tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3 className="text-[18px] leading-snug tracking-[-0.02em]">{card.title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-soft">{card.text}</p>
                </div>
              </div>
            </li>
          ))}
        </motion.ul>
        {distance > 0 && (
          <div className="wrap" aria-hidden="true">
            <div className="ml-auto h-0.5 w-40 overflow-hidden rounded-full bg-[var(--fd-rail)]">
              <motion.i className="block h-full origin-left bg-ink" style={{ scaleX: scrollYProgress }} />
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
