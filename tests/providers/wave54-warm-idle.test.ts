import { describe, expect, it } from 'vitest'
import { ACP_IDLE_TIMEOUT_MS, AntigravityAcpClient, type AcpChild } from '../../src/main/providers/cli/antigravity-acp'
import { CLAUDE_IDLE_TIMEOUT_MS } from '../../src/main/providers/cli/claude-resident'
import { CODEX_IDLE_TIMEOUT_MS } from '../../src/main/providers/cli/codex-app-server'

/** The smallest `agy acp` that opens sessions. */
function agent(): { spawn: () => AcpChild; spawned: () => number } {
  let spawned = 0
  let line: (text: string) => void = () => undefined
  let exit: (reason: string) => void = () => undefined
  return {
    spawned: () => spawned,
    spawn: () => {
      spawned += 1
      let sessions = 0
      return {
        write(text) {
          const { id, method } = JSON.parse(text) as { id?: number; method?: string }
          const reply = (result: unknown): void => queueMicrotask(() => line(JSON.stringify({ jsonrpc: '2.0', id, result })))
          if (method === 'initialize') reply({ protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } } })
          else if (method === 'session/new') reply({ sessionId: `s${++sessions}` })
          else if (id !== undefined) reply({})
        },
        onLine: (listener) => {
          line = listener
        },
        onExit: (listener) => {
          exit = listener
        },
        kill: () => exit('killed')
      }
    }
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

describe('TASK-54: resident brains stay warm while the person keeps coming back', () => {
  it('a warm-up with a spare already open still pushes back the idle close', async () => {
    const fake = agent()
    const client = new AntigravityAcpClient({ spawn: fake.spawn, cwd: '/private/empty', idleTimeoutMs: 80 })
    client.warm()
    await sleep(50)
    client.warm() // speech started: the spare is open, the process must not close 30 ms from now
    await sleep(50)
    expect(client.isRunning).toBe(true)
    expect(fake.spawned()).toBe(1)
    await sleep(100)
    expect(client.isRunning).toBe(false)
  })

  it('keeps resident processes for thirty quiet minutes', () => {
    expect(ACP_IDLE_TIMEOUT_MS).toBe(30 * 60_000)
    expect(CLAUDE_IDLE_TIMEOUT_MS).toBe(30 * 60_000)
    expect(CODEX_IDLE_TIMEOUT_MS).toBe(30 * 60_000)
  })
})
