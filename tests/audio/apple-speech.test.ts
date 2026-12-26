import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AppleSpeech, speechLocale } from '../../src/main/audio/apple-speech'
import { LocalStt, liftQuiet } from '../../src/main/audio/stt'

// A stand-in for the Swift helper: the same lines in and out.
function fakeHelper(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-speech-'))
  const path = join(dir, 'helper.cjs')
  writeFileSync(path, script)
  return path
}

const HEARS = fakeHelper(`
const seen = []
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, locale, pcm, warm, also, again } = JSON.parse(line)
  seen.push((warm ? 'warm:' + locale : locale) + (also ? '+' + also : '') + (again ? '!' : ''))
  if (locale === 'xx-XX') return process.stdout.write(JSON.stringify({ id, error: 'unsupported language' }) + '\\n')
  if (warm) return process.stdout.write(JSON.stringify({ id, text: '' }) + '\\n')
  const samples = Buffer.from(pcm, 'base64').length / 2
  process.stdout.write(JSON.stringify({ id, text: ' 이슈 탭 열어줘 (' + samples + ', ' + seen.join(' ') + ') ' }) + '\\n')
})
`)
const NOT_READY = fakeHelper(`process.stdout.write(JSON.stringify({ ready: false }) + '\\n')`)

const opened: AppleSpeech[] = []
function speech(script: string): AppleSpeech {
  const helper = new AppleSpeech(script, (path) => spawn(process.execPath, [path], { stdio: 'pipe' }))
  opened.push(helper)
  return helper
}
afterEach(() => {
  for (const helper of opened.splice(0)) helper.close()
})

