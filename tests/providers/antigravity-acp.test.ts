import { describe, expect, it, vi } from 'vitest'
import {
  AcpUnavailableError,
  AntigravityAcpClient,
  askAcpOnce,
  sessionOption,
  type AcpChild
} from '../../src/main/providers/cli/antigravity-acp'
import { AntigravityCliProvider } from '../../src/main/providers/cli/antigravity'

type Message = { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: unknown }

/** An in-memory `agy acp`: answers like agy 1.6.0 and records what Freedive sent. */
function fakeAgent(options: { reply?: string; failInit?: boolean; exitAtStart?: boolean; hang?: boolean; askPermission?: boolean } = {}) {
  const sent: Message[] = []
  let spawned = 0
  let sessions = 0
  let line: (text: string) => void = () => undefined
  let exit: (reason: string) => void = () => undefined
  const emit = (message: Record<string, unknown>): void => {
    queueMicrotask(() => line(JSON.stringify({ jsonrpc: '2.0', ...message })))
  }
  const spawn = (): AcpChild => {
    spawned += 1
    if (options.exitAtStart) queueMicrotask(() => exit('exit 2'))
    return {
      write(text) {
        const message = JSON.parse(text) as Message
        sent.push(message)
        const { id, method, params } = message
        if (method === 'initialize') {
          if (options.failInit) emit({ id, error: { code: -32603, message: 'unknown command "acp"' } })
          else if (!options.exitAtStart) emit({ id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } } } })
        } else if (method === 'session/new') {
          sessions += 1
          emit({ id, result: { sessionId: `s${sessions}` } })
        } else if (method === 'session/set_model' || method === 'session/close') {
          emit({ id, result: {} })
        } else if (method === 'session/prompt') {
          if (options.hang) return
          const sessionId = params?.['sessionId']
          if (options.askPermission) emit({ id: 900, method: 'session/request_permission', params: { sessionId } })
          const reply = options.reply ?? '{"say":"ok","actions":[{"type":"scroll","direction":"down"}]}'
          const half = Math.ceil(reply.length / 2)
          for (const piece of [reply.slice(0, half), reply.slice(half)]) {
            emit({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: piece } } } })
          }
          emit({ id, result: { stopReason: 'end_turn' } })
        }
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
  return {
    spawn,
    sent,
    methods: () => sent.map((message) => message.method ?? `reply:${message.id}`),
    get spawned() {
      return spawned
    }
  }
}

const frame = { mimeType: 'image/jpeg' as const, dataBase64: Buffer.from('jpeg').toString('base64'), width: 8, height: 8 }

