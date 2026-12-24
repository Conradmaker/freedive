import { randomUUID } from 'node:crypto'
import type { BrowserWindow as ElectronBrowserWindow, Session, WebContents } from 'electron'
import { browserURL, cleanName, sameOrigin, type BrowserStep } from './commands'
import { LOCATE_SOURCE } from './locate'

/**
 * Freedive's separate browser window (Opensky `browser/index.js`, MIT, see THIRD_PARTY_NOTICES.md): one https
 * site in a fresh, signed-out Chromium window, and one control at a time by its name, each shown to the user
 * before it runs. No model sees the address, the page or what is typed.
 *
 * The window: its own throwaway session, no permissions, downloads, pop-ups, frames, workers or requests to other
 * hosts; navigation and redirects stay on the first host. A control is found in a private world of the page over
 * the debugger, attached only while that one action is checked; everything the page could have changed is
 * checked again right before the action is dispatched.
 */

/** Errors carry only fixed codes: a Chromium message can hold an address, field data or page text. */
export class BrowserError extends Error {
  constructor(readonly code: string) {
    super('Browser action stopped')
  }
}
function fail(code: string): never {
  throw new BrowserError(code)
}

export interface BrowserElectron {
  BrowserWindow: typeof ElectronBrowserWindow
  session: { fromPartition(partition: string, options?: { cache: boolean }): Session }
}

/** What the user is asked to approve. `frame` is a small picture around a click target (data URL). */
export interface BrowserApproval {
  action: BrowserStep['action']
  name: string
  scope?: string
  text?: string
  role: string
  origin: string
  signal: AbortSignal
  frame?: string
  /** The picture's size in window points. */
  frameWidth?: number
  frameHeight?: number
  /** The target in the picture, thousandths of its width and height. */
  x?: number
  y?: number
  w?: number
  h?: number
}

export interface BrowserControl {
  open(url: string, options?: { signal?: AbortSignal }): Promise<true>
  perform(
    step: BrowserStep,
    options: { signal?: AbortSignal; check: () => unknown; approve: (proposal: BrowserApproval) => Promise<boolean> }
  ): Promise<true>
  cancel(): void
  close(): void
  isOpen(): boolean
  origin(): string | undefined
}

/**
 * The browser window's sessions. Freedive's own window guard hands a link that leaves a page to the user's
 * browser: for this window that would let any page open any site there, so the guard skips these.
 */
const browserSessions = new WeakSet<object>()
export function isBrowserSession(session: object | undefined): boolean {
  return session !== undefined && browserSessions.has(session)
}

/** No permissions, no devices, no downloads; and the window guard leaves it alone. */
export function closeOff(isolated: Session): void {
  browserSessions.add(isolated)
  isolated.setPermissionCheckHandler(() => false)
  isolated.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  isolated.setDevicePermissionHandler(() => false)
  isolated.setDisplayMediaRequestHandler((_request, callback) => callback({}))
  isolated.on('will-download', (event) => event.preventDefault())
}

