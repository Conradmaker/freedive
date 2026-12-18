import { describe, expect, it } from 'vitest'
import { parseCliArgs } from '../../src/cli/args'
import { runRequest } from '../../src/cli/run'
import type { ControlOp } from '../../src/main/app/control-server'

/** A running app: a task sent with `run` finishes after `polls` status checks. */
function fakeApp(polls: number, verification = 'verified') {
  const calls: Array<[ControlOp, string | undefined]> = []
  let last: { summary: string; verification: string; at: number } | null = { summary: 'earlier task', verification: 'verified', at: 100 }
  let left = -1
  const control = async (op: ControlOp, text?: string): Promise<unknown> => {
    calls.push([op, text])
    if (op === 'run') left = polls
    if (op === 'status' && left >= 0 && left-- === 0) last = { summary: `did: ${calls.find(([o]) => o === 'run')?.[1]}`, verification, at: 200 }
    return op === 'status' ? { phase: left < 0 ? 'idle' : 'acting', last } : true
  }
  return { control, calls }
}

const sleep = async (): Promise<void> => undefined

describe('freedive --cli run (Opensky CLI)', () => {
  it('takes the words after run as the request', () => {
    expect(parseCliArgs(['run', 'open', 'the downloads folder', '--json'])).toMatchObject({ command: 'run', text: 'open the downloads folder', json: true })
  })

  it('sends the request and waits for the task that finished after it, not an earlier one', async () => {
    const app = fakeApp(3)
    expect(await runRequest(app.control, 'scroll down', { sleep })).toEqual({ code: 0, summary: 'did: scroll down', verification: 'verified' })
    expect(app.calls.filter(([op]) => op === 'run')).toEqual([['run', 'scroll down']])
  })

  it('reports a stopped task with exit code 1, and an app that is not running with 2', async () => {
    expect((await runRequest(fakeApp(0, 'stopped').control, 'x', { sleep })).code).toBe(1)
    const off = async (): Promise<unknown> => {
      throw new Error('Freedive is not running')
    }
    expect(await runRequest(off, 'x', { sleep })).toEqual({ code: 2, summary: 'Freedive is not running' })
  })

  it('waits for a task already running to finish before sending, and takes only its own ending', async () => {
    const calls: ControlOp[] = []
    let phase = 'acting'
    let last = { summary: 'earlier', verification: 'verified', at: 100 }
    let statusChecks = 0
    const control = async (op: ControlOp): Promise<unknown> => {
      calls.push(op)
      if (op === 'status' && ++statusChecks === 3) {
        phase = 'idle'
        last = { summary: 'the other task', verification: 'verified', at: 150 }
      }
      if (op === 'run') {
        phase = 'acting'
        last = { summary: 'ours', verification: 'verified', at: 300 }
      }
      return op === 'status' ? { phase, last } : true
    }
    expect((await runRequest(control, 'x', { sleep })).summary).toBe('ours')
    expect(calls.slice(0, 4)).toEqual(['status', 'status', 'status', 'run'])
  })

  it('stops the task in the app on Ctrl+C', async () => {
    const app = fakeApp(1000)
    const stop = new AbortController()
    let polls = 0
    const outcome = await runRequest(app.control, 'x', { signal: stop.signal, sleep: async () => { if (++polls === 2) stop.abort() } })
    expect(outcome.code).toBe(1)
    expect(app.calls.at(-1)).toEqual(['stop', undefined])
  })
})
