import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

// A voice process that never finishes on its own (macOS `say` after the headset goes away).
const killed: string[] = []
vi.mock('node:child_process', () => ({
  spawn: () => {
    const child = new EventEmitter() as EventEmitter & { killed: boolean; kill: (signal: string) => void }
    child.killed = false
    child.kill = (signal) => {
      killed.push(signal)
      child.killed = true
      queueMicrotask(() => child.emit('close', null))
    }
    return child
  }
}))

const { PlatformTts } = await import('../../src/main/audio/tts')

describe('platform voice that hangs', () => {
  afterEach(() => vi.useRealTimers())

  it('is stopped after well over its speaking time, so the turn waiting on it goes on', async () => {
    vi.useFakeTimers()
    let done = false
    void new PlatformTts('macos').speak('Opening Safari now.').then(() => { done = true })
    await vi.advanceTimersByTimeAsync(4000)
    expect(done).toBe(false) // still within speaking time
    await vi.advanceTimersByTimeAsync(10_000)
    expect(done).toBe(true)
    expect(killed).toEqual(['SIGTERM'])
  })
})
