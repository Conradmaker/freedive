import { describe, expect, it } from 'vitest'
import type { AcpChild } from '../../src/main/providers/cli/antigravity-acp'
import { ClaudeResidentClient, ClaudeResidentUnavailableError } from '../../src/main/providers/cli/claude-resident'

/** A Claude process that answers each message line with a result, unless told to hang or die. */
function fakeProcesses(behaviour: { hang?: boolean; dieSilently?: boolean; interruptible?: boolean } = {}) {
  const made: Array<{ written: string[]; killed: boolean }> = []
  const spawn = (): AcpChild => {
    const record = { written: [] as string[], killed: false }
    made.push(record)
    let line: (text: string) => void = () => undefined
    let exit: (reason: string) => void = () => undefined
    return {
      write(text) {
        record.written.push(text)
        if (behaviour.interruptible && text.includes('"interrupt"')) {
          // Claude Code: the interrupt is acknowledged, then the stopped turn ends with its result.
          return void queueMicrotask(() => {
            line(JSON.stringify({ type: 'control_response', response: { subtype: 'success' } }))
            line(JSON.stringify({ type: 'result', subtype: 'error_during_execution', is_error: true }))
          })
        }
        if (behaviour.dieSilently) return void queueMicrotask(() => exit('exit 1'))
        if (behaviour.hang) return
        queueMicrotask(() => line(JSON.stringify({ type: 'result', structured_output: { actions: [] }, n: record.written.length })))
      },
      onLine: (listener) => (line = listener),
      onExit: (listener) => (exit = listener),
      kill: () => {
        record.killed = true
        queueMicrotask(() => exit('killed'))
      }
    }
  }
  return { made, spawn }
}

const step = (client: ClaudeResidentClient, signal = new AbortController().signal) =>
  client.step({ line: '{"type":"user"}', signal, timeoutMs: 1000 })

describe('resident Claude Code process', () => {
  it('stops a step by interrupting its turn and keeps the warm process for the next step (TASK-55)', async () => {
    const fake = fakeProcesses({ hang: true, interruptible: true })
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => `primer:${text}` })
    const stop = new AbortController()
    const running = step(client, stop.signal)
    await new Promise((resolve) => setTimeout(resolve, 5))
    stop.abort()
    await expect(running).rejects.toThrow('cancelled')
    expect(fake.made[0]!.written.at(-1)).toContain('"subtype":"interrupt"')
    // The next step waits for the stopped turn to end, then runs on the same process: no cold start.
    const next = client.step({ line: '{"type":"user","n":2}', signal: new AbortController().signal, timeoutMs: 1000 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(fake.made).toHaveLength(1)
    expect(fake.made[0]!.killed).toBe(false)
    expect(fake.made[0]!.written.at(-1)).toBe('{"type":"user","n":2}\n')
    void next.catch(() => undefined)
    client.close()
  })

  it('ends the process of a stopped step when it does not stop its turn in time, and primes the next process', async () => {
    const fake = fakeProcesses({ hang: true })
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => `primer:${text}`, interruptGraceMs: 20 })
    const stop = new AbortController()
    const running = step(client, stop.signal)
    await new Promise((resolve) => setTimeout(resolve, 5))
    stop.abort()
    await expect(running).rejects.toThrow('cancelled')
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(fake.made[0]!.killed).toBe(true)
    // The next process is opened and primed at once, before anyone asks for the next step.
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(fake.made).toHaveLength(2)
    expect(fake.made[1]!.written[0]).toMatch(/^primer:/)
    client.close()
  })

  it('says it could not start when the process dies without a word (nothing billed), so the one-shot path takes over', async () => {
    const fake = fakeProcesses({ dieSilently: true })
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => text })
    await expect(step(client)).rejects.toBeInstanceOf(ClaudeResidentUnavailableError)
    client.close()
  })

  it('primes the next process before the current one runs out, so no step pays for a cold start', async () => {
    const fake = fakeProcesses()
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => `primer:${text}`, stepsPerProcess: 3 })
    client.warm()
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(fake.made[0]!.written[0]).toMatch(/^primer:/)
    for (let i = 0; i < 4; i += 1) await step(client)
    // 3 steps on the first (primed) process, then a second one primed while the second step ran.
    expect(fake.made[0]!.written).toHaveLength(4)
    expect(fake.made[1]!.written[0]).toMatch(/^primer:/)
    expect(fake.made[1]!.written).toHaveLength(2)
    expect(fake.made[0]!.killed).toBe(true)
    client.close()
  })
})
