import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { classifyModelSpeedTier, recommendModelsFor } from '../../src/shared/model-advisor'

function speechChunk(ms: number, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 12000)
  }
  return Buffer.from(samples.buffer).toString('base64')
}

function silenceChunk(ms: number, sampleRate = 16000): string {
  return Buffer.from(new Int16Array(Math.round((ms / 1000) * sampleRate)).buffer).toString('base64')
}

describe('Wave 6: Opensky PR #565 voice-request recovery & ModelAdvisor active models', () => {
  it('recovers via full-utterance STT when speculative early transcription throws or returns empty', async () => {
    for (const earlyFailure of ['throw', 'empty'] as const) {
      let calls = 0
      const transcribe = vi.fn(async () => {
        calls += 1
        if (calls === 1) {
          if (earlyFailure === 'throw') throw new Error('transient early STT glitch')
          return '   '
        }
        return 'open Safari'
      })
      const transcripts: string[] = []
      const settings: FreediveSettings = { ...DEFAULT_SETTINGS, pushToTalk: false, autoListen: true }
      const audio = new AudioController({
        stt: { transcribe } as unknown as LocalStt,
        getSettings: () => settings,
        onTranscript: (text) => {
          transcripts.push(text)
        }
      })
      audio.startListening()
      await audio.handleChunk(speechChunk(400), 16000)
      // Trigger early speculative pause (150ms > 120ms command pause)
      await audio.handleChunk(silenceChunk(150), 16000)
      await vi.waitFor(() => expect(calls).toBe(1))
      // Finish silence hangover (900ms total)
      await audio.handleChunk(silenceChunk(850), 16000)
      await vi.waitFor(() => expect(transcripts).toEqual(['open Safari']))
      expect(calls).toBe(2)
    }
  })

  it('recommends current active models for real Freedive provider IDs including cli-codex, cli-claude, and cli-antigravity', () => {
    expect(recommendModelsFor('cli-codex')?.fast).toBe('gpt-6-luna')
    expect(recommendModelsFor('cli-claude')?.fast).toBe('haiku')
    expect(recommendModelsFor('cli-antigravity')?.fast).toBe('gemini-4-hydrogen-low')
    expect(recommendModelsFor('anthropic')?.fast).toBe('claude-haiku-5-5')
    expect(recommendModelsFor('openai-compatible')?.fast).toBe('anthropic/claude-haiku-5.5')
    expect(recommendModelsFor('gemini-live')?.fast).toBe('gemini-4-live')
    expect(recommendModelsFor('openai-realtime')?.fast).toBe('gpt-realtime-2.1-mini')
    expect(classifyModelSpeedTier('gemini-4-hydrogen-low')).toBe('ultra-fast')
    expect(classifyModelSpeedTier('gpt-6.3-astra')).toBe('fast')
  })
})
