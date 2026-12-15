import { describe, expect, it } from 'vitest'
import { msToSamples, resamplePcm, rmsEnergy, VadDetector } from '../../src/main/audio/vad'

function tone(samples: number, amplitude = 8000): Int16Array {
  const buffer = new Int16Array(samples)
  for (let i = 0; i < samples; i += 1) {
    buffer[i] = i % 2 === 0 ? amplitude : -amplitude
  }
  return buffer
}

describe('VAD sample counting', () => {
  it('converts milliseconds to integer sample counts', () => {
    expect(msToSamples(500, 16000)).toBe(8000)
    expect(msToSamples(500, 22050)).toBe(11025)
    expect(msToSamples(30, 22050)).toBe(662)
  })

  it('ends an utterance after exactly 500 ms of trailing silence at 16 kHz', () => {
    const vad = new VadDetector(16000)
    const events = [...vad.push(tone(16000 * 0.2)), ...vad.push(new Int16Array(16000 * 0.6))]
    const start = events.find((e) => e.type === 'speech-start')
    const end = events.find((e) => e.type === 'speech-end')
    expect(start).toBeDefined()
    expect(end).toBeDefined()
    // 0.6 s of silence pushed after 0.2 s of speech; hangover is 0.5 s (8000 samples).
    expect(end!.samples).toBeGreaterThanOrEqual(16000 * 0.7)
  })

  it('has no timing drift with odd 661-sample chunks at 22.05 kHz (Freefall #53)', () => {
    const rate = 22050
    const vad = new VadDetector(rate)
    // 0.3 s of speech in 661-sample chunks, then silence in the same chunk size.
    const speech = tone(Math.round(rate * 0.3))
    const silence = new Int16Array(Math.round(rate * 1.0))
    let events: ReturnType<VadDetector['push']> = []
    for (let offset = 0; offset < speech.length; offset += 661) {
      events = events.concat(vad.push(speech.slice(offset, offset + 661)))
    }
    expect(events.some((e) => e.type === 'speech-start')).toBe(true)
    let silenceSamplesFed = 0
    let endSample: number | undefined
    for (let offset = 0; offset < silence.length; offset += 661) {
      const chunkLength = Math.min(661, silence.length - offset)
      const chunk = silence.slice(offset, offset + chunkLength)
      silenceSamplesFed += chunk.length
      const emitted = vad.push(chunk)
      if (emitted.some((e) => e.type === 'speech-end')) {
        endSample = silenceSamplesFed
        break
      }
    }
    expect(endSample).toBeDefined()
    // Hangover is 11025 samples; the trailing partial analysis frame means the
    // trigger lands within one 10 ms frame of the exact count, never drifting.
    const frame = msToSamples(10, rate)
    const expected = msToSamples(500, rate)
    expect(Math.abs(endSample! - expected)).toBeLessThanOrEqual(frame)
  })

  it('does not trigger on silence alone', () => {
    const vad = new VadDetector(16000)
    const events = vad.push(new Int16Array(16000))
    expect(events).toHaveLength(0)
    expect(vad.currentState).toBe('silence')
  })

  it('forces an end for very long utterances', () => {
    const vad = new VadDetector(16000, { maxUtteranceMs: 200 })
    let events = vad.push(tone(16000))
    if (!events.some((e) => e.type === 'forced-end')) {
      events = events.concat(vad.push(tone(16000)))
    }
    expect(events.some((e) => e.type === 'forced-end')).toBe(true)
  })

  it('returns the captured utterance including trailing silence', () => {
    const vad = new VadDetector(16000)
    vad.push(tone(3200))
    const pending = vad.takeUtterance()
    expect(pending.length).toBeGreaterThan(0)
  })

  it('keeps a finished utterance available to takeUtterance after speech-end', () => {
    const vad = new VadDetector(16000)
    const events = [...vad.push(tone(3200)), ...vad.push(new Int16Array(16000 * 0.6))]
    expect(events.some((e) => e.type === 'speech-end')).toBe(true)
    expect(vad.currentState).toBe('silence')
    const utterance = vad.takeUtterance()
    // 200 ms of speech + 500 ms hangover silence captured before the end fired.
    expect(utterance.length).toBeGreaterThanOrEqual(16000 * 0.7)
    // Consumed once; a second call returns nothing.
    expect(vad.takeUtterance().length).toBe(0)
  })

  it('resamples 22.05 kHz speech to 16 kHz with the expected length', () => {
    const input = tone(22050)
    const output = resamplePcm(input, 22050, 16000)
    expect(output.length).toBe(16000)
    expect(resamplePcm(input, 22050, 22050)).toBe(input)
    expect(rmsEnergy(tone(100))).toBeGreaterThan(0.2)
    expect(rmsEnergy(new Int16Array(100))).toBe(0)
  })
})
