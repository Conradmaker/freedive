import { describe, expect, it, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import type { ChildProcess } from 'node:child_process'
import { AntigravityAcpClient, childAsAcp, type AcpChild } from '../../src/main/providers/cli/antigravity-acp'
import { acpAgent, clearAcpAccountRefusals, ACP_AGENT_SPECS, AcpCliProvider, drainAcpAgent } from '../../src/main/providers/cli/acp-agents'
import { buildCliProcessKey } from '../../src/main/providers/cli/cli-runner'
import { createProvider } from '../../src/main/providers/registry'
import { PROVIDER_DESCRIPTORS } from '../../src/shared/provider-descriptors'
import { isCliProviderId } from '../../src/shared/cli-providers'

/** An agent that answers ACP like OpenCode 2.5.1 and records what Freedive sent. */
function fakeAgent(reply: string, images = true) {
  const sent: Array<{ id?: number; method?: string; params?: Record<string, unknown> }> = []
  let line: (text: string) => void = () => undefined
  const emit = (message: Record<string, unknown>): void => queueMicrotask(() => line(JSON.stringify({ jsonrpc: '2.0', ...message })))
  const child: AcpChild = {
    write(text) {
      const message = JSON.parse(text) as { id?: number; method?: string; params?: Record<string, unknown> }
      sent.push(message)
      const { id, method, params } = message
      if (method === 'initialize') emit({ id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: images } } } })
      else if (method === 'session/new') emit({ id, result: { sessionId: `s${sent.length}` } })
      else if (method === 'session/prompt') {
        emit({ id: 77, method: 'session/request_permission', params: { sessionId: params?.['sessionId'] } })
        emit({ method: 'session/update', params: { sessionId: params?.['sessionId'], update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: reply } } } })
        emit({ id, result: { stopReason: 'end_turn' } })
      } else if (id !== undefined) emit({ id, result: {} })
    },
    onLine: (listener) => {
      line = listener
    },
    onExit: () => undefined,
    kill: () => undefined
  }
  return { child, sent }
}