function windowFor({ BrowserWindow, session }: BrowserElectron, origin: string): ElectronBrowserWindow {
  const isolated = session.fromPartition(`browser-${randomUUID()}`, { cache: false })
  closeOff(isolated)
  isolated.webRequest.onBeforeRequest(({ url, resourceType }, callback) => {
    callback({ cancel: resourceType === 'subFrame' || !sameOrigin(url, origin) })
  })
  // Keep the site's own policy too: no embedded pages, service workers or cross-site form posts.
  isolated.webRequest.onHeadersReceived((details, callback) => {
    if (details.resourceType !== 'mainFrame') return callback({})
    const headers = details.responseHeaders ?? {}
    const policy = Object.keys(headers).find((key) => key.toLowerCase() === 'content-security-policy') ?? 'Content-Security-Policy'
    const limits = "frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; connect-src 'self'"
    callback({ responseHeaders: { ...headers, [policy]: [...(headers[policy] ?? []), limits] } })
  })
  const win = new BrowserWindow({
    title: origin,
    show: false,
    autoHideMenuBar: true,
    fullscreenable: false,
    webPreferences: {
      session: isolated,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      devTools: false,
      navigateOnDragDrop: false,
      disableDialogs: true,
      spellcheck: false,
      backgroundThrottling: false,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  })
  const wc = win.webContents
  win.removeMenu()
  // The title shows the site, never what the page calls itself.
  win.on('page-title-updated', (event) => event.preventDefault())
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-attach-webview', (event) => event.preventDefault())
  wc.on('will-prevent-unload', (event) => event.preventDefault())
  wc.on('login', (event, _details, _info, callback) => {
    event.preventDefault()
    callback()
  })
  wc.on('select-client-certificate', (event, _url, _list, callback) => {
    event.preventDefault()
    // No certificate: the site gets none.
    ;(callback as (certificate?: unknown) => void)()
  })
  wc.on('select-bluetooth-device', (event, _devices, callback) => {
    event.preventDefault()
    callback('')
  })
  wc.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  const guard = (event: { isMainFrame: boolean; url: string; preventDefault(): void }): void => {
    if (!event.isMainFrame || !sameOrigin(event.url, origin)) event.preventDefault()
  }
  wc.on('will-frame-navigate', guard)
  wc.on('will-redirect', guard)
  wc.on('did-navigate', (_event, url) => {
    if (!sameOrigin(url, origin)) win.destroy()
  })
  win.once('closed', () => {
    isolated.closeAllConnections().catch(() => undefined)
    isolated.clearData().catch(() => undefined)
  })
  return win
}

type Wait = <T>(promise: Promise<T>) => Promise<T>

interface LocatedControl {
  ready(): Promise<{ role: string; x: number; y: number; width: number; height: number; viewportWidth: number; viewportHeight: number } | null>
  current(): Promise<boolean>
  commit(text: string | null): Promise<unknown>
  release(): Promise<void>
}

// No debugger socket, no general script API: this connection lives only while one control is checked, in this one
// window. The private world holds the element; arguments go as data, never as source text.
async function locateControl(client: WebContents['debugger'], step: BrowserStep, origin: string, wait: Wait): Promise<LocatedControl> {
  const { action, name, scope } = step
  const text = 'text' in step ? step.text : undefined
  const { frameTree } = (await wait(client.sendCommand('Page.getFrameTree'))) as { frameTree: { frame: { id: string } } }
  const { executionContextId } = (await wait(
    client.sendCommand('Page.createIsolatedWorld', { frameId: frameTree.frame.id, worldName: 'Freedive controls' })
  )) as { executionContextId: number }
  const { result } = (await wait(
    client.sendCommand('Runtime.callFunctionOn', {
      executionContextId,
      functionDeclaration: LOCATE_SOURCE,
      // A menu option is a search label. Typed text goes in only at commit, after approval.
      arguments: [action, name, origin, scope ?? null, action === 'select' ? text : null].map((value) => ({ value }))
    })
  )) as { result?: { subtype?: string; objectId?: string } }
  if (result?.subtype === 'error' || !result?.objectId) fail('ambiguous')
  const objectId = result.objectId
  const call = async (fn: string, ...values: unknown[]): Promise<unknown> => {
    const answer = (await wait(
      client.sendCommand('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: fn,
        arguments: values.map((value) => ({ value })),
        returnByValue: true,
        awaitPromise: true
      })
    )) as { exceptionDetails?: unknown; result: { value: unknown } }
    if (answer.exceptionDetails) fail('changed')
    return answer.result.value
  }
  return {
    ready: () => call('function () { return this.ready() }') as ReturnType<LocatedControl['ready']>,
    current: () => call('function () { return this.current() }') as Promise<boolean>,
    commit: (value) => call('function (words, until) { return this.commit(words, until) }', value, Date.now() + 500),
    release: async () => {
      await call('function () { this.release() }')
    }
  }
}

