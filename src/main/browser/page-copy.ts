import { randomUUID } from 'node:crypto'
import type { BrowserWindow as ElectronBrowserWindow, nativeImage as NativeImage, Session } from 'electron'
import { closeOff, type BrowserElectron } from './browser'
import { browserURL } from './commands'
import { PAGE_PARTS, pageSvg, shotKey, type PageParts } from './page-svg'

/**
 * A public web page as an SVG (`page-svg.ts`), read in a window nobody sees: signed out, its own throwaway session, no
 * permissions, no downloads, no pop-ups. Only for an address from the user's own words. Nothing of it goes to a model.
 */

const WIDTH = 1440
const HEIGHT = 900
const LOAD_MS = 12_000
const PICTURE_MS = 3_000
const PICTURE_BYTES = 400_000
const ALL_BYTES = 4_000_000
const PICTURES = 120

/** A site of the internet by its name: not this computer, not the network at home or at work. */
export function publicPage(raw: string): string | null {
  const url = browserURL(raw)
  if (!url) return null
  const { hostname, port } = new URL(url)
  return port === '' && /\.[a-z][a-z-]+$/i.test(hostname) && !/\.(?:local|localhost|internal|lan|home|corp|intranet|test|arpa)$/i.test(hostname) ? url : null
}

export const after = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true })
  })

/** `textOnly`: no pictures, films or fonts are fetched. */
export function hiddenWindow({ BrowserWindow, session }: BrowserElectron, textOnly = false): { win: ElectronBrowserWindow; isolated: Session } {
  const isolated = session.fromPartition(`page-copy-${randomUUID()}`, { cache: false })
  closeOff(isolated)
  // The page as any browser gets it: which app reads it is nobody's business.
  isolated.setUserAgent(isolated.getUserAgent().replace(/\s(?:Electron|[Ff]reedive)\/\S+/g, ''))
  isolated.webRequest.onBeforeRequest(({ url, resourceType }, callback) => callback({ cancel: (textOnly && /^(?:image|media|font|ping|cspReport)$/.test(resourceType)) || (!/^(?:data|blob):/i.test(url) && publicPage(url) === null) }))
  const win = new BrowserWindow({
    show: false, width: WIDTH, height: HEIGHT, useContentSize: true, enableLargerThanScreen: true, focusable: false, skipTaskbar: true,
    webPreferences: { session: isolated, sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: false, disableDialogs: true, backgroundThrottling: false, webSecurity: true }
  })
  const wc = win.webContents
  wc.setAudioMuted(true)
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-attach-webview', (event) => event.preventDefault())
  wc.on('login', (event, _details, _info, callback) => {
    event.preventDefault()
    callback()
  })
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  return { win, isolated }
}

async function fetched(isolated: Session, from: string, signal: AbortSignal): Promise<string | undefined> {
  if (/^data:image\//i.test(from)) return from.length < PICTURE_BYTES ? from : undefined
  if (publicPage(from) === null) return undefined
  const reply = await isolated.fetch(from, { signal: AbortSignal.any([signal, AbortSignal.timeout(PICTURE_MS)]) })
  const type = /^image\/(?:png|jpe?g|gif|svg\+xml)/i.exec(reply.headers.get('content-type') ?? '')?.[0]
  // Design apps take no WebP or AVIF: those are cut out of the photo instead.
  if (!reply.ok || !type) return undefined
  const bytes = Buffer.from(await reply.arrayBuffer())
  return bytes.length < PICTURE_BYTES ? `data:${type};base64,${bytes.toString('base64')}` : undefined
}

export async function copyPage({ nativeImage, ...electron }: BrowserElectron & { nativeImage: Pick<typeof NativeImage, 'createFromBuffer'> }, address: string, signal: AbortSignal): Promise<string> {
  const url = publicPage(address)
  if (!url || signal.aborted) throw new Error('not a public page')
  const { win, isolated } = hiddenWindow(electron)
  const close = (): void => {
    if (!win.isDestroyed()) win.destroy()
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    const wc = win.webContents
    // Adverts may keep a page loading for ever: what is there after a while is the page.
    const loaded = wc.loadURL(url)
    await Promise.race([loaded, after(LOAD_MS, signal)])
    const run = <T>(code: string): Promise<T> => wc.executeJavaScript(code) as Promise<T>
    await wc.insertCSS('::-webkit-scrollbar { display: none !important } * { animation-duration: 0s !important; transition-duration: 0s !important }')
    // Pictures further down would wait to come into view. Nothing is scrolled: a header that shrinks stays as it opened.
    await run('(async () => { for (const one of document.images) { one.loading = "eager"; if (!one.currentSrc && one.dataset.src) one.src = one.dataset.src } await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]) })()')
    await after(900, signal)
    const page = await run<PageParts>(PAGE_PARTS)
    if (page.parts.length === 0) throw new Error('nothing on the page')
    const wanted = [...new Set(page.parts.flatMap((part) => (part.kind === 'image' && part.from ? [part.from] : [])))].slice(0, PICTURES)
    const pictures = new Map<string, string>()
    let bytes = 0
    const keep = (key: string, data: string | undefined): void => {
      if (!data || bytes + data.length > ALL_BYTES) return
      bytes += data.length
      pictures.set(key, data)
    }
    await Promise.all(wanted.map(async (from) => keep(from, await fetched(isolated, from, signal).catch(() => undefined))))
    const missing = page.parts.filter((part) => part.kind === 'image' && !(part.from && pictures.has(part.from)))
    if (missing.length > 0 && !win.isDestroyed()) {
      // Beyond the window's edge, so that nothing on the page moves for it.
      wc.debugger.attach('1.3')
      const { data } = (await wc.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: page.width, height: page.height, scale: 1 } })) as { data: string }
      const photo = nativeImage.createFromBuffer(Buffer.from(data, 'base64'))
      const size = photo.getSize()
      const scale = size.width / page.width
      for (const part of missing.slice(0, PICTURES)) {
        const area = { x: Math.round((part.x ?? 0) * scale), y: Math.round((part.y ?? 0) * scale), width: Math.round((part.w ?? 0) * scale), height: Math.round((part.h ?? 0) * scale) }
        if (area.width < 1 || area.height < 1 || area.x + area.width > size.width + 1 || area.y + area.height > size.height + 1) continue
        const cut = photo.crop(area)
        keep(shotKey(part), area.width * area.height > 60_000 ? `data:image/jpeg;base64,${cut.toJPEG(82).toString('base64')}` : cut.toDataURL())
      }
    }
    return pageSvg(page, pictures)
  } finally {
    signal.removeEventListener('abort', close)
    close()
    isolated.closeAllConnections().catch(() => undefined)
    isolated.clearData().catch(() => undefined)
  }
}
