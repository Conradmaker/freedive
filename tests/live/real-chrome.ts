// A real Google Chrome window for the live benches: its own throwaway profile, nothing of the user's.
import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { _electron, chromium, type Page } from '@playwright/test'
import type { Action } from '@shared/actions'
import type { PlatformAdapter } from '../../src/main/core/orchestrator'
import { MacOsDriver } from '../../src/main/platform/macos'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'
import type { UiElementHint } from '../../src/main/platform/types'

const run = promisify(execFile)

let ownInputAt = 0
const idleMs = async (): Promise<number> => Number(/"HIDIdleTime"\s*=\s*(\d+)/.exec((await run('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4'], { maxBuffer: 1 << 26 })).stdout)?.[1] ?? 0) / 1e6
/** Waits until nobody but this bench has touched the Mac for 45 s: its windows take the keyboard from whoever is typing. */
export async function untilMacIsFree(): Promise<void> {
  for (let said = false; ; said = true) {
    const idle = await idleMs()
    if (idle >= 45_000 || (ownInputAt > 0 && idle >= Date.now() - ownInputAt - 1500)) return
    if (!said) console.log('  waiting: somebody is using the Mac')
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
}

export interface RealWindow {
  page: Page
  driver: MacOsDriver
  /** Where the page itself is on the screen. */
  content: { x: number; y: number; width: number; height: number }
  pid: number
  /** All of this test's own processes, when there is more than one. */
  pids?(): number[]
  /** For a task of the test app: what the person asks. */
  brief?: string
  /** With two apps of our own: their names, and bringing one of them to the front. */
  apps?: readonly string[]
  open?(name: string): Promise<boolean>
  /** With two apps: what a click at this display point does. 'front': it goes to the window in front; else an app came forward, or nothing is there. */
  clickReaches?(at: { x: number; y: number }): Promise<'front' | 'raised' | 'nothing'>
  /** Whether this very window's app (by process, not by name) is the app in front. */
  inFront(): Promise<boolean>
  close(): Promise<void>
}

type Ask = (message: Record<string, unknown> & { cmd: string }, timeoutMs: number) => Promise<{ app?: { pid?: number } | null } | null>
/**
 * The driver with a helper that can read and press in this process only. The helper once took the test app for Freedive
 * itself and read the app behind it, the user's own (2026-12-22): the number goes with every request now, and when the
 * helper by itself would have picked another app, nothing is read at all.
 */
function driverFor(which: number | (() => number)): MacOsDriver {
  const current = typeof which === 'number' ? (): number => which : which
  const binary = axHelperBinary()
  if (!binary) throw new Error('build the helper first: pnpm build:native')
  const clients = [new MacOsAxClient(binary), new MacOsAxClient(binary)] as const
  let astray = false
  for (const client of clients) {
    const open = client as unknown as { ask: Ask }
    const ask = open.ask.bind(client)
    open.ask = async (message, timeoutMs) => {
      if (astray || message.cmd === 'activate') return null
      const pid = current()
      const reply = await ask(message.cmd === 'active' ? message : { ...message, pid }, timeoutMs)
      if (message.cmd !== 'active' || !reply?.app || reply.app.pid === pid || !(await isInFront(pid))) return message.cmd === 'active' && reply?.app?.pid !== pid ? null : reply
      astray = true
      console.log('  STOPPED: the helper took another app for this window')
      return null
    }
  }
  return new MacOsDriver(clients[0], { menuClient: clients[1] })
}

/** The process of the app in front. macOS 27.3 writes `pid = 1769` where earlier ones wrote `"pid"=1769`. */
const frontPid = async (): Promise<number> => {
  const asn = (await run('/usr/bin/lsappinfo', ['front'])).stdout.trim()
  const info = asn && (await run('/usr/bin/lsappinfo', ['info', '-only', 'pid', asn])).stdout
  return Number(/"?\bpid"?\s*=\s*(\d+)/.exec(info)?.[1])
}
/** Whether the app in front is this process (by number, not by name). */
const isInFront = async (pid: number): Promise<boolean> => (await frontPid()) === pid

/** A window of an app made with web technology (as Slack, VS Code or Notion are), with nothing in it yet. */
export async function openRealElectron(width: number, height: number): Promise<RealWindow> {
  const profile = mkdtempSync(join(tmpdir(), 'freedive-electron-'))
  const [x, y] = (process.env['FREEDIVE_LIVE_WINDOW_AT'] ?? '100,50').split(',').map(Number)
  writeFileSync(join(profile, 'main.js'), `const { app, BrowserWindow } = require('electron')
app.whenReady().then(() => new BrowserWindow({ x: ${x}, y: ${y}, width: ${width}, height: ${height}, useContentSize: true }).loadURL('about:blank'))
app.on('window-all-closed', () => app.quit())`)
  const app = await _electron.launch({ args: [join(profile, 'main.js'), `--user-data-dir=${join(profile, 'data')}`] })
  const page = await app.firstWindow()
  const pid = app.process().pid
  if (!pid) throw new Error('the test app did not start')
  const content = await app.evaluate(({ app: self, BrowserWindow }) => {
    self.focus({ steal: true })
    const [window] = BrowserWindow.getAllWindows()
    window!.focus()
    return window!.getContentBounds()
  })
  await page.waitForTimeout(500)
  if (content.width !== width || content.height !== height) console.log(`  the page is ${content.width} x ${content.height}, not ${width} x ${height}`)
  return {
    page,
    pid,
    inFront: () => isInFront(pid),
    driver: driverFor(pid),
    content,
    close: async () => {
      await app.close().catch(() => undefined)
      rmSync(profile, { recursive: true, force: true })
    }
  }
}

let labBinary: string | undefined
type Asked = (cmd: string, said?: string, timeoutMs?: number) => Promise<Record<string, unknown>>
/** Starts one app of the benches' own. Its file name is the name macOS and the model know it by. */
async function startLab(name: string, x: number, y: number, width: number, height: number, kind: string, seed: number): Promise<{ child: ChildProcessWithoutNullStreams; ask: Asked; pause(ms: number): Promise<void> }> {
  if (!labBinary) {
    const work = mkdtempSync(join(tmpdir(), 'freedive-lab-'))
    // With several files only one called main.swift may start the app.
    copyFileSync(join(import.meta.dirname, 'lab-window.swift'), join(work, 'main.swift'))
    labBinary = join(work, 'practice-lab')
    await run('/usr/bin/swiftc', ['-O', '-swift-version', '5', '-o', labBinary, join(work, 'main.swift'), ...['lab-desk.swift', 'lab-review.swift'].map((file) => join(import.meta.dirname, file))])
  }
  const binary = join(dirname(labBinary), name)
  // Never over a copy that has run: macOS then ends the next start for a broken signature.
  if (!existsSync(binary)) copyFileSync(labBinary, binary)
  const child = spawn(binary, [x, y, width, height, kind, seed].map(String), { stdio: ['pipe', 'pipe', 'ignore'] }) as unknown as ChildProcessWithoutNullStreams
  const waiting = new Map<number, (reply: Record<string, unknown>) => void>()
  let last = 0
  const up = new Promise<unknown>((resolve, reject) => {
    waiting.set(0, resolve)
    child.once('exit', (code, signal) => reject(new Error(`the test app ended at once: ${code ?? signal}`)))
  })
  up.catch(() => undefined)
  createInterface({ input: child.stdout }).on('line', (line) => {
    const reply = JSON.parse(line) as Record<string, unknown> & { id: number }
    waiting.get(reply.id)?.(reply)
    waiting.delete(reply.id)
  })
  const ask = (cmd: string, said = '', timeoutMs = 10_000): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const id = (last += 1)
      const timer = setTimeout(() => reject(new Error(`the test window did not answer: ${cmd}`)), timeoutMs)
      waiting.set(id, (reply) => {
        clearTimeout(timer)
        if (reply['ok'] === true) resolve(reply)
        else reject(new Error(`test window ${cmd}: ${String(reply['error'] ?? 'failed')}`))
      })
      child.stdin.write(`${JSON.stringify({ id, cmd, said })}\n`)
    })
  const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
  await up
  await pause(500)
  return { child, ask, pause }
}

