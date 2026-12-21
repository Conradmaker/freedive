// Opt-in, live: from the last voiced 20 ms block of a spoken request to the first action, through the whole
// voice path: the clip is fed in real time to the app's AudioController (end-of-speech detection, the
// transcription started at the pause, planning started at the pause), Apple's on-device recognizer, the real
// Orchestrator with Apple's on-device control names (as the app wires them) and a real brain, on Freedive's own
// Settings screenshot. The driver is a recorder: nothing is
// clicked. Same clock as Opensky's latency page (docs/latency.md: "from the last voiced 20 ms block to the
// first action request"), where Gemini Live through an API key took 1.31 s at the median and a ChatGPT
// subscription 3.47 s. The clips come from the Mac's built-in voice, as Opensky's did.
//   FREEDIVE_LIVE_VOICE=cli-antigravity,cli-claude pnpm vitest run tests/live/voice-e2e-live.test.ts
import { execFileSync } from 'node:child_process'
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
const SCENARIOS: Scenario[] = [
  { name: 'scroll (local, ko)', said: '아래로 스크롤해줘', voice: 'Yuna', language: 'ko', check: (a) => a[0]?.type === 'scroll' },
  { name: 'click (model, ko)', said: '움직임 효과 줄여줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Reduce motion') },
  { name: 'click (model, ko 2)', said: '밝은 테마로 바꿔줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Light') },
  { name: 'click (word pick, en)', said: 'Open the safety settings.', voice: 'Samantha', language: 'en', check: (a) => near(a[0], 'Safety') },
  { name: 'click (names, ko)', said: '안전 설정 열어줘', voice: 'Yuna', language: 'ko', check: (a) => near(a[0], 'Safety') },
  { name: 'click (model, en)', said: 'Use the lighter look.', voice: 'Samantha', language: 'en', check: (a) => near(a[0], 'Light') }
]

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

/** 16 kHz 16-bit mono samples of the Mac's voice saying `text`, with room noise and silence around it. */
function clip(text: string, voice: string, name: string): Int16Array {
  const path = join(work, `${name}.wav`)
  execFileSync('/usr/bin/say', ['-v', voice, '-o', path, '--file-format=WAVE', '--data-format=LEI16@16000', text])
  const wav = readFileSync(path)
  let offset = 12
  let data: Buffer | undefined
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    if (id === 'data') data = wav.subarray(offset + 8, offset + 8 + size)
    offset += 8 + size + (size % 2)
  }
  if (!data) throw new Error('no audio')
  const lead = 16000 * 0.6
  const tail = 16000 * 2.5
  const out = new Int16Array(lead + data.length / 2 + tail)
  for (let i = 0; i < data.length / 2; i++) out[lead + i] = data.readInt16LE(i * 2)
  // A quiet room (about -60 dBFS), so the end-of-speech detector has a noise floor as with a real microphone.
  let seed = 7
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    out[i] = Math.max(-32768, Math.min(32767, (out[i] ?? 0) + ((seed % 61) - 30)))
  }
  return out
}

const BLOCK = 320 // 20 ms
/** Index of the last 20 ms block louder than -40 dBFS: the last voiced block. */
function lastVoicedBlock(pcm: Int16Array): number {
  let last = 0
  for (let b = 0; b * BLOCK < pcm.length; b++) {
    let sum = 0
    const n = Math.min(BLOCK, pcm.length - b * BLOCK)
    for (let i = 0; i < n; i++) sum += (pcm[b * BLOCK + i]! / 32768) ** 2
    if (20 * Math.log10(Math.sqrt(sum / n) + 1e-9) > -40) last = b
  }
  return last
}

const pct = (xs: number[], p: number): number | undefined => {
  if (xs.length === 0) return undefined
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

describe.skipIf(!live)('last voiced block to first action, whole voice path (live)', () => {
  for (const providerId of brains) {
    it(`${providerId}`, async () => {
      const real = createProvider({ config: { providerId, model: models[providerId] } })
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
      const clips = new Map(SCENARIOS.map((s, i) => [s.name, clip(s.said, s.voice, `c${i}`)]))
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
              resolveApp: () => ({ ok: false as const, reason: 'not-found' as const, candidates: [] })
            },
            frames: {
              snapshot: async () => ({
                mimeType: 'image/png',
                dataBase64: executed.some((e) => e.action.type !== 'done') ? frameAfter : frame,
                width: 2880,
                height: 1800,
                display: DISPLAY,
                capturedAt: Date.now()
              }),
              diffFrames: async () => ({ score: 0.25, changedRatio: 0.3, frameScore: 0.25, frameChangedRatio: 0.3 })
            },
            ...(names ? { controlNames: (name: string) => names.english(name) } : {}),
            getProvider: () => provider,
            settings: () => settings,
            emit: () => undefined,
            // As in the app: "start while speaking" is on by default, and the session is open before you speak.
            earlyStart: () => true,
            // Two, as in the app's first step: a step planned without the screenshot can still fetch it.
            maxSteps: 2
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
              return orchestrator.wordPickReady(text)
            },
            onTranscript: (text) => {
              heardAt = Date.now()
              heardText = text
              turn = orchestrator.steer(text)
            }
          })
          audio.startListening()
          const pcm = clips.get(scenario.name)!
          const lastVoiced = lastVoicedBlock(pcm)
          let lastVoicedAt = 0
          const t0 = Date.now()
          feedStart = t0 + lastVoiced * 20
          sttLog.length = 0
          for (let b = 0; b * BLOCK < pcm.length; b++) {
            const due = t0 + b * 20
            const wait = due - Date.now()
            if (wait > 0) await new Promise((r) => setTimeout(r, wait))
            const block = pcm.subarray(b * BLOCK, (b + 1) * BLOCK)
            await audio.handleChunk(Buffer.from(block.buffer, block.byteOffset, block.byteLength).toString('base64'), 16000)
            if (b === lastVoiced) lastVoicedAt = Date.now()
            if (executed.length > 0 && b >= lastVoiced) break
          }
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
