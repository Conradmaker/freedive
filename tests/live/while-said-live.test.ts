// Requests in parts, spoken by the Mac's own voice into the app's voice path in front of a real Chrome window (TASK-97): what is done
// while they are still being said, and when all of it is. No brain takes part: a script says "done" after 1.3 s where one is asked.
// FREEDIVE_LIVE_WHILE=1 FREEDIVE_LIVE_OUT=file npx vitest run tests/live/while-said-live.test.ts; FREEDIVE_LIVE_ONLY=ko1,en1 for some.
import { appendFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { Provider } from '@shared/provider'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { AudioController } from '../../src/main/audio/audio-controller'
import { LocalStt } from '../../src/main/audio/stt'
import { endsEarly, parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { openRealChrome, realPlatform, untilMacIsFree } from './real-chrome'
import { clip, lastVoicedBlock, speak } from './spoken'
import { windowFrames } from './window-frames'

const OUT = process.env['FREEDIVE_LIVE_OUT']
const say = (line: string): void => (OUT ? appendFileSync(OUT, `${line}\n`) : console.log(line))
const BRAIN_MS = 1300
const BUNNY = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ'
const EMPTY = 'https://example.com/'
interface Seen { url: string; t: number; theater: boolean; y: number; end: boolean; at: number }
const SEEN = `(() => { const v = document.querySelector('#movie_player video'), root = document.scrollingElement
  return { t: v ? v.currentTime : 0, theater: !!document.querySelector('ytd-watch-flexy[theater]'), y: root.scrollTop, end: root.scrollTop + innerHeight > root.scrollHeight - 200 } })()`
const results = (words: RegExp) => (_: Seen, after: Seen): boolean => /\/results/.test(after.url) && words.test(decodeURIComponent(after.url).replace(/\+/g, ' '))
/** Further on than the video would have come by itself. */
const ahead = (before: Seen, after: Seen): boolean => after.t - before.t - (after.at - before.at) / 1000 > 6
const wider = (before: Seen, after: Seen): boolean => after.theater !== before.theater
const CASES: Array<{ id: string; said: string; voice: string; lang: string; at: string; took: (before: Seen, after: Seen) => boolean }> = [
  { id: 'ko1', said: '유튜브 열고 재즈 피아노 검색해 줘', voice: 'Yuna', lang: 'ko', at: EMPTY, took: results(/재즈 ?피아노/) },
  { id: 'ko2', said: '10초 앞으로 가고 영화관 모드로 바꿔 줘', voice: 'Yuna', lang: 'ko', at: BUNNY, took: (before, after) => after.t - before.t > 9 && after.theater !== before.theater },
  { id: 'ko3', said: '세종대왕 검색해서 맨 아래로 내려 줘', voice: 'Yuna', lang: 'ko', at: 'https://ko.wikipedia.org/wiki/서울특별시', took: (_, after) => /세종/.test(decodeURIComponent(after.url)) && after.end },
  { id: 'ko4', said: '고양이 영상 검색해서 첫 번째 거 틀어 줘', voice: 'Yuna', lang: 'ko', at: BUNNY, took: (_, after) => /\/watch\?v=(?!aqz-KE-bpKQ)/.test(after.url) },
  { id: 'ko5', said: '유튜브에서 재즈 피아노 틀고 영화관 모드로 바꿔 줘', voice: 'Yuna', lang: 'ko', at: EMPTY, took: (_, after) => /\/watch\?v=/.test(after.url) && after.theater },
  { id: 'en1', said: 'Open YouTube and search for lofi hip hop.', voice: 'Samantha', lang: 'en', at: EMPTY, took: results(/lo-?fi/i) },
  { id: 'en2', said: 'Skip ahead ten seconds and turn on theater mode.', voice: 'Samantha', lang: 'en', at: BUNNY, took: (before, after) => after.t - before.t > 9 && after.theater !== before.theater },
  { id: 'ja1', said: '10秒進めて、シアターモードにして', voice: 'Kyoko', lang: 'ja', at: BUNNY, took: (before, after) => after.t - before.t > 9 && after.theater !== before.theater },
  { id: 'zh1', said: '打开YouTube，然后搜索爵士钢琴', voice: 'Tingting', lang: 'zh', at: EMPTY, took: results(/爵士/) },
  // With what people say beside a request (TASK-100): FREEDIVE_LIVE_ONLY=ko6,ko7,en3,ja2,zh2,hi1
  { id: 'ko6', said: '아 맞다 10초만 앞으로 가 줘 이거 너무 느리다', voice: 'Yuna', lang: 'ko', at: BUNNY, took: ahead },
  { id: 'ko7', said: '어 저기 영화관 모드로 좀 바꿔 줘 화면이 너무 작아', voice: 'Yuna', lang: 'ko', at: BUNNY, took: wider },
  { id: 'en3', said: 'Ugh, can you skip ahead ten seconds, this part is so slow.', voice: 'Samantha', lang: 'en', at: BUNNY, took: ahead },
  { id: 'ja2', said: 'ねえ、10秒進めて、ちょっと長いから', voice: 'Kyoko', lang: 'ja', at: BUNNY, took: ahead },
  { id: 'zh2', said: '快进十秒吧，这段太长了', voice: 'Tingting', lang: 'zh', at: BUNNY, took: ahead },
  { id: 'hi1', said: 'अरे यार दस सेकंड आगे जाओ, बहुत लंबा है', voice: 'Lekha', lang: 'hi', at: BUNNY, took: ahead }
]
const binary = appleSpeechBinary()
const WHICH = CASES.filter(({ id }) => !process.env['FREEDIVE_LIVE_ONLY'] || process.env['FREEDIVE_LIVE_ONLY'].split(',').includes(id))

it.skipIf(process.env['FREEDIVE_LIVE_WHILE'] !== '1' || !binary)('does the parts of a request while it is still being said, on real pages', async () => {
  await untilMacIsFree()
  // Not to be heard, whatever plays.
  const window = await openRealChrome(1280, 800, ['--mute-audio'])
  const work = mkdtempSync(join(tmpdir(), 'freedive-while-'))
  const log: Array<{ action: Action; at: number }> = []
  const helpers: AppleSpeech[] = []
  const wrong: string[] = []
  let seen: Awaited<ReturnType<typeof windowFrames>> | undefined
  try {
    const { read, ...adapter } = realPlatform(window, log)
    const display = { id: 0, name: 'real', bounds: window.content, workArea: window.content, scaleFactor: 1, primary: true }
    seen = await windowFrames(window, display, join(import.meta.dirname, '../../resources/bin/freedive-eyes'))
    const look = async (): Promise<Seen> => ({ ...((await window.page.evaluate(SEEN).catch(() => ({ t: 0, theater: false, y: 0, end: false }))) as Omit<Seen, 'url' | 'at'>), url: window.page.url(), at: Date.now() })
    const listeners = new Map<string, LocalStt>()
    for (const { lang } of WHICH) {
      if (listeners.has(lang)) continue
      const apple = new AppleSpeech(binary!)
      helpers.push(apple)
      listeners.set(lang, new LocalStt({ language: lang, engine: 'auto', consent: false, onDevice: apple }))
      apple.warm(lang)
    }
    for (const { id, said, voice, lang, at, took } of WHICH) {
      const pcm = clip(work, said, voice, id)
      for (const ahead of [true, false]) {
        const asked: number[] = []
        const provider = {
          descriptor: { id: 'scripted', label: 'scripted', kind: 'local', capabilities: { streaming: false }, supportsImages: true, defaultModel: 'none' },
          plan: async (request: { turnId: string; signal?: AbortSignal }) => {
            if (request.turnId.endsWith('-pick')) return { actions: [] }
            const from = Date.now()
            await new Promise((done) => { setTimeout(done, BRAIN_MS); request.signal?.addEventListener('abort', done, { once: true }) })
            if (request.signal?.aborted) throw new Error('aborted')
            asked.push(from)
            return { actions: [{ type: 'done', summary: '했습니다.' }] }
          }
        } as unknown as Provider
        const settings = { ...DEFAULT_SETTINGS, mode: 'drive', providerId: 'scripted', approvalMode: 'risky-only', localCommands: true, learnNames: false, ttsEnabled: false, excludedApps: [], sttLanguage: lang } as never
        const engine = new Orchestrator({
          platform: adapter, frames: seen.frames, getProvider: () => provider, settings: () => settings, earlyStart: () => ahead, maxSteps: 12,
          emit: (event) => { if (event.type === 'error' || event.type === 'approval.request' || process.env['FREEDIVE_LIVE_DEBUG'] === '1') say(`   ${JSON.stringify(event).slice(0, 300)}`) }
        })
        // YouTube remembers the theater mode, and nothing in its button's name tells that it is on.
        await window.page.context().clearCookies({ name: 'wide' })
        await window.page.goto(at, { waitUntil: 'domcontentloaded' })
        for (let tries = 0; tries < 40 && (await read(window.content)).length < (at === EMPTY ? 1 : 10); tries += 1) await window.page.waitForTimeout(250)
        if (at === BUNNY) {
          // YouTube may load the page a second time, and take the first one's script along.
          for (let tries = 0; tries < 80; tries += 1) {
            if (await window.page.evaluate("(() => { const p = document.querySelector('#movie_player'); p.playVideo(); return p.getPlayerState() === 1 && !p.classList.contains('ad-showing') && p.getCurrentTime() > 2 })()").catch(() => false)) break
            await window.page.waitForTimeout(500)
          }
        }
        await window.page.waitForTimeout(1_200)
        await engine.startSession({ mode: 'drive' })
        // A pause at a comma can make two sentences of it: the second goes on from the first.
        const heard: Array<{ text: string; at: number; turn: Promise<void> }> = []
        // Wired as the app wires it (src/main/app/controller.ts).
        const instant = (text: string): boolean => {
          const command = parseLocalCommand(text) ?? engine.everydayCommand(text)
          return command ? endsEarly(command) : engine.wordPickReady(text) || engine.partsReady(text) || engine.knowsWay(text)
        }
        const audio = new AudioController({
          stt: listeners.get(lang)!,
          getSettings: () => settings,
          heardRight: (text, others) => (instant(text) ? text : engine.heardRight(text, others, lang)),
          onSpeechStart: () => engine.speechStarted(),
          onPausedTranscript: (text) => void engine.prefetchPlan(text).catch(() => undefined),
          onPausedParts: (text) => engine.pausedAt(text),
          onPartialTranscript: (text) => void engine.handlePartialTranscript(text),
          previewIntervalMs: () => 350,
          onPreviewTranscript: (text) => engine.showHeard(text),
          onPauseResumed: () => engine.cancelPrefetch(),
          isInstant: instant,
          onTranscript: (text) => void heard.push({ text, at: Date.now(), turn: engine.steer(text) })
        })
        const before = await look()
        const from = log.length
        audio.startListening()
        const words = lastVoicedBlock(pcm) * 20
        const started = Date.now()
        const over = await speak(audio, pcm, () => (heard.at(-1)?.at ?? 0) > started + words)
        for (const { turn } of heard) await turn
        const all = Date.now() - over
        audio.stopListening(true)
        for (let tries = 0; tries < 12 && !took(before, await look()); tries += 1) await window.page.waitForTimeout(250)
        const ok = took(before, await look())
        if (!ok) wrong.push(`${id} ${ahead}`)
        const did = log.slice(from)
        say(`${ok ? 'ok  ' : 'NOT '} ${id} ${ahead ? 'while said' : 'after     '} | first ${String((did[0]?.at ?? over) - over).padStart(5)} ms, all ${String(all).padStart(5)} ms, brain ${asked.length} | “${heard.map(({ text }) => text).join('” “')}” | ${did.map((one) => `${one.at - over} ${one.action.type === 'key' ? one.action.keys.join('+') : one.action.type === 'click' ? `click “${one.action.label?.slice(0, 24)}”` : one.action.type === 'open-app' ? `open ${decodeURIComponent(one.action.app).slice(0, 60)}` : one.action.type === 'type' ? `type “${one.action.text}”` : one.action.type}`).join(', ')}`)
        await engine.stop('user')
      }
    }
  } finally {
    seen?.close()
    for (const helper of helpers) helper.close()
    await window.close()
    rmSync(work, { recursive: true, force: true })
  }
  expect(wrong).toEqual([])
}, 600_000)
