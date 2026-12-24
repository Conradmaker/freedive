'use client'

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { cx } from '@/lib/cx'

/** Comes into focus the first time it is reached. */
export function Reveal({ children, delay = 0, className, as: Tag = 'div' }: { children: ReactNode; delay?: number; className?: string; as?: 'div' | 'li' }): React.JSX.Element {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        el.dataset.in = ''
        observer.disconnect()
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.08 }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return (
    <Tag ref={ref as never} className={cx('reveal', className)} style={{ '--d': `${delay}ms` } as CSSProperties}>
      {children}
    </Tag>
  )
}
