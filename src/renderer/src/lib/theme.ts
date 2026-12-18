import type { ThemeMode } from '@shared/bridge'
import { useEffect } from 'react'

const darkQuery = (): MediaQueryList | null =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null

/** Set light/dark on <html> without animating every color from the old theme. */
export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return
  const resolved = theme === 'system' ? (darkQuery()?.matches ? 'dark' : 'light') : theme
  const root = document.documentElement
  if (root.dataset['theme'] === resolved) return
  root.dataset['themeSwitching'] = ''
  root.dataset['theme'] = resolved
  root.classList.toggle('dark', resolved === 'dark')
  void getComputedStyle(root).color // commit the new colors before transitions come back
  delete root.dataset['themeSwitching']
}

/** Mirror the theme setting on <html>, following the OS while it is 'system'. */
export function useTheme(theme: ThemeMode = 'system'): void {
  useEffect(() => {
    applyTheme(theme)
    const media = darkQuery()
    if (theme !== 'system' || !media) return
    const listener = (): void => applyTheme('system')
    media.addEventListener?.('change', listener)
    return () => media.removeEventListener?.('change', listener)
  }, [theme])
}

/**
 * Mirror the motion setting as data-motion on <html> and <body> in every window (main, panel, overlay):
 * 'full' reduces all motion, 'on' keeps it, 'system' follows the OS.
 */
export function useMotion(mode: 'system' | 'full' | 'on' = 'system'): void {
  useEffect(() => {
    const apply = (reduced: boolean): void => {
      document.documentElement.dataset['motion'] = reduced ? 'reduced' : 'full'
      document.body.dataset['motion'] = reduced ? 'reduced' : 'full'
    }
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
    if (mode !== 'system' || !media) {
      apply(mode === 'full')
      return
    }
    apply(media.matches)
    const listener = (event: MediaQueryListEvent): void => apply(event.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [mode])
}