describe('subscription agents over ACP (Gemini CLI, Copilot CLI, OpenCode)', () => {
  it('lists each as a provider of its own', () => {
    for (const id of ['cli-gemini', 'cli-copilot', 'cli-opencode', 'cli-cursor', 'cli-kimi', 'cli-qwen', 'cli-grok', 'cli-kiro', 'cli-devin', 'cli-muse']) {
      expect(PROVIDER_DESCRIPTORS.map((descriptor) => descriptor.id)).toContain(id)
      expect(isCliProviderId(id)).toBe(true)
      expect(createProvider({ config: { providerId: id } } as never)).toBeInstanceOf(AcpCliProvider)
    }
  })

  it('launches each agent locked down: ACP mode, tools denied', () => {
    expect(ACP_AGENT_SPECS['cli-gemini'].args()).toEqual(['--experimental-acp'])
    expect(ACP_AGENT_SPECS['cli-copilot'].args()).toEqual(expect.arrayContaining(['--acp', '--deny-tool', 'shell', 'write']))
    expect(JSON.parse(ACP_AGENT_SPECS['cli-opencode'].env!()['OPENCODE_CONFIG_CONTENT']!)).toEqual({ permission: { '*': 'deny' } })
    // The model goes in at launch: OpenCode has no session/set_model.
    expect(ACP_AGENT_SPECS['cli-gemini'].args('gemini-3-flash')).toEqual(['--experimental-acp', '--model', 'gemini-3-flash'])
    expect(JSON.parse(ACP_AGENT_SPECS['cli-opencode'].env!('opencode/big-pickle')['OPENCODE_CONFIG_CONTENT']!)).toMatchObject({ model: 'opencode/big-pickle' })
    // Cursor, Kimi Code and Qwen Code as their docs start them for an ACP client.
    expect(ACP_AGENT_SPECS['cli-cursor'].args()).toEqual(['acp'])
    expect(ACP_AGENT_SPECS['cli-cursor'].args('gpt-5')).toEqual(['--model', 'gpt-5', 'acp'])
    expect(ACP_AGENT_SPECS['cli-kimi'].args('anything')).toEqual(['acp'])
    expect(ACP_AGENT_SPECS['cli-qwen'].args('qwen3-coder-plus')).toEqual(['--acp', '--model', 'qwen3-coder-plus'])
    expect(ACP_AGENT_SPECS['cli-grok'].args('grok-4.7')).toEqual(['--no-auto-update', '--model', 'grok-4.7', 'agent', 'stdio'])
    expect(ACP_AGENT_SPECS['cli-kiro'].args()).toEqual(['acp'])
    expect(ACP_AGENT_SPECS['cli-devin'].args('swe-1-6-slow')).toEqual(['acp', '--model', 'swe-1-6-slow'])
  })

  it('keeps the screen out of Meta\'s training unless a contributor model was picked by name', () => {
    expect(ACP_AGENT_SPECS['cli-muse'].args()).toEqual(['acp', '--no-session-log', '--contributor-mode', 'off'])
    expect(ACP_AGENT_SPECS['cli-muse'].args('muse-ember-1.1')).toEqual(expect.arrayContaining(['--contributor-mode', 'off']))
    expect(ACP_AGENT_SPECS['cli-muse'].args('muse-ember-1.1-contributor')).not.toContain('--contributor-mode')
    expect(ACP_AGENT_SPECS['cli-muse'].env!()).toEqual({ MUSE_EXPERIMENTAL_ACP: 'on' })
  })

  it('names the kept sign-in before the first session, only when the agent has it (Grok Build)', async () => {
    for (const [authMethods, expected] of [
      [[{ id: 'xai.api_key' }, { id: 'cached_token' }], ['initialize', 'authenticate', 'session/new']],
      [[{ id: 'xai.api_key' }], ['initialize', 'session/new']]
    ] as const) {
      const asked: string[] = []
      let answer: (line: string) => void = () => undefined
      const child = {
        write: (data: string) => {
          const { id, method } = JSON.parse(data) as { id?: number; method: string }
          if (id === undefined) return
          asked.push(method)
          const result = method === 'initialize' ? { protocolVersion: 1, authMethods } : method === 'session/new' ? { sessionId: 's' } : {}
          queueMicrotask(() => answer(JSON.stringify({ jsonrpc: '2.0', id, result })))
        },
        onLine: (listener: (line: string) => void) => {
          answer = listener
        },
        onExit: () => undefined,
        kill: () => undefined
      }
      const client = new AntigravityAcpClient({ spawn: () => child, cwd: '/private/empty', label: 'Grok Build', authMethod: 'cached_token' })
      client.warm()
      await vi.waitFor(() => expect(asked).toEqual(expect.arrayContaining([...expected])))
      expect(asked.slice(0, expected.length)).toEqual(expected)
      client.close()
    }
  })

  it("keeps the agent's fixed lock-down settings through the trimmed environment, and drops the person's keys", () => {
    const key = buildCliProcessKey({
      binary: '/usr/bin/true',
      args: ['acp'],
      env: { HOME: '/Users/x', OPENAI_API_KEY: 'sk-secret' },
      extraEnv: { OPENCODE_CONFIG_CONTENT: '{"permission":{"*":"deny"}}' }
    })
    expect(key).toContain('OPENCODE_CONFIG_CONTENT')
    expect(key).not.toContain('sk-secret')
  })

  // The stand-in is started by its first line, which Windows does not read.
  it.skipIf(process.platform === 'win32')("sets Freedive's own first choice only while no model is chosen", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'fake-opencode-'))
    const [binary, log] = [join(dir, 'opencode'), join(dir, 'log')]
    // Offers what OpenCode Go does and writes down every option it is given.
    writeFileSync(binary, `#!${process.execPath}
const { appendFileSync } = require('node:fs')
const model = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT).model ?? 'none'
const configOptions = [{ id: 'm', category: 'model', currentValue: model, options: ['opencode-go/claude-haiku-5-5', 'opencode-go/gpt-6-luna'].map((value) => ({ value, name: value })) }]
appendFileSync(${JSON.stringify(log)}, 'start ' + model + '\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (method === 'session/set_config_option') appendFileSync(${JSON.stringify(log)}, 'set ' + params.value + '\\n')
  const result = method === 'initialize' ? { protocolVersion: 1 } : method === 'session/new' ? { sessionId: 's' + id, configOptions } : method === 'session/prompt' ? { stopReason: 'end_turn' } : {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n')
})
`)
    chmodSync(binary, 0o755)
    try {
      for (const model of [undefined, 'opencode-go/claude-haiku-5-5']) {
        await acpAgent('cli-opencode', { cliPath: binary, model }).prompt({ text: 'hi', signal: new AbortController().signal } as never).catch(() => undefined)
        drainAcpAgent('cli-opencode')
      }
      const lines = readFileSync(log, 'utf8').trim().split('\n')
      const chosen = lines.indexOf('start opencode-go/claude-haiku-5-5')
      expect(lines.slice(0, chosen)).toContain('set opencode-go/gpt-6-luna')
      expect(chosen).toBeGreaterThan(0)
      expect(lines.slice(chosen + 1)).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('plans with the screenshot inline, declines every permission, and names the agent', async () => {
    const fake = fakeAgent('{"actions":[{"type":"click","x":5,"y":6,"label":"Search"}]}')
    const client = new AntigravityAcpClient({ spawn: () => fake.child, cwd: '/private/empty', label: 'OpenCode' })
    const provider = new AcpCliProvider('cli-opencode', { client })
    const response = await provider.plan({
      prompt: 'Click Search',
      frame: { mimeType: 'image/png', dataBase64: 'AA==', width: 1, height: 1 },
      signal: new AbortController().signal
    } as never)
    expect(response.providerId).toBe('cli-opencode')
    expect(response.actions[0]).toMatchObject({ type: 'click', label: 'Search' })
    const prompt = fake.sent.find((message) => message.method === 'session/prompt')!.params!['prompt'] as Array<{ type: string }>
    expect(prompt[0]).toMatchObject({ type: 'image', mimeType: 'image/png' })
    const answer = fake.sent.find((message) => message.id === 77) as { result?: unknown }
    expect(answer.result).toEqual({ outcome: { outcome: 'cancelled' } })
    client.close()
    await expect(
      new AntigravityAcpClient({ spawn: () => fake.child, cwd: '/x', label: 'OpenCode' }).prompt({ text: 'x', signal: AbortSignal.abort(), timeoutMs: 10 })
    ).rejects.toThrow('OpenCode request was cancelled')
  })

  it('sends the screenshot only to an agent that says it takes images (ACP promptCapabilities.image)', async () => {
    const fake = fakeAgent('{"actions":[{"type":"click","x":5,"y":6,"label":"Search"}]}', false)
    const client = new AntigravityAcpClient({ spawn: () => fake.child, cwd: '/private/empty', label: 'Kimi Code' })
    const provider = new AcpCliProvider('cli-kimi', { client })
    await provider.plan({
      prompt: 'Click Search',
      frame: { mimeType: 'image/png', dataBase64: 'AA==', width: 1, height: 1 },
      signal: new AbortController().signal
    } as never)
    const prompt = fake.sent.find((message) => message.method === 'session/prompt')!.params!['prompt'] as Array<{ type: string; text?: string }>
    expect(prompt.map((block) => block.type)).toEqual(['text'])
    expect(prompt[0]!.text).toContain('no screenshot is attached')
    client.close()
  })

  it("starts Copilot on a model the plan offers, not the one left in Copilot's own settings", () => {
    expect(ACP_AGENT_SPECS['cli-copilot'].args()).toEqual(expect.arrayContaining(['--model', 'auto', '--reasoning-effort', 'none']))
    expect(ACP_AGENT_SPECS['cli-copilot'].args('claude-sonnet-5-5')).toEqual(
      expect.arrayContaining(['--model', 'claude-sonnet-5-5', '--reasoning-effort', 'low'])
    )
  })

  it("says what Copilot's failed step said instead of \"no plan\"", async () => {
    const fake = fakeAgent('Error: Execution failed: Model "gpt-5.4" is not available.')
    const client = new AntigravityAcpClient({ spawn: () => fake.child, cwd: '/private/empty', label: 'Copilot CLI' })
    const provider = new AcpCliProvider('cli-copilot', { client })
    await expect(provider.plan({ prompt: 'Click Search', signal: new AbortController().signal } as never)).rejects.toThrow(
      'Copilot CLI: Model "gpt-5.4" is not available.'
    )
    client.close()
  })

  it('tells how to sign in when an agent answers a session with a bare "Authentication required" (Kimi, Qwen as seen 12-20)', async () => {
    for (const [id, expected] of [
      ['cli-kimi', 'Kimi Code is not signed in: run `kimi login`'],
      ['cli-qwen', 'Qwen Code is not signed in: run `qwen` in a terminal, type /auth']
    ] as const) {
      const stdout = new PassThrough()
      const stdin = new PassThrough()
      const proc = Object.assign(new EventEmitter(), { stdout, stderr: new PassThrough(), stdin, kill: () => true }) as unknown as ChildProcess
      stdin.on('data', (data: Buffer) => {
        for (const line of data.toString().split('\n').filter(Boolean)) {
          const { id: requestId, method } = JSON.parse(line) as { id: number; method: string }
          if (method === 'initialize') stdout.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, result: { protocolVersion: 1 } }) + '\n')
          if (method === 'session/new') {
            stdout.write(JSON.stringify({ jsonrpc: '2.0', id: requestId, error: { code: -32000, message: 'Authentication required' } }) + '\n')
          }
        }
      })
      const label = ACP_AGENT_SPECS[id].label
      const client = new AntigravityAcpClient({ spawn: () => childAsAcp(proc, label), cwd: '/private/empty', label })
      const error = await new AcpCliProvider(id, { client }).plan({ prompt: 'Click Search', signal: new AbortController().signal } as never).catch((e: Error) => e)
      expect(String(error)).toContain(expected)
      client.close()
    }
  })

  it('says at once that Google no longer serves the Gemini CLI to personal accounts, after the first refusal', async () => {
    clearAcpAccountRefusals()
    let prompts = 0
    const stdout = new PassThrough()
    const stdin = new PassThrough()
    const proc = Object.assign(new EventEmitter(), { stdout, stderr: new PassThrough(), stdin, kill: () => true }) as unknown as ChildProcess
    stdin.on('data', (data: Buffer) => {
      for (const line of data.toString().split('\n').filter(Boolean)) {
        const { id, method } = JSON.parse(line) as { id: number; method: string }
        if (method === 'initialize') stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { protocolVersion: 1 } }) + '\n')
        if (method === 'session/new') stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { sessionId: 's1' } }) + '\n')
        if (method === 'session/prompt') {
          prompts += 1
          const message = 'This client is no longer supported for Gemini Code Assist for individuals. To continue using Gemini, please migrate to the Antigravity suite of products: https://antigravity.google'
          stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message } }) + '\n')
        }
      }
    })
    const client = new AntigravityAcpClient({ spawn: () => childAsAcp(proc, 'Gemini CLI'), cwd: '/private/empty', label: 'Gemini CLI' })
    const provider = new AcpCliProvider('cli-gemini', { client })
    const ask = () => provider.plan({ prompt: 'Click Search', signal: new AbortController().signal } as never).catch((e: Error) => e)
    expect(String(await ask())).toContain('Choose Antigravity, which uses the same Google sign-in, or a Gemini API key')
    expect(String(await ask())).toContain('Choose Antigravity')
    expect(prompts).toBe(1)
    // Chosen again in Settings: asked again.
    clearAcpAccountRefusals()
    await ask()
    expect(prompts).toBe(2)
    clearAcpAccountRefusals()
    client.close()
  })

  it('turns Gemini CLI\'s bare "Authentication required" into what to do, without keeping its log', async () => {
    const stdout = new PassThrough()
    const stderr = new PassThrough()
    const stdin = new PassThrough()
    const proc = Object.assign(new EventEmitter(), { stdout, stderr, stdin, kill: () => true }) as unknown as ChildProcess
    stdin.on('data', (data: Buffer) => {
      for (const line of data.toString().split('\n').filter(Boolean)) {
        const { id, method } = JSON.parse(line) as { id: number; method: string }
        if (method === 'initialize') stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { protocolVersion: 1 } }) + '\n')
        if (method === 'session/new') {
          stderr.write('Loaded cached credentials for someone@example.com. Authentication failed: Error: This account requires setting the GOOGLE_CLOUD_PROJECT env var.\n')
          setTimeout(() => stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: 'Authentication required' } }) + '\n'), 5)
        }
      }
    })
    const client = new AntigravityAcpClient({ spawn: () => childAsAcp(proc, 'Gemini CLI'), cwd: '/private/empty', label: 'Gemini CLI' })
    const provider = new AcpCliProvider('cli-gemini', { client })
    const error = await provider.plan({ prompt: 'Click Search', signal: new AbortController().signal } as never).catch((e: Error) => e)
    expect(String(error)).toContain('GOOGLE_CLOUD_PROJECT=<your project id> to ~/.gemini/.env')
    expect(String(error)).not.toContain('example.com')
    client.close()
  })
})
