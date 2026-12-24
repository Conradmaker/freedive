import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'
import type { ServerSpeechConfig } from '../../src/main/audio/server-speech'

const opened: Array<() => void> = []
afterEach(() => {
  for (const close of opened.splice(0)) close()
  vi.unstubAllEnvs()
})

/** The service that would be asked, with these keys saved in Freedive and these settings. */
async function service(keys: Record<string, string>, stt: object, providers: Array<{ providerId: string; baseUrl: string }> = []) {
  for (const name of ['GROQ_API_KEY', 'STEPFUN_API_KEY', 'OPENAI_API_KEY']) vi.stubEnv(name, '')
  const dir = mkdtempSync(join(tmpdir(), 'freedive-stt-'))
  const store = new SettingsStore(dir)
  vi.spyOn(store, 'getApiKey').mockImplementation((id: string) => keys[id])
  const updateOptions = vi.fn()
  const controller = new AppController({
    version: 'test',
    store,
    driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined, activeApp: () => undefined, isSecureFieldFocused: () => false },
    frames: { snapshot: async () => undefined },
    stt: { transcribe: async () => '', updateOptions },
    broadcast: () => undefined,
    platformInfo: () => ({}),
    permissions: async () => [],
    requestPermission: async () => ({}),
    doctor: async () => ({}),
    setOverlayInteractive: () => undefined,
    showMainWindow: () => undefined,
    getOsLocale: () => 'ko-KR'
  } as unknown as AppControllerDeps)
  opened.push(() => (controller.dispose(), rmSync(dir, { recursive: true, force: true })))
  for (const provider of providers) await controller.invoke('settings.updateV2', [{ provider }])
  await controller.invoke('settings.updateV2', [{ stt: { engine: 'server', ...stt } }])
  const { server, serverWhen } = updateOptions.mock.calls.at(-1)![0] as { server: { config: ServerSpeechConfig } | null; serverWhen: string }
  return { config: server?.config, serverWhen }
}

describe('the service that writes down speech', () => {
  it('uses the key a connected service already has', async () => {
    const { config, serverWhen } = await service({ 'api-groq': 'row-key', groq: 'old-key' }, { server: { preset: 'groq' } })
    expect(config).toMatchObject({ baseUrl: 'https://api.groq.com/openai/v1', model: 'whisper-large-v3-turbo', apiKey: 'row-key' })
    expect(serverWhen).toBe('doubt')
    // One typed on the settings screen before still counts.
    expect((await service({ groq: 'old-key' }, { server: { preset: 'groq' } })).config?.apiKey).toBe('old-key')
  })

  it('sends a key only to the address it was saved for', async () => {
    const china = 'https://api.stepfun.com/step_plan/v1'
    const { config } = await service({ 'plan-step': 'k' }, { language: 'ja', server: { preset: 'step', when: 'always' } }, [{ providerId: 'plan-step', baseUrl: china }])
    expect(config).toMatchObject({ baseUrl: china, model: 'stepaudio-2.5-asr', apiKey: 'k' })
  })

  it('leaves a language the service is poor at to this Mac', async () => {
    expect((await service({ 'plan-step': 'k' }, { language: 'ko', server: { preset: 'step' } })).config).toBeUndefined()
    // 'auto' is the language of the Mac, Korean here.
    expect((await service({ 'plan-step': 'k' }, { language: 'auto', server: { preset: 'step' } })).config).toBeUndefined()
    expect((await service({ 'plan-step': 'k' }, { language: 'en', server: { preset: 'step' } })).config).toBeDefined()
  })

  it('goes on after a model OpenAI ends', async () => {
    expect((await service({ openai: 'k' }, { server: { preset: 'openai', model: 'gpt-4o-mini-transcribe' } })).config?.model).toBe('gpt-transcribe')
  })
})
