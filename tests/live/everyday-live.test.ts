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
import { openRealChrome, realPlatform, untilMacIsFree } from './real-chrome'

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
