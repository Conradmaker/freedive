// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent, FreediveBridge } from '../../src/shared/bridge'
import type { SessionPhase } from '../../src/shared/events'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { useAppStore } from '../../src/renderer/src/store/app-store'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const result = new Promise<T>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  return { result, resolve, reject }
}

function fakeStream() {
  const track = { stop: vi.fn() }
  return { getTracks: () => [track], track }
}

const getUserMedia = vi.fn(async () => fakeStream())
const contexts: FakeContext[] = []
let resume: Promise<void> | undefined
const frame = { inputBuffer: { getChannelData: () => new Float32Array([0.75, -0.5]) } }

class FakeContext {
  sampleRate = 16000
  state = resume ? 'suspended' : 'running'
  destination = {}
  close = vi.fn(async () => {})
  resume = vi.fn(() => resume)
  source = { connect: vi.fn(), disconnect: vi.fn() }
  processor = {
    connect: vi.fn(),
    disconnect: vi.fn(),
    onaudioprocess: null as ((event: typeof frame) => void) | null
  }
  constructor() { contexts.push(this) }
  createMediaStreamSource() { return this.source }
  createScriptProcessor() { return this.processor }
}

let emit: (event: BridgeEvent) => void
function phase(state: SessionPhase) {
  emit({ type: 'session.state', sessionId: 'voice-test', state, at: Date.now() })
}

function setup(path = '/', kind = 'electron', os = 'windows', initial: SessionPhase = 'idle') {
  history.replaceState(null, '', path)
  const invoke = vi.fn(async (channel: string) => channel === 'app.getState'
    ? { platform: { os }, phase: initial, sessionId: 'voice-test' }
    : [])
  __setBridgeForTests({
    kind,
    invoke,
    onEvent(listener: typeof emit) {
      emit = listener
      return () => undefined
    }
  } as unknown as FreediveBridge)
  return { invoke, ready: useAppStore.getState().init() }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('AudioContext', FakeContext)
  useAppStore.setState(useAppStore.getInitialState(), true)
})

