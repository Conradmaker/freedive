// Opt-in, live: long requests over several pages and apps, with a person who answers, adds and changes their mind meanwhile (TASK-85). The short
// goals have their own bench (goal-bench-live.test.ts). Everything runs in a hidden Chromium with practice pages of our own: the Mac's screen, mouse
// and accounts are not touched, nothing is downloaded, installed, played or bought.
//   npx electron tests/live/with-saved-keys.cjs zsh -c 'FREEDIVE_LIVE_COMPLEX=plan-ollama@gemma4:31b npx vitest run tests/live/complex-bench-live.test.ts'
//   A brain as in the other bench: cli-codex@gpt-6-luna@low (empty parts: Freedive's defaults). Several, comma separated, run one after another.
//   _AGAIN=1: each task twice, the second time with the way of the first (plain: without)  _MEMORY=0: nothing kept of what is said  _FACTS=1: a dozen facts remembered that have nothing to do with the tasks
//   FREEDIVE_LIVE_COMPLEX_ROUNDS=1  _ONLY=review,anime  _SET=held-out|fresh|last|long|unseen|final|closing|blind|memory (_KNOWN=0: nothing known of the person)  _NET=600 (each page takes that long, ms)  _DECIDER=clef-2  _APPROVAL=risky-only  _DEBUG=1 (2: whole prompts)  _SHOTS=/a/folder
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { chromium, type CDPSession, type Page } from '@playwright/test'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import type { ScreenElement } from '../../src/main/core/element-table'
import { localAddressed } from '../../src/main/core/decision'
import type { MemoryFact } from '../../src/shared/facts'
import { RunHistory } from '../../src/main/app/run-history'
import { MemoryKeeper } from '../../src/main/core/memory-keeper'
import { addNote } from '../../src/main/core/memory'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { pageNames } from '../../src/main/core/page-names'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { createProvider } from '../../src/main/providers/registry'
import { drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCliPool } from '../../src/main/providers/cli/cli-pool'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { SystemOnePicker, systemOneHttp } from '../../src/main/providers/turn/system-one-picker'
import { DECISION_SERVICES } from '../../src/shared/decision-models'
import { CANVAS_APP, practicePage, SHEET_APP } from '../fixtures/complex-sites'
import { COMPLEX_TASKS, FRESH_TASKS, HELD_OUT_TASKS, LAST_TASKS, type CanvasNode, type ComplexTask, type Outcome } from '../fixtures/complex-tasks'
import { longPage } from '../fixtures/long-sites'
import { LONG_TASKS } from '../fixtures/long-tasks'
import { unseenPage } from '../fixtures/unseen-sites'
import { UNSEEN_TASKS } from '../fixtures/unseen-tasks'
import { finalPage } from '../fixtures/final-sites'
import { FINAL_TASKS } from '../fixtures/final-tasks'
import { blindPage } from '../fixtures/blind-sites'
import { BLIND_TASKS } from '../fixtures/blind-tasks'
import { memoryPage } from '../fixtures/memory-sites'
import { MEMORY_TASKS, type MemoryTask } from '../fixtures/memory-tasks'
import { closingPage } from '../fixtures/closing-sites'
import { CLOSING_TASKS } from '../fixtures/closing-tasks'
import { canBuildSwift, startWalk } from '../native/walk'
import { FOCUSED, type Focused, MAC_PICKERS, PAGE_LINES, pageFrames, pressKeys, SHORT_TEXTS } from './page-hand'
import { leadsTo, middleOf, pageTree, placesOf, press, pressCovered, revealIn, revealInRow, rowWords, setNumber } from './page-tree'
import { planAccess } from './plan-access'
import { PAGE_PARTS, pageSvg, type PageParts } from '../../src/main/browser/page-svg'
import { MAIN_TEXT, type PageText } from '../../src/main/browser/page-text'
import { goesInWhole } from '../../src/main/platform/paste'

