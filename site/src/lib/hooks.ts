'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

export function useReduced(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = window.matchMedia(QUERY)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => window.matchMedia(QUERY).matches,
    () => false
  )
}

/** True while the element is on screen and the tab is in front: nothing on this page runs where nobody sees it. */
export function useLive<T extends HTMLElement>(margin = '0px', threshold = 0.25): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [live, setLive] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let seen = false
    const update = (): void => setLive(seen && !document.hidden)
    const observer = new IntersectionObserver(
      ([entry]) => {
        seen = Boolean(entry?.isIntersecting)
        update()
      },
      { rootMargin: margin, threshold }
    )
    observer.observe(el)
    document.addEventListener('visibilitychange', update)
    return () => {
      observer.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [margin, threshold])
  return [ref, live]
}

/** Counts 0, 1, 2 … while live, and starts over after `length`. */
export function useLoop(length: number, ms: number | ((step: number) => number), live: boolean): number {
  const [step, setStep] = useState(0)
  const pace = useRef(ms)
  useEffect(() => {
    pace.current = ms
  })
  useEffect(() => {
    if (!live) return
    const wait = typeof pace.current === 'function' ? pace.current(step) : pace.current
    const timer = setTimeout(() => setStep((step + 1) % length), wait)
    return () => clearTimeout(timer)
  }, [step, length, live])
  return step
}

/** What a reader sees as one letter: a Hangul syllable, a Devanagari cluster, an emoji. */
export function letters(text: string, locale?: string): string[] {
  return [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)].map((part) => part.segment)
}

/** The text as it is typed or said, a letter at a time, over `ms`. All of it at once when motion is reduced. */
export function useTyped(text: string, ms: number, on: boolean): string {
  const reduced = useReduced()
  const [count, setCount] = useState(0)
  const parts = letters(text)
  const total = parts.length
  useEffect(() => {
    if (!on || reduced) return
    const start = performance.now()
    let frame = 0
    const tick = (now: number): void => {
      const next = Math.min(total, Math.ceil(((now - start) / ms) * total))
      setCount(next)
      if (next < total) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      setCount(0)
    }
  }, [text, ms, on, reduced, total])
  if (!on) return ''
  return reduced ? text : parts.slice(0, count).join('')
}

/** Copies text and says so for a moment. */
export function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = useCallback((text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1800)
    })
  }, [])
  return [copied, copy]
}