afterEach(async () => {
  await useAppStore.getState().stopListening()
  __setBridgeForTests(undefined)
  getUserMedia.mockReset()
  contexts.length = 0
  resume = undefined
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('microphone ownership and cancellation', () => {
  it('immediately releases a permission grant that arrives after stop', async () => {
    const grant = deferred<ReturnType<typeof fakeStream>>()
    getUserMedia.mockReturnValueOnce(grant.result)
    await setup().ready
    phase('listening')
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    await useAppStore.getState().stopSession()
    const late = fakeStream()
    grant.resolve(late)
    await vi.advanceTimersByTimeAsync(0)
    expect(late.track.stop).toHaveBeenCalledTimes(1)
    expect(contexts).toHaveLength(0)
    expect(useAppStore.getState()).toMatchObject({ micLevel: 0, micActive: false })
  })

  it('closes a suspended context at stop and ignores its eventual resume', async () => {
    const pending = deferred<void>()
    resume = pending.result
    const stream = fakeStream()
    getUserMedia.mockResolvedValueOnce(stream)
    await setup().ready
    phase('listening')
    await vi.advanceTimersByTimeAsync(0)
    expect(contexts[0]!.resume).toHaveBeenCalledOnce()
    phase('idle')
    expect(contexts[0]!.close).toHaveBeenCalledOnce()
    expect(stream.track.stop).toHaveBeenCalledOnce()
    pending.resolve()
    await vi.advanceTimersByTimeAsync(0)
    expect(useAppStore.getState().micActive).toBe(false)
  })

  it('never forwards a queued audio callback from a retired recording', async () => {
    const { invoke, ready } = setup()
    await ready
    phase('listening')
    await vi.advanceTimersByTimeAsync(100)
    const retired = contexts[0]!.processor.onaudioprocess!
    phase('idle')
    phase('listening')
    await vi.advanceTimersByTimeAsync(100)
    retired(frame)
    expect(useAppStore.getState().micLevel).toBe(0)
    expect(invoke).not.toHaveBeenCalledWith('audio.chunk', expect.anything())
    contexts[1]!.processor.onaudioprocess!(frame)
    expect(useAppStore.getState().micLevel).toBe(0.75)
    expect(invoke).toHaveBeenCalledWith('audio.chunk', { pcm16Base64: expect.any(String), sampleRate: 16000 })
  })

  it('keeps a new capture running when an old permission request fails', async () => {
    const stale = deferred<ReturnType<typeof fakeStream>>()
    const fresh = fakeStream()
    getUserMedia.mockReturnValueOnce(stale.result).mockResolvedValueOnce(fresh)
    const { invoke, ready } = setup()
    await ready
    phase('listening')
    phase('idle')
    phase('listening')
    await vi.advanceTimersByTimeAsync(0)
    stale.reject(new Error('old permission denied'))
    await vi.advanceTimersByTimeAsync(0)
    expect(useAppStore.getState()).toMatchObject({ micActive: true, toasts: [] })
    expect(invoke).not.toHaveBeenCalledWith('audio.stopListening')
    phase('idle')
    expect(fresh.track.stop).toHaveBeenCalledOnce()
  })

  it('releases only the old grant if a new recording is already active', async () => {
    const pending = deferred<ReturnType<typeof fakeStream>>()
    const fresh = fakeStream()
    const late = fakeStream()
    getUserMedia.mockReturnValueOnce(pending.result).mockResolvedValueOnce(fresh)
    await setup().ready
    phase('listening')
    phase('idle')
    phase('listening')
    await vi.advanceTimersByTimeAsync(0)
    pending.resolve(late)
    await vi.advanceTimersByTimeAsync(0)
    expect(late.track.stop).toHaveBeenCalledOnce()
    expect(fresh.track.stop).not.toHaveBeenCalled()
    expect(contexts).toHaveLength(1)
    expect(useAppStore.getState().micActive).toBe(true)
  })

  it('reports failure and releases the current microphone if resume rejects', async () => {
    const pending = deferred<void>()
    resume = pending.result
    const stream = fakeStream()
    getUserMedia.mockResolvedValueOnce(stream)
    const { invoke, ready } = setup()
    await ready
    phase('listening')
    await vi.advanceTimersByTimeAsync(0)
    pending.reject(new Error('resume failed'))
    await vi.advanceTimersByTimeAsync(0)
    expect(stream.track.stop).toHaveBeenCalledOnce()
    expect(contexts[0]!.close).toHaveBeenCalledOnce()
    expect(useAppStore.getState().micActive).toBe(false)
    expect(useAppStore.getState().toasts[0]?.message).toContain('resume failed')
    expect(invoke).toHaveBeenCalledWith('audio.stopListening')
  })

  it.each(['/#overlay', '/?panel=1', '/panel.html'])('does not record in Windows %s', async (path) => {
    await setup(path).ready
    phase('listening')
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('uses the latest broadcast while startup loads the Windows platform', async () => {
    const { ready } = setup('/#overlay')
    phase('listening')
    await ready
    expect(useAppStore.getState().phase).toBe('listening')
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('captures once when the Windows main window opens during listening', async () => {
    await setup('/#settings', 'electron', 'windows', 'listening').ready
    phase('listening')
    await vi.advanceTimersByTimeAsync(0)
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    expect(useAppStore.getState().micActive).toBe(true)
  })

  it('never reopens a stopped microphone from an older startup snapshot', async () => {
    const { ready } = setup('/', 'electron', 'windows', 'listening')
    phase('idle')
    await ready
    expect(useAppStore.getState().phase).toBe('idle')
    expect(getUserMedia).not.toHaveBeenCalled()
  })

  it('retains the existing non-Windows panel behavior', async () => {
    await setup('/panel.html', 'electron', 'macos').ready
    phase('listening')
    expect(getUserMedia).toHaveBeenCalledTimes(1)
  })

  it('only simulates levels in Studio', async () => {
    await setup('/#overlay', 'studio').ready
    phase('listening')
    await vi.advanceTimersByTimeAsync(120)
    expect(useAppStore.getState().micLevel).toBeGreaterThan(0)
    expect(getUserMedia).not.toHaveBeenCalled()
    phase('idle')
    expect(useAppStore.getState().micLevel).toBe(0)
  })
})