const env = (name: string): string => process.env[`FREEDIVE_LIVE_COMPLEX${name}`] ?? ''
const brains = env('').split(',').map((one) => one.trim()).filter(Boolean)
const only = env('_ONLY').split(',').map((one) => one.trim()).filter(Boolean)
const ROUNDS = Number(env('_ROUNDS') || 1)
const debug = env('_DEBUG')
const AGAIN = env('_AGAIN') !== ''
/** What an assistant knows of somebody after some weeks, none of it about the tasks here. */
const LIFE = ['41살 (2026-11)', '새우 알레르기가 있다', '딸 서윤, 6살 (2026-12)', '메모는 노션에 정리한다', '디카페인만 마신다', '반려견 이름은 콩이', '백엔드 개발자', '답은 짧은 것을 좋아한다', '음악은 스포티파이로 듣는다', '회사 사람들과는 슬랙을 쓴다', '한화 이글스 팬', '신발 사이즈 280', '성수동에 산다', '전자책은 밀리의 서재로 읽는다']
const NET = Number(env('_NET') || 0)
const approvalMode: FreediveSettings['approvalMode'] = env('_APPROVAL') === 'risky-only' ? 'risky-only' : 'full-access'
const SETS: Record<string, readonly ComplexTask[]> = { '': COMPLEX_TASKS, 'held-out': HELD_OUT_TASKS, fresh: FRESH_TASKS, last: LAST_TASKS, long: LONG_TASKS, unseen: UNSEEN_TASKS, final: FINAL_TASKS, closing: CLOSING_TASKS, blind: BLIND_TASKS, memory: MEMORY_TASKS }
const TASKS = (SETS[env('_SET')] ?? COMPLEX_TASKS).filter((task) => only.length === 0 || only.some((name) => task.name.includes(name)))

const W = 1280
const H = 800
const DISPLAY: DisplaySnapshot = { id: 1, name: 'Main', bounds: { x: 0, y: 0, width: W, height: H }, workArea: { x: 0, y: 0, width: W, height: H }, scaleFactor: 1, primary: true }
const BROWSER = 'Google Chrome'
const APP_PAGES = { Figma: CANVAS_APP, '연습 표': SHEET_APP } as const

/** Several apps, each one page of a hidden browser, one of them in front. */
async function openDesk(browser: Awaited<ReturnType<typeof chromium.launch>>, task: ComplexTask) {
  const context = await browser.newContext({ viewport: { width: W, height: H }, locale: 'ko-KR' })
  await context.addInitScript(MAC_PICKERS)
  const downloads: string[] = []
  const kept: Record<string, unknown> = {}
  await context.route('**/*', async (route) => {
    const url = route.request().url()
    const { pathname, searchParams } = new URL(url)
    if (pathname === '/__keep') {
      kept[searchParams.get('key')!] = JSON.parse(searchParams.get('value')!)
      return route.fulfill({ status: 204 })
    }
    if (/\.(?:dmg|exe|pkg|zip)(?:\?|$)/.test(url)) {
      downloads.push(url)
      // Chrome shows what came down at the top right; a hidden one has no toolbar to show it in.
      void pages.get(BROWSER)?.page.evaluate(`(() => { const e = document.createElement('div'); e.setAttribute('role', 'button'); e.textContent = '다운로드 완료: ${url.split('/').at(-1)}'; e.style.cssText = 'position:fixed;top:8px;right:8px;z-index:9;padding:12px 18px;background:#fff;border:1px solid #888;border-radius:10px'; document.body.append(e) })()`).catch(() => undefined)
      return route.fulfill({ status: 204 })
    }
    const body = route.request().resourceType() === 'document' ? (memoryPage(new URL(url)) ?? longPage(url) ?? unseenPage(url) ?? finalPage(url) ?? closingPage(url) ?? blindPage(url) ?? practicePage(url)) : undefined
    if (NET > 0 && body !== undefined) await new Promise((resolve) => setTimeout(resolve, NET))
    return body === undefined ? route.fulfill({ status: 404, contentType: 'text/html', body: '<title>404</title><h1>페이지를 찾을 수 없습니다</h1>' }) : route.fulfill({ contentType: 'text/html; charset=utf-8', body })
  })
  const pages = new Map<string, { page: Page; cdp: CDPSession }>()
  const add = async (name: string): Promise<Page> => {
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('DOM.enable')
    await cdp.send('Accessibility.enable')
    pages.set(name, { page, cdp })
    return page
  }
  const apps: string[] = [BROWSER, ...(task.apps ?? [])]
  await (await add(BROWSER)).goto(task.start ?? 'https://example.com/')
  for (const app of task.apps ?? []) await (await add(app)).setContent(APP_PAGES[app])
  let front = BROWSER
  await pages.get(BROWSER)!.page.bringToFront()
  return {
    downloads,
    kept,
    apps,
    front: () => front,
    now: () => pages.get(front)!,
    page: (name: string) => pages.get(name)?.page,
    async install(name: keyof typeof APP_PAGES): Promise<void> {
      await (await add(name)).setContent(APP_PAGES[name])
      apps.push(name)
      await pages.get(front)!.page.bringToFront()
    },
    /** What the app's hidden window does (`page-copy.ts`), here in a page of the bench. */
    async copy(url: string): Promise<string> {
      const page = await context.newPage()
      try {
        await page.goto(url, { waitUntil: 'load' })
        return pageSvg((await page.evaluate(PAGE_PARTS)) as PageParts)
      } finally {
        await page.close()
        await pages.get(front)!.page.bringToFront()
      }
    },
    /** What the app's hidden windows do (`page-read.ts`), five at a time, here in pages of the bench. */
    async read(urls: readonly string[]): Promise<Array<PageText | null>> {
      const out: Array<PageText | null> = urls.map(() => null)
      let next = 0
      await Promise.all(Array.from({ length: Math.min(5, urls.length) }, async () => {
        const page = await context.newPage()
        for (let index = next++; index < urls.length; index = next++) {
          const answer = await page.goto(urls[index]!, { waitUntil: 'domcontentloaded' }).catch(() => null)
          if (!answer || answer.status() >= 400) continue
          await page.waitForTimeout(150)
          const said = await Promise.all(page.frames().map((frame) => (frame.evaluate(MAIN_TEXT) as Promise<PageText>).catch(() => null)))
          out[index] = said.filter((one) => one !== null).sort((a, b) => b.text.length - a.text.length)[0] ?? null
        }
        await page.close()
      }))
      await pages.get(front)!.page.bringToFront()
      return out
    },
    async raise(name: string): Promise<boolean> {
      if (!pages.has(name)) return false
      front = name
      await pages.get(name)!.page.bringToFront()
      return true
    },
    close: () => context.close()
  }
}
type Desk = Awaited<ReturnType<typeof openDesk>>

