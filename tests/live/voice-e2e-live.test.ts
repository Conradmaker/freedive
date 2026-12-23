// Opt-in, live: from the last voiced 20 ms block of a spoken request to the first action, through the whole
// voice path: the clip is fed in real time to the app's AudioController (end-of-speech detection, the
// transcription started at the pause, planning started at the pause), Apple's on-device recognizer, the real
// Orchestrator with Apple's on-device control names (as the app wires them) and a real brain, on Freedive's own
// Settings screenshot. The driver is a recorder: nothing is
// clicked. Same clock as Opensky's latency page (docs/latency.md: "from the last voiced 20 ms block to the
// first action request"), where Gemini Live through an API key took 1.31 s at the median and a ChatGPT
// subscription 3.47 s. The clips come from the Mac's built-in voice, as Opensky's did.
//   FREEDIVE_LIVE_VOICE=cli-antigravity,cli-claude pnpm vitest run tests/live/voice-e2e-live.test.ts
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider } from '@shared/provider'
import { AudioController } from '../../src/main/audio/audio-controller'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { endsEarly, parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator, type InputDriver } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { ControlNames, controlNamesBinary } from '../../src/main/platform/control-names'
import { createProvider } from '../../src/main/providers/registry'
import { drainAntigravityAcp } from '../../src/main/providers/cli/antigravity-acp'
import { drainClaudeResident } from '../../src/main/providers/cli/claude-resident'
import { drainCodexAppServer } from '../../src/main/providers/cli/codex-app-server'
import { SETTINGS_ELEMENTS } from '../fixtures/settings-screen'
import { clip, lastVoicedBlock, speak } from './spoken'

const brains = (process.env['FREEDIVE_LIVE_VOICE'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ROUNDS = Number(process.env['FREEDIVE_LIVE_VOICE_ROUNDS'] ?? 3)
const speechBinary = appleSpeechBinary()
const live = brains.length > 0 && process.platform === 'darwin' && speechBinary !== undefined
const models: Record<string, string | undefined> = { 'cli-antigravity': 'gemini-helium-low' }
const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 2,
  primary: true
}
const ELEMENTS = SETTINGS_ELEMENTS.map((e) => ({ role: e.role, label: e.label, x: (e.x * 1280) / 1000, y: (e.y * 800) / 1000 }))
const near = (action: Action | undefined, label: string): boolean => {
  const target = ELEMENTS.find((e) => e.label === label)
  if (!target || !action || !('x' in action) || typeof action.x !== 'number' || typeof action.y !== 'number') return false
  return Math.abs(action.x - target.x) < 40 && Math.abs(action.y - target.y) < 25
}

type Scenario = { name: string; said: string; voice: string; language: string; check: (actions: Action[]) => boolean }
const only = (process.env['FREEDIVE_LIVE_VOICE_ONLY'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ALL_SCENARIOS: Scenario[] = [
  { name: 'scroll (local, ko)', said: '아래로 스크롤해줘', voice: 'Yuna', language: 'ko', check: (a) => a[0]?.type === 'scroll' },
  { name: 'click (model, ko)', said: '움직임 효과 줄여줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Reduce motion') },
  { name: 'click (model, ko 2)', said: '밝은 테마로 바꿔줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Light') },
  { name: 'click (word pick, en)', said: 'Open the safety settings.', voice: 'Samantha', language: 'en', check: (a) => near(a[0], 'Safety') },
  { name: 'click (names, ko)', said: '안전 설정 열어줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Safety') },
  { name: 'click (model, en)', said: 'Use the lighter look.', voice: 'Samantha', language: 'en', check: (a) => near(a[0], 'Light') },
  // No model takes part in these (FREEDIVE_LIVE_VOICE=none FREEDIVE_LIVE_VOICE_ONLY=plain): how soon the end of a sentence is heard.
  { name: 'plain (browser, ko)', said: '브라우저 열어줘', voice: 'Yuna', language: 'ko', check: (a) => a[0]?.type === 'open-app' },
  { name: 'plain (search, ko)', said: '유튜브에서 고양이 영상 찾아 줘', voice: 'Yuna', language: 'ko', check: (a) => a[0]?.type === 'open-app' },
  { name: 'plain (first page, ko)', said: '유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘', voice: 'Yuna', language: 'ko', check: (a) => a[0]?.type === 'open-app' },
  { name: 'plain (command, ko)', said: '파일 이름을 바꿔', voice: 'Yuna', language: 'ko', check: () => true },
  { name: 'plain (question, ko)', said: '다음 회의가 언제야', voice: 'Yuna', language: 'ko', check: () => true },
  { name: 'two parts (ko)', said: '안전 설정 열고 움직임 효과 줄여줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Safety') && near(a[1], 'Reduce motion') },
  { name: 'two parts (en)', said: 'Open the safety settings and use the lighter look.', voice: 'Samantha', language: 'en', check: (a) => near(a[0], 'Safety') && near(a[1], 'Light') }
]
const SCENARIOS = only.length > 0 ? ALL_SCENARIOS.filter((s) => only.some((o) => s.name.includes(o))) : ALL_SCENARIOS

