// What is said all day over a real YouTube video, through the whole engine and with no brain at all (TASK-92).
// FREEDIVE_LIVE_EVERYDAY=1 npx vitest run tests/live/everyday-live.test.ts; the lines go to FREEDIVE_LIVE_OUT too.
// FREEDIVE_LIVE_AHEAD=1 reads the state ahead as the voice path does.
import { execFileSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { Orchestrator } from '../../src/main/core/orchestrator'
import type { Provider } from '@shared/provider'
import { openRealChrome, realPlatform, untilMacIsFree, type RealWindow } from './real-chrome'

type RealPage = RealWindow['page']
const OUT = process.env['FREEDIVE_LIVE_OUT']
const say = (line: string): void => (OUT ? appendFileSync(OUT, `${line}\n`) : console.log(line))
type Player = { paused: boolean; t: number; rate: number; vol: number; muted: boolean; full: boolean; cc: string | null; theater: boolean; url: string }
const PLAYER =
  "(() => { const v = document.querySelector('#movie_player video'); return { paused: v.paused, t: v.currentTime, rate: v.playbackRate, vol: v.volume, muted: v.muted, full: !!document.fullscreenElement, cc: document.querySelector('.ytp-subtitles-button')?.getAttribute('aria-pressed') ?? null, theater: !!document.querySelector('ytd-watch-flexy[theater]'), url: location.search } })()"

const CASES: Array<{ said: string; took: (before: Player, after: Player) => boolean }> = [
  { said: '잠깐만 멈춰봐', took: (_, after) => after.paused },
  { said: '다시 재생', took: (_, after) => !after.paused },
  { said: '10초 앞으로', took: (before, after) => after.t - before.t > 9 },
  { said: 'go back like thirty seconds', took: (before, after) => after.t < before.t || after.t < 3 },
  { said: '1.5배속으로', took: (_, after) => after.rate === 1.5 },
  { said: '원래 속도로', took: (_, after) => after.rate === 1 },
  { said: '全屏', took: (_, after) => after.full },
  { said: '아 전체화면 풀어', took: (_, after) => !after.full },
  { said: 'theater mode please', took: (before, after) => after.theater !== before.theater },
  { said: '소리 좀 줄여', took: (before, after) => after.vol < before.vol },
  { said: '소리 좀 키워', took: (before, after) => after.vol > before.vol },
  { said: 'ちょっと止めて', took: (_, after) => after.paused },
  { said: '재생', took: (_, after) => !after.paused },
  { said: '다음 거 틀어', took: (before, after) => after.url !== before.url }
]

it.skipIf(process.env['FREEDIVE_LIVE_EVERYDAY'] !== '1')('does what is said all day without a brain', async () => {
  await untilMacIsFree()
  const window = await openRealChrome(1280, 800)
  const log: Array<{ action: Action; at: number }> = []
  let asked = 0
  const provider = {
    descriptor: { id: 'none', label: 'none', kind: 'local', supportsImages: true, defaultModel: 'none' },
    plan: async () => {
      asked += 1
      return { actions: [{ type: 'done' as const, summary: 'nothing' }] }
    }
  } as unknown as Provider
  const right: string[] = []
  try {
    const platform = realPlatform(window, log)
    const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
    const { read, ...adapter } = platform
    const orchestrator = new Orchestrator({
      platform: adapter,
      frames: { snapshot: async () => ({ mimeType: 'image/png', dataBase64: 'AAAA', width: 1280, height: 800, display, capturedAt: Date.now() }) },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'none', approvalMode: 'risky-only', localCommands: true, ttsEnabled: false, excludedApps: [] }) as never,
      emit: (event) => {
        if (event.type === 'error' || event.type === 'approval.request' || process.env['FREEDIVE_LIVE_DEBUG'] === '1') say(`   ${JSON.stringify(event).slice(0, 300)}`)
      }
    })
    await window.page.goto('https://www.youtube.com/watch?v=aqz-KE-bpKQ', { waitUntil: 'domcontentloaded' })
    for (let tries = 0; tries < 40 && (await read(window.content)).length < 10; tries += 1) await window.page.waitForTimeout(250)
    // Silent until a key was pressed (Chrome lets no page begin with sound by itself), and left alone once it began.
    await window.page.evaluate("document.querySelector('#movie_player').mute(); document.querySelector('#movie_player').playVideo()")
    for (let tries = 0; tries < 80; tries += 1) {
      if (await window.page.evaluate("(() => { const p = document.querySelector('#movie_player'); return p.getPlayerState() === 1 && !p.classList.contains('ad-showing') && p.getCurrentTime() > 2 })()")) break
      await window.page.waitForTimeout(500)
    }
    for (const { said, took } of CASES) {
      // Hardly to be heard, and only once a real key was pressed.
      if (log.length > 0) await window.page.evaluate("(() => { const p = document.querySelector('#movie_player'); if (p.isMuted()) { p.unMute(); p.setVolume(10) } })()")
      const before = (await window.page.evaluate(PLAYER)) as Player
      // As spoken: the words are here some 140 ms before the end of the sentence is sure.
      if (process.env['FREEDIVE_LIVE_AHEAD'] === '1') {
        orchestrator.speechStarted()
        orchestrator.everydayCommand(said)
        await window.page.waitForTimeout(140)
      }
      const [steps, brains, from] = [log.length, asked, Date.now()]
      await orchestrator.sendText(said)
      const all = Date.now() - from
      await window.page.waitForTimeout(900)
      const after = (await window.page.evaluate(PLAYER)) as Player
      const did = log.slice(steps)
      const ok = took(before, after) && asked === brains
      if (ok) right.push(said)
      else say(`   listed: ${platform.visibleElements?.(window.content)?.filter((one) => /\([a-z]\)|슬라이더|slider/i.test(one.label)).map((one) => one.label).join(', ')} of ${platform.visibleElements?.(window.content)?.length}, title ${platform.activeApp?.()?.title}, focus ${JSON.stringify(platform.focusedField?.())}`)
      say(`${ok ? 'ok  ' : 'NOT '} ${said} | first ${did[0] ? did[0].at - from : '-'} ms, all ${all} ms | ${did.map((one) => (one.action.type === 'key' ? one.action.keys.join('+') : one.action.type)).join(' ')} | brains ${asked - brains}${ok ? '' : ` | ${JSON.stringify(before)} -> ${JSON.stringify(after)}`}`)
    }
  } finally {
    await window.close()
  }
  expect(right).toEqual(CASES.map((one) => one.said))
}, 900_000)

