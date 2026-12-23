import { EventEmitter } from 'node:events'
import type { ChildProcess } from 'node:child_process'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { OpenCodeDecisions } from '../../src/main/providers/cli/opencode-decisions'

const question = { model: 'jev-1.16', state: 'The person said: "어둡게"', questions: { pick0: { type: 'choice' as const, instructions: 'Which one?', criteria: { c9: '[radio] "Light"', c10: '[radio] "Dark"', none: 'None' } } } }
const prefer = [{ id: 'jev-1.16', sureAt: 0.6 }, { id: 'gemini-decision-2', sureAt: 0.7 }]
const decision = (id: string) => ({ id: id.split('/')[1], providerID: id.split('/')[0], type: 'decision', enabled: true })

/** OpenCode's server: its address on stdout, the model list as its providers load, one answer per question. */
function opencode(input: { lists: string[][]; statuses?: number[]; notYet?: number[]; exits?: boolean; url?: string }) {
  const started: string[] = []
  const requests: Array<{ url: string; auth: string | null; body?: { model: unknown; questions: Array<{ choices: unknown }> } }> = []
  let killed = 0
  const spawn = (password: string): ChildProcess => {
    started.push(password)
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => ((killed += 1), true) })
    queueMicrotask(() => (input.exits ? child.emit('close', 1) : child.stdout.write(`{"url":"${input.url ?? 'http://127.0.0.1:4097'}"}\n`)))
    return child as unknown as ChildProcess
  }
  let asked = 0
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    requests.push({ url, auth: new Headers(init.headers).get('authorization'), ...(init.body ? { body: JSON.parse(String(init.body)) } : {}) })
    if (url.includes('/api/model')) return Response.json({ data: input.lists[Math.min(asked++, input.lists.length - 1)]!.map(decision) })
    const hello = String(init.body).includes('"ready"')
    const status = (hello ? input.notYet?.shift() : input.statuses?.shift()) ?? 200
    if (status !== 200) return Response.json({ _tag: 'ModelNotFoundError' }, { status })
    return Response.json({ data: { answers: [{ type: 'choice', name: 'pick0', choice: 'c10', probabilities: [{ value: 'c9', probability: 0.02 }, { value: 'c10', probability: 0.97 }] }] } })
  }) as unknown as typeof fetch
  return { started, requests, killed: () => killed, decisions: new OpenCodeDecisions({ prefer, spawn, fetchImpl, pollMs: 1 }) }
}
const signal = (): AbortSignal => new AbortController().signal
const ready = async (decisions: OpenCodeDecisions) => {
  decisions.warm()
  await vi.waitFor(() => expect(decisions.sureAt).toBeDefined())
}

describe('decision models with the sign-in OpenCode already has', () => {
  it('starts its own server behind a password and asks the preferred model the sign-in has', async () => {
    const { decisions, started, requests, killed } = opencode({ lists: [[], ['opencode-go/gemini-decision-2'], ['opencode-go/gemini-decision-2', 'opencode-go/jev-1.16', 'ollama-cloud/clef:27b']] })
    // Not ready yet: this question stays the brain's, nothing waits for it.
    expect(await decisions.ask(question, signal())).toBeUndefined()
    await ready(decisions)
    expect(started).toHaveLength(1)
    expect(decisions.sureAt).toBe(0.6)
    expect(await decisions.ask(question, signal())).toEqual({ pick0: { choice: 'c10', probabilities: { c9: 0.02, c10: 0.97 } } })
    const last = requests.at(-1)!
    expect(last.url).toBe('http://127.0.0.1:4097/api/experimental/generate/decisions')
    expect(last.auth).toBe(`Basic ${Buffer.from(`opencode:${started[0]}`).toString('base64')}`)
    expect(last.body!.model).toEqual({ providerID: 'opencode-go', id: 'jev-1.16' })
    expect(last.body!.questions[0]!.choices).toContainEqual({ value: 'c10', description: '[radio] "Dark"' })
    decisions.close()
    expect(killed()).toBe(1)
  })

  it('falls back to the next model it has, with that one’s own mark, and to the free one without the subscription', async () => {
    const second = opencode({ lists: [['opencode-go/gemini-decision-2']] }).decisions
    await ready(second)
    expect(second.sureAt).toBe(0.7)
    const free = opencode({ lists: [['opencode/jev-1.13-free']] })
    await ready(free.decisions)
    await free.decisions.ask(question, signal())
    expect(free.requests.at(-1)!.body!.model).toEqual({ providerID: 'opencode', id: 'jev-1.13-free' })
    expect(free.decisions.sureAt).toBe(0.9)
  })

  it('is ready only once a small question has come through: listed models are not found at first', async () => {
    const { decisions, requests } = opencode({ lists: [['opencode-go/jev-1.16']], notYet: [404, 404, 404] })
    await ready(decisions)
    expect(requests.filter((request) => request.body)).toHaveLength(4)
  })

  it('leaves a question to the brain while the server reloads its models', async () => {
    const { decisions } = opencode({ lists: [['opencode-go/jev-1.16']], statuses: [404] })
    await ready(decisions)
    expect(await decisions.ask(question, signal())).toBeUndefined()
    expect(await decisions.ask(question, signal())).toBeDefined()
    expect(decisions.available).toBe(true)
  })

  it('is not started again for a while when OpenCode is missing or signed out, and answers only from this computer', async () => {
    for (const broken of [opencode({ lists: [[]], exits: true }), opencode({ lists: [[]], url: 'http://evil.example:80' })]) {
      if (broken.started.length === 0) vi.useFakeTimers()
      broken.decisions.warm()
      await vi.advanceTimersByTimeAsync(11_000)
      expect(broken.decisions.available).toBe(false)
      broken.decisions.warm()
      expect(broken.started).toHaveLength(1)
      expect(broken.requests).toHaveLength(0)
      vi.useRealTimers()
    }
  })
})
