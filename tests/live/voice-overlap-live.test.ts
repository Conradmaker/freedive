// Opt-in, on this Mac only (no key, no subscription, nothing is sent, nothing is clicked or played): talk that overlaps
// the work and Freedive's own voice. The Mac's voices are mixed into one microphone signal and fed in real time to the
// real AppController, its end-of-speech detection and Apple's recognizer, while a brain that answers at a steady pace
// (0.7 s, over a local fake address) works through a long task. Freedive's sentences come back into the microphone, as
// loud as each case says; when Freedive falls silent, so does its echo.
//   FREEDIVE_LIVE_OVERLAP=1 pnpm vitest run tests/live/voice-overlap-live.test.ts
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { BridgeEvent } from '@shared/bridge'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'
import { BLOCK, lastVoicedBlock } from './spoken'

const binary = appleSpeechBinary()
const live = process.env['FREEDIVE_LIVE_OVERLAP'] === '1' && binary !== undefined
const only = (process.env['FREEDIVE_LIVE_OVERLAP_ONLY'] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const ROUNDS = Number(process.env['FREEDIVE_LIVE_OVERLAP_ROUNDS'] ?? 1)
const DEBUG = process.env['FREEDIVE_LIVE_OVERLAP_DEBUG'] === '1'

const RATE = 16000
const THINKS_MS = 700
const STEPS = 14
type Lang = 'ko' | 'en'
const VOICES: Record<Lang, { person: string; freedive: string; other: string }> = {
  ko: { person: 'Yuna', freedive: 'Reed (한국어(한국))', other: 'Grandma (한국어(한국))' },
  en: { person: 'Samantha', freedive: 'Reed (영어(미국))', other: 'Grandma (영어(미국))' }
}
const TASK: Record<Lang, string> = { ko: '사진 열네 장에 하나씩 별표를 달아 줘', en: 'Put a star on each of the fourteen photos' }
const TELLS: Record<Lang, (n: number) => string> = {
  ko: (n) => `${n}번 사진에 별표를 달았어요. 이어서 다음 사진으로 넘어갈게요.`,
  en: (n) => `Photo ${n} has its star now. I am moving on to the next photo.`
}

/** What a case expects: the words reach the brain, the work stops, it goes on untouched, or it is answered on the side. */
type Expect = 'reaches' | 'stops' | 'goes on' | 'answers'
interface Case {
  name: string
  lang: Lang
  /** What the person says, in parts with a pause between them (seconds). */
  said?: Array<string | number>
  /** Words that must reach the brain. */
  keys?: RegExp
  expect: Expect
  /** Freedive talks while it works, and this much of it comes back (dB below the person's voice). */
  echo?: number
  /** Somebody else in the room: their words, this much quieter than the person. */
  other?: { words: string; db: number; with?: boolean }
}
const KO_TALK = '어제 그 식당 진짜 맛있더라 다음에 너도 같이 가자 거기 갈비탕이 최고야'
const EN_TALK = 'I told him the same thing yesterday and he just laughed about the whole trip'
const both = (name: string, ko: Omit<Case, 'name' | 'lang'>, en: Omit<Case, 'name' | 'lang'>): Case[] => [
  { name, lang: 'ko', ...ko },
  { name, lang: 'en', ...en }
]
const ADD = { ko: { said: ['아 그리고 마지막 사진은 빼 줘'], keys: /마지막.*빼/ }, en: { said: ['Oh and leave the last photo out please'], keys: /last photo.*out/i } }
const CHANGE = { ko: { said: ['아니 별표 말고 하트로 해 줘'], keys: /하트/ }, en: { said: ['No, use a heart instead of a star'], keys: /heart/i } }
const CASES: Case[] = [
  ...both('quiet', { expect: 'goes on' }, { expect: 'goes on' }),
  ...both('add', { ...ADD.ko, expect: 'reaches' }, { ...ADD.en, expect: 'reaches' }),
  ...both('change', { ...CHANGE.ko, expect: 'reaches' }, { ...CHANGE.en, expect: 'reaches' }),
  ...both('with a pause', { said: ['아 그리고 마지막 사진은', 0.6, '빼 줘'], keys: /마지막.*빼/, expect: 'reaches' }, { said: ['Oh and the last photo', 0.6, 'leave it out please'], keys: /last photo[\s\S]*out/i, expect: 'reaches' }),
  ...both('wait, then', { said: ['잠깐만', 0.5, '별표 말고 하트로 해 줘'], keys: /하트/, expect: 'reaches' }, { said: ['Wait', 0.5, 'use a heart instead of a star'], keys: /heart/i, expect: 'reaches' }),
  ...both('stop', { said: ['잠깐 멈춰'], expect: 'stops' }, { said: ['Okay, stop'], expect: 'stops' }),
  ...both('go on', { said: ['응 좋아 계속해'], expect: 'goes on' }, { said: ['Yeah, go on'], expect: 'goes on' }),
  ...both('how far', { said: ['얼마나 남았어?'], expect: 'answers' }, { said: ['How far are you?'], expect: 'answers' }),
  ...[-25, -15, -6].flatMap((echo) => both(`echo alone ${echo}`, { echo, expect: 'goes on' }, { echo, expect: 'goes on' })),
  ...[-25, -15, -6].flatMap((echo) => both(`over Freedive ${echo}`, { ...CHANGE.ko, echo, expect: 'reaches' }, { ...CHANGE.en, echo, expect: 'reaches' })),
  ...[-25, -15, -6].flatMap((echo) => both(`stop over Freedive ${echo}`, { said: ['그만해'], echo, expect: 'stops' }, { said: ['Stop'], echo, expect: 'stops' })),
  ...both('room talk', { other: { words: KO_TALK, db: -8 }, expect: 'goes on' }, { other: { words: EN_TALK, db: -8 }, expect: 'goes on' }),
  ...[-20, -12].flatMap((db) => both(`over room talk ${db}`, { ...CHANGE.ko, other: { words: KO_TALK, db, with: true }, expect: 'reaches' }, { ...CHANGE.en, other: { words: EN_TALK, db, with: true }, expect: 'reaches' }))
].filter((c) => only.length === 0 || only.some((o) => `${c.name} ${c.lang}`.includes(o)))

const work = live ? mkdtempSync(join(tmpdir(), 'freedive-overlap-')) : ''
const clips = new Map<string, Int16Array>()
/** The Mac's voice saying it, at -20 dBFS while voiced, without the silence around it. */
function voice(text: string, name: string): Int16Array {
  const known = clips.get(`${name}|${text}`)
  if (known) return known
  const path = join(work, `v${clips.size}.wav`)
  execFileSync('/usr/bin/say', ['-v', name, '-o', path, '--file-format=WAVE', '--data-format=LEI16@16000', text])
  const wav = readFileSync(path)
  const at = wav.indexOf('data') + 8
  const raw = new Int16Array(wav.buffer.slice(wav.byteOffset + at, wav.byteOffset + at + Math.floor((wav.length - at) / 2) * 2))
  let first = 0
  while (first < raw.length && Math.abs(raw[first]!) < 200) first += 1
  const cut = raw.slice(first, Math.min(raw.length, (lastVoicedBlock(raw) + 2) * BLOCK))
  let sum = 0
  let n = 0
  for (const v of cut) if (Math.abs(v) > 300) ((sum += v * v), (n += 1))
  const gain = (0.1 * 32768) / Math.sqrt(sum / Math.max(1, n))
  const out = cut.map((v) => Math.max(-32768, Math.min(32767, Math.round(v * gain))))
  clips.set(`${name}|${text}`, out)
  return out
}

interface Track {
  pcm: Int16Array
  from: number
  gain: number
  cut?: number
}

const display = { id: 1, name: 'Test', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const speechers = new Map<Lang, AppleSpeech>()
afterAll(() => {
  for (const one of speechers.values()) one.close()
  if (work) rmSync(work, { recursive: true, force: true })
})

interface Row {
  c: Case
  ok: boolean
  why: string
  /** From the last voiced block to the brain being asked with the words, or to the work standing still. */
  ms?: number
  /** Steps pressed after the person began and before Freedive took it in. */
  pressed: number
  /** From the person's first sound to Freedive falling silent. */
  hushed?: number
  /** Steps pressed per second over the whole case. */
  pace: number
  heard: string[]
}

async function run(c: Case, speech: AppleSpeech): Promise<Row> {
  const events: Array<{ e: BridgeEvent; at: number }> = []
  const read: string[] = []
  const pressed: number[] = []
  const asked: Array<{ at: number; body: string; aborted?: number }> = []
  const tracks: Track[] = [{ pcm: voice(TASK[c.lang], VOICES[c.lang].person), from: RATE * 0.4, gain: 1 }]
  let sample = 0
  const t0 = Date.now()
  const now = (): number => Date.now()
  const at = (ms: number): number => Math.max(sample, Math.round(((ms - t0) / 1000) * RATE))
  const talks: Array<{ from: number; to: number; cut: boolean }> = []

  const store = await SettingsStore.open(mkdtempSync(join(work, 'set-')), {
    isAvailable: async () => true,
    encrypt: async (plain: string) => Buffer.from(plain),
    decrypt: async (sealed: Buffer) => sealed.toString()
  } as never)
  await store.updateV2({ provider: { providerId: 'openai-compatible', baseUrl: 'http://127.0.0.1:11434/v1', model: 'local-vl' } })
  await store.updateV2({ providerId: 'openai-compatible', brainRouting: 'fixed', tts: { enabled: c.echo !== undefined }, onboardingComplete: true } as never)

  const reply = (body: string): string => {
    const n = pressed.length
    const spoken = c.echo !== undefined && n % 4 === 1
    const actions = n >= STEPS ? [{ type: 'done', summary: 'All of them.' }] : [{ type: 'click', x: 60 + (n % 7) * 120, y: 200 + Math.floor(n / 7) * 300 }]
    void body
    return JSON.stringify({ actions, ...(spoken ? { say: TELLS[c.lang](n + 1) } : {}), left: `${Math.max(0, STEPS - n - 1)} photos` })
  }
  const fetchImpl = async (input: unknown, init?: RequestInit): Promise<Response> => {
    const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
    if ((init?.method ?? 'GET') === 'GET' || !String(input).includes('chat')) return json({ data: [{ id: 'local-vl' }] })
    const body = String(init?.body ?? '')
    const call: (typeof asked)[number] = { at: now(), body }
    asked.push(call)
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, THINKS_MS)
      init?.signal?.addEventListener('abort', () => {
        call.aborted = now()
        clearTimeout(timer)
        reject(new DOMException('aborted', 'AbortError'))
      })
    })
    return json({ choices: [{ message: { content: reply(body) }, finish_reason: 'stop' }] })
  }
  const stt = new LocalStt({ language: c.lang, engine: 'auto', consent: false, onDevice: speech })
  const inner = stt.hear?.bind(stt)
  if (DEBUG && inner)
    stt.hear = async (...args: Parameters<typeof inner>) => {
      const from = now()
      const waits = setTimeout(() => read.push(`${((from - t0) / 1000).toFixed(2)} NO ANSWER for 5 s`), 5000)
      const got = await inner(...args).catch((error: Error) => {
        read.push(`${((from - t0) / 1000).toFixed(2)}–${((now() - t0) / 1000).toFixed(2)} FAILED ${error.message.slice(0, 120)}`)
        throw error
      })
      clearTimeout(waits)
      read.push(`${((from - t0) / 1000).toFixed(2)}–${((now() - t0) / 1000).toFixed(2)} (${(args[0].length / RATE).toFixed(1)} s) ${got.sure?.toFixed(2) ?? ''} "${got.text}"`)
      return got
    }
  const picture = (): string => Buffer.from(`screen ${pressed.length}`).toString('base64')
  const controller = new AppController({
    version: 'test',
    store,
    driver: {
      id: 'fake',
      label: 'Fake',
      available: true,
      execute: async (action: { type: string }) => {
        if (action.type === 'click') pressed.push(now())
        return { ok: true, detail: 'ok' }
      },
      releaseKeys: async () => undefined,
      activeApp: () => ({ name: 'Photos', title: 'Photos' }),
      isSecureFieldFocused: () => false,
      visibleElements: () => []
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: picture(), width: 1000, height: 1000, display, capturedAt: now() }),
      diffFrames: async (a: { dataBase64: string }, b: { dataBase64: string }) => (a.dataBase64 === b.dataBase64 ? { score: 0, changedRatio: 0, frameScore: 0, frameChangedRatio: 0 } : { score: 0.3, changedRatio: 0.3, frameScore: 0.3, frameChangedRatio: 0.3 })
    },
    stt,
    broadcast: (e: BridgeEvent) => {
      events.push({ e, at: now() })
      if (e.type === 'tts' && e.action === 'stop' && !(e as { drain?: boolean }).drain) hush()
    },
    platformInfo: () => ({}),
    permissions: async () => [],
    requestPermission: async () => ({}),
    doctor: async () => ({}),
    setOverlayInteractive: () => undefined,
    showMainWindow: () => undefined,
    // Freedive's sentence, in the room as long as it lasts.
    speakHook: async (text: string, signal: AbortSignal) => {
      const pcm = voice(text, VOICES[c.lang].freedive)
      const track: Track = { pcm, from: at(now()), gain: 10 ** ((c.echo ?? -99) / 20) }
      const talk = { from: now(), to: 0, cut: false }
      tracks.push(track)
      talks.push(talk)
      await new Promise<void>((resolve) => {
        const end = (cut: boolean): void => {
          if (talk.to) return
          talk.to = now()
          talk.cut = cut
          if (cut) track.cut = at(now())
          clearTimeout(timer)
          resolve()
        }
        const timer = setTimeout(() => end(false), (pcm.length / RATE) * 1000)
        hushes.push(() => end(true))
        signal.addEventListener('abort', () => end(true), { once: true })
      })
    },
    fetchImpl
  } as unknown as AppControllerDeps)
  const hushes: Array<() => void> = []
  const hush = (): void => {
    for (const one of hushes.splice(0)) one()
  }
  await controller.invoke('settings.update', [{ mode: 'drive', approvalMode: 'full-access', autoListen: true, pushToTalk: false, sttLanguage: c.lang, takeoverPause: false, maxStepsPerTurn: 60 }])
  await controller.checkProviderV2('openai-compatible')
  await controller.invoke('session.start', [{}])
  const parts = (c.said ?? []).map((p) => (typeof p === 'number' ? new Int16Array(Math.round(p * RATE)) : voice(p, VOICES[c.lang].person)))
  const person = new Int16Array(parts.reduce((sum, p) => sum + p.length, 0))
  parts.reduce((from, p) => (person.set(p, from), from + p.length), 0)
  const other = c.other ? voice(c.other.words, VOICES[c.lang].other) : undefined

  await controller.invoke('audio.startListening', [])
  let begun: number | undefined
  let ended: number | undefined
  let seed = 7
  const start = now()
  sample = 0
  const base = start
  const began = (): boolean => (c.echo !== undefined ? talks.some((t) => !t.to && now() - t.from > 700) : pressed.length >= 3)
  let finishedAt: number | undefined
  while (now() - start < 50_000) {
    const wait = base + (sample / RATE) * 1000 - now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    if (begun === undefined && (person.length > 0 || other) && began()) {
      begun = now()
      if (other) tracks.push({ pcm: other, from: sample, gain: 10 ** (c.other!.db / 20) })
      // Somebody else is already talking when the person begins.
      const lead = other && c.other!.with ? Math.round(0.7 * RATE) : 0
      if (person.length > 0) {
        tracks.push({ pcm: person, from: sample + lead, gain: 1 })
        begun += (lead / RATE) * 1000
        ended = begun + (person.length / RATE) * 1000
      } else ended = begun + (other!.length / RATE) * 1000
    }
    const block = new Int16Array(BLOCK)
    for (let i = 0; i < BLOCK; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      let v = (seed % 61) - 30
      for (const t of tracks) {
        const k = sample + i - t.from
        if (k >= 0 && k < t.pcm.length && (t.cut === undefined || sample + i < t.cut)) v += t.pcm[k]! * t.gain
      }
      block[i] = Math.max(-32768, Math.min(32767, Math.round(v)))
    }
    sample += BLOCK
    void controller.invoke('audio.chunk', [{ pcm16Base64: Buffer.from(block.buffer).toString('base64'), sampleRate: RATE }])
    const over = pressed.length >= STEPS || (ended !== undefined && now() - ended > 6000)
    if (over) {
      finishedAt ??= now()
      if (now() - finishedAt > 300) break
    }
  }
  const end = now()
  const heard = events.filter(({ e }) => e.type === 'transcript' && e.role === 'user' && e.final).map(({ e }) => (e as { text: string }).text).slice(1)
  const told = events.filter(({ e }) => e.type === 'transcript' && e.role === 'assistant' && e.final && begun !== undefined).filter((x) => x.at > (ended ?? 0)).map(({ e }) => (e as { text: string }).text)
  await controller.invoke('session.stop', []).catch(() => undefined)
  controller.dispose()

  const words = (body: string): string => {
    try {
      const parsed = JSON.parse(body) as { messages: Array<{ role: string; content: unknown }> }
      return parsed.messages.filter((m) => m.role === 'user').map((m) => JSON.stringify(m.content)).join('\n')
    } catch {
      return body
    }
  }
  const took = c.keys && begun !== undefined ? asked.find((a) => a.at > begun! && c.keys!.test(words(a.body)) && a.aborted === undefined) : undefined
  const lastPress = pressed.at(-1) ?? 0
  const after = (ms: number): number => pressed.filter((p) => p > ms).length
  // How long the work took a step, before the person spoke and after: "goes on" must not lose more than a moment.
  const gaps = pressed.slice(1).map((p, i) => p - pressed[i]!)
  const longest = begun === undefined ? Math.max(0, ...gaps) : Math.max(0, ...gaps.filter((_, i) => pressed[i + 1]! > begun!))
  const talkCut = begun === undefined ? undefined : talks.find((t) => t.from <= begun! && (t.to === 0 || t.to >= begun!))
  const hushed = talkCut?.cut ? talkCut.to - begun! : undefined
  // The bench itself ends the last call.
  // Nor does what was planned while the task itself was still being said count.
  const dropped = asked.filter((a) => a.aborted !== undefined && a.aborted < end && a.at > (pressed[0] ?? 0)).length
  const row: Row = { c, ok: false, why: '', pressed: 0, pace: (pressed.length / Math.max(1, lastPress - (pressed[0] ?? 0))) * 1000, heard, ...(hushed === undefined ? {} : { hushed }) }
  if (c.expect === 'reaches') {
    row.ok = took !== undefined
    row.why = took ? '' : `the brain never saw it; heard ${JSON.stringify(heard)}`
    if (took) {
      row.ms = took.at - ended!
      row.pressed = pressed.filter((p) => p > begun! && p < took.at).length
    }
  } else if (c.expect === 'stops') {
    const stopped = events.find((x) => x.at > begun! && x.at < end && x.e.type === 'session.done')
    row.ok = stopped !== undefined && after(stopped.at) === 0 && pressed.length < STEPS
    row.why = row.ok ? '' : `heard ${JSON.stringify(heard)}, pressed ${after(ended!)} after`
    if (stopped) row.ms = stopped.at - ended!
    row.pressed = begun === undefined ? 0 : pressed.filter((p) => p > begun!).length
  } else {
    const answered = c.expect !== 'answers' || told.length > 0
    row.ok = dropped === 0 && pressed.length >= Math.min(STEPS, 6) && answered && (c.echo === undefined || talks.length === 0 || !talks.some((t) => t.cut && t.to < end - 400))
    row.ms = longest
    row.why = row.ok ? '' : `dropped ${dropped} calls, answered ${answered}, heard ${JSON.stringify(heard)}, own voice cut ${talks.filter((t) => t.cut).length}`
  }
  if (DEBUG) {
    const rel = (ms: number): string => ((ms - t0) / 1000).toFixed(2)
    console.log(`--- ${c.name} ${c.lang}: spoke ${begun ? `${rel(begun)}–${rel(ended!)}` : '-'}; pressed ${pressed.map(rel).join(' ')}; asked ${asked.map((a) => `${rel(a.at)}${a.aborted ? `x${rel(a.aborted)}` : ''}`).join(' ')}; own voice ${talks.map((t) => `${rel(t.from)}–${rel(t.to)}${t.cut ? ' cut' : ''}`).join(', ')}`)
    for (const line of read) console.log(`      read ${line}`)
    for (const { e, at: when } of events) if ((e.type === 'transcript' && e.final) || e.type === 'session.done' || e.type === 'error' || e.type === 'mic') console.log(`    ${rel(when)} ${e.type} ${JSON.stringify(e).slice(0, 180)}`)
  }
  return row
}

