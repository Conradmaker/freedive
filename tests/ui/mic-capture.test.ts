import { afterEach, describe, expect, it, vi } from 'vitest'
import { MicCapture } from '../../src/renderer/src/lib/mic'

/** A mic track that can leave on its own, like a headset being unplugged. */
function fakeTrack(): { track: MediaStreamTrack; leave: () => void } {
  const target = new EventTarget()
  const track = Object.assign(target, { stop: vi.fn() }) as unknown as MediaStreamTrack
  return { track, leave: () => target.dispatchEvent(new Event('ended')) }
}

function install(track: MediaStreamTrack): void {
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
