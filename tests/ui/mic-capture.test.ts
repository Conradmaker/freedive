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

describe('while another app plays music', () => {
  const asked = (): unknown[] => vi.mocked(navigator.mediaDevices.getUserMedia).mock.calls.map(([wanted]) => (wanted?.audio as MediaTrackConstraints | undefined)?.echoCancellation)

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })

  it('takes out all the Mac plays, and only then', async () => {
    const { MicCapture: Mic } = await import('../../src/renderer/src/lib/mic')
    install(fakeTrack().track)
    const plain = new Mic()
    await plain.start(vi.fn(), vi.fn())
    const music = new Mic()
    await music.start(vi.fn(), vi.fn(), undefined, undefined, true)
    expect(asked()).toEqual([true, { exact: 'all' }])
    expect([plain.withoutMusic, music.withoutMusic]).toEqual([false, true])
  })

  it('goes back to the ordinary microphone when the permission is refused, and asks no more', async () => {
    vi.resetModules()
    const { MicCapture: Mic } = await import('../../src/renderer/src/lib/mic')
    const { track, leave } = fakeTrack()
    install(track)
    const onEnded = vi.fn()
    await new Mic().start(vi.fn(), vi.fn(), onEnded, undefined, true)
    leave()
    expect(onEnded).toHaveBeenCalledOnce()
    await new Mic().start(vi.fn(), vi.fn(), onEnded, undefined, true)
    expect(asked()).toEqual([{ exact: 'all' }, true])
  })

  it('is not called a broken microphone while the permission is still open', async () => {
    vi.resetModules()
    const clock = { now: 0 }
    vi.spyOn(performance, 'now').mockImplementation(() => clock.now)
    const { MicCapture: Mic } = await import('../../src/renderer/src/lib/mic')
    const node = install(fakeTrack().track)
    const onEnded = vi.fn()
    const onDead = vi.fn()
    await new Mic().start(vi.fn(), vi.fn(), onEnded, onDead, true)
    feed(node, 0, DEAD_MIC_MS + 200, clock)
    expect(onDead).not.toHaveBeenCalled()
    expect(onEnded).toHaveBeenCalledOnce()
    vi.restoreAllMocks()
  })

  it('falls back where the Mac cannot do it', async () => {
    vi.resetModules()
    const { MicCapture: Mic } = await import('../../src/renderer/src/lib/mic')
    const { track } = fakeTrack()
    install(track)
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValueOnce(new Error('OverconstrainedError'))
    const mic = new Mic()
    await mic.start(vi.fn(), vi.fn(), undefined, undefined, true)
    expect(mic.withoutMusic).toBe(false)
    expect(asked()).toEqual([{ exact: 'all' }, true])
  })
})
