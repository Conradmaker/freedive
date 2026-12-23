import { useLayoutEffect, useRef, useState } from 'react'

export interface Size {
  width: number
  height: number
}

/**
 * affectUI Agent Island's shell: one surface that grows and shrinks around whatever is in it, instead of one box taking
 * another's place. What is inside says how large it wants to be; the shell gets there with a small overshoot (560 ms).
 */
export function Shell({
  measure,
  onSize,
  radius,
  className,
  children
}: {
  /** The size its content wants, read from the element inside; undefined while that cannot be told. */
  measure: (inside: HTMLElement) => Size | undefined
  /** Told the size it is on its way to. */
  onSize?: (size: Size) => void
  radius: number
  className: string
  children: React.ReactNode
}): React.JSX.Element {
  const inside = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<Size | undefined>()
  const latest = useRef({ measure, onSize })
  latest.current = { measure, onSize }
  const last = useRef<Size | undefined>(undefined)

  useLayoutEffect(() => {
    const el = inside.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const read = (): void => {
      const next = latest.current.measure(el)
      if (!next || (last.current?.width === next.width && last.current.height === next.height)) return
      last.current = next
      setSize(next)
      latest.current.onSize?.(next)
    }
    read()
    const observer = new ResizeObserver(read)
    for (const part of [el, ...el.querySelectorAll('[data-size]')]) observer.observe(part)
    return () => observer.disconnect()
  })

  return (
    <div className={`fl-shell ${className}`} style={{ borderRadius: radius, ...(size ? { width: size.width, height: size.height } : {}) }}>
      <div ref={inside} className="fl-in">
        {children}
      </div>
    </div>
  )
}
