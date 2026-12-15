import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

function pcmBase64(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function speechChunk(ms: number, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 12000)
  }
  return pcmBase64(samples)
}

function silenceChunk(ms: number, sampleRate = 16000): string {
  return pcmBase64(new Int16Array(Math.round((ms / 1000) * sampleRate)))
}

function makeAudio(options: { settings?: Partial<FreediveSettings>; transcript?: string } = {}) {
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, ...options.settings }
  const transcripts: string[] = []
  const levels: number[] = []
  let processedSeconds = 0
  let speechEnds = 0
  const transcribe = vi.fn(async (pcm: Int16Array, rate: number) => {
    expect(rate).toBe(16000)
    expect(pcm.length).toBeGreaterThan(0)
    return options.transcript ?? 'hello world'
  })
  const audio = new AudioController({
    stt: { transcribe } as unknown as LocalStt,
    getSettings: () => settings,
    onTranscript: (text) => {
      transcripts.push(text)
    },
    onLevel: (level) => {
      levels.push(level)
    },
    onProcessed: (seconds) => {
      processedSeconds += seconds
    },
    onSpeechEnd: () => {
      speechEnds += 1
    }
  })
  return {
    audio,
    transcripts,
    levels,
    transcribe,
    get processedSeconds() {
      return processedSeconds
    },
    get speechEnds() {
      return speechEnds
    }
  }
}

describe('AudioController', () => {
  it('drops audio without processing while push-to-talk is not held', async () => {
    const h = makeAudio()
    // Defaults: pushToTalk on, autoListen off — nothing is heard until held.
    expect(h.audio.canCapture()).toBe(false)
    const result = await h.audio.handleChunk(speechChunk(200), 16000)
    expect(result).toEqual({ accepted: false })
    expect(h.transcribe).not.toHaveBeenCalled()
    expect(h.levels).toEqual([])
    expect(h.processedSeconds).toBe(0)
  })

  it('transcribes an utterance after VAD detects the end of speech', async () => {
    const h = makeAudio({ transcript: 'open the mail app' })
    h.audio.startListening()
    const speechResult = await h.audio.handleChunk(speechChunk(300), 16000)
    expect(speechResult.accepted).toBe(true)
    expect(h.transcribe).not.toHaveBeenCalled()
    await h.audio.handleChunk(silenceChunk(700), 16000)
    await vi.waitFor(() => {
      expect(h.transcripts).toEqual(['open the mail app'])
    })
    expect(h.transcribe).toHaveBeenCalledTimes(1)
    expect(h.speechEnds).toBe(1)
    expect(h.levels.length).toBeGreaterThan(0)
    // 300 ms speech + 700 ms silence at 16 kHz = 1.0 s processed.
    expect(h.processedSeconds).toBeGreaterThan(0.99)
    expect(h.processedSeconds).toBeCloseTo(1, 2)
  })

  it('flushes the open utterance when push-to-talk is released', async () => {
    const h = makeAudio({ transcript: 'scroll down' })
    h.audio.holdStart()
    await h.audio.handleChunk(speechChunk(300), 16000)
    expect(h.transcribe).not.toHaveBeenCalled()
    h.audio.holdEnd()
    await vi.waitFor(() => {
      expect(h.transcripts).toEqual(['scroll down'])
    })
    expect(h.speechEnds).toBe(1)
    // After release, further chunks are dropped again.
    const after = await h.audio.handleChunk(speechChunk(200), 16000)
    expect(after).toEqual({ accepted: false })
  })

  it('accepts chunks without holding when auto-listen is explicitly enabled', async () => {
    const h = makeAudio({ settings: { autoListen: true, pushToTalk: false } })
    expect(h.audio.canCapture()).toBe(true)
    const result = await h.audio.handleChunk(silenceChunk(100), 16000)
    expect(result.accepted).toBe(true)
  })

  it('rejects empty, malformed and out-of-range audio chunks', async () => {
    const h = makeAudio()
    h.audio.startListening()
    expect(await h.audio.handleChunk('', 16000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(speechChunk(100), 4000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(speechChunk(100), 192000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(pcmBase64(new Int16Array(0)), 16000)).toEqual({ accepted: false })
    expect(h.transcribe).not.toHaveBeenCalled()
  })
})
