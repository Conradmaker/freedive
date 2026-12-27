import { describe, expect, it, vi } from 'vitest'
import type { Heard } from '../../src/main/audio/apple-speech'
import { AudioController, type AudioControllerDeps } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

// TASK-98: a short command that was heard as something else is put right before anything is done with it.
const chunk = (ms: number, loud = true): string => {
  const samples = Int16Array.from({ length: ms * 16 }, (_, at) => (loud ? Math.round(Math.sin((2 * Math.PI * 220 * at) / 16000) * 12000) : 0))
  return Buffer.from(samples.buffer).toString('base64')
}

function listens(heard: Heard, more: Partial<AudioControllerDeps> = {}, held = false) {
  const heardRight = vi.fn((words: string, _others: readonly string[]) => (words === '창타다' ? '창 닫아' : words))
  const hear = vi.fn(async (_pcm: Int16Array, _rate: number, _finished: boolean, _held: boolean) => heard)
  const [said, paused, soFar] = [[] as string[], [] as string[], [] as string[]]
  let ended = 0
  const audio = new AudioController({
    stt: { hear, transcribe: async () => heard.text } as unknown as LocalStt,
    getSettings: () => ({ ...DEFAULT_SETTINGS, pushToTalk: held, autoListen: !held }),
    heardRight,
    onTranscript: (text) => void said.push(text),
    onPausedTranscript: (text) => void paused.push(text),
    onWordsSoFar: (text) => void soFar.push(text),
    onSpeechEnd: () => void (ended += 1),
    ...more
  })
  return { audio, hear, heardRight, said, paused, soFar, ended: () => ended }
}

describe('a sentence that is over', () => {
  it('is put right with the other readings of it, before it is planned for and before it is done', async () => {
    const h = listens({ text: '창타다', sure: 0.7, others: ['창 타다', ' 창타타. '] })
    h.audio.startListening()
    await h.audio.handleChunk(chunk(400), 16000)
    await h.audio.handleChunk(chunk(1000, false), 16000)
    await vi.waitFor(() => expect(h.said).toEqual(['창 닫아']))
    expect(h.heardRight).toHaveBeenCalledWith('창타다', ['창 타다', '창타타.'])
    expect(h.paused.every((words) => words === '창 닫아')).toBe(true)
  })

  it('ends as soon as a command does, once it is one', async () => {
    const h = listens({ text: '창타다', sure: 0.7 }, { isInstant: (text) => text === '창 닫아' })
    h.audio.startListening()
    await h.audio.handleChunk(chunk(400), 16000)
    await h.audio.handleChunk(chunk(150, false), 16000)
    await vi.waitFor(() => expect(h.heardRight).toHaveBeenCalled())
    await h.audio.handleChunk(chunk(150, false), 16000)
    await vi.waitFor(() => expect(h.said).toEqual(['창 닫아']))
    expect(h.ended()).toBe(1)
  })

  it('ends as soon in a room that is not quiet, once its words stand still', async () => {
    // A song goes on behind the words, with a gap before each beat: no pause is ever long enough.
    const song = (ms: number, from: number): string => {
      const samples = Int16Array.from({ length: ms * 16 }, (_, at) => Math.round(Math.sin((2 * Math.PI * 220 * at) / 16000) * ((from + at) % 8000 < 960 ? 90 : 3300)))
      return Buffer.from(samples.buffer).toString('base64')
    }
    const until = async (heard: string): Promise<number> => {
      const h = listens({ text: heard, sure: 0.9 }, { isInstant: (text) => text === '창 닫아', previewIntervalMs: () => 350, onPreviewTranscript: () => undefined, onPartialTranscript: () => undefined })
      h.audio.startListening()
      for (let at = 0; at < 6000; at += 100) {
        await h.audio.handleChunk(song(100, at * 16), 16000)
        for (let i = 0; i < 8; i += 1) await Promise.resolve()
        if (h.said.length > 0) return at
      }
      return Infinity
    }
    const [command, other] = [await until('창타다'), await until('창타령')]
    expect(command).toBeLessThan(other)
    expect(other).toBeLessThan(6000)
  })

  it('stays as it was heard when it was mumbled, unless the button is held', async () => {
    const mumbled = { text: '창타다', sure: 0.42 }
    const open = listens(mumbled)
    open.audio.startListening()
    await open.audio.handleChunk(chunk(400), 16000)
    await open.audio.handleChunk(chunk(1000, false), 16000)
    await vi.waitFor(() => expect(open.said).toEqual(['창타다']))
    expect(open.heardRight).not.toHaveBeenCalled()

    const held = listens(mumbled, {}, true)
    held.audio.holdStart()
    await held.audio.handleChunk(chunk(400), 16000)
    held.audio.holdEnd()
    await vi.waitFor(() => expect(held.said).toEqual(['창 닫아']))
    // It is read after the button was let go, and still as something that is for Freedive.
    expect(held.hear.mock.calls.at(-1)?.slice(2)).toEqual([true, true])
  })

  it('has no other readings once the voice of Freedive was taken out of it', async () => {
    const h = listens({ text: '이번 사진에 창타다', sure: 0.8, others: ['이번 사진에 창 닫아'] }, { personsWords: () => ({ words: '창타다', enough: true }) })
    h.audio.startListening()
    await h.audio.handleChunk(chunk(400), 16000)
    await h.audio.handleChunk(chunk(1000, false), 16000)
    await vi.waitFor(() => expect(h.said).toEqual(['창 닫아']))
    expect(h.heardRight.mock.calls.every(([, others]) => others.length === 0)).toBe(true)

    const none = listens({ text: '창타다', sure: 0.9 }, { personsWords: () => ({ words: '창타다', enough: false }) })
    none.audio.startListening()
    await none.audio.handleChunk(chunk(400), 16000)
    await none.audio.handleChunk(chunk(1000, false), 16000)
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect([none.said, none.heardRight.mock.calls]).toEqual([[], []])
  })
})