/** The clipboard as text, or undefined when it holds anything else: that could not be put back. */
function clipboardText(): string | undefined {
  const kinds = execFileSync('/usr/bin/osascript', ['-e', 'clipboard info'], { encoding: 'utf8' })
  const names = kinds.split(',').map((one) => one.trim()).filter((one) => one && !/^\d+$/.test(one))
  return names.every((name) => /^(?:string|Unicode text|«class (?:utf8|ut16)»)$/.test(name)) ? execFileSync('/usr/bin/pbpaste', { encoding: 'utf8' }) : undefined
}

// FREEDIVE_LIVE_EVERYDAY=link: whether the address is copied, and the page has the keyboard again after it.
it.skipIf(process.env['FREEDIVE_LIVE_EVERYDAY'] !== 'link')('copies the address of a page and leaves the keyboard with the page', async () => {
  await untilMacIsFree()
  const kept = clipboardText()
  if (kept === undefined) return say('skipped: the clipboard holds something that is not text')
  const window = await openRealChrome(1100, 760)
  const log: Array<{ action: Action; at: number }> = []
  try {
    const { read, ...adapter } = realPlatform(window, log)
    const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
    const provider = { descriptor: { id: 'none', label: 'none', kind: 'local', supportsImages: true, defaultModel: 'none' }, plan: async () => ({ actions: [{ type: 'done' as const, summary: 'nothing' }] }) } as unknown as Provider
    const orchestrator = new Orchestrator({
      platform: adapter,
      frames: { snapshot: async () => ({ mimeType: 'image/png', dataBase64: 'AAAA', width: 1100, height: 760, display, capturedAt: Date.now() }) },
      getProvider: () => provider,
      settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'none', approvalMode: 'risky-only', localCommands: true, ttsEnabled: false, excludedApps: [] }) as never,
      emit: () => undefined
    })
    await window.page.goto('https://example.com/?from=freedive', { waitUntil: 'domcontentloaded' })
    await window.page.evaluate('window.pressed = []; addEventListener("keydown", (event) => window.pressed.push(event.key)); 0')
    for (let tries = 0; tries < 30 && (await read(window.content)).length < 2; tries += 1) await window.page.waitForTimeout(250)
    const from = Date.now()
    await orchestrator.sendText('이 페이지 링크 복사해줘')
    const all = Date.now() - from
    await window.page.waitForTimeout(300)
    const copied = execFileSync('/usr/bin/pbpaste', { encoding: 'utf8' })
    await window.driver.execute({ type: 'key', keys: ['j'] }, { dryRun: false, display } as never)
    await window.page.waitForTimeout(200)
    const pressed = (await window.page.evaluate('window.pressed')) as string[]
    say(`copied ${copied === window.page.url()} | keys ${log.map((one) => (one.action.type === 'key' ? one.action.keys.join('+') : one.action.type)).join(', ')} | all ${all} ms | the page got ${JSON.stringify(pressed)}`)
    expect(copied).toBe(window.page.url())
    expect(pressed.at(-1)).toBe('j')
  } finally {
    execFileSync('/usr/bin/pbcopy', { input: kept })
    await window.close()
  }
}, 300_000)

