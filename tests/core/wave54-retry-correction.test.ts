import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator, transientRetryWait } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

/** A brain that answers each call from a script (an Error is thrown). */
function scripted(replies: Array<ProviderResponse | Error | { actions: unknown[] }>) {
  const requests: ProviderRequest[] = []
  const provider: Provider = {
    descriptor: {
      id: 'scripted',
      label: 'Scripted',
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      requests.push(request)
      const next = replies.shift()
      if (!next || next instanceof Error) throw next ?? new Error('no reply left')
      return { ...(next as ProviderResponse), providerId: 'scripted' }
    }
  }
  return { provider, requests }
}

function harness(provider: Provider, verify = false) {
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const waits: number[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: false, ttsEnabled: false }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          executed.push(action)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: () => ({ name: 'Mail', title: 'Inbox' }),
      isSecureFieldFocused: () => false
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }),
      // A screen that never changes: the check looks through every wait.
      ...(verify ? { diffFrames: async () => ({ score: 0, changedRatio: 0 }) } : {})
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event) => events.push(event),
    sleep: async (ms) => {
      waits.push(ms)
    },
    maxSteps: 1
  })
  return { orchestrator, executed, events, waits }
}

const scrollDone = { actions: [{ type: 'scroll', direction: 'down', amount: 3 }, { type: 'done', summary: 'Scrolled.' }] } as ProviderResponse

describe('TASK-54: a passing brain failure or an unusable reply does not end the request', () => {
  it('tells passing failures from ones asking again cannot fix', () => {
    expect(transientRetryWait('HTTP 503 from api: overloaded')).toBe(1000)
    expect(transientRetryWait('fetch failed: ECONNRESET')).toBe(1000)
    expect(transientRetryWait('HTTP 429 too many requests')).toBe(1000)
    expect(transientRetryWait('Antigravity stopped: exit 1')).toBe(250)
    expect(transientRetryWait('Codex stopped: signal SIGKILL')).toBe(250)
    expect(transientRetryWait('Claude CLI stopped: exit 143')).toBe(250)
    // Asking again cannot help, or the person stopped it.
    expect(transientRetryWait('You have reached your usage limit')).toBeUndefined()
    expect(transientRetryWait('HTTP 401 invalid api key')).toBeUndefined()
    expect(transientRetryWait('Antigravity timed out')).toBeUndefined()
    expect(transientRetryWait('Antigravity request was cancelled')).toBeUndefined()
    expect(transientRetryWait('model gpt-x not found')).toBeUndefined()
  })

  it('plans the same step once more after a busy brain, before any action ran', async () => {
    const { provider, requests } = scripted([new Error('HTTP 503 from host: overloaded'), scrollDone])
    const h = harness(provider)
    await h.orchestrator.sendText('scroll down a bit')
    expect(requests).toHaveLength(2)
    expect(h.waits).toContain(1000)
    expect(h.executed.filter((a) => a.type !== 'done').map((a) => a.type)).toEqual(['scroll'])
    expect(h.events.some((e) => e.type === 'error')).toBe(false)
  })

  it('asks again when a resident CLI stopped mid-step, but only once', async () => {
    const { provider, requests } = scripted([new Error('Antigravity stopped: exit 1'), new Error('Antigravity stopped: exit 1')])
    const h = harness(provider)
    await h.orchestrator.sendText('scroll down a bit')
    expect(requests).toHaveLength(2)
    expect(h.executed.filter((a) => a.type !== 'done')).toHaveLength(0)
    expect(h.events.some((e) => e.type === 'error')).toBe(true)
  })

  it('does not ask again when the plan is used up', async () => {
    const { provider, requests } = scripted([new Error('You have hit your usage limit'), scrollDone])
    const h = harness(provider)
    await h.orchestrator.sendText('scroll down a bit')
    expect(requests).toHaveLength(1)
    expect(h.events.find((e) => e.type === 'error')).toMatchObject({ code: 'provider-rate' })
  })

  it('gives an unusable reply one correction round that says nothing ran', async () => {
    const { provider, requests } = scripted([{ actions: [{ type: 'teleport' }] }, scrollDone])
    const h = harness(provider)
    await h.orchestrator.sendText('scroll down a bit')
    expect(requests).toHaveLength(2)
    expect(requests[1]?.prompt).toMatch(/nothing ran/)
    expect(h.executed.filter((a) => a.type !== 'done').map((a) => a.type)).toEqual(['scroll'])
    expect(h.events.some((e) => e.type === 'error' && e.code === 'invalid-plan')).toBe(false)
  })

  it('still ends the request when the corrected reply cannot run either', async () => {
    const { provider, requests } = scripted([{ actions: [{ type: 'teleport' }] }, { actions: [{ type: 'teleport' }] }])
    const h = harness(provider)
    await h.orchestrator.sendText('scroll down a bit')
    expect(requests).toHaveLength(2)
    expect(h.executed.filter((a) => a.type !== 'done')).toHaveLength(0)
    expect(h.events.some((e) => e.type === 'error' && e.code === 'invalid-plan')).toBe(true)
  })
})