const work = live ? mkdtempSync(join(tmpdir(), 'freedive-voice-')) : ''
// Apple's on-device model for "안전 설정" → "Safety Settings", as the app wires it (controller.ts), when built.
const namesBinary = live ? controlNamesBinary() : undefined
const names = namesBinary ? new ControlNames(namesBinary) : undefined
afterAll(() => {
  names?.close()
  drainAntigravityAcp()
  drainClaudeResident()
  drainCodexAppServer()
  if (work) rmSync(work, { recursive: true, force: true })
})

const pct = (xs: number[], p: number): number | undefined => {
  if (xs.length === 0) return undefined
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

describe.skipIf(!live)('last voiced block to first action, whole voice path (live)', () => {
  for (const providerId of brains) {
    it(`${providerId}`, async () => {
      // "none" answers "done" at once: what Freedive does by itself, and how soon, at no cost ("demo" only ever practises).
      const real: Provider =
        providerId === 'none'
          ? { descriptor: { ...createProvider({ config: { providerId: 'demo' } }).descriptor, id: 'none' }, plan: async () => ({ providerId, actions: [{ type: 'done' }] }) }
          : createProvider({ config: { providerId, model: models[providerId] } })
      // When the brain was first asked and first answered (debug: where the time goes).
      let asked: number | undefined
      let answered: number | undefined
      let shot: string | undefined
      const calls: Array<{ at: number; said: string }> = []
      const provider: Provider = {
        descriptor: real.descriptor,
        warm: real.warm?.bind(real),
        plan: (req) => {
          asked ??= Date.now()
          const askedAt = Date.now()
          const said = /USER REQUEST:\n(.{0,60})/.exec(req.userPrompt ?? req.prompt)?.[1] ?? '?'
          calls.push({ at: askedAt, said })
          req.signal?.addEventListener('abort', () => calls.push({ at: Date.now(), said: `aborted: ${said}` }), { once: true })
          shot ??= req.frame ? 'with screenshot' : 'text only'
          const onText = req.onText
          return real.plan({ ...req, onText: (delta) => ((answered ??= Date.now()), onText?.(delta)) })
        }
      }
      real.warm?.()
      names?.warm()
      const frame = readFileSync(new URL('../../docs/screenshots/settings-dark-1440.png', import.meta.url)).toString('base64')
      // After an action the screen is another picture, as a real screen changes (identical bytes read as "nothing
      // happened" and send the turn back to the brain to look again).
      const frameAfter = readFileSync(new URL('../../docs/screenshots/settings-language-ko-light.png', import.meta.url)).toString('base64')
      const settings: FreediveSettings = {
        ...DEFAULT_SETTINGS,
        mode: 'drive',
        providerId,
        approvalMode: 'full-access',
        actionSpeed: 'fast',
        localCommands: true,
        ttsEnabled: false,
        excludedApps: [],
        ...(models[providerId] ? { model: models[providerId] } : {})
      }
      // One recognizer per language: a person speaks one, and switching the one helper between Korean and English
      // costs 0.3-0.7 s on the first request after the switch (measured), which a one-language user never pays.
      const helpers = new Map<string, AppleSpeech>()
      const stts = new Map<string, LocalStt>()
      const sttFor = (language: string): LocalStt => {
        let stt = stts.get(language)
        if (!stt) {
          const apple = new AppleSpeech(speechBinary!)
          helpers.set(language, apple)
          stt = new LocalStt({ language, engine: 'auto', consent: false, onDevice: apple })
          if (process.env['FREEDIVE_LIVE_VOICE_DEBUG'] === '1') {
            const inner = stt
            const transcribe = inner.transcribe.bind(inner)
            inner.transcribe = async (pcm, rate) => {
              const t = Date.now()
              const text = await transcribe(pcm, rate)
              sttLog.push(`stt ${t - feedStart} ms +${Date.now() - t} ms "${text}" (${(pcm.length / 16000).toFixed(2)} s)`)
              return text
            }
          }
          stts.set(language, stt)
          apple.warm(language)
        }
        return stt
      }
      const sttLog: string[] = []
      let feedStart = 0
      const clips = new Map(SCENARIOS.map((s, i) => [s.name, clip(work, s.said, s.voice, `c${i}`)]))
      const rows: Array<{ name: string; ms?: number; heard?: number; done?: number; calls: number; ok: boolean; text: string }> = []
      for (let round = 0; round <= ROUNDS; round++) {
        for (const scenario of SCENARIOS) {
          // Claude's resident process keeps the conversation: the same request on the same unchanged screenshot
          // reads as "my last clicks did nothing". Give each request a fresh, primed process (as after a rotation).
          if (providerId === 'cli-claude' && scenario.check !== SCENARIOS[0]!.check) {
            drainClaudeResident()
            real.warm?.()
            await new Promise((resolve) => setTimeout(resolve, 8000))
          }
          const executed: Array<{ action: Action; at: number }> = []
          const driver: InputDriver = {
            id: 'live-voice-driver',
            async execute(action) {
              executed.push({ action, at: Date.now() })
              return { ok: true, detail: 'ok' }
            },
            async releaseKeys() {}
          }
          const orchestrator = new Orchestrator({
            platform: {
              driver,
              activeApp: () => ({ name: 'Freedive', title: 'Settings' }),
              isSecureFieldFocused: () => false,
              visibleElements: () => ELEMENTS,
              refreshElements: async () => ELEMENTS,
              // Only a browser is installed: "open Notes" is no request of these.
              resolveApp: (query) =>
                /chrome|safari/i.test(query)
                  ? { ok: true as const, app: { id: query, name: query, path: query, aliases: [] } }
                  : { ok: false as const, reason: 'not-found' as const, candidates: [] }
            },
            frames: {
              snapshot: async () => ({
                mimeType: 'image/png',
                // Every action changes the picture: the second of two parts as well as the first.
                dataBase64: executed.filter((e) => e.action.type !== 'done').length % 2 === 1 ? frameAfter : frame,
                width: 2880,
                height: 1800,
                display: DISPLAY,
                capturedAt: Date.now()
              }),
              diffFrames: async (a, b) =>
                a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0, frameScore: 0, frameChangedRatio: 0 } : { score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 }
            },
            ...(names ? { controlNames: (name: string) => names.english(name) } : {}),
            getProvider: () => provider,
            settings: () => settings,
            emit: () => undefined,
            // As in the app: "start while speaking" is on by default, and the session is open before you speak.
            earlyStart: () => true,
            // Two, as in the app's first step: a step planned without the screenshot can still fetch it.
            maxSteps: scenario.name.startsWith('two parts') ? 3 : 2
          })
          await orchestrator.startSession({ mode: 'drive' })
          asked = undefined
          answered = undefined
          shot = undefined
          calls.length = 0
          let heardAt: number | undefined
          let heardText = ''
          let turn: Promise<void> | undefined
          // Wired as the app wires it (src/main/app/controller.ts).
          const audio = new AudioController({
            stt: sttFor(scenario.language),
            getSettings: () => settings,
            onSpeechStart: () => orchestrator.speechStarted(),
            onPausedTranscript: (text) => void orchestrator.prefetchPlan(text).catch(() => undefined),
            onPartialTranscript: (text) => void orchestrator.handlePartialTranscript(text),
            onPauseResumed: () => orchestrator.cancelPrefetch(),
            isInstant: (text) => {
              const command = parseLocalCommand(text)
              if (command) return endsEarly(command)
              return orchestrator.wordPickReady(text) || orchestrator.partsReady(text)
            },
            onTranscript: (text) => {
              heardAt = Date.now()
              heardText = text
              turn = orchestrator.steer(text)
            }
          })
          audio.startListening()
          const pcm = clips.get(scenario.name)!
          feedStart = Date.now() + lastVoicedBlock(pcm) * 20
          sttLog.length = 0
          const lastVoicedAt = await speak(audio, pcm, () => executed.length > 0)
          await turn
          const doneAt = Date.now()
          const first = executed.find((e) => e.action.type !== 'done')
          const ok = scenario.check(executed.map((e) => e.action))
          if (process.env['FREEDIVE_LIVE_VOICE_DEBUG'] === '1') {
            const at = (t: number | undefined): string => (t === undefined ? '-' : String(t - lastVoicedAt))
            console.log(sttLog.join('\n'))
            console.log(calls.map((c) => `  brain ${c.at - lastVoicedAt} ms: ${c.said}`).join('\n'))
            console.log(`${scenario.name}: heard "${heardText}" at ${at(heardAt)} ms, brain asked ${at(asked)} ms (${shot ?? '-'}), first words ${at(answered)} ms, first action ${first ? first.at - lastVoicedAt : '-'} ms, finished ${doneAt - lastVoicedAt} ms ${first ? JSON.stringify(first.action) : ''}`)
          }
          audio.stopListening(true)
          if (round === 0) continue
          rows.push({
            name: scenario.name,
            ...(first ? { ms: first.at - lastVoicedAt } : {}),
            ...(heardAt ? { heard: heardAt - lastVoicedAt } : {}),
            done: doneAt - lastVoicedAt,
            calls: calls.filter((c) => !c.said.startsWith('aborted')).length,
            ok,
            text: heardText
          })
        }
      }
      const summary = SCENARIOS.map((scenario) => {
        const mine = rows.filter((r) => r.name === scenario.name)
        const ms = mine.flatMap((r) => (r.ms === undefined ? [] : [r.ms]))
        const heard = mine.flatMap((r) => (r.heard === undefined ? [] : [r.heard]))
        const done = mine.flatMap((r) => (r.done === undefined ? [] : [r.done]))
        const calls = mine.reduce((sum, r) => sum + r.calls, 0) / Math.max(1, mine.length)
        return `${providerId} | ${scenario.name.padEnd(22)} | transcript p50 ${pct(heard, 0.5) ?? '-'} ms | first action p50 ${pct(ms, 0.5) ?? '-'} ms (range ${Math.min(...ms)}–${Math.max(...ms)}) | finished p50 ${pct(done, 0.5) ?? '-'} ms | brain calls ${calls.toFixed(1)} | right ${mine.filter((r) => r.ok).length}/${mine.length}`
      })
      console.log(summary.join('\n'))
      expect(rows.length).toBe(SCENARIOS.length * ROUNDS)
    }, 900_000)
  }
})