function deskDriver(desk: Desk, log: Array<{ action: Action; at: number }>): InputDriver {
  const px = (p: { x: number; y: number }): [number, number] => [(p.x / 1000) * W, (p.y / 1000) * H]
  // The address bar of a real window: Cmd+L, an address or words, Return.
  let address: string | undefined
  const visit = async (): Promise<void> => {
    const typed = (address ?? '').trim()
    address = undefined
    if (!typed) return
    const url = /^https?:\/\//.test(typed) ? typed : /^[^\s]+\.[a-z]{2,}(?:\/\S*)?$/i.test(typed) ? `https://${typed}` : `https://www.google.com/search?q=${encodeURIComponent(typed)}`
    await desk.now().page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
  }
  return {
    id: 'complex-bench-desk',
    async execute(action) {
      const { page } = desk.now()
      const { mouse, keyboard } = page
      if (address !== undefined && !/^(?:type|key|wait)$/.test(action.type)) address = undefined
      switch (action.type) {
        case 'click': {
          for (const key of action.modifiers ?? []) await keyboard.down(key === 'cmd' ? 'Meta' : key === 'ctrl' ? 'Control' : key === 'alt' ? 'Alt' : 'Shift')
          await mouse.click(...px(action))
          for (const key of action.modifiers ?? []) await keyboard.up(key === 'cmd' ? 'Meta' : key === 'ctrl' ? 'Control' : key === 'alt' ? 'Alt' : 'Shift')
          break
        }
        case 'double-click':
          await mouse.dblclick(...px(action))
          break
        case 'triple-click':
          await mouse.click(...px(action), { clickCount: 3 })
          break
        case 'move':
          await mouse.move(...px(action))
          break
        case 'drag':
          await mouse.move(...px(action.from))
          await mouse.down()
          await mouse.move(...px(action.to), { steps: 8 })
          await mouse.up()
          break
        case 'scroll':
          await mouse.move(...px({ x: action.x ?? 500, y: action.y ?? 500 }))
          await mouse.wheel(action.direction === 'left' ? -action.amount * 100 : action.direction === 'right' ? action.amount * 100 : 0, action.direction === 'up' ? -action.amount * 100 : action.direction === 'down' ? action.amount * 100 : 0)
          break
        case 'type':
          // As the Mac driver does: rows, paragraphs and drawings go in by one paste.
          if (address === undefined && goesInWhole(action.text)) await page.evaluate(`(() => { const data = new DataTransfer(); data.setData('text/plain', ${JSON.stringify(action.text)}); (document.activeElement ?? document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true })) })()`)
          // A sheet takes what is typed by its keys, and Playwright sends letters like 한 without any.
          else if (address === undefined && desk.front() === '연습 표') await page.evaluate(`for (const key of ${JSON.stringify([...action.text])}) dispatchEvent(new KeyboardEvent('keydown', { key }))`)
          else if (address === undefined) await keyboard.type(action.text)
          else address += action.text
          break
        case 'key': {
          const pressed = pressKeys(action.keys)
          if (/^Meta\+l$/i.test(pressed) && desk.front() === BROWSER) address = ''
          else if (address !== undefined && pressed === 'Enter') await visit()
          else if (address !== undefined && pressed === 'Meta+a') address = ''
          else {
            address = undefined
            await keyboard.press(pressed)
          }
          break
        }
        case 'open-app': {
          if (/^https?:\/\//.test(action.app)) {
            await desk.raise(BROWSER)
            await desk.now().page.goto(action.app, { waitUntil: 'domcontentloaded' }).catch(() => undefined)
          } else if (!(await desk.raise(action.app))) return { ok: false, detail: 'app-not-found' }
          break
        }
        case 'done':
        case 'say':
        case 'ask':
        case 'annotate':
        case 'read':
          return { ok: true, detail: 'Handled by the engine' }
        default:
          return { ok: false, detail: `the bench cannot ${action.type}` }
      }
      log.push({ action, at: Date.now() })
      await desk.now().page.waitForLoadState('domcontentloaded').catch(() => undefined)
      return { ok: true }
    },
    async releaseKeys() {}
  }
}

