// Between two steps, on real pages (TASK-96): a click is made, a page comes, the brain is asked. Was it asked too early (the page was
// not there: a call for nothing), or late (time in which nobody did anything)? The brain is a script that takes 1.3 s, as step-5 does.
// FREEDIVE_LIVE_BETWEEN=1 FREEDIVE_LIVE_OUT=file npx vitest run tests/live/between-steps-live.test.ts; FREEDIVE_LIVE_ONLY=github,bbc
import { appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Provider } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { openRealChrome, realPlatform, untilMacIsFree, type Did } from './real-chrome'
import { windowFrames } from './window-frames'

const OUT = process.env['FREEDIVE_LIVE_OUT']
const say = (line: string): void => (OUT ? appendFileSync(OUT, `${line}\n`) : console.log(line))
const BRAIN_MS = 1300
/** One look at the screen: 100 as Electron's capture takes, 0 through the stream. */
const LOOK_MS = Number(process.env['FREEDIVE_LIVE_LOOK_MS'] ?? 100)
const FLOWS: Record<string, { start: string; steps: RegExp[] }> = {
  github: { start: 'https://github.com/vitejs/vite', steps: [/^Issues/, /^Pull requests/, /^Discussions/, /^Actions/] },
  react: { start: 'https://react.dev/learn', steps: [/^Reference$/, /^Community$/, /^Blog$/, /^Learn$/] },
  node: { start: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs', steps: [/^About$/, /^Download$/, /^Blog$/] },
  pydocs: { start: 'https://docs.python.org/3/library/index.html', steps: [/^next$/, /^next$/, /^next$/] },
  wiki: { start: 'https://ko.wikipedia.org/wiki/장영실', steps: [/^토론$/, /^문서$/, /^역사 보기$/] },
  hn: { start: 'https://news.ycombinator.com/', steps: [/^new$/, /^past$/, /^ask$/, /^show$/] },
  bbc: { start: 'https://www.bbc.com/news', steps: [/^Sport$/, /^Business$/, /^Technology$/] },
  apple: { start: 'https://www.apple.com/kr/', steps: [/^Mac$/, /^iPad$/, /^iPhone$/, /^Watch$/] },
  vite: { start: 'https://vite.dev/guide/', steps: [/^Config$/, /^Plugins$/, /^Guide$/] },
  nextjs: { start: 'https://nextjs.org/docs', steps: [/^Installation$/, /^Project Structure$/, /^Layouts and Pages$/] }
}

it.skipIf(process.env['FREEDIVE_LIVE_BETWEEN'] !== '1')('asks as soon as the page is there, and not before', async () => {
  await untilMacIsFree()
  const window = await openRealChrome(1280, 800, ['--mute-audio'])
  const log: Did[] = []
  let seen: Awaited<ReturnType<typeof windowFrames>> | undefined
  const total = { early: 0, idle: [] as number[], steps: 0, half: 0, again: 0 }
  try {
    const { read, ...adapter } = realPlatform(window, log)
    const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
    seen = await windowFrames(window, display, join(import.meta.dirname, '../../resources/bin/freedive-eyes'), LOOK_MS)
    const TRACE = process.env['FREEDIVE_LIVE_TRACE'] === '1'
    const trace: Array<{ at: number; ms: number; what: string }> = []
    const timed = <T extends object>(whose: T, names: readonly string[]): T => {
      if (!TRACE) return whose
      const out = { ...whose } as Record<string, unknown>
      for (const name of names) {
        const real = (whose as Record<string, unknown>)[name]
        if (typeof real !== 'function') continue
        out[name] = (...args: unknown[]) => {
          const at = Date.now()
          const got = (real as (...args: unknown[]) => unknown).apply(whose, args)
          if (got instanceof Promise) return got.finally(() => trace.push({ at, ms: Date.now() - at, what: name }))
          return got
        }
      }
      return out as T
    }
    const moves: Array<{ at: number; url: string }> = []
    const ready: number[] = []
    window.page.on('framenavigated', (frame) => { if (frame === window.page.mainFrame()) moves.push({ at: Date.now(), url: frame.url() }) })
    window.page.on('domcontentloaded', () => ready.push(Date.now()))
    for (const [id, { start, steps }] of Object.entries(FLOWS)) {
      if (process.env['FREEDIVE_LIVE_ONLY'] && !process.env['FREEDIVE_LIVE_ONLY'].split(',').includes(id)) continue
      const asks: Array<{ at: number; listed: string[]; later: string[]; url: string; did: number; withdrawn?: boolean }> = []
      let [step, tries] = [0, 0]
      const provider = {
        descriptor: { id: 'scripted', label: 'scripted', kind: 'local', capabilities: { streaming: false }, supportsImages: true, defaultModel: 'none' },
        plan: async (request: { turnId: string; userPrompt?: string; signal?: AbortSignal }) => {
          if (request.turnId.endsWith('-pick')) return { actions: [] }
          const listed = [...(request.userPrompt ?? '').matchAll(/^#(\d+) \[(\w+)\] "((?:[^"\\]|\\.)*)"/gm)].map((one) => ({ number: Number(one[1]), label: one[3]! }))
          const ask: (typeof asks)[number] = { at: Date.now(), listed: listed.map((one) => one.label), later: [], url: window.page.url(), did: log.length }
          asks.push(ask)
          await new Promise((done) => { setTimeout(done, BRAIN_MS); request.signal?.addEventListener('abort', done, { once: true }) })
          // More of the page came, and the question is put again.
          if (request.signal?.aborted) { ask.withdrawn = true; throw new Error('aborted') }
          ask.later = (await read(window.content)).map((one) => one.label)
          if (step >= steps.length) return { actions: [{ type: 'done', summary: '했습니다.' }] }
          const next = listed.find((one) => steps[step]!.test(one.label))
          // Not there yet: a brain that sees half a page waits or looks again.
          if (!next && (tries += 1) < 4) return { actions: [{ type: 'wait', ms: 500 }] }
          ;[step, tries] = [step + 1, 0]
          return { actions: next ? [{ type: 'click', element: next.number }] : [{ type: 'done', summary: '못 찾았습니다.' }] }
        }
      } as unknown as Provider
      const orchestrator = new Orchestrator({
        platform: timed(adapter, Object.keys(adapter)),
        ...(TRACE ? { sleep: async (ms: number, signal?: AbortSignal) => { const at = Date.now(); await new Promise<void>((done) => { const timer = setTimeout(done, ms); signal?.addEventListener('abort', () => (clearTimeout(timer), done())) }); trace.push({ at, ms: Date.now() - at, what: 'sleep' }) } } : {}),
        frames: timed(seen!.frames, ['snapshot']),
        getProvider: () => provider,
        settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'scripted', approvalMode: 'full-access', localCommands: false, learnNames: false, ttsEnabled: false, excludedApps: [] }) as never,
        emit: (event) => {
          if (event.type === 'error' || process.env['FREEDIVE_LIVE_DEBUG'] === '1') say(`   ${JSON.stringify(event).slice(0, 600)}`)
        },
        maxSteps: 12
      })
      await window.page.goto(start, { waitUntil: 'domcontentloaded', timeout: 20_000 }).catch(() => undefined)
      await window.page.waitForTimeout(2500)
      await read(window.content)
      const from = Date.now()
      await orchestrator.sendText(`${id}에서 메뉴를 차례로 눌러 봐`)
      const all = Date.now() - from
      const taken = asks.filter((one) => !one.withdrawn)
      total.again += asks.length - taken.length
      for (let index = 1; index < taken.length; index += 1) {
        const [before, ask] = [taken[index - 1]!, taken[index]!]
        const click = log.slice(before.did, ask.did).filter((one) => one.action.type === 'click').at(-1)
        if (!click) { say(`   ${id} ${index}: asked again without a click`); continue }
        if (click.refused) { say(`   ${id} ${index}: another window lay over it, not pressed`); continue }
        // The address this click led to: the first move after it, whenever it came.
        const move = moves.find((one) => one.at > click.at - 60)
        const dom = move && ready.find((at) => at >= move.at)
        const there = move && dom !== undefined && dom - move.at < 3000 && (taken[index + 1] === undefined || dom < taken[index + 1]!.at) ? Math.max(move.at, dom) : move?.at
        const share = ask.later.length === 0 ? 0 : ask.later.filter((label) => ask.listed.includes(label.replace(/\s+/g, ' ').trim()) || ask.listed.some((one) => one.slice(0, 30) === label.replace(/\s+/g, ' ').trim().slice(0, 30))).length / ask.later.length
        if (TRACE) say(trace.filter((one) => one.at + one.ms >= click.at - 5 && one.at <= ask.at).sort((a, b) => a.at - b.at).map((one) => `      ${String(one.at - click.at).padStart(6)} ${String(one.ms).padStart(5)} ms  ${one.what}`).join('\n'))
        const late = there === undefined ? undefined : ask.at - there
        total.steps += 1
        if (late === undefined || late < 0) total.early += 1
        else total.idle.push(late)
        if (share < 0.7) total.half += 1
        say(`${id.padEnd(8)} ${String(index).padStart(2)}  page there ${there === undefined ? '  none' : String(there - click.at).padStart(6)} ms after the click, asked ${String(ask.at - click.at).padStart(5)} ms after it${late === undefined || late < 0 ? '  TOO EARLY' : ''}, ${ask.listed.length} listed, ${Math.round(share * 100)}% of what was there 1.3 s later`)
      }
      say(`${id.padEnd(8)} all ${all} ms, ${taken.length} questions for ${steps.length} clicks${asks.length > taken.length ? `, ${asks.length - taken.length} put again` : ''}`)
    }
  } finally {
    seen?.close()
    await window.close()
  }
  const idle = [...total.idle].sort((a, b) => a - b)
  say(`ALL ${total.steps} steps: too early ${total.early}, on half a page ${total.half}, put again ${total.again}, idle median ${idle[Math.floor(idle.length / 2)]} ms, sum ${idle.reduce((a, b) => a + b, 0)} ms`)
  expect(total.steps).toBeGreaterThan(0)
}, 280_000)
