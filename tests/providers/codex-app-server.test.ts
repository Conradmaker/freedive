import { describe, expect, it } from 'vitest'
import {
  CodexAppServerClient,
  CodexAppServerUnavailableError,
  CODEX_DEFAULT_MODELS,
  buildCodexAppServerArgs,
  codexCatalogHas,
  codexModelOffersTier,
  mcpServersOff
} from '../../src/main/providers/cli/codex-app-server'
import { CodexCliProvider } from '../../src/main/providers/cli/codex'
import type { AcpChild } from '../../src/main/providers/cli/antigravity-acp'

interface Sent {
  id?: number
  method?: string
  params?: Record<string, unknown>
  result?: unknown
}

/** A stand-in `codex app-server`: answers requests and plays a turn's notifications. */
function fakeCodex(
  options: {
    answer?: (text: string) => string
    hang?: boolean
    noInit?: boolean
    catalog?: unknown[]
    failedTry?: string
    /** Only the first turn hangs (a later one answers). */
    hangFirst?: boolean
    /** An interrupted turn never reports its end. */
    interruptHangs?: boolean
    /** Milliseconds before Codex answers turn/start with the turn's id. */
    startDelay?: number
    /** A thread's priming turn never ends (its spare is never ready). */
    primeHangs?: boolean
    /** Milliseconds a thread's priming turn takes. */
    primeDelay?: number
    /** Threads whose turns never answer, once primed. */
    silent?: readonly string[]
  } = {}
) {
  const sent: Sent[] = []
  let lineListener: ((line: string) => void) | undefined
  let exitListener: ((reason: string) => void) | undefined
  let threads = 0
  let turns = 0
  const push = (message: unknown): void => queueMicrotask(() => lineListener?.(JSON.stringify(message)))
  const child: AcpChild = {
    write(line) {
      const message = JSON.parse(line) as Sent
      sent.push(message)
      if (message.method === undefined || message.id === undefined) return
      const params = message.params ?? {}
      if (message.method === 'initialize') {
        if (!options.noInit) push({ id: message.id, result: { userAgent: 'codex' } })
      } else if (message.method === 'model/list') {
        push({ id: message.id, result: { data: options.catalog ?? [] } })
      } else if (message.method === 'thread/start') {
        push({ id: message.id, result: { thread: { id: `t${++threads}` } } })
      } else if (message.method === 'turn/start') {
        const turnId = `turn${++turns}`
        const threadId = params['threadId'] as string
        const started = { id: message.id, result: { turn: { id: turnId, status: 'inProgress' } } }
        if (options.startDelay) setTimeout(() => lineListener?.(JSON.stringify(started)), options.startDelay)
        else push(started)
        const input = params['input'] as Array<{ type: string; text?: string }>
        if (options.primeHangs && input.some((item) => item.text?.startsWith('Reply'))) return
        const priming = input.some((item) => item.text?.startsWith('Reply'))
        if (options.hang || (options.hangFirst && turns === 1) || (!priming && options.silent?.includes(threadId))) return
        const text = options.answer?.(input.find((item) => item.type === 'text')?.text ?? '') ?? '{"ok":true}'
        if (options.failedTry !== undefined) {
          // The connection drops part way through the reply and Codex asks the model again.
          push({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId: 'm0', delta: options.failedTry } })
          push({ method: 'error', params: { threadId, turnId, willRetry: true, error: { message: 'stream disconnected before completion' } } })
        }
        push({ method: 'item/agentMessage/delta', params: { threadId, turnId, itemId: 'm', delta: text } })
        push({ method: 'item/completed', params: { threadId, turnId, item: { type: 'agentMessage', text } } })
        push({ method: 'thread/tokenUsage/updated', params: { threadId, turnId, tokenUsage: { last: { inputTokens: 900, outputTokens: 40 } } } })
        const ended = { method: 'turn/completed', params: { threadId, turn: { id: turnId, status: 'completed' } } }
        if (priming && options.primeDelay) setTimeout(() => push(ended), options.primeDelay)
        else push(ended)
      } else if (message.method === 'turn/interrupt') {
        push({ id: message.id, result: {} })
        if (!options.interruptHangs) {
          push({ method: 'turn/completed', params: { threadId: params['threadId'], turn: { id: params['turnId'], status: 'interrupted' } } })
        }
      } else {
        push({ id: message.id, result: {} })
      }
    },
    onLine: (listener) => {
      lineListener = listener
    },
    onExit: (listener) => {
      exitListener = listener
    },
    kill: () => exitListener?.('killed')
  }
  return { child, sent, request: (method: string) => sent.filter((message) => message.method === method) }
}

