'use client'

import { useEffect } from 'react'

/** What moves by itself, in stylesheets rather than in components. */
const MOVING = '.hero-water, .dive-water, .foot-surface, .marquee-lane, .buddy, .art, .step-pic, .stage'

/** Stops the water, the bubbles, the clouds and the names while they are off the screen. */
export function Rest(): null {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.toggleAttribute('data-off', !entry.isIntersecting)
      },
      { rootMargin: '80px' }
    )
    for (const el of document.querySelectorAll(MOVING)) observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return null
}