describe('TASK-54: no input after an action in the same reply was blocked or failed', () => {
  it('does not type into the app in front when the app to open is missing', async () => {
    const { provider } = scripted([
      { actions: [{ type: 'open-app', app: 'Nonexistent Notes' }, { type: 'type', text: 'hello' }, { type: 'key', keys: ['enter'] }] }
    ])
    const h = harness(provider)
    // The app list knows no such app.
    ;(h.orchestrator as unknown as { deps: { platform: { resolveApp: unknown } } }).deps.platform.resolveApp = () => ({ ok: false, reason: 'not-found', candidates: [] })
    await h.orchestrator.sendText('write hello in my notes app')
    expect(h.executed.filter((a) => a.type !== 'done')).toHaveLength(0)
    const skipped = h.events.filter((e) => e.type === 'action' && e.status === 'skipped' && e.detail === 'after-failure')
    expect(skipped.map((e) => (e.type === 'action' ? e.action.type : ''))).toEqual(['type', 'key'])
  })

  it('does not press the next control after a driver failure, but still says and marks', async () => {
    const { provider } = scripted([
      {
        actions: [
          { type: 'click', x: 100, y: 100, label: 'Compose' },
          { type: 'annotate', annotation: { kind: 'point', x: 120, y: 120 } },
          { type: 'click', x: 200, y: 200, label: 'Send' }
        ]
      }
    ])
    const h = harness(provider)
    let calls = 0
    const driver = (h.orchestrator as unknown as { deps: { platform: { driver: { execute: (a: Action) => Promise<unknown> } } } }).deps.platform.driver
    driver.execute = async (action: Action) => {
      if (action.type === 'click') calls += 1
      return action.type === 'click' ? { ok: false, detail: 'window went away' } : { ok: true }
    }
    await h.orchestrator.sendText('compose and send it')
    expect(calls).toBe(1)
    expect(h.events.some((e) => e.type === 'annotation')).toBe(true)
  })
})

describe('TASK-54: Enter is checked as long as a click is', () => {
  const run = async (action: unknown) => {
    const { provider } = scripted([{ actions: [action, { type: 'done', summary: 'Done.' }] }])
    const { orchestrator, waits } = harness(provider, true)
    await orchestrator.sendText('send it')
    return waits
  }

  it('looks for a late page after Enter and after typing that submits', async () => {
    expect(await run({ type: 'key', keys: 'enter' })).toEqual(expect.arrayContaining([250, 500]))
    expect(await run({ type: 'key', keys: 'cmd+return' })).toEqual(expect.arrayContaining([250, 500]))
    expect(await run({ type: 'type', text: 'weather', submit: true })).toEqual(expect.arrayContaining([250, 500]))
  })

  it('keeps the short look for keys that change the screen at once', async () => {
    const waits = await run({ type: 'key', keys: 'cmd+a' })
    expect(waits).not.toContain(500)
  })
})

describe('TASK-54: a menu command by the Help search still runs in one step', () => {
  it('runs cmd+shift+/, the item name, down and return as planned', async () => {
    const plan = {
      actions: [
        { type: 'key', keys: 'cmd+shift+/' },
        { type: 'type', text: 'Make Plain Text' },
        { type: 'key', keys: 'down' },
        { type: 'key', keys: 'return' },
        { type: 'done', summary: 'Made it plain text.' }
      ]
    } as ProviderResponse
    const { provider, requests } = scripted([plan])
    const h = harness(provider)
    await h.orchestrator.sendText('make this plain text')
    if (process.platform === 'darwin') expect(requests[0]?.systemPrompt ?? requests[0]?.prompt).toContain('{"type":"click","label":"File > Duplicate"}')
    expect(h.executed.filter((a) => a.type !== 'done').map((a) => (a.type === 'key' ? [a.keys].flat().join('+') : a.type))).toEqual(['cmd+shift+/', 'type', 'down', 'return'])
  })
})