describe('Apple on-device speech recognition', () => {
  it('turns a language into a locale the recognizer takes', () => {
    expect(speechLocale('ko')).toBe('ko-KR')
    expect(speechLocale('ja_JP')).toBe('ja-JP')
    expect(speechLocale('auto')).toBeUndefined()
    expect(speechLocale(undefined)).toBeUndefined()
  })

  it('asks for a second listen only for a finished sentence', async () => {
    const helper = speech(HEARS)
    expect((await helper.hear(new Int16Array(10), 'ko'))?.text).toContain('(10, ko-KR)')
    expect((await helper.hear(new Int16Array(10), 'ko', 'en', true))?.text).toContain('ko-KR ko-KR+en-US!)')
  })

  it('brings the other readings of a clip along, each once and none that is empty (TASK-98)', async () => {
    const reads = fakeHelper(`
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
const others = [['창 닫아', '창 닫아', ' ', 7, '창 타다'], undefined, 'no list']
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, warm } = JSON.parse(line)
  process.stdout.write(JSON.stringify(warm ? { id, text: '' } : { id, text: '창타다', sure: 0.7, others: others.shift() }) + '\\n')
})
`)
    const helper = speech(reads)
    expect(await helper.hear(new Int16Array(10), 'ko')).toEqual({ text: '창타다', sure: 0.7, others: ['창 닫아', '창 타다'] })
    for (let more = 0; more < 2; more += 1) expect(await helper.hear(new Int16Array(10), 'ko')).toEqual({ text: '창타다', sure: 0.7 })
  })

  it('works after being started again in the middle of an answer (TASK-85)', async () => {
    // The first helper hangs with half a line written; the half line used to spoil the "ready" of the next one, and
    // speech recognition stayed off until Freedive was opened again.
    let started = 0
    const hangs = fakeHelper(`
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', () => process.stdout.write('{"id":1,"te'))
`)
    const helper = new AppleSpeech('', () => spawn(process.execPath, [started++ === 0 ? hangs : HEARS], { stdio: 'pipe' }), 150)
    opened.push(helper)
    ;(helper as unknown as { loaded: Set<string> }).loaded.add('ko-KR')
    expect(await Promise.all([helper.transcribe(new Int16Array(10), 'ko'), helper.transcribe(new Int16Array(10), 'ko')])).toEqual([null, null])
    expect(await helper.transcribe(new Int16Array(10), 'ko')).toContain('이슈 탭 열어줘')
    expect(helper.available).toBe(true)
    expect(started).toBe(2)
  }, 20_000)

  it('transcribes 16 kHz audio through the resident helper, warming the language once', async () => {
    const helper = speech(HEARS)
    helper.warm('ko')
    helper.warm('ko')
    expect(await helper.transcribe(new Int16Array(1600), 'ko')).toBe('이슈 탭 열어줘 (1600, warm:ko-KR ko-KR)')
    // A language it has no recognizer for: null, and not asked again.
    expect(await helper.transcribe(new Int16Array(10), 'xx-XX')).toBeNull()
    expect(await helper.transcribe(new Int16Array(10), 'ko')).toContain('warm:ko-KR ko-KR xx-XX ko-KR')
    expect(await helper.transcribe(new Int16Array(10), 'xx-XX')).toBeNull()
    expect(await helper.transcribe(new Int16Array(10), 'ko')).toContain('xx-XX ko-KR ko-KR)')
  })

  it('starts the helper anew when it hangs: one bad clip does not leave every later one unanswered', async () => {
    // Hangs for good on the third line it is given, as a recognizer request once did in the middle of a song.
    const hangs = fakeHelper(`
let lines = 0
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id } = JSON.parse(line)
  if (++lines >= 3) return
  process.stdout.write(JSON.stringify({ id, text: 'line ' + lines }) + '\\n')
})`)
    let started = 0
    const helper = new AppleSpeech(hangs, (path) => ((started += 1), spawn(process.execPath, [path], { stdio: 'pipe' })), 150)
    opened.push(helper)
    const heard = async (): Promise<string | null> => helper.transcribe(new Int16Array(10), 'ko')
    expect([await heard(), await heard()]).toEqual(['line 1', 'line 2'])
    // A single slow answer is not a hang.
    expect(await heard()).toBeNull()
    expect(started).toBe(1)
    expect(await heard()).toBeNull()
    expect(await heard()).toBe('line 1')
    expect(started).toBe(2)
    expect(helper.available).toBe(true)
  })

  it('names a second language to try, never the same one twice', async () => {
    const helper = speech(HEARS)
    expect(await helper.transcribe(new Int16Array(10), 'ko', 'en')).toContain('ko-KR+en-US)')
    expect(await helper.transcribe(new Int16Array(10), 'en', 'en')).toContain('ko-KR+en-US en-US)')
  })

  it('listens for English too on a Mac in another language, only while the language is on Auto', async () => {
    const asked: unknown[] = []
    const onDevice = { available: true, warm: () => undefined, transcribe: async (_pcm: Int16Array, ...rest: unknown[]) => (asked.push(rest), 'x') }
    for (const [language, osLocale] of [['auto', 'ko-KR'], ['ko', 'ko-KR'], ['auto', 'en-US']] as const) {
      await new LocalStt({ language, osLocale, engine: 'auto', onDevice }).transcribe(new Int16Array(160), 16000)
    }
    expect(asked).toEqual([['ko', 'en'], ['ko', undefined], ['en', undefined]])
  })

  it('lifts quiet speech before it is recognized and leaves the rest alone', () => {
    expect([...liftQuiet(Int16Array.of(100, -400))]).toEqual([800, -3200])
    expect([...liftQuiet(Int16Array.of(100, -4000))]).toEqual([400, -16000])
    const loud = Int16Array.of(100, 20000)
    expect(liftQuiet(loud)).toBe(loud)
    expect([...liftQuiet(new Int16Array(3))]).toEqual([0, 0, 0])
  })

  it('answers null when the recognizer is missing, so Whisper answers instead', async () => {
    const off = speech(NOT_READY)
    expect(await off.transcribe(new Int16Array(10), 'ko')).toBeNull()
    expect(off.available).toBe(false)
    expect(await speech('/nonexistent/freedive-speech').transcribe(new Int16Array(10), 'ko')).toBeNull()
  })

  it('LocalStt asks the on-device recognizer first, Whisper when it cannot answer or is turned off', async () => {
    const whisperHeard: number[] = []
    let onDevice: string | null = '로그인 눌러줘'
    const asked: Array<string | undefined> = []
    let warmed = 0
    const stt = new LocalStt({
      language: 'ko',
      engine: 'auto',
      consent: true,
      onDevice: {
        available: true,
        warm: () => {
          warmed += 1
        },
        transcribe: async (_pcm, language) => {
          asked.push(language)
          return onDevice
        }
      },
      loadPipeline: async () => async (audio) => {
        whisperHeard.push(audio.length)
        return 'whisper'
      }
    })
    stt.warm()
    expect(warmed).toBe(1)
    expect(await stt.transcribe(new Int16Array(160), 16000)).toBe('로그인 눌러줘')
    expect(whisperHeard).toEqual([])
    onDevice = null
    expect(await stt.transcribe(new Int16Array(160), 16000)).toBe('whisper')
    onDevice = '로그인 눌러줘'
    stt.updateOptions({ engine: 'whisper' })
    expect(await stt.transcribe(new Int16Array(160), 16000)).toBe('whisper')
    expect(asked).toEqual(['ko', 'ko'])
  })

  it('LocalStt.updateOptions attaches onDevice speech to a pre-built instance', async () => {
    const stt = new LocalStt({
      language: 'ko',
      loadPipeline: async () => async () => 'whisper-fallback'
    })
    expect(stt.cacheStatus().onDevice).toBe(false)
    let called = 0
    stt.updateOptions({
      engine: 'auto',
      onDevice: {
        available: true,
        warm: () => undefined,
        transcribe: async () => {
          called += 1
          return '검색 눌러줘'
        }
      }
    })
    expect(stt.cacheStatus().onDevice).toBe(true)
    expect(await stt.transcribe(new Int16Array(160), 16000)).toBe('검색 눌러줘')
    expect(called).toBe(1)
  })
})