// Only the small area around a click goes to the approval card, with the target in thousandths of it.
async function preview(
  wc: WebContents,
  box: { x: number; y: number; width: number; height: number; viewportWidth: number; viewportHeight: number },
  wait: Wait
): Promise<{ frame: string; frameWidth: number; frameHeight: number; x: number; y: number; w: number; h: number }> {
  const { x, y, width, height, viewportWidth, viewportHeight } = box
  const owner = (wc as WebContents & { getOwnerBrowserWindow(): ElectronBrowserWindow | null }).getOwnerBrowserWindow()
  if (!owner) fail('changed')
  const size = owner.getContentBounds()
  const sx = size.width / viewportWidth
  const sy = size.height / viewportHeight
  const cx = (x + width / 2) * sx
  const cy = (y + height / 2) * sy
  const w = Math.min(size.width, 480)
  const h = Math.min(size.height, 132)
  const area = {
    x: Math.min(size.width - w, Math.max(0, Math.round(cx - w / 2))),
    y: Math.min(size.height - h, Math.max(0, Math.round(cy - h / 2))),
    width: w,
    height: h
  }
  const picture = await wait(wc.capturePage(area, { stayHidden: true }))
  if (picture.isEmpty()) fail('changed')
  return {
    frame: picture.toDataURL(),
    frameWidth: w,
    frameHeight: h,
    x: Math.round((1000 * (cx - area.x)) / w),
    y: Math.round((1000 * (cy - area.y)) / h),
    w: Math.round((1000 * width * sx) / w),
    h: Math.round((1000 * height * sy) / h)
  }
}