/**
 * A window of the benches' own Mac app (lab-window.swift). `web` is a small browser on WebKit, the engine of Safari and of the web
 * views in Mac apps, whose controls come from another process and in another shape than Chrome's: the person's Safari is never
 * touched. The other kinds are tasks in native controls. The app draws its own picture, so no screen recording permission is needed.
 */
export async function openLabWindow(width: number, height: number, kind: string, seed = 1): Promise<RealWindow> {
  const at = (process.env['FREEDIVE_LIVE_WINDOW_AT'] ?? '100,50').split(',').map(Number)
  const { child, ask, pause } = await startLab('practice-lab', at[0]!, at[1]!, width, height, kind, seed)
  // What the bench asks of a Playwright page, and no more.
  const page = {
    goto: (url: string, options?: { timeout?: number }) => ask('goto', url, options?.timeout ?? 30_000).catch(() => undefined),
    evaluate: async (js: string) => (await ask('eval', js))['value'],
    title: async () => String((await ask('title'))['value']),
    screenshot: async (options?: { timeout?: number }) => Buffer.from(String((await ask('shot', '', options?.timeout ?? 10_000))['value']), 'base64'),
    fineShot: async () => Buffer.from(String((await ask('shot', 'fine'))['value']), 'base64'),
    waitForTimeout: pause,
    mouse: { move: async () => undefined, wheel: async (x: number, y: number) => void (await ask('eval', `scrollBy(${x}, ${y})`)) },
    close: async () => undefined
  }
  const place = await ask('place')
  const content = { x: Number(place['x']), y: Number(place['y']), width: Number(place['width']), height: Number(place['height']) }
  if (content.width !== width || content.height !== height) console.log(`  the window shows ${content.width} x ${content.height}, not ${width} x ${height}`)
  const pid = child.pid!
  return {
    page: page as unknown as Page,
    pid,
    brief: String((await ask('brief'))['value']),
    inFront: () => isInFront(pid),
    driver: driverFor(pid),
    content,
    close: async () => {
      const ended = new Promise((resolve) => child.once('exit', resolve))
      child.stdin.end()
      await Promise.race([ended, pause(3000).then(() => child.kill())])
    }
  }
}

