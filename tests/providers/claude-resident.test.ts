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
  it('sends nothing when stopped while the process is still opening, and keeps that process for the next step', async () => {
    const written: string[] = []
    let opened = (): void => undefined
    let made = 0
    const spawn = (): AcpChild => {
      made += 1
      let line: (text: string) => void = () => undefined
      const answer = (): void => line(JSON.stringify({ type: 'result', structured_output: { actions: [] } }))
      return { write: (text) => { written.push(text.trim()); if (text.startsWith('primer')) opened = answer; else queueMicrotask(answer) }, onLine: (listener) => (line = listener), onExit: () => undefined, kill: () => undefined }
    }
    const client = new ClaudeResidentClient({ spawn, primerLine: () => 'primer' })
    client.warm()
    const stop = new AbortController()
    const from = Date.now()
    const stopped = client.step({ line: 'first', signal: stop.signal, timeoutMs: 1000 })
    setTimeout(() => stop.abort(), 5)
    await expect(stopped).rejects.toThrow('cancelled')
    expect(Date.now() - from).toBeLessThan(500)
    const next = client.step({ line: 'second', signal: new AbortController().signal, timeoutMs: 1000 })
    setTimeout(() => opened(), 5)
    await next
    expect(written).toEqual(['primer', 'second'])
    expect(made).toBe(1)
    client.close()
  })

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

  it('tells Claude that the request after a cut reply stands, without saying who cut it', async () => {
    const fake = fakeProcesses({ hang: true, interruptible: true })
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => `primer:${text}` })
    const line = (text: string): string => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'image' }, { type: 'text', text }] } })
    const ask = async (text: string): Promise<string> => {
      const stop = new AbortController()
      const running = client.step({ line: line(text), signal: stop.signal, timeoutMs: 1000 })
      await new Promise((resolve) => setTimeout(resolve, 5))
      const sent = JSON.parse(fake.made[0]!.written.at(-1)!) as { message: { content: Array<{ text?: string }> } }
      stop.abort()
      await expect(running).rejects.toThrow('cancelled')
      return sent.message.content[1]!.text!
    }
    expect(await ask('rename the folder')).toBe('rename the folder')
    const second = await ask('go on')
    // The user may have been the one who said stop.
    expect(second).not.toMatch(/not by the user|nobody asked/i)
    expect(second).toMatch(/cut short.*request below.*stands.*\n\ngo on$/s)
    client.close()
  })

  it('says nothing of the kind after a step that ended by itself', async () => {
    const fake = fakeProcesses()
    const client = new ClaudeResidentClient({ spawn: fake.spawn, primerLine: (text) => `primer:${text}` })
    const line = JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'open it' }] } })
    for (let i = 0; i < 2; i += 1) await client.step({ line, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(fake.made[0]!.written.join('')).not.toContain('cut short')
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
