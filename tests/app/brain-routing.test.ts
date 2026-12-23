import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent } from '@shared/bridge'
import type { BrainRouting } from '@shared/settings-v2'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'

// The controller's side of brain routing: which brains count as connected, whose model and address is used, and
// that nobody else is asked unless the person allowed it.

const display = { id: 1, name: 'Test', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const answer = (): Response => json(200, { choices: [{ message: { content: JSON.stringify({ say: 'It is a list.', actions: [{ type: 'done', summary: 'It is a list.' }] }) } }] })
const usedUp = (): Response => json(400, { error: { message: 'You have reached your usage limit' } })

async function open(options: {
  brainRouting: BrainRouting
  compatible: string
  /** The chosen one, with a key saved in Freedive; otherwise Anthropic with a key from the environment. */
  saved?: string
  now?: () => number
  post: (host: string, signal?: AbortSignal | null) => Response | Promise<Response>
}) {
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-anthropic')
  vi.stubEnv('OPENAI_API_KEY', 'test-openai')
  const asked: Array<{ url: string; model?: string }> = []
  const fetchImpl = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input)
    if ((init?.method ?? 'GET') === 'GET') return json(200, { data: [{ id: 'local-vl' }] })
    asked.push({ url, model: (JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model })
    return options.post(new URL(url).host, init?.signal)
  })
  const events: BridgeEvent[] = []
  const store = await SettingsStore.open(mkdtempSync(join(tmpdir(), 'freedive-routing-')), {
    isAvailable: async () => true,
    encrypt: async (plain: string) => Buffer.from(plain),
    decrypt: async (sealed: Buffer) => sealed.toString()
  } as never)
  if (options.saved) await store.updateV2({ provider: { providerId: options.saved }, apiKey: 'sk-test-saved-000000' } as never)
  await store.updateV2({ provider: { providerId: 'openai-compatible', baseUrl: options.compatible, model: 'local-vl' } })
  await store.updateV2({ providerId: options.saved ?? 'anthropic', brainRouting: options.brainRouting, tts: { enabled: false }, onboardingComplete: true })
  const controller = new AppController({
    version: 'test',
    store,
    ...(options.now ? { now: options.now } : {}),
    driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined, activeApp: () => ({ name: 'Notes', title: 'Notes' }), isSecureFieldFocused: () => false },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: 1 }) },
    stt: { transcribe: async () => '' },
    broadcast: (event: BridgeEvent) => events.push(event),
    platformInfo: () => ({}),
    permissions: async () => [],
    requestPermission: async () => ({}),
    doctor: async () => ({}),
    setOverlayInteractive: () => undefined,
    showMainWindow: () => undefined,
    fetchImpl
  } as unknown as AppControllerDeps)
  await controller.invoke('session.start', [{}])
  await controller.checkProviderV2('openai-compatible')
  await controller.checkProviderV2('openai')
  const ended = (): number => events.filter((event) => event.type === 'session.done' || event.type === 'error').length
  const say = async (text: string): Promise<void> => {
    const before = ended()
    await controller.invoke('session.sendText', [{ text }])
    await vi.waitFor(() => expect(ended()).toBeGreaterThan(before), { timeout: 5000 })
  }
  return { controller, asked, hosts: () => asked.map((call) => new URL(call.url).host), events, store, say }
}

const LOCAL = 'http://127.0.0.1:11434/v1'
const LOCAL_HOST = '127.0.0.1:11434'

async function ask(brainRouting: BrainRouting, compatible = LOCAL) {
  const { controller, asked, events, store, say } = await open({ brainRouting, compatible, post: (host) => (host.includes('anthropic') ? usedUp() : answer()) })
  await say('what does the picture on this page show')
  controller.dispose()
  return { asked, events, chosen: store.settings.providerId }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('brain routing in the app', () => {
  it('hands the step to the connected local model, with its own address and model', async () => {
    const { asked, events, chosen } = await ask('backup')
    expect(asked.map((call) => new URL(call.url).host)).toEqual(['api.anthropic.com', '127.0.0.1:11434'])
    expect(asked[1]?.model).toBe('local-vl')
    expect(events.some((event) => event.type === 'error')).toBe(false)
    // The choice in Settings stays the person's.
    expect(chosen).toBe('anthropic')
  })

  it('asks nobody else unless it was allowed', async () => {
    const { asked, events } = await ask('fixed')
    expect(asked.map((call) => new URL(call.url).host)).toEqual(['api.anthropic.com'])
    expect(events.some((event) => event.type === 'error')).toBe(true)
  })

  it('sends nothing to a service whose key was only found in the environment', async () => {
    vi.stubEnv('GROQ_API_KEY', 'env-only')
    const { asked, events } = await ask('backup', 'https://api.groq.com/openai/v1')
    expect(asked.map((call) => new URL(call.url).host)).toEqual(['api.anthropic.com'])
    expect(events.some((event) => event.type === 'error')).toBe(true)
  })

  it('goes back to the chosen model once it has rested', async () => {
    let now = Date.now()
    let limited = true
    const { controller, hosts, say } = await open({
      brainRouting: 'backup',
      compatible: LOCAL,
      now: () => now,
      post: (host) => {
        if (!host.includes('anthropic')) return answer()
        return limited ? usedUp() : json(200, { content: [{ type: 'text', text: JSON.stringify({ actions: [{ type: 'done', summary: 'A list.' }], say: 'A list.' }) }] })
      }
    })
    await say('what does the first picture on this page show')
    limited = false
    now += 60_000
    await say('what does the second picture on this page show')
    now += 11 * 60_000
    await say('what does the third picture on this page show')
    controller.dispose()
    expect(hosts()).toEqual(['api.anthropic.com', LOCAL_HOST, LOCAL_HOST, 'api.anthropic.com'])
  })

  it('ends with an error when the chosen model and the other one both hang', async () => {
    const { controller, hosts, events } = await open({
      brainRouting: 'backup',
      compatible: LOCAL,
      saved: 'openai',
      post: (_host, signal) =>
        new Promise((_resolve, reject) => signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }))))
    })
    vi.useFakeTimers()
    void controller.invoke('session.sendText', [{ text: 'what does the picture on this page show' }])
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(events.some((event) => event.type === 'error')).toBe(true)
    expect(new Set(hosts()).size).toBe(2)
    // One hand-over; anything more is each provider's own retry of its call.
    expect(events.filter((event) => event.type === 'transcript' && event.role === 'assistant')).toHaveLength(1)
    controller.dispose()
  }, 20_000)
})
