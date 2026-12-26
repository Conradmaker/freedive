import type { BrowserWindow } from 'electron'

const STILL = '*, *::before, *::after { animation-play-state: paused !important; }'

/**
 * Nothing moves in a window that nobody sees. The main window and the panel are never throttled (one owns the microphone),
 * so Chromium went on drawing their endless animations while hidden: 46% of a core, all day (TASK-91).
 */
export function stillWhenHidden(win: Pick<BrowserWindow, 'on' | 'isDestroyed' | 'isVisible' | 'isMinimized' | 'webContents'>): void {
  let sheet: string | undefined
  let turn: Promise<void> = Promise.resolve()
  const follow = (): void => {
    turn = turn
      .then(async () => {
        if (win.isDestroyed()) return
        const seen = win.isVisible() && !win.isMinimized()
        if (!seen && sheet === undefined) sheet = await win.webContents.insertCSS(STILL)
        else if (seen && sheet !== undefined) {
          const old = sheet
          sheet = undefined
          await win.webContents.removeInsertedCSS(old)
        }
      })
      .catch(() => undefined)
  }
  // A page that loads (again) has none of the sheets put into the one before.
  win.webContents.on('did-finish-load', () => {
    sheet = undefined
    follow()
  })
  for (const event of ['show', 'hide', 'minimize', 'restore'] as const) win.on(event as 'show', follow)
}
