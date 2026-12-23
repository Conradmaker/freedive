import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

const spawned: Array<{ cmd: string; args: string[] }> = []
vi.mock('node:child_process', () => ({
  spawn: vi.fn((cmd: string, args: string[]) => {
    spawned.push({ cmd, args })
    const child = new EventEmitter() as EventEmitter & { unref: () => void }
    child.unref = () => undefined
    setTimeout(() => child.emit('exit', 0), 0)
    return child
  }),
  execFile: vi.fn((_cmd: string, _args: string[], _opts: unknown, cb: (e: Error | null, out: string) => void) => cb(null, ''))
}))

const { parseLaunchFirst, parseLocalCommand } = await import('../../src/main/core/local-commands')
const { validateActionPlan } = await import('../../src/main/core/action-validation')
const { MacOsDriver } = await import('../../src/main/platform/macos')

const SEARCH_WEATHER = 'https://www.google.com/search?q=%EB%82%A0%EC%94%A8'

describe('TASK-54: compound requests and the browser a page opens in', () => {
  it('splits Korean "열어서/켜서/실행해서/띄워서" requests like "열고"', () => {
    expect(parseLaunchFirst('사파리 열어서 날씨 검색해줘')).toEqual({ app: 'Safari', rest: '날씨 검색해줘' })
    expect(parseLaunchFirst('크롬 켜서 유튜브 틀어줘')).toEqual({ app: 'Google Chrome', rest: '유튜브 틀어줘' })
    expect(parseLaunchFirst('메모 앱 실행해서 장보기 목록 써줘')).toEqual({ app: 'Notes', rest: '장보기 목록 써줘' })
    expect(parseLaunchFirst('계산기 띄워서 2 더하기 2 해줘')).toEqual({ app: 'Calculator', rest: '2 더하기 2 해줘' })
    // A setting is no app: the model takes it.
    expect(parseLaunchFirst('블루투스 켜서 에어팟 연결해줘')).toBeNull()
  })

  it('never searches the web for the whole compound sentence with a browser in front', () => {
    for (const [said, browser] of [['사파리 열고 날씨 검색해줘', 'Safari'], ['사파리 열어서 날씨 검색해줘', 'Safari'], ['크롬 켜서 날씨 검색해줘', 'Google Chrome']]) {
      expect(parseLocalCommand(said!, { platform: 'darwin', frontApp: 'Safari' })?.actions, said).toEqual([{ type: 'open-app', app: SEARCH_WEATHER, browser }])
    }
  })

  it('opens a page in the browser in front, and only for a real browser name', () => {
    const open = (said: string, frontApp: string) => parseLocalCommand(said, { platform: 'darwin', frontApp })?.actions[0]
    expect(open('유튜브 열어줘', 'Google Chrome')).toEqual({ type: 'open-app', app: 'https://www.youtube.com', browser: 'Google Chrome' })
    expect(open('날씨 검색해줘', 'Arc')).toEqual({ type: 'open-app', app: SEARCH_WEATHER, browser: 'Arc' })
    // "arc" inside another app's name is no browser; an app is never given a browser.
    expect(open('유튜브 열어줘', 'Archive Utility')).toEqual({ type: 'open-app', app: 'https://www.youtube.com' })
    expect(open('계산기 열어줘', 'Safari')).toEqual({ type: 'open-app', app: 'Calculator' })
    // The browser named in the request wins over the one in front.
    expect(open('크롬에서 날씨 찾아줘', 'Safari')).toEqual({ type: 'open-app', app: SEARCH_WEATHER, browser: 'Google Chrome' })
  })

  it('keeps a browser only for a web page when validating a plan', () => {
    const plan = validateActionPlan({
      actions: [
        { type: 'open-app', app: 'https://example.com', browser: 'Safari' },
        { type: 'open-app', app: 'Notes', browser: 'Safari' }
      ]
    })
    expect(plan.ok && plan.actions).toEqual([
      { type: 'open-app', app: 'https://example.com', browser: 'Safari' },
      { type: 'open-app', app: 'Notes' }
    ])
  })

  it.runIf(process.platform === 'darwin')('macOS opens the page with the named browser, and the default one when it is unknown', async () => {
    const driver = new MacOsDriver()
    vi.spyOn(driver, 'resolveApp').mockImplementation(async (query: string) =>
      query === 'Safari'
        ? { ok: true as const, app: { id: 'safari', name: 'Safari', path: '/Applications/Safari.app', aliases: ['safari'] } }
        : { ok: false as const, reason: 'not-found' as const, candidates: [] }
    )
    const ctx = { dryRun: false, signal: new AbortController().signal } as never
    spawned.length = 0
    await driver.execute({ type: 'open-app', app: 'https://example.com', browser: 'Safari' }, ctx)
    await driver.execute({ type: 'open-app', app: 'https://example.com', browser: 'Netscape' }, ctx)
    await driver.execute({ type: 'open-app', app: 'https://example.com' }, ctx)
    expect(spawned.filter((s) => s.cmd === '/usr/bin/open').map((s) => s.args)).toEqual([
      ['-a', '/Applications/Safari.app', 'https://example.com'],
      ['https://example.com'],
      ['https://example.com']
    ])
  })
})
