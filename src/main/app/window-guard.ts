import type { Session, WebContents } from 'electron'

/** A web link to hand to the browser, or null for anything else (files, scripts, app schemes). */
export function webLink(url: string): string | null {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null
  } catch {
    return null
  }
}

/** A window may move between Freedive's own pages (same dev server, or its packaged files), nowhere else. */
export function staysInApp(from: string, to: string): boolean {
  try {
    const current = new URL(from)
    const next = new URL(to)
    return next.protocol === 'file:' ? current.protocol === 'file:' : next.origin === current.origin
  } catch {
    return false
  }
}

/**
 * Freedive's windows only ever show Freedive (Opensky DATA-5). A link would otherwise open a page from the
 * web in an Electron window with Freedive's bridge in it; web links go to the browser instead.
 */
export function guardWebContents(contents: WebContents, openExternal: (url: string) => Promise<void>): void {
  const toBrowser = (url: string): void => {
    const link = webLink(url)
    if (link) void openExternal(link).catch(() => undefined)
  }
  contents.setWindowOpenHandler(({ url }) => {
    toBrowser(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event, url) => {
    if (staysInApp(contents.getURL(), url)) return
    event.preventDefault()
    toBrowser(url)
  })
}

/**
 * What a Freedive page may use: the microphone (never the camera) and writing to the clipboard for its Copy
 * buttons. Electron grants everything by default; screen capture runs in the main process and needs nothing here.
 */
export function allowsPermission(permission: string, mediaTypes: readonly string[] = []): boolean {
  if (permission === 'clipboard-sanitized-write') return true
  return permission === 'media' && !mediaTypes.includes('video')
}

/** No more access than the pages need (Opensky DATA-5). */
export function guardPermissions(session: Session): void {
  session.setPermissionRequestHandler((_contents, permission, callback, details) =>
    callback(allowsPermission(permission, 'mediaTypes' in details ? (details.mediaTypes ?? []) : []))
  )
  session.setPermissionCheckHandler((_contents, permission, _origin, details) =>
    allowsPermission(permission, details.mediaType ? [details.mediaType] : [])
  )
}

export type PanelVisibilityState = 'shown' | 'parked' | 'hidden-by-user'

/**
 * Opensky-style panel visibility state machine:
 * tracks whether Freedive itself parked the floating panel out of the way of an
 * action target vs. whether the user explicitly hid it. `restore()` ONLY re-shows
 * a panel that Freedive parked, never popping back up after a manual hide.
 */
export class PanelVisibilityGuard {
  private _state: PanelVisibilityState
  private parkedForPoint: { x: number; y: number } | null = null

  constructor(initial: PanelVisibilityState = 'shown') {
    this._state = initial
  }

  get state(): PanelVisibilityState {
    return this._state
  }

  get parkedPoint(): { x: number; y: number } | null {
    return this.parkedForPoint
  }

  /** Freedive moves/parks the panel aside for a click target; returns true when it actually parked. */
  park(point: { x: number; y: number }): boolean {
    if (this._state === 'hidden-by-user') return false
    this._state = 'parked'
    this.parkedForPoint = { x: point.x, y: point.y }
    return true
  }

  /** User explicitly hid the panel (close/minimize/Esc): Freedive must respect this and not restore it. */
  userHide(): void {
    this._state = 'hidden-by-user'
    this.parkedForPoint = null
  }

  /** User explicitly opened the panel again. */
  userShow(): void {
    this._state = 'shown'
    this.parkedForPoint = null
  }

  /** Sync with observed OS window visibility without overriding a self-parked transition. */
  review(currentlyVisible: boolean): PanelVisibilityState {
    if (currentlyVisible) {
      this._state = 'shown'
      this.parkedForPoint = null
    } else if (this._state === 'shown') {
      this._state = 'hidden-by-user'
    }
    return this._state
  }

  /** Restore the panel ONLY if Freedive parked it itself. Returns true when caller should show the panel. */
  restore(): boolean {
    if (this._state !== 'parked') return false
    this._state = 'shown'
    this.parkedForPoint = null
    return true
  }
}
