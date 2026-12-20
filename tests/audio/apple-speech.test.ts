import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AppleSpeech, speechLocale } from '../../src/main/audio/apple-speech'
import { LocalStt } from '../../src/main/audio/stt'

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
  const { id, locale, pcm, warm } = JSON.parse(line)
  seen.push(warm ? 'warm:' + locale : locale)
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
