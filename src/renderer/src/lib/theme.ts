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
