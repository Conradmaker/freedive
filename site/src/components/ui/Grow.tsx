'use client'

import { useEffect, useRef, type ReactNode } from 'react'

/** Marks its content once it has been reached; the styles inside decide what that starts. */
export function Grow({ children, className }: { children: ReactNode; className?: string }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        el.dataset.in = ''
        observer.disconnect()
      },
      { threshold: 0.2 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={ref} className={className} data-grow="">
      {children}
    </div>
  )
}
