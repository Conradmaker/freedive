import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEAD_MIC_MS, MicCapture } from '../../src/renderer/src/lib/mic'

/** A mic track that can leave on its own, like a headset being unplugged. */
function fakeTrack(): { track: MediaStreamTrack; leave: () => void } {
  const target = new EventTarget()
  const track = Object.assign(target, { stop: vi.fn() }) as unknown as MediaStreamTrack
  return { track, leave: () => target.dispatchEvent(new Event('ended')) }
}

type FakeNode = { onaudioprocess: ((event: { inputBuffer: { getChannelData: () => Float32Array } }) => void) | null }

function install(track: MediaStreamTrack): FakeNode {
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: vi.fn(async () => stream) } })
  const node = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null }
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      sampleRate = 48_000
      destination = {}
      createMediaStreamSource = () => node
      createScriptProcessor = () => node
      close = async () => undefined
    }
  )
  return node as unknown as FakeNode
}

/** Feeds buffers of one sample value, 100 ms apart, as the audio thread would. */
function feed(node: FakeNode, value: number, ms: number, clock: { now: number }): void {
  for (let t = 0; t < ms; t += 100) {
    clock.now += 100
    node.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(4096).fill(value) } })
  }
}

describe('MicCapture', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('says when the input goes away mid-capture, so listening can carry on with the next one', async () => {
    const { track, leave } = fakeTrack()
    install(track)
    const onEnded = vi.fn()
    await new MicCapture().start(vi.fn(), vi.fn(), onEnded)
    leave()
    expect(onEnded).toHaveBeenCalledOnce()
  })

  it('says when a plugged-in mic sends nothing at all, but never for a quiet room (Opensky VOICE-8)', async () => {
    const clock = { now: 0 }
    vi.spyOn(performance, 'now').mockImplementation(() => clock.now)
    const node = install(fakeTrack().track)
    const onDead = vi.fn()
    await new MicCapture().start(vi.fn(), vi.fn(), vi.fn(), onDead)
    // A quiet room: a faint hiss for longer than the limit.
    feed(node, 0.0005, DEAD_MIC_MS + 2000, clock)
    // Speech, then a short pause of true silence.
    feed(node, 0, DEAD_MIC_MS - 1000, clock)
    feed(node, 0.2, 200, clock)
    expect(onDead).not.toHaveBeenCalled()
    // A mute switch: exact zeros past the limit.
    feed(node, 0, DEAD_MIC_MS + 200, clock)
    expect(onDead).toHaveBeenCalledOnce()
    vi.restoreAllMocks()
  })

  it('stays quiet about a track that ends after we stopped it', async () => {
    const { track, leave } = fakeTrack()
    install(track)
    const onEnded = vi.fn()
    const capture = new MicCapture()
    await capture.start(vi.fn(), vi.fn(), onEnded)
    capture.stop()
    leave()
    expect(onEnded).not.toHaveBeenCalled()
    expect(track.stop).toHaveBeenCalled()
  })
})
