import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import { soundsUnfinished } from '../../src/main/audio/sentence-end'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const RATE = 16000

function speech(ms: number): string {
  const samples = new Int16Array(Math.round((ms / 1000) * RATE))
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / RATE) * 12000)
  return Buffer.from(samples.buffer).toString('base64')
}
const quiet = (ms: number): string => Buffer.from(new Int16Array(Math.round((ms / 1000) * RATE)).buffer).toString('base64')

function rig(heard: () => string, change: Partial<FreediveSettings> = {}, isInstant?: (text: string) => boolean) {
  const said: string[] = []
  const planned: string[] = []
  const parts: string[] = []
  const clips: number[] = []
  const audio = new AudioController({
    stt: { transcribe: async (pcm: Int16Array) => (clips.push(pcm.length / RATE), heard()) } as unknown as LocalStt,
    getSettings: () => ({ ...DEFAULT_SETTINGS, pushToTalk: false, autoListen: true, ...change }),
    onTranscript: (text) => void said.push(text),
    isInstant,
    onPausedTranscript: (text) => void planned.push(text),
    onPausedParts: (text) => void parts.push(text)
  })
  const hear = async (...chunks: string[]): Promise<void> => {
    for (const chunk of chunks) {
      await audio.handleChunk(chunk, RATE)
      await new Promise((resolve) => setTimeout(resolve, 0)) // the early transcription answers between chunks
    }
  }
  return { audio, said, planned, parts, clips, hear }
}

describe('a request said with a pause in it', () => {
  it('waits for the rest of "open Notes and", then ends as usual', async () => {
    let words = 'open Notes and'
    const { audio, said, planned, parts, hear } = rig(() => words)
    audio.startListening()
    await hear(speech(500), quiet(200), quiet(1000))
    expect(said).toEqual([])
    // Nothing is planned on half a request; what is over of it can be done.
    expect(planned).toEqual([])
    expect(parts).toEqual(['open Notes and'])
    words = 'open Notes and write milk'
    await hear(speech(500), quiet(200), quiet(1000))
    await vi.waitFor(() => expect(said).toEqual(['open Notes and write milk']))
  })

  it('tells of words that need no model too, but of no "stop"', async () => {
    const instant = rig(() => '소리 줄이고 자막 켜 줘', {}, () => true)
    instant.audio.startListening()
    await instant.hear(speech(500), quiet(200))
    expect([instant.parts, instant.planned]).toEqual([['소리 줄이고 자막 켜 줘'], []])
    const stop = rig(() => 'stop', {}, () => true)
    stop.audio.startListening()
    await stop.hear(speech(500), quiet(200))
    expect([stop.parts, stop.planned]).toEqual([[], []])
  })

  it('ends anyway when the rest never comes', async () => {
    const { audio, said, hear } = rig(() => '메모 열고')
    audio.startListening()
    await hear(speech(500), quiet(200), quiet(1000))
    expect(said).toEqual([])
    await hear(quiet(1000))
    await vi.waitFor(() => expect(said).toEqual(['메모 열고']))
  })

  it('knows which words promise more in each language', () => {
    for (const text of ['search for', 'open Notes and', '지민이한테', '메일 열고', '아이유 검색해서', '깃허브 들어가서', '메일 연 다음', '설정에서', '設定を', '打开设置然后']) expect(soundsUnfinished(text), text).toBe(true)
    for (const text of ['open Notes', 'turn it on', '전체 화면', '광고', '계약서', '평가서', '문서 순서', '메일 열어줘', '設定を開いて', '打开设置']) expect(soundsUnfinished(text), text).toBe(false)
  })
})

describe('the mic button held down', () => {
  it('ends when it is let go, not at a pause', async () => {
    const { audio, said, hear } = rig(() => 'write a long letter', { autoListen: false, pushToTalk: true })
    audio.holdStart()
    await hear(speech(500), quiet(200), quiet(3000), speech(500), quiet(200))
    expect(said).toEqual([])
    audio.holdEnd()
    await vi.waitFor(() => expect(said).toEqual(['write a long letter']))
  })
})

describe('a long dictation', () => {
  it('is one request past 15 seconds', async () => {
    const { audio, said, clips, hear } = rig(() => 'a paragraph')
    audio.startListening()
    // Words with short gaps, as speech has: one unbroken tone reads as a room noise.
    for (let second = 0; second < 25; second += 1) await hear(speech(850), quiet(100))
    expect(said).toEqual([])
    await hear(quiet(1200))
    await vi.waitFor(() => expect(said).toEqual(['a paragraph']))
    expect(Math.max(...clips)).toBeGreaterThan(20)
  })
})