export const DESKS: Record<string, readonly [name: string, kind: string][]> = {
  bill: [['연습 메일', 'bill-mail'], ['연습 장부', 'bill-books']],
  meet: [['연습 메일', 'meet-mail'], ['연습 일정', 'meet-calendar']],
  orders: [['연습 메일', 'orders-mail'], ['연습 주문', 'orders-list']]
}
/** The five errands of a timed review of Skydive (lab-review.swift), some of them in one app. */
export const REVIEW: typeof DESKS = {
  vat: [['연습 계산기', 'vat-calc']],
  files: [['연습 파일', 'files-window']],
  six: [['연습 주문서', 'order-form']],
  growth: [['연습 표', 'sales-table'], ['연습 메모', 'sales-note']],
  total: [['연습 청구서', 'total-bill'], ['연습 메모', 'total-note']]
}

type Composable = { composite(layers: Array<{ input: Buffer; left: number; top: number }>): Composable; jpeg(o: { quality: number }): Composable; toBuffer(): Promise<Buffer> }
/**
 * Two apps of our own, one window lying partly over the other as on anybody's screen: a request that needs both (lab-desk.swift). The
 * picture is put together from what each window draws of itself, the one in front on top, on an empty desktop. A click that lands on the
 * window behind only brings it forward, as macOS does; one that lands on neither is not made: whatever is there is the user's.
 */