const PLAN = '{"actions":[{"type":"click","x":10,"y":20}],"say":"Done"}'

describe('resident Codex (codex app-server)', () => {
  it('starts with hooks, shell, apps and plugins off', () => {
    const args = buildCodexAppServerArgs()
    expect(args[0]).toBe('app-server')
    for (const feature of ['hooks', 'shell_tool', 'apps', 'plugins', 'computer_use']) {
      expect(args.join(' ')).toContain(`--disable ${feature}`)
    }
  })

  it('turns off each enabled MCP server with a transport of its kind', () => {
    expect(
      mcpServersOff([
        { name: 'node_repl', enabled: true, transport: {} },
        { name: 'docs', enabled: true, transport: { url: 'https://example.test/mcp' } },
        { name: 'off', enabled: false }
      ])
    ).toEqual({
      'mcp_servers.node_repl': { command: 'false', enabled: false },
      'mcp_servers.docs': { url: 'https://example.test/mcp', enabled: false }
    })
  })

  it('does not stream a retried reply on top of the first try (Freefall willRetry, TASK-54)', async () => {
    const fake = fakeCodex({ answer: () => PLAN, failedTry: '{"actions":[{"type":"click","x":10,' })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/private/empty', mcpServers: async () => [] })
    const deltas: string[] = []
    const result = await client.turn({
      text: 'Click Log in',
      outputSchema: {},
      signal: new AbortController().signal,
      timeoutMs: 1000,
      onText: (delta) => deltas.push(delta)
    })
    // Only the first try reached the stream: the retry's copy of the same click would have been run again.
    expect(deltas).toEqual(['{"actions":[{"type":"click","x":10,'])
    expect(result.text).toBe(PLAN)
  })

  it('takes a question on the side to a thread of its own (TASK-89)', async () => {
    const fake = fakeCodex({ answer: (text) => (text.startsWith('Reply') ? '{"ok":true}' : text.startsWith('Note') ? '{"items":[]}' : PLAN) })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/private/empty', mcpServers: async () => [] })
    const signal = new AbortController().signal
    const ask = (text: string): Promise<unknown> => client.turn({ text, outputSchema: {}, signal, timeoutMs: 1000 })
    const threadOf = (start: string): unknown => fake.request('turn/start').find((turn) => (turn.params!['input'] as Array<{ text?: string }>).some((item) => item.text?.startsWith(start)))!.params!['threadId']
    await ask('Click Log in')
    expect((await client.jot('Note what lasts', signal, 1000)).text).toBe('{"items":[]}')
    await ask('Click Search')
    expect(threadOf('Click Search')).toBe(threadOf('Click Log in'))
    expect(threadOf('Note')).not.toBe(threadOf('Click Log in'))
    client.close()
  })

  it('takes that question to another model when one is named, without the paid tier (TASK-90)', async () => {
    const fake = fakeCodex({ answer: (text) => (text.startsWith('Reply') ? '{"ok":true}' : text.startsWith('Note') ? '{"items":[]}' : PLAN), catalog: [{ id: 'gpt-6.2-sol', model: 'gpt-6.2-sol', serviceTiers: [{ id: 'priority' }] }] })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/private/empty', mcpServers: async () => [], model: 'gpt-6.2-sol', serviceTier: 'priority' })
    const signal = new AbortController().signal
    await client.turn({ text: 'Click Log in', outputSchema: {}, signal, timeoutMs: 1000 })
    await client.jot('Note what lasts', signal, 1000, 'gpt-6-luna')
    const note = fake.request('turn/start').find((turn) => (turn.params!['input'] as Array<{ text?: string }>)[0]?.text?.startsWith('Note'))!
    const plan = fake.request('turn/start').find((turn) => (turn.params!['input'] as Array<{ text?: string }>).some((item) => item.text === 'Click Log in'))!
    expect(note.params).not.toHaveProperty('serviceTierForTurn')
    expect(plan.params).toHaveProperty('serviceTierForTurn', 'priority')
    expect(fake.request('thread/start').map((start) => start.params!['model'])).toContain('gpt-6-luna')
    client.close()
  })

  it('streams the retry when the first try wrote nothing', async () => {
    const fake = fakeCodex({ answer: () => PLAN, failedTry: '' })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/private/empty', mcpServers: async () => [] })
    const deltas: string[] = []
    await client.turn({ text: 'Click Log in', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000, onText: (d) => deltas.push(d) })
    expect(deltas.join('')).toBe(PLAN)
  })

  it('serves steps from one read-only thread with the screenshot inline, then moves to a primed spare', async () => {
    const fake = fakeCodex({ answer: (text) => (text.startsWith('Reply') ? '{"ok":true}' : PLAN) })
    const client = new CodexAppServerClient({
      spawn: () => fake.child,
      cwd: '/private/empty',
      turnsPerThread: 2,
      mcpServers: async () => [{ name: 'node_repl', enabled: true }]
    })
    const signal = new AbortController().signal
    const frame = { mimeType: 'image/jpeg' as const, dataBase64: 'AAAA', width: 2, height: 2 }
    const first = await client.turn({ text: 'Click Log in', frame, outputSchema: {}, signal, timeoutMs: 1000 })
    expect(first.text).toBe(PLAN)
    expect(first.usage).toEqual({ inputTokens: 900, outputTokens: 40 })
    await client.turn({ text: 'Click Search', outputSchema: {}, signal, timeoutMs: 1000 })
    await client.turn({ text: 'Open Settings', outputSchema: {}, signal, timeoutMs: 1000 })

    const threads = fake.request('thread/start')
    expect(threads[0]!.params).toMatchObject({
      ephemeral: true,
      sandbox: 'read-only',
      approvalPolicy: 'never',
      cwd: '/private/empty',
      config: { 'mcp_servers.node_repl': { command: 'false', enabled: false } }
    })
    const realTurns = fake.request('turn/start').filter((turn) => {
      const input = turn.params!['input'] as Array<{ text?: string }>
      return !input.some((item) => item.text?.startsWith('Reply'))
    })
    // Two steps on the first thread, the third on the spare that was opened (and primed) meanwhile.
    expect(realTurns.map((turn) => turn.params!['threadId'])).toEqual(['t1', 't1', 't2'])
    expect(realTurns[0]!.params!['input']).toEqual([
      { type: 'image', url: 'data:image/jpeg;base64,AAAA' },
      { type: 'text', text: 'Click Log in' }
    ])
    expect(realTurns[0]!.params!['effort']).toBe('low')
    // Each new thread is primed once, beside the steps: three spares (t2–t4) while t1 served, t5 once t2 was taken.
    expect(fake.request('turn/start').length).toBe(7)
    expect(threads.length).toBe(5)
    expect(fake.request('initialize').length).toBe(1)
    client.close()
  })

  it('takes the first of its default models that the plan has', async () => {
    const fake = fakeCodex({ catalog: ['gpt-6.3-astra', 'gpt-6-luna', 'gpt-6.1-terra'].map((model, at) => ({ model, isDefault: at === 0, serviceTiers: [] })), answer: () => PLAN })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', defaultModels: CODEX_DEFAULT_MODELS })
    await client.turn({ text: 'Click Save', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(fake.request('thread/start')[0]!.params).toMatchObject({ model: 'gpt-6.1-terra' })
    client.close()
  })

  it('uses the next default model and the Fast tier only when the live catalog offers them', async () => {
    const catalog = [
      { model: 'gpt-6.2-sol', isDefault: true, serviceTiers: [{ id: 'priority' }] },
      { model: 'gpt-6-luna', isDefault: false, serviceTiers: [{ id: 'priority' }] }
    ]
    const fake = fakeCodex({ catalog, answer: () => PLAN })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', defaultModels: ['gpt-6.1-terra', 'gpt-6-luna'], serviceTier: 'priority' })
    await client.turn({ text: 'Click Save', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(fake.request('thread/start')[0]!.params).toMatchObject({ model: 'gpt-6-luna' })
    expect(fake.request('turn/start').at(-1)!.params).toMatchObject({ serviceTierForTurn: 'priority', effort: 'low' })
    // One catalog read per process, however many turns.
    await client.turn({ text: 'Click Open', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(fake.request('model/list').length).toBe(1)
    client.close()

    // A plan without the small model or the tier: Codex's own default, no tier asked for.
    const plain = fakeCodex({ catalog: [{ model: 'gpt-6.2-sol', isDefault: true, serviceTiers: [] }], answer: () => PLAN })
    const other = new CodexAppServerClient({ spawn: () => plain.child, cwd: '/x', defaultModels: ['gpt-6.1-terra', 'gpt-6-luna'], serviceTier: 'priority' })
    await other.turn({ text: 'Click Save', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(plain.request('thread/start')[0]!.params).not.toHaveProperty('model')
    expect(plain.request('turn/start').at(-1)!.params).not.toHaveProperty('serviceTierForTurn')
    other.close()

    // A chosen model always wins, and no tier is asked for unless the setting is on.
    const chosen = fakeCodex({ catalog, answer: () => PLAN })
    const mine = new CodexAppServerClient({ spawn: () => chosen.child, cwd: '/x', model: 'gpt-6.2-sol', defaultModels: ['gpt-6.1-terra', 'gpt-6-luna'] })
    await mine.turn({ text: 'Click Save', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(chosen.request('thread/start')[0]!.params).toMatchObject({ model: 'gpt-6.2-sol' })
    expect(chosen.request('turn/start').at(-1)!.params).not.toHaveProperty('serviceTierForTurn')
    mine.close()
  })

  it('reads model availability and tiers from model/list', () => {
    const list = { data: [{ model: 'a', isDefault: true, serviceTiers: [{ id: 'priority' }] }, { model: 'b', serviceTiers: [] }] }
    expect(codexCatalogHas(list, 'b')).toBe(true)
    expect(codexCatalogHas(list, 'c')).toBe(false)
    expect(codexCatalogHas(undefined, 'a')).toBe(false)
    expect(codexModelOffersTier(list, undefined, 'priority')).toBe(true)
    expect(codexModelOffersTier(list, 'b', 'priority')).toBe(false)
    expect(codexModelOffersTier({ data: 'x' }, 'a', 'priority')).toBe(false)
  })

  it('interrupts the turn when the request is cancelled', async () => {
    const fake = fakeCodex({ hang: true })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const controller = new AbortController()
    const pending = client.turn({ text: 'Click', outputSchema: {}, signal: controller.signal, timeoutMs: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort()
    await expect(pending).rejects.toThrow(/cancelled/)
    expect(fake.request('turn/interrupt')[0]!.params).toMatchObject({ threadId: 't1', turnId: 'turn1' })
    client.close()
  })

  describe('a step Codex says nothing to (34 s, TASK-62)', () => {
    const textOf = (turn: Sent): string => (turn.params!['input'] as Array<{ text?: string }>).find((item) => item.text)!.text!
    const step = (client: CodexAppServerClient, signal = new AbortController().signal, onText?: (delta: string) => void) =>
      client.turn({ text: 'Click Apply', outputSchema: {}, signal, timeoutMs: 3000, frame: { mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 10, height: 10 } as never, ...(onText ? { onText } : {}) })
    const answer = (text: string): string => (text.startsWith('Reply') ? '{"ok":true}' : PLAN)

    it('is asked on a primed spare too; the one that speaks is taken, the other stopped, and the spare goes on', async () => {
      const fake = fakeCodex({ hangFirst: true, answer })
      const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', secondAskMs: 30 })
      const deltas: string[] = []
      expect((await step(client, undefined, (delta) => deltas.push(delta))).text).toBe(PLAN)
      expect(deltas.join('')).toBe(PLAN)
      const asked = (): Sent[] => fake.request('turn/start').filter((turn) => !textOf(turn).startsWith('Reply'))
      expect(asked().map((turn) => turn.params!['threadId'])).toEqual(['t1', 't2'])
      // The spare has seen nothing yet: it gets the picture as well.
      expect((asked()[1]!.params!['input'] as Array<{ type: string }>).map((item) => item.type)).toEqual(['image', 'text'])
      expect(fake.request('turn/interrupt').map((turn) => turn.params!['threadId'])).toEqual(['t1'])
      await step(client)
      expect(asked().map((turn) => turn.params!['threadId'])).toEqual(['t1', 't2', 't2'])
      client.close()
    })

    it('is asked once when it answers in time, when it thinks hard as a matter of course, and when no spare is ready', async () => {
      for (const [options, extra, hangs] of [[{ answer }, {}, false], [{ answer, hang: true }, { effort: 'high' }, true], [{ answer, hangFirst: true, primeHangs: true }, {}, true]] as const) {
        const fake = fakeCodex(options)
        const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', secondAskMs: 20, ...extra })
        const stop = new AbortController()
        const pending = step(client, stop.signal).catch(() => undefined)
        await new Promise((resolve) => setTimeout(resolve, 60))
        expect(fake.request('turn/start').filter((turn) => !textOf(turn).startsWith('Reply')), JSON.stringify(extra)).toHaveLength(1)
        if (hangs) stop.abort()
        await pending
        client.close()
      }
    })

    it('waits for a spare that is not ready yet, and asks a third time when the second is silent too (18.6 s, TASK-65)', async () => {
      for (const [options, threads] of [[{ answer, silent: ['t1'], primeDelay: 70 }, 2], [{ answer, silent: ['t1', 't2'] }, 3], [{ answer, silent: ['t1', 't2', 't3', 't4'] }, 3]] as const) {
        const fake = fakeCodex(options)
        const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', secondAskMs: 20 })
        const stop = new AbortController()
        const pending = step(client, stop.signal).then((result) => result.text, () => 'stopped')
        setTimeout(() => stop.abort(), 400)
        expect(await pending).toBe(options.silent.length < 4 ? PLAN : 'stopped')
        expect(fake.request('turn/start').filter((turn) => !textOf(turn).startsWith('Reply')), JSON.stringify(options)).toHaveLength(threads)
        client.close()
      }
    })

    it('stops both when the request is stopped', async () => {
      const fake = fakeCodex({ answer: (text) => (text.startsWith('Reply') ? '{"ok":true}' : ''), hangFirst: true })
      const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', secondAskMs: 5000 })
      const stop = new AbortController()
      const pending = step(client, stop.signal)
      await new Promise((resolve) => setTimeout(resolve, 10))
      stop.abort()
      await expect(pending).rejects.toThrow(/cancelled/)
      expect(fake.request('turn/interrupt').map((turn) => turn.params!['threadId'])).toEqual(['t1'])
      client.close()
    })
  })

  it('after a stopped turn, asks on the primed spare at once and has the next spare ready (TASK-55)', async () => {
    const fake = fakeCodex({ hangFirst: true, answer: (text) => (text.startsWith('Reply') ? '{"ok":true}' : PLAN) })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const controller = new AbortController()
    const pending = client.turn({ text: 'Use the lighter loop', outputSchema: {}, signal: controller.signal, timeoutMs: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort()
    await expect(pending).rejects.toThrow(/cancelled/)
    const result = await client.turn({ text: 'Use the lighter look', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(result.text).toBe(PLAN)
    const textOf = (turn: { params?: Record<string, unknown> }) => (turn.params!['input'] as Array<{ text?: string }>).find((item) => item.text)!.text!
    const turns = fake.request('turn/start')
    const asked = turns.filter((turn) => !textOf(turn).startsWith('Reply'))
    expect(asked.map((turn) => turn.params!['threadId'])).toEqual(['t1', 't2'])
    // t2 was opened and primed while t1 served, before the request reached it; no note about the stopped one.
    const primedT2 = turns.findIndex((turn) => turn.params!['threadId'] === 't2' && textOf(turn).startsWith('Reply'))
    expect(primedT2).toBeGreaterThanOrEqual(0)
    expect(primedT2).toBeLessThan(turns.indexOf(asked[1]!))
    expect(textOf(asked[1]!)).toBe('Use the lighter look')
    // And three spares are ready again (t3, t4, then t5 opened as soon as t2 was taken).
    expect(fake.request('thread/start')).toHaveLength(5)
    client.close()
  })

  it('asks the stopped thread again, saying its last request was cancelled, while no spare is primed yet', async () => {
    const fake = fakeCodex({ hangFirst: true, primeHangs: true, answer: () => PLAN })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const controller = new AbortController()
    const pending = client.turn({ text: 'Use the lighter loop', outputSchema: {}, signal: controller.signal, timeoutMs: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort()
    await expect(pending).rejects.toThrow(/cancelled/)
    const result = await client.turn({ text: 'Use the lighter look', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(result.text).toBe(PLAN)
    const textOf = (turn: { params?: Record<string, unknown> }) => (turn.params!['input'] as Array<{ text?: string }>).find((item) => item.text)!.text!
    const asked = fake.request('turn/start').filter((turn) => !textOf(turn).startsWith('Reply'))
    expect(asked.map((turn) => turn.params!['threadId'])).toEqual(['t1', 't1'])
    expect(textOf(asked[1]!)).toMatch(/^The previous request in this thread was cancelled/)
    expect(textOf(asked[1]!)).toContain('Use the lighter look')
    // Said once: the turn after that is a plain one.
    await client.turn({ text: 'Next', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    const last = fake.request('turn/start').filter((turn) => !textOf(turn).startsWith('Reply')).at(-1)!
    expect(textOf(last)).toBe('Next')
    client.close()
  })

  it('leaves a thread whose cancelled turn does not end in time', async () => {
    const fake = fakeCodex({ hangFirst: true, interruptHangs: true, answer: () => PLAN })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const controller = new AbortController()
    const pending = client.turn({ text: 'First', outputSchema: {}, signal: controller.signal, timeoutMs: 5000 })
    await new Promise((resolve) => setTimeout(resolve, 5))
    controller.abort()
    await expect(pending).rejects.toThrow(/cancelled/)
    await client.turn({ text: 'Second', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    expect(fake.request('turn/start')[1]!.params!['threadId']).toBe('t2')
    client.close()
  }, 5000)

  it('interrupts a turn cancelled before Codex named it, as soon as it does', async () => {
    const fake = fakeCodex({ hang: true, startDelay: 30 })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const controller = new AbortController()
    const pending = client.turn({ text: 'Click', outputSchema: {}, signal: controller.signal, timeoutMs: 5000 })
    while (fake.request('turn/start').length === 0) await new Promise((resolve) => setTimeout(resolve, 1))
    controller.abort()
    await expect(pending).rejects.toThrow(/cancelled/)
    expect(fake.request('turn/interrupt')).toHaveLength(0)
    await new Promise((resolve) => setTimeout(resolve, 60))
    expect(fake.request('turn/interrupt')[0]!.params).toMatchObject({ threadId: 't1', turnId: 'turn1' })
    client.close()
  })

  it('reports a codex that never answers initialize as unavailable', async () => {
    const fake = fakeCodex({ noInit: true })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x', initTimeoutMs: 10 })
    await expect(
      client.turn({ text: 'Click', outputSchema: {}, signal: new AbortController().signal, timeoutMs: 1000 })
    ).rejects.toBeInstanceOf(CodexAppServerUnavailableError)
  })

  it('the Codex provider plans over the resident connection', async () => {
    const fake = fakeCodex({ answer: () => PLAN })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const provider = new CodexCliProvider({ appServer: client })
    const response = await provider.plan({
      prompt: 'Click Log in',
      signal: new AbortController().signal
    } as never)
    expect(response.actions[0]).toMatchObject({ type: 'click', x: 10, y: 20 })
    // The plan's shape goes in the prompt: held to a schema, every first action came about 0.6 s later.
    // (The other turns prime the spare threads, with a small schema of their own.)
    const asked = fake.request('turn/start').filter((turn) => JSON.stringify(turn.params).includes('Click Log in'))
    expect(asked).toHaveLength(1)
    expect(asked[0]!.params!['outputSchema']).toBeUndefined()
    client.close()
  })

  it('asks once more, held to the schema, when Codex answers in prose', async () => {
    let prose = true
    const fake = fakeCodex({ answer: (text) => (text.includes('Click Log in') && prose ? ((prose = false), 'I will click Log in.') : PLAN) })
    const client = new CodexAppServerClient({ spawn: () => fake.child, cwd: '/x' })
    const provider = new CodexCliProvider({ appServer: client })
    const response = await provider.plan({ prompt: 'Click Log in', signal: new AbortController().signal } as never)
    expect(response.actions[0]).toMatchObject({ type: 'click', x: 10, y: 20 })
    const asked = fake.request('turn/start').filter((turn) => JSON.stringify(turn.params).includes('Click Log in'))
    expect(asked).toHaveLength(2)
    const schema = asked[1]!.params!['outputSchema'] as { required?: string[] }
    expect(schema.required).toContain('actions')
    client.close()
  })
})
