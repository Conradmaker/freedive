import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SettingsUpdateInputV2 } from '@shared/settings-v2'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'

// TASK-90: who gets what was said, for the small jobs beside the work. Never a company the person did not choose.

const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const NOTES = '{"items":[],"actions":[]}'
const reply = (): Response => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: NOTES } }] })}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream' } })

async function open(settings: SettingsUpdateInputV2, options: { models?: string[]; refuses?: string } = {}) {
  const asked: string[] = []
  const store = await SettingsStore.open(mkdtempSync(join(tmpdir(), 'freedive-side-')), {
    isAvailable: async () => true,
    encrypt: async (plain: string) => Buffer.from(plain),
    decrypt: async (sealed: Buffer) => sealed.toString()
  } as never)
  for (const providerId of ['plan-step', 'plan-ollama', 'openai']) await store.updateV2({ provider: { providerId }, apiKey: `sk-test-${providerId}-000000` } as never)
  await store.updateV2({ providerId: 'plan-step', tts: { enabled: false }, onboardingComplete: true, ...settings })
  const fetchImpl = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input))
    if ((init?.method ?? 'GET') === 'GET') return json(200, { data: (options.models ?? ['step-5', 'deepseek-v4.1-flash']).map((id) => ({ id })) })
    const { model } = JSON.parse(String(init?.body)) as { model: string }
    asked.push(`${url.host} ${model}`)
    return model === options.refuses ? json(404, { error: { message: 'model not found' } }) : reply()
  })
  const controller = new AppController({
    version: 'test',
    store,
    driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined, activeApp: () => null, isSecureFieldFocused: () => false },
    frames: { snapshot: async () => ({}) },
    stt: { transcribe: async () => '' },
    broadcast: () => undefined,
    platformInfo: () => ({}),
    permissions: async () => [],
    requestPermission: async () => ({}),
    doctor: async () => ({}),
    setOverlayInteractive: () => undefined,
    showMainWindow: () => undefined,
    fetchImpl
  } as unknown as AppControllerDeps)
  const engine = (controller as unknown as { orchestrator: { askQuietly(prompt: { system: string; user: string }, signal: AbortSignal): Promise<string | undefined> } }).orchestrator
  const ask = (): Promise<string | undefined> => engine.askQuietly({ system: 'Answer in JSON', user: '새우 알레르기가 있어' }, new AbortController().signal)
  return { controller, asked, ask }
}

const STEP = 'api.stepfun.ai'
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('the small jobs beside the work', () => {
  it('go to the cheap model of the same subscription', async () => {
    const { controller, asked, ask } = await open({})
    expect(await ask()).toBe(NOTES)
    expect(asked).toEqual([`${STEP} deepseek-v4.1-flash`])
    controller.dispose()
  })

  it('stay with the main model where its plan has no cheap one, or when asked to', async () => {
    const without = await open({}, { models: ['step-5'] })
    await without.controller.checkProviderV2('plan-step')
    without.asked.length = 0
    await without.ask()
    expect(without.asked).toEqual([`${STEP} step-5`])
    without.controller.dispose()
    const same = await open({ sideModel: 'brain' })
    await same.ask()
    expect(same.asked).toEqual([`${STEP} step-5`])
    same.controller.dispose()
  })

  it('go to the one that was chosen, with its own key and model, and to nobody else when it fails', async () => {
    const { controller, asked, ask } = await open({ sideModel: 'plan-ollama/deepseek-v4.1-flash:1214' })
    await ask()
    expect(asked).toEqual(['ollama.com deepseek-v4.1-flash:1214'])
    controller.dispose()
    const gone = await open({ sideModel: 'plan-ollama/no-such-model' }, { refuses: 'no-such-model' })
    await expect(gone.ask()).rejects.toThrow()
    await expect(gone.ask()).rejects.toThrow()
    expect(new Set(gone.asked)).toEqual(new Set(['ollama.com no-such-model']))
    gone.controller.dispose()
    const keyless = await open({ sideModel: 'anthropic/claude-haiku-5-5' })
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect(await keyless.ask()).toBeUndefined()
    expect(keyless.asked).toEqual([])
    keyless.controller.dispose()
  })

  it('a cheap model that did not answer rests for an hour: the main model does it', async () => {
    const { controller, asked, ask } = await open({}, { refuses: 'deepseek-v4.1-flash' })
    await expect(ask()).rejects.toThrow()
    asked.length = 0
    expect(await ask()).toBe(NOTES)
    expect(asked).toEqual([`${STEP} step-5`])
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 3_600_001)
    await expect(ask()).rejects.toThrow()
    expect(asked.at(-1)).toBe(`${STEP} deepseek-v4.1-flash`)
    controller.dispose()
  })

  it('a live voice has nobody for them until one is chosen', async () => {
    const live = await open({ providerId: 'openai-realtime' })
    expect(await live.ask()).toBeUndefined()
    live.controller.dispose()
    const chosen = await open({ providerId: 'openai-realtime', sideModel: 'plan-step/deepseek-v4.1-flash' })
    await chosen.ask()
    expect(chosen.asked).toEqual([`${STEP} deepseek-v4.1-flash`])
    chosen.controller.dispose()
  })
})