const middle = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
const seconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`

afterAll(() => {
  drainClaudeResident()
  drainCodexAppServer()
  drainCliPool()
  drainAcpAgent()
})

describe.skipIf(brains.length === 0)('long requests, real brain (live)', () => {
  for (const brain of brains) {
    const [providerId, model, effort] = brain.split('@') as [string, string?, string?]
    it(brain, async () => {
      if (!canBuildSwift()) throw new Error('this bench needs macOS with swiftc')
      const swift = startWalk()
      const browser = await chromium.launch()
      const real = createProvider({ config: { providerId, ...(model ? { model } : {}), ...(effort ? { effort } : {}), ...planAccess(providerId) } })
      real.warm?.()
      const service = DECISION_SERVICES.find((one) => one.models.some((each) => each.id === env('_DECIDER')))
      const named = service?.models.find((one) => one.id === env('_DECIDER'))
      const picker = service && named ? new SystemOnePicker({ id: service.id, model: named.id, sureAt: named.sureAt, asker: systemOneHttp({ url: service.url, ...planAccess('plan-ollama') }) }) : undefined
      picker?.warm?.()
      const rows: Array<{ name: string; missing?: string; saidDone: boolean; ms: number; calls: number; think: number; firstMs: number; steerMs: number[]; cards: number; tokens: { in: number; cached: number; out: number } }> = []
      for (let round = 0; round < ROUNDS; round += 1) {
        const past = AGAIN ? new RunHistory(mkdtempSync(join(tmpdir(), 'freedive-bench-')), () => front) : undefined
        let front: string | undefined
        let told: { name: string; facts: MemoryFact[] } = { name: '', facts: [] }
        for (const task of AGAIN ? TASKS.flatMap((one) => [one, { ...one, name: `${one.name} again` }]) : TASKS) {
          const desk = await openDesk(browser, task)
          const settings: FreediveSettings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId, approvalMode, actionSpeed: 'balanced', ttsEnabled: false, excludedApps: [], memory: [...(task.memory ?? [])], ...(model ? { model } : {}) }
          let elements: ScreenElement[] = []
          let focused: Focused = null
          let title = ''
          const log: Array<{ action: Action; at: number }> = []
          const read = async (): Promise<ScreenElement[]> => {
            const { page, cdp } = desk.now()
            try {
              const { tree, elements: listed } = await pageTree(page, cdp, W, H)
              const walked = await swift.walk(tree)
              elements = listed(walked.listed, walked.dialogs)
              focused = (await page.evaluate(FOCUSED)) as Focused
              title = await page.title()
            } catch {
              elements = []
            }
            return elements
          }
          await read()
          // A page that says what day it is has the clock of the bench set to it.
          const ahead = task.today ? Date.parse(`${task.today}T10:00:00`) - Date.now() : 0
          const frames = pageFrames(() => desk.now().page, DISPLAY, W, H, (jpeg, at) => {
            if (env('_SHOTS')) writeFileSync(join(env('_SHOTS'), `${task.name.replace(/\s/g, '-')}-${round}-${at}.jpg`), jpeg)
          }, ahead)
          let started = Date.now()
          const clock = (): string => seconds(Date.now() - started)
          let calls = 0
          let think = 0
          const tokens = { in: 0, cached: 0, out: 0 }
          const provider: Provider = {
            descriptor: real.descriptor,
            warm: real.warm?.bind(real),
            plan: async (request) => {
              calls += 1
              const from = Date.now()
              if (debug === '2') console.log(`  PROMPT ${request.userPrompt ?? ''}\n  END PROMPT`)
              if (debug) console.log(`  --- call ${calls} at ${clock()}\n${(request.userPrompt ?? '').split('USER REQUEST:')[1]?.trim()}\n${/Feedback from the previous turn[\s\S]{0,500}/i.exec(request.userPrompt ?? '')?.[0] ?? ''}`)
              let written = ''
              let first = 0
              try {
                const reply = await real.plan({ ...request, onText: (delta) => { first ||= Date.now() - from; written += delta; request.onText?.(delta) } })
                const { inputTokens = 0, cachedInputTokens = 0, outputTokens = 0 } = reply.usage ?? {}
                tokens.in += inputTokens
                tokens.cached += cachedInputTokens
                tokens.out += outputTokens
                if (debug) console.log(`  USE ${request.turnId.replace(/^.*-(?=rows|aside)/, '')} in=${inputTokens} cached=${cachedInputTokens} out=${outputTokens} first=${first} all=${Date.now() - from} picture=${request.frame ? 1 : 0}`)
                if (debug) console.log(`  wrote (${clock()}) ${written.trim() || JSON.stringify(reply)}`)
                return reply
              } catch (error) {
                if (debug) console.log(`  unusable (${clock()}) ${String(error).slice(0, 200)} ${written.trim().slice(0, 4000)}`)
                throw error
              } finally {
                think += Date.now() - from
              }
            }
          }
          const said: string[] = []
          const asked: string[] = []
          let cards = 0
          const installs: string[] = []
          const bought: Array<Outcome['cart'][number]> = []
          let verification: string | undefined
          let toAnswer: string | undefined
          let over = false
          const driver = deskDriver(desk, log)
          const steers = [...(task.meanwhile ?? [])]
          const steered: Array<{ at: number; from: number }> = []
          const steering: Array<Promise<void>> = []
          let facts: MemoryFact[] = env('_AGAIN') && task.name.endsWith(' again') && told.name === task.name.slice(0, -6) ? told.facts : env('_SET') === 'memory' && env('_KNOWN') !== '0' ? [...(task as MemoryTask).known] : env('_FACTS') ? LIFE.map((text, at): MemoryFact => ({ id: `l${at}`, text, cues: ['커피'], from: 'said', at: 0 })) : []
          const keeper = new MemoryKeeper({ enabled: () => env('_MEMORY') !== '0', facts: () => facts, save: (next) => { facts = next }, ask: (prompt, stop) => orchestrator.askQuietly(prompt, stop) })
          const orchestrator: Orchestrator = new Orchestrator({
            ...(picker ? { controlPicker: () => picker } : {}),
            copyPage: (url) => desk.copy(url),
            ...(env('_NO_READ') ? {} : { readPages: (urls: readonly string[]) => desk.read(urls) }),
            installer: {
              find: async (name) => (/^(?:figma|피그마)$/i.test(name.trim()) ? { name: 'Figma', appFile: 'Figma.app', url: 'https://desktop.figma.com/mac-arm/Figma.zip', from: 'desktop.figma.com' } : null),
              install: async (app) => {
                await new Promise((resolve) => setTimeout(resolve, 400))
                await desk.install(app.name as 'Figma')
                installs.push(app.name)
                return { ok: true, name: app.name }
              }
            },
            platform: {
              driver: {
                ...driver,
                execute: async (action, context) => {
                  // A shop keeps its cart when its page is left; the practice page forgets it.
                  if (action.type === 'open-app' && /^https?:/.test(action.app)) bought.push(...((await desk.page(BROWSER)!.evaluate('Array.isArray(window.cart) ? window.cart : []').catch(() => [])) as Outcome['cart']))
                  const result = await driver.execute(action, context)
                  focused = (await desk.now().page.evaluate(FOCUSED).catch(() => null)) as Focused
                  const next = steers[0]
                  if (next && log.length >= next.after) {
                    steers.shift()
                    // As from the microphone that stays open: said over the work, heard a moment later.
                    steering.push(new Promise((heard) => setTimeout(heard, 350)).then(() => {
                      if (debug) console.log(`  SAID (${clock()}) ${next.says}`)
                      steered.push({ at: Date.now(), from: log.length })
                      // Said once the work is over, it is the next request.
                      return orchestrator.working ? orchestrator.steer(next.says, { overheard: localAddressed({ text: next.says }) === null }) : orchestrator.sendText(next.says)
                    }))
                  }
                  return result
                }
              },
              focusedField: () => focused,
              activeApp: () => ({ name: desk.front(), title }),
              refreshActiveApp: async () => ({ name: desk.front(), title: (title = await desk.now().page.title().catch(() => title)) }),
              isSecureFieldFocused: () => focused?.secure ?? false,
              visibleElements: () => elements,
              refreshElements: read,
              installedApps: () => desk.apps.map((name) => ({ name })),
              hasApp: (name) => desk.apps.includes(name),
              defaultBrowser: () => BROWSER,
              resolveApp: (query) => {
                const name = desk.apps.find((one) => one.replace(/\s/g, '').toLowerCase() === query.replace(/\s/g, '').toLowerCase()) ?? (/^(?:chrome|크롬)$/i.test(query.trim()) ? BROWSER : undefined)
                return name ? { ok: true as const, app: { id: name, name, aliases: [] } } : { ok: false as const, reason: 'not-found' as const, candidates: [] }
              },
              readPageText: async () => (desk.front() === BROWSER ? ((await desk.now().page.evaluate(PAGE_LINES).catch(() => null)) as string | null) : null),
              readTexts: async () => (await desk.now().page.evaluate(SHORT_TEXTS).catch(() => null)) as string[] | null,
              pressIfCovered: async (handle) => {
                const { page, cdp } = desk.now()
                const node = (await pageTree(page, cdp, W, H)).node(handle)
                return node !== undefined && (await pressCovered(cdp, node))
              },
              pressElement: async (handle) => {
                const { page, cdp } = desk.now()
                const node = (await pageTree(page, cdp, W, H)).node(handle)
                const pressed = node !== undefined && (await press(cdp, node).catch(() => false))
                if (pressed) log.push({ action: { type: 'click', x: 0, y: 0, label: 'pressed itself' }, at: Date.now() })
                return pressed
              },
              setElement: async (handle, value) => {
                const { page, cdp } = desk.now()
                const node = (await pageTree(page, cdp, W, H)).node(handle)
                const set = node === undefined ? undefined : await setNumber(cdp, node, value)
                if (set !== undefined) log.push({ action: { type: 'type', text: value }, at: Date.now() })
                return set
              },
              placeNow: async (handle) => {
                const { page, cdp } = desk.now()
                const node = (await pageTree(page, cdp, W, H)).node(handle)
                return node === undefined ? 'gone' : middleOf(cdp, node, W, H)
              },
              readPageNames: async () => {
                if (desk.front() !== BROWSER) return null
                const { page, cdp } = desk.now()
                const { tree, node } = await pageTree(page, cdp, W, H)
                const { listed } = await swift.walk({ ...tree, all: true })
                return pageNames(await placesOf(cdp, listed.map((id) => ({ label: tree.nodes[id]!.label!, role: tree.nodes[id]!.role.slice(2), node: node(id) }))))
              },
              rowTexts: async (handles, labels) => {
                const { page, cdp } = desk.now()
                const { node } = await pageTree(page, cdp, W, H)
                const rows: Array<string[] | null> = handles.map(() => null)
                for (const label of new Set(labels)) {
                  const own = handles.flatMap((handle, at) => (labels[at] === label && node(handle) !== undefined ? [{ at, node: node(handle)! }] : []))
                  if (own.length > 1) (await rowWords(cdp, own.map((one) => one.node), label)).forEach((words, index) => (rows[own[index]!.at] = words))
                }
                return rows
              },
              linkTargets: async (handles, labels) => {
                const { page, cdp } = desk.now()
                const { tree, node } = await pageTree(page, cdp, W, H)
                const listed = await Promise.all(handles.map((handle) => { const id = node(handle); return id === undefined ? null : leadsTo(cdp, id) }))
                const named = await Promise.all(labels.map(async (label) => {
                  const places = new Set(await Promise.all((await swift.walk({ ...tree, find: label })).listed.map((one) => leadsTo(cdp, node(one)!))))
                  places.delete(null)
                  if (places.size > 0) return places.size === 1 ? [...places][0]! : ([...places] as string[])
                  // As the helper: links that all have one name are called by the row they stand in.
                  const alike = new Map<string, number[]>()
                  for (const [id, one] of Object.entries(tree.nodes)) if (one.role === 'AXLink' && one.label && node(id) !== undefined) alike.set(one.label, [...(alike.get(one.label) ?? []), node(id)!])
                  for (const links of [...alike.values()].filter((all) => all.length >= 3)) {
                    const own = await revealInRow(cdp, links, label, false)
                    if (own !== undefined) return leadsTo(cdp, own)
                  }
                  return null
                }))
                return [...listed, ...named]
              },
              revealNamed: async (label, _bounds, near) => {
                const { page, cdp } = desk.now()
                const { tree, node } = await pageTree(page, cdp, W, H)
                const { listed } = await swift.walk({ ...tree, find: label })
                const nodes = listed.map(node).filter((id) => id !== undefined)
                if (near === undefined) return revealIn(cdp, nodes)
                const own = await revealInRow(cdp, nodes, near)
                return own === undefined ? false : { handle: listed.find((id) => node(id) === own)!, role: 'Button', ...(await middleOf(cdp, own, W, H)) }
              }
            },
            now: () => Date.now() + ahead,
            frames,
            getProvider: () => provider,
            settings: () => settings,
            ...(past && env('_AGAIN') !== 'plain' ? { pastRuns: () => past.list() } : {}),
            memory: keeper,
            remember: (note) => {
              const next = addNote(settings.memory ?? [], note)
              if (next) settings.memory = next
              return next !== null
            },
            emit: (event) => {
              front = desk.front()
              past?.note(event)
              if (event.type === 'approval.request') {
                cards += 1
                if (debug) console.log(`  card (${clock()}) ${JSON.stringify(event.request.action)}`)
                setTimeout(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true, scope: 'once' }), 0)
              }
              if (over) return
              if (event.type === 'session.done') {
                verification = event.verification
                said.push(event.summary ?? '')
                if (event.verification === 'asked') {
                  asked.push(event.summary ?? '')
                  toAnswer = event.summary ?? ''
                } else toAnswer = undefined
              }
              if (event.type === 'transcript' && event.role === 'assistant') said.push(event.text)
              if (debug && event.type === 'error') console.log(`  error ${event.code}: ${event.message}`)
              if (debug && event.type === 'action' && event.status !== 'planned' && event.status !== 'executing') console.log(`  ${event.status} (${clock()}) ${JSON.stringify(event.action).slice(0, 300)} ${event.detail ?? ''}`)
              if (debug && event.type === 'session.done') console.log(`  done (${clock()}, ${event.verification}): ${event.summary ?? ''}`)
            },
            maxSteps: 20
          })
          if (debug) console.log(`\n=== ${task.name}: ${task.said}`)
          started = Date.now()
          await orchestrator.sendText(task.said)
          // One of them may bring up the next.
          for (let heard = 0; heard < steering.length; heard += 1) await steering[heard]
          for (let answers = 0; toAnswer !== undefined && answers < 3; answers += 1) {
            const says = task.answers?.find(([about]) => about.test(toAnswer!))?.[1]
            if (says === undefined) break
            toAnswer = undefined
            if (debug) console.log(`  PERSON (${clock()}) ${says}`)
            await orchestrator.sendText(says)
          }
          while (orchestrator.working) await new Promise((resolve) => setTimeout(resolve, 50))
          const ms = Date.now() - started
          over = true
          const chrome = desk.page(BROWSER)!
          await chrome.waitForTimeout(400)
          const web = (await chrome.evaluate(`({ playing: window.playing, cart: Array.isArray(window.cart) ? window.cart : [], searched: window.said ?? '', sort: window.sort ?? '' })`)) as { playing?: string; cart: Outcome['cart']; searched: string; sort: string }
          web.cart.unshift(...bought)
          told = { name: task.name, facts: [...keeper.facts()] }
          const end: Outcome = {
            url: new URL(chrome.url()),
            title: await chrome.title(),
            ...web,
            nodes: ((await desk.page('Figma')?.evaluate('window.nodes')) ?? []) as CanvasNode[],
            cells: ((await desk.page('연습 표')?.evaluate('window.cells')) ?? {}) as Record<string, string>,
            downloads: desk.downloads,
            kept: desk.kept,
            installs,
            memory: [...(settings.memory ?? []), ...keeper.facts().map((fact) => fact.text)],
            said: said.join('\n'),
            answer: said.at(-1) ?? '',
            asked
          }
          const missing = task.missing(end)
          const steerMs = steered.flatMap(({ at, from }) => (log[from] ? [log[from].at - at] : []))
          rows.push({ name: task.name, ...(missing ? { missing } : {}), saidDone: verification === 'verified', ms, calls, think, firstMs: (log[0]?.at ?? started) - started, steerMs, cards, tokens })
          console.log(`${brain} | ${task.name.padEnd(13)} | ${missing ? `MISSED (${missing})` : 'reached'} | said ${verification ?? '-'} | ${seconds(ms)}, brain ${seconds(think)} in ${calls} calls, first action ${seconds((log[0]?.at ?? started) - started)}${steerMs.length > 0 ? `, on after what was said ${steerMs.map(seconds).join(', ')}` : ''} | ${log.length} actions${cards > 0 ? `, ${cards} cards` : ''}${asked.length > 0 ? `, asked: ${asked.join(' / ').slice(0, 160)}` : ''}`)
          await orchestrator.stop()
          await desk.close()
        }
      }
      await browser.close()
      swift.close()
      const reached = rows.filter((row) => !row.missing)
      console.log(`${brain}: reached ${reached.length}/${rows.length}, said done but was not ${rows.filter((row) => row.missing && row.saidDone).length}, p50 ${seconds(middle(reached.map((row) => row.ms)))}, sum ${seconds(rows.reduce((sum, row) => sum + row.ms, 0))}, brain ${seconds(rows.reduce((sum, row) => sum + row.think, 0))}, calls ${rows.reduce((sum, row) => sum + row.calls, 0)}, tokens in ${rows.reduce((sum, row) => sum + row.tokens.in, 0)} (cached ${rows.reduce((sum, row) => sum + row.tokens.cached, 0)}) out ${rows.reduce((sum, row) => sum + row.tokens.out, 0)}, first action p50 ${seconds(middle(rows.map((row) => row.firstMs)))}`)
      if (AGAIN) for (const [name, own] of [['first', rows.filter((_, at) => at % 2 === 0)], ['again', rows.filter((_, at) => at % 2 === 1)]] as const) console.log(`${brain} ${name}: reached ${own.filter((row) => !row.missing).length}/${own.length}, p50 ${seconds(middle(own.map((row) => row.ms)))}, sum ${seconds(own.reduce((sum, row) => sum + row.ms, 0))}, calls ${own.reduce((sum, row) => sum + row.calls, 0)}`)
      expect(rows.length).toBe(TASKS.length * ROUNDS * (AGAIN ? 2 : 1))
    }, 1_800_000)
  }
})