// FREEDIVE_LIVE_EVERYDAY=parts: requests in several parts on real pages, one after the other and with no brain (TASK-93).
type Seen = { url: string; full: boolean; vol: number; rate: number; t: number; pages: number; title: string }
const BUNNY = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
const watches = (before: Seen, after: Seen): boolean => /\/watch\?v=/.test(after.url) && after.url !== before.url
const PARTS: Array<{ said: string; at?: string; took: (before: Seen, after: Seen) => boolean }> = [
  { said: '고양이 영상 검색해서 첫 번째 거 틀어 줘', at: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', took: (_, after) => /\/watch\?v=(?!aqz-KE-bpKQ)/.test(after.url) },
  // This one begins without an advertisement, which obeys no speed key.
  { said: '전체 화면으로 하고 소리 좀 줄여', at: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', took: (before, after) => after.full && after.vol < before.vol },
  { said: 'exit full screen and play it at 1.5 speed', took: (_, after) => !after.full && after.rate === 1.5 },
  { said: 'search lofi hip hop and play the first one', took: (before, after) => /\/watch\?v=/.test(after.url) && after.url !== before.url },
  { said: '유튜브에서 재즈 피아노 틀어 줘', at: 'https://example.com/', took: (_, after) => /\/watch\?v=/.test(after.url) },
  // Its results are called "Coldplay".
  { said: '유튜브에서 콜드플레이 틀어 줘', at: 'https://example.com/', took: (_, after) => /\/watch\?v=/.test(after.url) },
  { said: '세종대왕 검색해서 맨 아래로 내려 줘', at: 'https://ko.wikipedia.org/wiki/서울특별시', took: (_, after) => /세종/.test(decodeURIComponent(after.url)) },
  // Two of them fit into this window: the page is moved on to the one asked for.
  { said: '고양이 영상 검색해서 다섯 번째 거 틀어 줘', at: BUNNY, took: watches },
  { said: '북마크하고 이 탭 닫아 줘', at: 'tab https://example.com/?from=freedive', took: (before, after) => after.pages === before.pages - 1 }
]

// FREEDIVE_LIVE_EVERYDAY=again: put right, gone on with and taken back, each about the one before it (TASK-94).
const AGAIN: typeof PARTS = [
  { said: '두 번째 거 틀어 줘', at: 'list https://www.youtube.com/results?search_query=고양이+영상', took: watches },
  { said: '아니 세 번째 거', took: watches },
  { said: '취소', took: (_, after) => /\/results/.test(after.url) },
  { said: '볼륨 올려 아니 내려', at: BUNNY, took: (before, after) => after.vol < before.vol },
  { said: '더', took: (before, after) => after.vol < before.vol },
  { said: '원래대로 해 줘', took: (before, after) => after.vol > before.vol },
  { said: '1.5배속으로', took: (_, after) => after.rate === 1.5 },
  { said: '아니 두 배로', took: (_, after) => after.rate === 2 },
  { said: '취소', took: (_, after) => after.rate === 1.5 },
  { said: '30초 앞으로', took: (before, after) => after.t - before.t > 29 },
  { said: 'no, back', took: (before, after) => after.t < before.t },
  { said: '유튜브에서 재즈 피아노 틀어 줘', at: 'https://example.com/', took: watches },
  { said: '아니 보사노바로', took: (before, after) => watches(before, after) && /bossa|보사/i.test(after.title) }
]
// FREEDIVE_LIVE_SAID='유튜브에서 비욘세 틀어 줘|…': anything to be played, from an empty page; the title in the line tells what came of it.
const SAID: typeof PARTS = (process.env['FREEDIVE_LIVE_SAID'] ?? '').split('|').filter(Boolean).map((said) => ({ said, at: 'https://example.com/', took: watches }))
const WHICH = (SAID.length > 0 ? SAID : process.env['FREEDIVE_LIVE_EVERYDAY'] === 'again' ? AGAIN : PARTS).filter((one) => one.said.includes(process.env['FREEDIVE_LIVE_ONLY'] ?? ''))

it.skipIf(!/^(?:parts|again)$/.test(process.env['FREEDIVE_LIVE_EVERYDAY'] ?? ''))('does a request in parts, and what is said about the last one, on real pages without a brain', async () => {
  await untilMacIsFree()
  // Not to be heard, whatever plays.
  const window = await openRealChrome(1280, 800, ['--mute-audio'])
  const log: Array<{ action: Action; at: number }> = []
  let asked = 0
  const right: string[] = []
  try {
    const { read, ...adapter } = realPlatform(window, log)
    const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
    const provider = {
      descriptor: { id: 'none', label: 'none', kind: 'local', supportsImages: true, defaultModel: 'none', capabilities: { streaming: false } },
      plan: async () => {
        asked += 1
        return { actions: [{ type: 'done' as const, summary: 'nothing' }] }
      }
    } as unknown as Provider
    const orchestrator = new Orchestrator({
      platform: adapter,
      frames: { snapshot: async () => ({ mimeType: 'image/png', dataBase64: 'AAAA', width: 1280, height: 800, display, capturedAt: Date.now() }) },
      getProvider: () => provider,
      maxSteps: 12,
      settings: () => ({ ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'none', approvalMode: 'risky-only', localCommands: true, ttsEnabled: false, excludedApps: [] }) as never,
      emit: (event) => {
        if (event.type === 'error' || event.type === 'approval.request' || process.env['FREEDIVE_LIVE_DEBUG'] === '1') say(`   ${JSON.stringify(event).slice(0, 300)}`)
      }
    })
    const pages = (): RealPage[] => window.page.context().pages()
    const seen = async (): Promise<Seen> => {
      const page = pages().at(-1)!
      const of = (await page
        .evaluate("(() => { const v = document.querySelector('#movie_player video, video'); return { full: !!document.fullscreenElement, vol: v ? (v.muted ? 0 : v.volume) : 1, rate: v ? v.playbackRate : 1, t: v ? v.currentTime : 0, title: document.title } })()")
        .catch(() => ({ full: false, vol: 1, rate: 1, t: 0, title: '' }))) as Omit<Seen, 'url' | 'pages'>
      return { ...of, url: page.url(), pages: pages().length }
    }
    for (const { said, at, took } of WHICH) {
      if (at) {
        const page = at.startsWith('tab ') ? await window.page.context().newPage() : window.page
        await page.goto(at.replace(/^(?:tab|list) /, ''), { waitUntil: 'domcontentloaded' })
        for (let tries = 0; tries < 40 && (await read(window.content)).length < 6; tries += 1) await page.waitForTimeout(250)
        await page.waitForTimeout(1500)
        // A row of Shorts can fill the window: a person who says "the second" has two of them in view.
        if (at.startsWith('list ')) await page.evaluate("document.querySelector('ytd-video-renderer:has(+ ytd-video-renderer)')?.scrollIntoView({ block: 'center' })").then(() => page.waitForTimeout(1200))
      }
      const before = await seen()
      const [steps, brains, from] = [log.length, asked, Date.now()]
      await orchestrator.sendText(said)
      const all = Date.now() - from
      await window.page.waitForTimeout(1500)
      const after = await seen()
      const ok = took(before, after) && asked === brains
      if (ok) right.push(said)
      const did = log.slice(steps)
      say(`${ok ? 'ok  ' : 'NOT '} ${said} | all ${all} ms, ${asked - brains} brain calls | ${did.map((one) => `${one.at - from} ${one.action.type === 'key' ? one.action.keys.join('+') : one.action.type === 'click' ? `click “${one.action.label?.slice(0, 50)}”` : one.action.type === 'type' ? `type "${one.action.text}"` : one.action.type === 'open-app' ? `open ${one.action.app.slice(0, 80)}` : one.action.type}`).join(' ; ')} | ${decodeURIComponent(after.url).slice(0, 80)} full ${after.full} vol ${after.vol} rate ${after.rate} pages ${before.pages}→${after.pages} | ${after.title.slice(0, 90)}`)
    }
  } finally {
    await window.close()
  }
  expect(right).toEqual(WHICH.map((one) => one.said))
}, 900_000)