describe('Antigravity over ACP (resident process)', () => {
  it('asks for the first wanted reasoning effort the model has, and for none it lacks or already uses', () => {
    const session = (values: string[], currentValue = 'default') => ({
      configOptions: [
        { id: 'model', category: 'model', currentValue: 'none', options: [{ value: 'none' }] },
        { id: 'effort', category: 'thought_level', currentValue, options: values.map((value) => ({ value })) }
      ]
    })
    expect(sessionOption(session(['none', 'low', 'default']), 'thought_level', ['none', 'low'])).toEqual({ configId: 'effort', value: 'none' })
    expect(sessionOption(session(['low', 'high', 'default']), 'thought_level', ['none', 'low'])).toEqual({ configId: 'effort', value: 'low' })
    expect(sessionOption(session(['high']), 'thought_level', ['none', 'low'])).toBeUndefined()
    expect(sessionOption(session(['none'], 'none'), 'thought_level', ['none'])).toBeUndefined()
    expect(sessionOption({ sessionId: 's' }, 'thought_level', ['none'])).toBeUndefined()
    expect(sessionOption(session(['none']), 'thought_level')).toBeUndefined()
    expect(sessionOption(session([]), 'model', ['absent', 'none'])).toBeUndefined()
  })

  it('picks the fast model when none is chosen, and only the chosen one when there is a choice', async () => {
    const agent = fakeAgent()
    const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty', fastModel: 'gemini-4-hydrogen-low' })
    await client.prompt({ text: 'scroll down', signal: new AbortController().signal, timeoutMs: 5000 })
    expect(agent.sent.find((message) => message.method === 'session/set_model')?.params).toMatchObject({ modelId: 'gemini-4-hydrogen-low' })
    client.close()

    const chosen = fakeAgent()
    const own = new AntigravityAcpClient({ spawn: chosen.spawn, cwd: '/private/empty', model: 'gemini-helium-low', fastModel: 'gemini-4-hydrogen-low' })
    await own.prompt({ text: 'scroll down', signal: new AbortController().signal, timeoutMs: 5000 })
    expect(new Set(chosen.sent.filter((message) => message.method === 'session/set_model').map((message) => message.params?.['modelId']))).toEqual(new Set(['gemini-helium-low']))
    own.close()
  })

  it('sends the screenshot inline, streams the reply and keeps the next session ready', async () => {
    const agent = fakeAgent()
    const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty', model: 'gemini-helium-low' })
    const seen: string[] = []
    const first = await client.prompt({ text: 'scroll down', frame, signal: new AbortController().signal, timeoutMs: 5000, onText: (delta) => seen.push(delta) })
    expect(first.text).toBe('{"say":"ok","actions":[{"type":"scroll","direction":"down"}]}')
    expect(seen.join('')).toBe(first.text)
    const prompt = agent.sent.find((message) => message.method === 'session/prompt')
    expect(prompt?.params?.['prompt']).toEqual([
      { type: 'image', mimeType: 'image/jpeg', data: frame.dataBase64 },
      { type: 'text', text: 'scroll down' }
    ])
    expect(agent.sent.find((message) => message.method === 'session/new')?.params).toEqual({ cwd: '/private/empty', mcpServers: [] })
    expect(agent.sent.find((message) => message.method === 'session/set_model')?.params).toEqual({ sessionId: 's1', modelId: 'gemini-helium-low' })

    await client.prompt({ text: 'scroll up', signal: new AbortController().signal, timeoutMs: 5000 })
    // One process for both steps; each step has its own fresh session, the second one opened ahead of time.
    expect(agent.spawned).toBe(1)
    expect(agent.methods().filter((method) => method === 'initialize')).toHaveLength(1)
    const prompts = agent.sent.filter((message) => message.method === 'session/prompt').map((message) => message.params?.['sessionId'])
    expect(prompts).toEqual(['s1', 's2'])
    client.close()
  })

  it('declines tool permissions: Freedive only plans', async () => {
    const agent = fakeAgent({ askPermission: true })
    const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty' })
    await client.prompt({ text: 'go', signal: new AbortController().signal, timeoutMs: 5000 })
    expect(agent.sent.find((message) => message.id === 900)?.result).toEqual({ outcome: { outcome: 'cancelled' } })
    client.close()
  })

  it('cancels the running step when the request is aborted', async () => {
    const agent = fakeAgent({ hang: true })
    const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty' })
    const controller = new AbortController()
    const running = client.prompt({ text: 'go', signal: controller.signal, timeoutMs: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 10))
    controller.abort()
    await expect(running).rejects.toThrow(/cancelled/)
    expect(agent.methods()).toContain('session/cancel')
    client.close()
  })

  it('reports an agy without ACP as unavailable, and the provider falls back to one-shot runs', async () => {
    for (const agent of [fakeAgent({ failInit: true }), fakeAgent({ exitAtStart: true })]) {
      const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty' })
      await expect(client.prompt({ text: 'go', signal: new AbortController().signal, timeoutMs: 5000 })).rejects.toBeInstanceOf(AcpUnavailableError)
    }
    const failing = new AntigravityAcpClient({ spawn: fakeAgent({ failInit: true }).spawn, cwd: '/private/empty' })
    const provider = new AntigravityCliProvider({ cliPath: '/nonexistent/agy-for-test', acp: failing })
    // The one-shot path then runs (and here fails to find the binary), instead of the ACP error.
    await expect(provider.plan({ sessionId: 's', turnId: 't', prompt: 'go', signal: new AbortController().signal })).rejects.toThrow(/could not start|not found|ENOENT|failed/i)
  })

  it('plans through the resident connection and validates the actions', async () => {
    const agent = fakeAgent()
    const client = new AntigravityAcpClient({ spawn: agent.spawn, cwd: '/private/empty' })
    const provider = new AntigravityCliProvider({ acp: client, model: 'gemini-helium-low' })
    const response = await provider.plan({ sessionId: 's', turnId: 't', prompt: 'scroll down', frame, signal: new AbortController().signal })
    expect(response.actions).toMatchObject([{ type: 'scroll', direction: 'down' }])
    expect(response.say).toBe('ok')
    const blocks = (agent.sent.find((message) => message.method === 'session/prompt')?.params?.['prompt'] ?? []) as Array<{ text?: string }>
    const text = blocks[1]?.text
    expect(text).toMatch(/attached image is a screenshot/)
    expect(text).not.toMatch(/view_file/)
    client.close()
  })

  it('asks something on the side in a process of its own, which ends with the answer or when it is called off (TASK-90)', async () => {
    const agent = fakeAgent({ reply: '{"items":[]}' })
    let ended = 0
    const spawn = (from: ReturnType<typeof fakeAgent>) => (): AcpChild => {
      const child = from.spawn()
      return { ...child, kill: () => { ended += 1; child.kill() } }
    }
    const ask = (from: ReturnType<typeof fakeAgent>, signal: AbortSignal) =>
      askAcpOnce('freedive-test-', (cwd) => ({ cwd, spawn: spawn(from), model: 'gemini-4-hydrogen-low' }), { prompt: 'Note what lasts', signal, timeoutMs: 5000 })
    expect((await ask(agent, new AbortController().signal)).text).toBe('{"items":[]}')
    // One session, for no next step comes.
    expect(agent.methods().filter((method) => method === 'session/new')).toHaveLength(1)
    expect([agent.spawned, ended]).toEqual([1, 1])

    const speaks = new AbortController()
    const slow = fakeAgent({ hang: true })
    const waiting = ask(slow, speaks.signal)
    await vi.waitFor(() => expect(slow.methods()).toContain('session/prompt'))
    speaks.abort()
    await expect(waiting).rejects.toThrow()
    expect(ended).toBeGreaterThan(1)
  })
})