export async function openLabDesk(width: number, height: number, task: string, seed = 1): Promise<RealWindow> {
  const at = (process.env['FREEDIVE_LIVE_WINDOW_AT'] ?? '100,50').split(',').map(Number)
  const origin = { x: at[0]!, y: at[1]! }
  const size = { width: 860, height: 610 }
  const labs: Array<{ name: string; pid: number; at: { x: number; y: number; width: number; height: number } } & Awaited<ReturnType<typeof startLab>>> = []
  for (const [index, [name, kind]] of (DESKS[task] ?? REVIEW[task])!.entries()) {
    const lab = await startLab(name, origin.x + index * (width - size.width), origin.y + index * (height - size.height - 40) + 32, size.width, size.height, kind, seed)
    const place = await lab.ask('place')
    // With a full-screen app on that screen macOS opens the window on the other one: the brain would be paid to look at nothing.
    if (Math.abs(Number(place['x']) - (origin.x + index * (width - size.width))) > 8) throw new Error('the test window opened on another screen: set FREEDIVE_LIVE_WINDOW_AT to a free one')
    labs.push({ name, pid: lab.child.pid!, at: { x: Number(place['x']), y: Number(place['y']), width: Number(place['width']), height: Number(place['height']) }, ...lab })
  }
  let front = labs.at(-1)!
  const look = async (): Promise<boolean> => {
    const pid = await frontPid()
    const found = labs.find((lab) => lab.pid === pid)
    if (found) front = found
    return found !== undefined
  }
  const open = async (name: string): Promise<boolean> => {
    const next = labs.find((lab) => lab.name.replace(/\s/g, '') === name.replace(/\s/g, ''))
    if (!next || !(await look())) return false
    if (next === front) return true
    await front.ask('yield', String(next.pid))
    await next.ask('front')
    for (let waited = 0; waited < 1500; waited += 30) {
      if ((await look()) && front === next) return true
      await next.pause(30)
    }
    return false
  }
  // The mail is in front at the start, and nothing of the user's lies between the two.
  await open(labs[0]!.name)
  const here = createRequire(import.meta.url)
  const sharp = createRequire(here.resolve('@huggingface/transformers'))('sharp') as (input: { create: { width: number; height: number; channels: 3; background: string } }) => Composable
  const shoot = async (k: 1 | 2): Promise<Buffer> => {
    const order = [...labs.filter((lab) => lab !== front), front]
    const layers = await Promise.all(order.map(async (lab) => ({ input: Buffer.from(String((await lab.ask('shot', k === 2 ? 'fine' : ''))['value']), 'base64'), left: Math.round((lab.at.x - origin.x) * k), top: Math.round((lab.at.y - origin.y) * k) })))
    return sharp({ create: { width: width * k, height: height * k, channels: 3, background: '#5b6b7b' } }).composite(layers).jpeg({ quality: 76 }).toBuffer()
  }
  const inside = (box: { x: number; y: number; width: number; height: number }, p: { x: number; y: number }): boolean => p.x >= box.x && p.y >= box.y && p.x < box.x + box.width && p.y < box.y + box.height
  const page = {
    evaluate: async () => (await Promise.all(labs.map((lab) => lab.ask('eval')))).every((reply) => reply['value'] === true),
    screenshot: () => shoot(1),
    fineShot: () => shoot(2),
    waitForTimeout: labs[0]!.pause,
    mouse: { move: async () => undefined, wheel: async () => undefined },
    close: async () => undefined
  }
  return {
    page: page as unknown as Page,
    pid: labs[0]!.pid,
    pids: () => labs.map((lab) => lab.pid),
    brief: String((await labs[0]!.ask('brief'))['value']),
    apps: labs.map((lab) => lab.name),
    open,
    clickReaches: async (p) => {
      if (inside(front.at, p)) return 'front'
      const behind = labs.find((lab) => lab !== front && inside(lab.at, p))
      return behind && (await open(behind.name)) ? 'raised' : 'nothing'
    },
    inFront: look,
    driver: driverFor(() => front.pid),
    content: { ...origin, width, height },
    close: async () => {
      for (const { child, pause } of labs) {
        const ended = new Promise((resolve) => child.once('exit', resolve))
        child.stdin.end()
        await Promise.race([ended, pause(3000).then(() => child.kill())])
      }
    }
  }
}

export async function openRealChrome(width: number, height: number, more: readonly string[] = []): Promise<RealWindow> {
  const profile = mkdtempSync(join(tmpdir(), 'freedive-chrome-'))
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chrome',
    headless: false,
    viewport: null,
    locale: 'ko-KR',
    // On another display: its coordinates go on where the first one ends (`FREEDIVE_LIVE_WINDOW_AT=1900,60`).
    args: [`--window-position=${process.env['FREEDIVE_LIVE_WINDOW_AT'] ?? '100,50'}`, `--window-size=${width},${height + 90}`, ...more]
  })
  const page = context.pages()[0] ?? (await context.newPage())
  const cdp = await context.newCDPSession(page)
  const size = (): Promise<{ w: number; h: number; x: number; y: number; outer: number }> =>
    page.evaluate('({ w: innerWidth, h: innerHeight, x: screenX, y: screenY, outer: outerHeight })')
  const { windowId } = (await cdp.send('Browser.getWindowForTarget')) as { windowId: number }
  const now = await size()
  await cdp.send('Browser.setWindowBounds', { windowId, bounds: { width: width + (width - now.w), height: now.outer + (height - now.h) } })
  await page.waitForTimeout(500)
  await page.bringToFront()
  const at = await size()
  if (at.w !== width || at.h !== height) console.log(`  the page is ${at.w} x ${at.h}, not ${width} x ${height}`)
  // The browser itself, not its helpers (`--type=`), by the profile only this test uses.
  const { stdout } = await run('/bin/ps', ['-axo', 'pid=,command='], { maxBuffer: 16 << 20 })
  const pid = Number(stdout.split('\n').find((line) => line.includes(profile) && !line.includes('--type='))?.trim().split(/\s+/)[0])
  if (!pid) throw new Error('the test Chrome was not found')
  return {
    page,
    pid,
    inFront: () => isInFront(pid),
    driver: driverFor(pid),
    content: { x: at.x, y: at.y + at.outer - at.h, width: at.w, height: at.h },
    close: async () => {
      await context.close().catch(() => undefined)
      rmSync(profile, { recursive: true, force: true })
    }
  }
}

