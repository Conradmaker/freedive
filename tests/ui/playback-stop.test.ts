// @vitest-environment jsdom
/**
 * TASK-9 (R6): playback stop must cancel ALREADY-SCHEDULED sources, not just
 * reset the queue cursor. A barge-in/stop that only reset `nextStartTime`
 * would let queued PCM keep playing audibly for seconds.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { playPcm16Base64, stopPcm16Playback } from '../../src/renderer/src/lib/playback'

interface FakeSource {
  buffer: AudioBuffer | null
  connect: ReturnType<typeof vi.fn>
  disconnect: ReturnType<typeof vi.fn>
  start: ReturnType<typeof vi.fn>
  stop: ReturnType<typeof vi.fn>
  onended: (() => void) | null
}

class FakeAudioContext {
  currentTime = 0
  destination = {}
  sources: FakeSource[] = []
  createBuffer(_channels: number, length: number, sampleRate: number): AudioBuffer {
    return {
      duration: length / sampleRate,
      getChannelData: () => new Float32Array(length)
    } as unknown as AudioBuffer
  }
  createBufferSource(): FakeSource {
    const source: FakeSource = {
      buffer: null,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      onended: null
    }
    this.sources.push(source)
    return source
  }
}

function pcmBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/**
 * playback.ts caches ONE module-level AudioContext on first use, so all
 * sources across tests land in the first context instance created. Track
 * instances statically and always inspect the full set.
 */
class TrackingAudioContext extends FakeAudioContext {
  static instances: TrackingAudioContext[] = []
  constructor() {
    super()
    TrackingAudioContext.instances.push(this)
  }
  static allSources(): FakeSource[] {
    return TrackingAudioContext.instances.flatMap((c) => c.sources)
  }
}

beforeEach(() => {
  // playback.ts caches ONE module-level AudioContext created on first use;
  // resetting `instances` would orphan earlier sources. Keep every instance
  // and snapshot deltas instead.
  vi.stubGlobal('AudioContext', TrackingAudioContext)
  stopPcm16Playback()
})

function newSourcesSince(mark: number): FakeSource[] {
  return TrackingAudioContext.allSources().slice(mark)
}

function sourceMark(): number {
  return TrackingAudioContext.allSources().length
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PCM playback stop (barge-in path)', () => {
  it('stopPcm16Playback stops and disconnects every already-scheduled source', () => {
    const mark = sourceMark()
    const chunk = pcmBase64(new Int16Array(1600).fill(1000)) // 100ms @ 16kHz
    playPcm16Base64(chunk, 16000)
    playPcm16Base64(chunk, 16000)
    playPcm16Base64(chunk, 16000)
    const sources = newSourcesSince(mark)
    expect(sources).toHaveLength(3)
    for (const source of sources) expect(source.start).toHaveBeenCalledTimes(1)

    stopPcm16Playback()

    for (const source of sources) {
      expect(source.stop).toHaveBeenCalledTimes(1)
      expect(source.disconnect).toHaveBeenCalledTimes(1)
    }
  })

  it('is idempotent: a second stop does not re-stop sources', () => {
    const mark = sourceMark()
    playPcm16Base64(pcmBase64(new Int16Array(160).fill(500)), 16000)
    const source = newSourcesSince(mark).at(-1)!
    expect(source).toBeDefined()
    stopPcm16Playback()
    stopPcm16Playback()
    expect(source.stop).toHaveBeenCalledTimes(1)
  })

  it('schedules chunks back-to-back after the previous chunk ends', () => {
    const mark = sourceMark()
    const chunk = pcmBase64(new Int16Array(1600)) // 100ms @ 16kHz
    playPcm16Base64(chunk, 16000)
    playPcm16Base64(chunk, 16000)
    const [first, second] = newSourcesSince(mark) as [FakeSource, FakeSource]
    const firstAt = first.start.mock.calls[0]![0] as number
    const secondAt = second.start.mock.calls[0]![0] as number
    expect(secondAt).toBeCloseTo(firstAt + 0.1, 5)
  })

  it('decodes zero chunks and empty input as a no-op without throwing', () => {
    expect(() => playPcm16Base64('', 16000)).not.toThrow()
    expect(() => stopPcm16Playback()).not.toThrow()
  })
})
