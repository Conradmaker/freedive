import type { ScreenName } from './store/app-store'

/**
 * Renderer routing (TASK-7).
 * - Main window: hash routes (#session, #providers, #settings, #doctor, #overlay).
 * - Quick panel window: `?panel=1` query (also accepts #panel).
 * Screen state itself lives in the app store; this module only parses the
 * initial location so the shell and the panel can agree on the entry screen.
 */

export type AppRoute = ScreenName | 'panel' | 'overlay'

const SCREEN_ROUTES: ScreenName[] = ['session', 'providers', 'settings', 'doctor']

export interface ParsedLocation {
  route: AppRoute
  /** Studio-only query helpers (?theme=dark, ?screen=doctor). Ignored in Electron. */
  params: URLSearchParams
}

export function parseLocation(search: string, hash: string, pathname?: string): ParsedLocation {
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const hashRoute = hash.startsWith('#') ? hash.slice(1).split('?')[0] ?? '' : hash
  const path = pathname ?? (typeof location !== 'undefined' ? location.pathname : '')
  const fromPanelEntry = /(^|\/)panel\.html$/.test(path)

  if (fromPanelEntry || params.get('panel') === '1' || hashRoute === 'panel') {
    return { route: 'panel', params }
  }
  if (hashRoute === 'overlay' || params.get('overlay') === '1') {
    return { route: 'overlay', params }
  }
  const queryScreen = params.get('screen')
  if (queryScreen && (SCREEN_ROUTES as string[]).includes(queryScreen)) {
    return { route: queryScreen as ScreenName, params }
  }
  if ((SCREEN_ROUTES as string[]).includes(hashRoute)) {
    return { route: hashRoute as ScreenName, params }
  }
  return { route: 'session', params }
}

export function currentRoute(): ParsedLocation {
  if (typeof location === 'undefined') return { route: 'session', params: new URLSearchParams() }
  return parseLocation(location.search, location.hash, location.pathname)
}

export function isPanelRoute(): boolean {
  return currentRoute().route === 'panel'
}