type Bounds = { x: number; y: number; width: number; height: number }

/** Every place on the display an action presses, 0-1000. */
const pointsOf = (action: Action): Array<{ x: number; y: number }> => {
  // Looking at a part of the screen presses nothing.
  if (action.type === 'inspect') return []
  if (action.type === 'drag') return [action.from, action.to].filter((p): p is { x: number; y: number } => 'x' in p && typeof p.x === 'number')
  return 'x' in action && 'y' in action && typeof action.x === 'number' && typeof action.y === 'number' ? [{ x: action.x, y: action.y }] : []
}

/**
 * The driver as the app hands it to the engine, but only for this test's own Chrome process: while anything else is in
 * front, nothing is read (another app's controls must not reach the model) and nothing is clicked or typed.
 */
/** What was done, and when. `refused`: another window lay over the point, so nothing was pressed. */
export interface Did {
  action: Action
  at: number
  refused?: boolean
}

export function realPlatform(window: RealWindow, log: Did[], onOtherApp: () => void = () => undefined): PlatformAdapter & { read(bounds: Bounds): Promise<UiElementHint[]> } {
  const { driver, inFront } = window
  let listed: UiElementHint[] = []
  let app: { name: string; title?: string } | null = null
  // What takes long on a real screen (a page that answers late, a press that blocks) is what this bench is for.
  const timed = async <T>(name: string, work: () => Promise<T>): Promise<T> => {
    const from = Date.now()
    try {
      return await work()
    } finally {
      if (Date.now() - from > 400) console.log(`  slow: ${name} ${Date.now() - from} ms`)
    }
  }
  const only = async <T, N>(otherwise: N, work: () => Promise<T>): Promise<T | N> => {
    if (!(await inFront())) return otherwise
    const got = await work()
    return (await inFront()) ? got : otherwise
  }
  /** Whose windows lie over this test's own at each point. */
  const covering = async (points: Array<{ x: number; y: number }>): Promise<string[][]> => {
    const own = window.pids?.() ?? [window.pid]
    const stacks = await driver.windowsAt(points)
    return points.map((_, at) => {
      // The pointer itself is a window of the window server's. A notification's window spans the whole main screen and is
      // clear but for the banner at its right edge.
      const clear = (bundleId: string | undefined): boolean => bundleId === 'com.apple.notificationcenterui' && points[at]!.x < 1400
      const stack = (stacks?.[at] ?? []).filter((one) => one.owner !== 'Window Server' && !clear(one.bundleId))
      const mine = stack.findIndex((one) => own.includes(one.pid))
      return (mine < 0 ? stack : stack.slice(0, mine)).map((one) => one.owner)
    })
  }
  const refreshActiveApp = async (): Promise<typeof app> => (app = await only(null, () => timed('refreshActiveApp', () => driver.refreshActiveApp())))
  const read = async (bounds: Bounds): Promise<UiElementHint[]> => {
    await refreshActiveApp()
    return (listed = (await only(null, () => timed('refreshElements', () => driver.refreshElements(bounds)))) ?? [])
  }
  return {
    driver: new Proxy(driver, {
      get(target, key) {
        if (key === 'execute') {
          return async (action: Action, context: Parameters<MacOsDriver['execute']>[1]) => {
            if (!(await inFront())) {
              onOtherApp()
              return { ok: false, detail: 'another app is in front' }
            }
            const entry: Did = { action, at: Date.now() }
            log.push(entry)
            ownInputAt = Date.now()
            if (window.open && action.type === 'open-app') {
              const opened = await window.open(action.app)
              target.invalidateElements()
              return opened ? { ok: true, detail: `Activated: ${action.app}` } : { ok: false, detail: 'app-not-found' }
            }
            // A page opens in this very window, never by the system: that would be the user's own browser.
            if (action.type === 'open-app') {
              if (!/^https:\/\//.test(action.app)) return { ok: false, detail: 'app-not-found' }
              await timed('goto', () => window.page.goto(action.app, { waitUntil: 'commit' }))
              target.invalidateElements()
              return { ok: true, detail: `Activated: ${action.app}` }
            }
            for (const point of pointsOf(action)) {
              const at = { x: window.content.x + (point.x / 1000) * window.content.width, y: window.content.y + (point.y / 1000) * window.content.height }
              const over = (await covering([at]))[0]!
              if (over.length > 0) {
                // A macOS permission notice lay over the test window once: such a window is nobody's to press but the user's.
                const line = `  COVERED: ${over.join(', ')} lies over the test window, nothing was pressed`
                // vitest keeps what is written to the console to itself.
                if (process.env['FREEDIVE_LIVE_OUT']) appendFileSync(process.env['FREEDIVE_LIVE_OUT'], `${line}\n`)
                else console.log(line)
                entry.refused = true
                return { ok: false, detail: 'another window is in the way' }
              }
              if (!window.clickReaches) continue
              const reached = await window.clickReaches!(at)
              if (reached === 'front') continue
              target.invalidateElements()
              return reached === 'raised' ? { ok: true } : { ok: false, detail: 'nothing is there' }
            }
            return timed(`execute ${action.type}`, () => target.execute(action, context)).finally(() => (ownInputAt = Date.now()))
          }
        }
        const value = Reflect.get(target, key, target) as unknown
        return typeof value === 'function' ? value.bind(target) : value
      }
    }),
    read,
    pointerPosition: () => driver.pointerPosition?.() ?? null,
    focusedField: () => (app ? driver.focusedField() : null),
    isSecureFieldFocused: () => driver.isSecureFieldFocused?.() ?? false,
    activeApp: () => app,
    frontWindowBounds: () => (app ? driver.frontWindowBounds() : null),
    refreshActiveApp,
    visibleElements: () => listed,
    refreshElements: read,
    pressElement: (handle) => only(false, () => timed('pressElement', () => driver.pressElement(handle))),
    pressIfCovered: (handle) => only(false, () => timed('pressIfCovered', () => driver.pressIfCovered(handle))),
    noteLink: (handle) => only(false, () => timed('noteLink', () => driver.noteLink(handle))),
    followedLink: (handle) => only(null, () => timed('followedLink', () => driver.followedLink(handle))),
    readPageNames: () => only(null, () => timed('readPageNames', () => driver.readPageNames())),
    readTexts: () => only(null, () => timed('readTexts', () => driver.readTexts())),
    labelsNow: (bounds) => only(null, () => timed('labelsNow', () => driver.labelsNow(bounds))),
    readPageText: () => only(null, () => timed('readPageText', () => driver.readPageText())),
    revealNamed: (label, bounds, near) => only(false, () => timed('revealNamed', () => driver.revealNamed(label, bounds, near))),
    linkTargets: (handles, labels) => only(null, () => timed('linkTargets', () => driver.linkTargets(handles, labels))),
    pageLinks: (handles) => only(null, () => timed('pageLinks', () => driver.pageLinks(handles))),
    allLinks: (handle) => only(null, () => timed('allLinks', () => driver.allLinks(handle))),
    bringUp: (handle) => only(false, () => timed('bringUp', () => driver.bringUp(handle))),
    rowTexts: (handles, labels) => only(null, () => timed('rowTexts', () => driver.rowTexts(handles, labels))),
    placeNamed: (label, bounds) => only(null, () => timed('placeNamed', () => driver.placeNamed(label, bounds))),
    placeNow: (handle, bounds) => only(null, () => timed('placeNow', () => driver.placeNow(handle, bounds))),
    reachesElement: (handle) => only(false, () => timed('reachesElement', () => driver.reachesElement(handle))),
    focusElement: (handle) => only(false, () => timed('focusElement', () => driver.focusElement(handle))),
    soundNow: () => driver.soundNow(),
    setElement: (handle, value) => only(undefined, () => timed('setElement', () => driver.setElement(handle, value))),
    // The menus of our own practice apps only: in the real app every app has them.
    ...(window.apps
      ? {
          menuCommands: () => driver.menuCommands(),
          refreshMenu: () => only(null, () => timed('refreshMenu', () => driver.refreshMenu())),
          pressMenu: (path: readonly string[]) => only({ ok: false, detail: 'not in front' }, () => timed('pressMenu', () => driver.pressMenu(path)))
        }
      : {}),
    installedApps: () => (window.apps ?? []).map((name) => ({ name })),
    resolveApp: (query) => {
      const name = window.apps?.find((one) => one.replace(/\s/g, '') === query.replace(/\s/g, ''))
      return name ? { ok: true as const, app: { id: name, name, aliases: [] } } : { ok: false as const, reason: 'not-found' as const, candidates: [] }
    }
  }
}
