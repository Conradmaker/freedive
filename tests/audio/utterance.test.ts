import { describe, expect, it } from 'vitest'
import {
  cleanTranscript,
  heardSpeech,
  isStopPhrase,
  normalizeForStop,
  rmsDbfs,
  SILENCE_DBFS
} from '../../src/main/audio/utterance'

function sine(amplitude: number, samples: number, sampleRate = 16000): Int16Array {
  const out = new Int16Array(samples)
  for (let i = 0; i < samples; i += 1) {
    out[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * amplitude)
  }
  return out
}

describe('utterance gate', () => {
  it('measures RMS dBFS and rejects silence below -55 dBFS', () => {
    const silence = new Int16Array(1600)
    expect(rmsDbfs(silence)).toBe(-120)
    expect(heardSpeech(silence, 16000)).toBe(false)
    const veryQuiet = sine(20, 1600)
    expect(rmsDbfs(veryQuiet)).toBeLessThan(SILENCE_DBFS)
    expect(heardSpeech(veryQuiet, 16000)).toBe(false)
    const speech = sine(12000, 1600)
    expect(rmsDbfs(speech)).toBeGreaterThan(SILENCE_DBFS)
    expect(heardSpeech(speech, 16000)).toBe(true)
    expect(heardSpeech(new Int16Array(0), 16000)).toBe(false)
  })

  it('strips transcription noise tags and rejects tag-only transcripts', () => {
    expect(cleanTranscript('[BLANK_AUDIO]')).toBe('')
    expect(cleanTranscript('(silence) ♪')).toBe('')
    expect(cleanTranscript('♪ hello [noise] world *cough*')).toBe('hello world')
    expect(cleanTranscript('').replace(/\s+/g, ' ').trim()).toBe('')
  })
})

describe('stop phrases', () => {
  it('matches whole-utterance stop words across languages with polite wrappers', () => {
    for (const phrase of [
      'stop',
      'Stop!',
      'stop stop',
      'hey freedive, stop please',
      'cancel that',
      'never mind',
      '멈춰',
      '제발 그만해',
      '止めて',
      'やめてください',
      '停止',
      '停下',
      'रुको',
      'توقف',
      'стоп',
      'arrête',
      'para',
      'stopp bitte',
      'por favor para'
    ]) {
      expect(isStopPhrase(phrase), phrase).toBe(true)
    }
  })

  it('does not treat a sentence containing a stop word as a stop phrase', () => {
    for (const phrase of [
      'stop the timer',
      'cancel my meeting at noon',
      "don't stop the music",
      'scroll down',
      'hello world',
      'stop 이라고 써줘',
      '[BLANK_AUDIO]'
    ]) {
      expect(isStopPhrase(phrase), phrase).toBe(false)
    }
  })

  it('normalizes accents, punctuation and case for comparison', () => {
    expect(normalizeForStop("S'il te plaît, ARRÊTE !")).toBe("s'il te plait arrete")
  })
})