export function createBrowser(electron: BrowserElectron): BrowserControl {
  let current: { win: ElectronBrowserWindow; origin: string } | undefined
  let pending: AbortController | undefined
  const isOpen = (): boolean => Boolean(current && !current.win.isDestroyed())
  const cancel = (): void => pending?.abort(new BrowserError('cancelled'))
  const close = (): void => {
    cancel()
    if (isOpen()) current!.win.destroy()
    current = undefined
  }

  async function operation<T>(signal: AbortSignal | undefined, code: string, run: (controller: AbortController, wait: Wait) => Promise<T>): Promise<T> {
    if (signal?.aborted) fail('cancelled')
    if (pending) fail('refused')
    const controller = new AbortController()
    pending = controller
    const timeout = setTimeout(() => controller.abort(new BrowserError(code)), 30_000)
    signal?.addEventListener('abort', cancel, { once: true })
    let stop: () => void = () => undefined
    const aborted = new Promise<void>((resolve) => {
      stop = resolve
    })
    controller.signal.addEventListener('abort', stop, { once: true })
    const wait: Wait = async (promise) => {
      const result = await Promise.race([promise, aborted])
      controller.signal.throwIfAborted()
      return result as Awaited<typeof promise>
    }
    try {
      return await run(controller, wait)
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason
      if (error instanceof BrowserError) throw error
      return fail(code)
    } finally {
      clearTimeout(timeout)
      signal?.removeEventListener('abort', cancel)
      controller.signal.removeEventListener('abort', stop)
      pending = undefined
    }
  }

  async function open(raw: string, { signal }: { signal?: AbortSignal } = {}): Promise<true> {
    const url = browserURL(raw)
    if (!url) fail('refused')
    if (isOpen()) fail('open')
    const origin = new URL(url).origin
    return operation(signal, 'load', async (controller, wait) => {
      const win = windowFor(electron, origin)
      const tab = { win, origin }
      current = tab
      win.once('closed', () => {
        if (current === tab) {
          current = undefined
          cancel()
        }
      })
      try {
        await wait(win.loadURL(url))
        controller.signal.throwIfAborted()
        if (current !== tab || !sameOrigin(win.webContents.getURL(), origin)) fail('load')
        win.show()
        return true as const
      } catch (error) {
        if (current === tab) current = undefined
        if (!win.isDestroyed()) win.destroy()
        throw error
      }
    })
  }

  async function perform(
    step: BrowserStep,
    { signal, check, approve }: { signal?: AbortSignal; check: () => unknown; approve: (proposal: BrowserApproval) => Promise<boolean> }
  ): Promise<true> {
    if (!isOpen()) fail('missing')
    const { action, name, scope } = step ?? ({} as BrowserStep)
    const text = step && 'text' in step ? step.text : undefined
    if (
      !cleanName(name) ||
      (scope !== undefined && !cleanName(scope)) ||
      !['click', 'type', 'select'].includes(action) ||
      (action === 'select' && !cleanName(text)) ||
      (action === 'click'
        ? text !== undefined
        : typeof text !== 'string' || !text.trim() || text.length > 5000 || /[\0\r]/.test(text)) ||
      typeof check !== 'function' ||
      typeof approve !== 'function'
    ) {
      fail('refused')
    }
    const tab = current!
    const { win, origin } = tab
    const wc = win.webContents
    return operation(signal, 'changed', async (controller, wait) => {
      const local = controller.signal
      const changed = (): void => controller.abort(new BrowserError('changed'))
      const mouse = (_event: unknown, input: { type: string }): void => {
        if (input.type === 'mouseDown' || input.type === 'mouseWheel') changed()
      }
      const client = wc.debugger
      const started = wc.getURL()
      if (client.isAttached()) fail('refused')
      const validate = (): void => {
        local.throwIfAborted()
        if (
          current !== tab ||
          win.isDestroyed() ||
          !win.isVisible() ||
          win.isMinimized() ||
          wc.isDestroyed() ||
          wc.isLoadingMainFrame() ||
          wc.getURL() !== started ||
          !sameOrigin(started, origin)
        ) {
          fail('changed')
        }
      }
      const checkpoint = async (): Promise<void> => {
        validate()
        if ((await wait(Promise.resolve(check()))) === false) fail('cancelled')
        validate()
      }
      // The user touching the page, a navigation or a crashed page ends the action.
      const events: Array<[string, (...args: never[]) => void]> = [
        ['before-input-event', changed],
        ['before-mouse-event', mouse as (...args: never[]) => void],
        ['did-start-navigation', changed],
        ['did-navigate-in-page', changed],
        ['render-process-gone', changed]
      ]
      const on = wc.on.bind(wc) as (event: string, fn: (...args: never[]) => void) => void
      const off = wc.removeListener.bind(wc) as (event: string, fn: (...args: never[]) => void) => void
      for (const [event, fn] of events) on(event, fn)
      let control: LocatedControl | undefined
      let attached = false
      try {
        await checkpoint()
        validate()
        if (client.isAttached()) fail('refused')
        client.attach('1.3')
        attached = true
        control = await locateControl(client, step, origin, wait)
        const info = await control.ready()
        await checkpoint()
        if (!info) fail('ambiguous')
        const picture = action === 'click' ? await preview(wc, info, wait) : undefined
        if ((await control.current()) !== true) fail('changed')
        await checkpoint()
        const yes = await wait(
          approve({
            action,
            name,
            ...(scope ? { scope } : {}),
            ...(text !== undefined ? { text } : {}),
            role: info.role,
            origin,
            signal: local,
            ...picture
          })
        )
        local.throwIfAborted()
        if (yes !== true) fail('cancelled')
        await checkpoint()
        // The target must look as it did in the picture the user approved.
        if (action === 'click' && picture && (await preview(wc, info, wait)).frame !== picture.frame) fail('changed')
        await checkpoint()
        // No await between the last check and the dispatch: the private world checks the same node again.
        validate()
        const result = await control.commit(text ?? null)
        if (result === 'unconfirmed') fail('unconfirmed')
        if (result !== true) fail('changed')
        return true as const
      } finally {
        for (const [event, fn] of events) off(event, fn)
        if (attached && !wc.isDestroyed() && client.isAttached()) {
          if (control) control.release().catch(() => undefined)
          client.detach()
        }
      }
    })
  }

  return { open, perform, cancel, close, isOpen, origin: () => (isOpen() ? current!.origin : undefined) }
}
