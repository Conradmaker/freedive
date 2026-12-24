import type { BrowserElectron } from './browser'
import { after, hiddenWindow, publicPage } from './page-copy'
import { MAIN_TEXT, type PageText } from './page-text'

/**
 * The main text of several public pages at once, each in a window nobody sees: signed out, a throwaway session of its own, no
 * pictures, no permissions, no downloads, no pop-ups. Only for links of the page in front that the brain picked by number or
 * name (`read` in the orchestrator): an address written by a model never comes here. What a page says goes to the brain in
 * use, as the page in front does.
 */

const AT_ONCE = 5
const PAGE_MS = 5_000
const LOOK_MS = 120
/** Shorter than this, a page may still be drawing itself. */
const ENOUGH = 160

async function readOne(electron: BrowserElectron, address: string, outer: AbortSignal): Promise<PageText | null> {
  const url = publicPage(address)
  if (!url || outer.aborted) return null
  const signal = AbortSignal.any([outer, AbortSignal.timeout(PAGE_MS)])
  const { win, isolated } = hiddenWindow(electron, true)
  try {
    const wc = win.webContents
    let status = 200
    wc.on('did-navigate', (_event, _url, code) => (status = code))
    let failed = false
    void wc.loadURL(url).catch(() => (failed = true))
    let best: PageText | null = null
    let same = 0
    while (!signal.aborted && !win.isDestroyed()) {
      await after(LOOK_MS, signal)
      if (win.isDestroyed() || (failed && !best && !wc.isLoading())) break
      if (wc.getURL() === '') continue
      // A blog's post may stand in a frame of its own: whichever frame says most is the page.
      const frames = wc.mainFrame.framesInSubtree.slice(0, 12)
      const said = await Promise.race([
        Promise.all(frames.map((frame) => (frame.executeJavaScript(MAIN_TEXT) as Promise<PageText>).catch(() => null))),
        after(900, signal).then(() => [])
      ])
      const now = said.flatMap((one) => (one ? [one] : [])).sort((a, b) => b.text.length - a.text.length)[0]
      if (!now) continue
      const title = said[0]?.title || now.title
      same = best && now.text.length <= best.text.length ? same + 1 : 0
      if (!best || now.text.length > best.text.length) best = { ...now, title }
      if (best.text.length >= ENOUGH ? same >= 1 : same >= 6 && !wc.isLoading()) break
    }
    return status >= 400 || !best || best.text.trim() === '' ? null : best
  } catch {
    return null
  } finally {
    if (!win.isDestroyed()) win.destroy()
    isolated.closeAllConnections().catch(() => undefined)
    isolated.clearData().catch(() => undefined)
  }
}

export async function readPages(electron: BrowserElectron, addresses: readonly string[], signal: AbortSignal): Promise<Array<PageText | null>> {
  const out: Array<PageText | null> = addresses.map(() => null)
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, addresses.length) }, async () => {
      for (let index = next++; index < addresses.length && !signal.aborted; index = next++) out[index] = await readOne(electron, addresses[index]!, signal)
    })
  )
  return out
}
