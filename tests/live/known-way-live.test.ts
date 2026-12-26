// A request that went well once, said again, on real pages (TASK-95): the first time with a brain that takes as long as step-5 does and
// writes the steps of STEPS, then as told in its first prompt (the whole way in one reply), then walked by Freedive itself.
// FREEDIVE_LIVE_WAY=1 FREEDIVE_LIVE_OUT=file npx vitest run tests/live/known-way-live.test.ts; FREEDIVE_LIVE_ONLY=npm for one.
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import { RunHistory } from '../../src/main/app/run-history'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { openRealChrome, realPlatform, untilMacIsFree } from './real-chrome'

const OUT = process.env['FREEDIVE_LIVE_OUT']
const say = (line: string): void => (OUT ? appendFileSync(OUT, `${line}\n`) : console.log(line))
/** One step, a whole way in one reply, and a look at the end: medians of 91 recorded tasks on step-5. */
const [ONE_MS, WHOLE_MS] = [1300, 2400]

type Step = Record<string, unknown>
const click = (label: string): Step => ({ type: 'click', x: 0, y: 0, label, byName: true })
const CASES: Record<string, { said: (name: string) => string; names: string[]; steps: (name: string) => Step[]; start: string; there: (url: string, name: string) => boolean }> = {
  pypi: {
    said: (name) => `PyPI에서 ${name} 패키지 배포 이력 보여 줘`,
    names: ['requests', 'numpy', 'flask'],
    steps: (name) => [{ type: 'open-app', app: `https://pypi.org/project/${name}/` }, click('Release history')],
    start: 'https://example.com/',
    there: (url, name) => url.toLowerCase().includes(`/project/${name}/`) && url.includes('#history')
  },
  github: {
    said: (name) => `깃허브 ${name} 저장소 이슈 열어 줘`,
    names: ['vitejs/vite', 'vuejs/core', 'sveltejs/svelte'],
    steps: (name) => [{ type: 'open-app', app: `https://github.com/${name}` }, click('Issues')],
    start: 'https://example.com/',
    there: (url, name) => url.includes(`${name}/issues`)
  },
  wiki: {
    said: (name) => `위키백과에서 ${name} 찾아서 같이 보기로 가 줘`,
    names: ['장영실', '안중근', '윤동주'],
    steps: (name) => [{ type: 'open-app', app: 'https://ko.wikipedia.org/wiki/위키백과:대문' }, { type: 'type', text: name, label: '위키백과 검색', submit: true }, click('같이 보기')],
    start: 'https://example.com/',
    there: (url, name) => url.includes(name) && url.includes('#같이_보기')
  }
}

for (const [id, { said, names, steps, start, there }] of Object.entries(CASES)) {
  it.skipIf(process.env['FREEDIVE_LIVE_WAY'] !== '1' || (process.env['FREEDIVE_LIVE_ONLY'] ?? id) !== id)(`walks the way of ${id} again`, async () => {
    await untilMacIsFree()
    const window = await openRealChrome(1280, 800, ['--mute-audio'])
    const dir = mkdtempSync(join(tmpdir(), 'freedive-way-live-'))
    const log: Array<{ action: Action; at: number }> = []
    let [clock, calls, whole] = [0, 0, false]
    let left: Step[] = []
    let wanted = ''
    const now = (): number => Date.now() + clock
    const right: boolean[] = []
    try {
      const { read, ...adapter } = realPlatform(window, log)
      const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
      const history = new RunHistory(dir, () => adapter.activeApp?.()?.name)
      const provider = {
        descriptor: { id: 'scripted', label: 'scripted', kind: 'local', capabilities: { streaming: false }, supportsImages: true, defaultModel: 'none' },
        plan: async (request: { turnId: string }) => {
          if (request.turnId.endsWith('-pick')) return { actions: [] }
          calls += 1
          // It looks where it is, as a brain does: there already, it says so.
          const actions = left.length === 0 || there(decodeURI(window.page.url()), wanted) ? [{ type: 'done', summary: '했습니다.' }] : left.splice(0, whole ? left.length : 1)
          await new Promise((done) => setTimeout(done, actions.length > 1 ? WHOLE_MS : ONE_MS))
          return { actions }
        }
      } as unknown as Provider
      const orchestrator = new Orchestrator({
        platform: adapter,
        frames: {
          snapshot: async () => ({ mimeType: 'image/png', dataBase64: Buffer.from(`${window.page.url()} ${(adapter.visibleElements?.(window.content) ?? []).map((one) => `${one.label}${Math.round(one.y)}`).join()}`).toString('base64'), width: 1280, height: 800, display, capturedAt: now() })
        },
        getProvider: () => provider,
        settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'scripted', approvalMode: 'risky-only', localCommands: true, learnNames: false, ttsEnabled: false, excludedApps: [] }) as never,
        emit: (event) => {
          history.note(event)
          if (event.type === 'error' || event.type === 'approval.request' || process.env['FREEDIVE_LIVE_DEBUG'] === '1') say(`   ${JSON.stringify(event).slice(0, 700)}`)
        },
        pastRuns: () => (history.list()),
        now,
        maxSteps: 12
      })
      const go = async (name: string, how: string, told = false): Promise<void> => {
        clock += 600_000
        await window.page.goto(start, { waitUntil: 'domcontentloaded' })
        for (let tries = 0; tries < 30 && (await read(window.content)).length < 1; tries += 1) await window.page.waitForTimeout(150)
        await window.page.waitForTimeout(500)
        ;[left, whole, calls, wanted] = [steps(name), told, 0, name]
        const [before, from] = [log.length, Date.now()]
        await orchestrator.sendText(said(name))
        const all = Date.now() - from
        for (let tries = 0; tries < 10 && !there(decodeURI(window.page.url()), name); tries += 1) await window.page.waitForTimeout(250)
        const run = history.list()[0]
        const did = log.slice(before)
        const ok = there(decodeURI(window.page.url()), name)
        right.push(ok)
        if (!ok) say(`   listed: ${(await read(window.content)).map((one) => `${one.role} ${one.label}`.slice(0, 40)).slice(0, 90).join(' | ')}`)
        say(`${ok ? 'ok  ' : 'NOT '} ${id} ${how.padEnd(22)} ${name.padEnd(16)} last step at ${String((did.at(-1)?.at ?? from) - from).padStart(5)} ms, all ${String(all).padStart(5)} ms, brain ${calls}, walked ${run?.way ?? 0} of ${run?.steps.length}, ${run?.end}${ok ? '' : ` | ${window.page.url()} | ${JSON.stringify(run?.steps)}`}`)
      }
      // A page of that site once before, so that Chrome lists it at once.
      await window.page.goto(start, { waitUntil: 'domcontentloaded' })
      await go(names[0]!, 'first time')
      const kept = history.list()
      await go(names[0]!, 'second time')
      await go(names[0]!, 'third time')
      await go(names[1]!, 'another name')
      await go(names[2]!, 'a third name')
      expect(kept.length).toBeGreaterThan(0)
    } finally {
      await window.close()
      rmSync(dir, { recursive: true, force: true })
    }
    expect(right).toEqual(right.map(() => true))
  }, 240_000)
}