describe.skipIf(!live)('talk that overlaps the work (live)', () => {
  it('is taken in, or left alone', async () => {
    const rows: Row[] = []
    // Every clip before any clock runs: making one stops everything else in this process.
    for (const c of CASES) {
      voice(TASK[c.lang], VOICES[c.lang].person)
      for (const p of c.said ?? []) if (typeof p === 'string') voice(p, VOICES[c.lang].person)
      if (c.other) voice(c.other.words, VOICES[c.lang].other)
      for (let n = 1; c.echo !== undefined && n <= STEPS; n += 1) voice(TELLS[c.lang](n), VOICES[c.lang].freedive)
    }
    // One recognizer per language, as one person speaks one; the two lanes run side by side.
    await Promise.all(
      (['ko', 'en'] as const).map(async (lang) => {
        const speech = new AppleSpeech(binary ?? '')
        speechers.set(lang, speech)
        await speech.hear(new Int16Array(RATE), lang).catch(() => undefined)
        for (let round = 0; round < ROUNDS; round++)
          for (const c of CASES.filter((one) => one.lang === lang)) {
            const row = await run(c, speech)
            rows.push(row)
            console.log(`${row.ok ? 'ok  ' : 'MISS'} ${`${c.name} ${lang}`.padEnd(28)} ${c.expect.padEnd(8)} ${row.ms === undefined ? '-' : `${Math.round(row.ms)} ms`}${row.hushed === undefined ? '' : `, own voice cut after ${Math.round(row.hushed)} ms`}, pressed meanwhile ${row.pressed}, heard ${JSON.stringify(row.heard)} ${row.why}`)
          }
      })
    )
    for (const kind of ['reaches', 'stops', 'goes on', 'answers'] as const) {
      const mine = rows.filter((r) => r.c.expect === kind)
      if (mine.length === 0) continue
      const ms = mine.flatMap((r) => (r.ms === undefined ? [] : [r.ms])).sort((a, b) => a - b)
      console.log(`${kind}: ${mine.filter((r) => r.ok).length}/${mine.length}, p50 ${Math.round(ms[Math.floor(ms.length / 2)] ?? 0)} ms, slowest ${Math.round(ms.at(-1) ?? 0)} ms, steps pressed meanwhile ${mine.reduce((s, r) => s + r.pressed, 0)}`)
    }
    console.log(`all: ${rows.filter((r) => r.ok).length}/${rows.length}`)
    expect(rows.length).toBe(CASES.length * ROUNDS)
  }, 1_800_000)
})
