import { describe, expect, it } from 'vitest'
import {
  msToSamples,
  pcm16BufferToInt16,
  resamplePcm,
  resamplePcmBuffer,
  rmsEnergy,
  VadDetector
} from '../../src/main/audio/vad'

function tone(samples: number, amplitude = 8000): Int16Array {
  const buffer = new Int16Array(samples)
  for (let i = 0; i < samples; i += 1) {
    buffer[i] = i % 2 === 0 ? amplitude : -amplitude
  }
  return buffer
}

describe('PCM16 buffer resampling', () => {
  it('resamples 48 kHz buffers to 24 kHz sample counts and keeps constant values', () => {
    const input = new Int16Array(4800).fill(1200)
    const output = resamplePcmBuffer(input.buffer, 48000, 24000)
    expect(output.byteLength).toBe(2400 * 2)
    const samples = pcm16BufferToInt16(output)
    expect(samples).toHaveLength(2400)
    expect(samples.every((value) => value === 1200)).toBe(true)
  })

  it('returns the original buffer at the same rate and drops odd trailing bytes when reading', () => {
    const input = new Int16Array([10, 20, 30]).buffer
    expect(resamplePcmBuffer(input, 24000, 24000)).toBe(input)
    const odd = new Uint8Array([10, 0, 20, 0, 99]).buffer
    expect(Array.from(pcm16BufferToInt16(odd))).toEqual([10, 20])
    const resampled = resamplePcmBuffer(odd, 48000, 24000)
    expect(resampled.byteLength).toBe(2)
    expect(Array.from(pcm16BufferToInt16(resampled))).toEqual([10])
  })
})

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

describe('VAD in a noisy room (Freefall noise floor and escape)', () => {
  const rate = 16000
  const ms = (n: number) => (rate * n) / 1000

  it('ends the utterance soon after speech when a steady fan keeps humming', () => {
    const vad = new VadDetector(rate)
    // Speech near -12 dBFS, then a fan near -27 dBFS: above the speech gate, far under the voice.
    const events = [...vad.push(tone(ms(300), 8000)), ...vad.push(tone(ms(3000), 1500))]
    const end = events.find((e) => e.type === 'speech-end' || e.type === 'forced-end')
    expect(end?.type).toBe('speech-end')
    expect(end!.samples).toBeLessThan(ms(1200))
  })

  it('learns a quiet hum so a slightly louder rattle does not open an utterance', () => {
    const vad = new VadDetector(rate)
    // Hum near -42 dBFS for 2 s, then a rattle near -35 dBFS: only 7 dB above the room.
    const events = [...vad.push(tone(ms(2000), 260)), ...vad.push(tone(ms(500), 580))]
    expect(events.some((e) => e.type === 'speech-start')).toBe(false)
    // A real voice still opens one.
    expect(vad.push(tone(ms(200), 8000)).some((e) => e.type === 'speech-start')).toBe(true)
  })
})

describe('VAD keeps the soft start of a word', () => {
  it('a quiet first sound before the loud part stays in the utterance', async () => {
    const { VadDetector } = await import('../../src/main/audio/vad')
    const vad = new VadDetector(16000, { silenceHangoverMs: 300 })
    const tone = (n: number, amp: number) => Int16Array.from({ length: n }, (_, i) => Math.round(amp * Math.sin(i / 3)))
    vad.push(new Int16Array(16000)) // room quiet
    // "스": 150 ms of a faint hiss under the threshold, then the voiced vowel.
    const hiss = tone(2400, 120)
    vad.push(hiss)
    vad.push(tone(4800, 8000))
    const events = vad.push(new Int16Array(8000))
    expect(events.some((e) => e.type === 'speech-end')).toBe(true)
    const heard = vad.takeUtterance()
    // The hiss is there: the utterance starts with faint samples, not the loud vowel.
    expect(heard.length).toBeGreaterThanOrEqual(2400 + 4800)
    expect(Math.abs(heard[100]!)).toBeLessThan(200)
  })
})
