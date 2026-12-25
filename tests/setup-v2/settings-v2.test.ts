import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  applyProviderPatch,
  DEFAULT_SETTINGS,
  normalizeSettings,
  toSettingsViewV2
} from '../../src/main/core/settings'
import { SettingsStore } from '../../src/main/settings/store'
import type { SecretStore } from '../../src/main/settings/store'
import { createSafeStorageSecretStore } from '../../src/main/settings/secret-store-factory'

const dirs: string[] = []

async function makeStore(secretStore?: SecretStore): Promise<{ store: SettingsStore; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-settings-v2-'))
  dirs.push(dir)
  const store = secretStore ? await SettingsStore.open(dir, secretStore) : new SettingsStore(dir)
  return { store, dir }
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('settings v1 → v2 migration', () => {
  it('folds legacy model/baseUrl/cliPath into the active provider entry and stamps version 2', () => {
    const v1 = {
      ...DEFAULT_SETTINGS,
      version: 1,
      providerId: 'openai',
      model: 'gpt-test',
      baseUrl: 'https://proxy.example/v1',
      cliPath: undefined,
      locale: undefined,
      sttLanguage: undefined,
      ttsLanguage: undefined,
      streamingIntentEnabled: undefined,
      reducedMotion: undefined,
      providers: {}
    }
    const { settings, warnings } = normalizeSettings(JSON.parse(JSON.stringify(v1)))
    expect(warnings).toEqual([])
    expect(settings.version).toBe(2)
    expect(settings.providers?.['openai']).toEqual({ model: 'gpt-test', baseUrl: 'https://proxy.example/v1' })
    expect(settings.model).toBe('gpt-test')
    expect(settings.locale).toBe('auto')
    expect(settings.streamingIntentEnabled).toBe(true)
    expect(settings.sttLanguage).toBe('auto')
    expect(settings.reducedMotion).toBe('system')
  })

  it('moves saved models off shut-down API models', () => {
    const { settings } = normalizeSettings({
      ...DEFAULT_SETTINGS,
      providerId: 'openai',
      providers: {
        openai: { model: 'gpt-5-mini' },
        anthropic: { model: 'claude-sonnet-4-5' },
        gemini: { model: 'gemini-2.5-flash' },
        'openai-compatible': { model: 'llama3.2-vision' }
      }
    })
    expect(settings.providers?.['openai']?.model).toBe('gpt-6.1-terra')
    expect(settings.providers?.['anthropic']?.model).toBe('claude-sonnet-5-5')
    expect(settings.providers?.['gemini']?.model).toBe('gemini-3.5-flash-lite')
    expect(settings.providers?.['openai-compatible']?.model).toBe('llama3.2-vision')
    expect(settings.model).toBe('gpt-6.1-terra')
    // A version-1 file kept the model at the top level.
    const v1 = normalizeSettings({ ...DEFAULT_SETTINGS, version: 1, providerId: 'openai', model: 'gpt-5', providers: {} })
    expect(v1.settings.providers?.['openai']?.model).toBe('gpt-6.2-sol')
  })

  it('drops settings retired from older files', () => {
    // alwaysAllowed held screen-cell and typed-text signatures approved forever, in any app.
    const old = { ...DEFAULT_SETTINGS, sttEnabled: false, streamingIntentFps: 3, streamingIntentMaxEdge: 960, alwaysAllowed: ['click:18:19', 'type:5:hello'] }
    const { settings } = normalizeSettings(old)
    expect(settings).not.toHaveProperty('alwaysAllowed')
    expect(settings).not.toHaveProperty('sttEnabled')
    expect(settings).not.toHaveProperty('streamingIntentFps')
    expect(settings).not.toHaveProperty('streamingIntentMaxEdge')
  })

  it('does not materialize an empty active entry or undefined mirrors', () => {
    const { settings } = normalizeSettings({ ...DEFAULT_SETTINGS, providers: {} })
    expect(settings.providers).toEqual({})
    expect(Object.prototype.hasOwnProperty.call(settings, 'model')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(settings, 'baseUrl')).toBe(false)
    expect(Object.prototype.hasOwnProperty.call(settings, 'cliPath')).toBe(false)
  })

  it('existing provider entries win over legacy mirrors on migration', () => {
    const { settings } = normalizeSettings({
      ...DEFAULT_SETTINGS,
      providerId: 'openai',
      model: 'legacy-model',
      providers: { openai: { model: 'entry-model' } }
    })
    expect(settings.providers?.['openai']?.model).toBe('entry-model')
    expect(settings.model).toBe('entry-model')
  })

  it('normalizes the provider map: trims, drops bad ids and empty entries', () => {
    const map = applyProviderPatch(
      { openai: { model: '  gpt-x  ' }, '': { model: 'bad' } } as never,
      'anthropic',
      { model: '' }
    )
    expect(map['anthropic']).toBeUndefined()

    const { settings } = normalizeSettings({
      ...DEFAULT_SETTINGS,
      providers: {
        openai: { model: ' gpt-x ' },
        demo: {},
        'bad id with spaces and a very long name exceeding sixty four characters limit': { model: 'x' }
      }
    })
    expect(settings.providers?.['openai']).toEqual({ model: 'gpt-x' })
    expect(settings.providers?.['demo']).toBeUndefined()
  })
})

describe('applyProviderPatch', () => {
  it('patches one provider without touching others; null/empty clears', () => {
    const start = { openai: { model: 'gpt-a' }, anthropic: { model: 'claude-a' } }
    const next = applyProviderPatch(start, 'openai', { baseUrl: ' https://x/v1 ' })
    expect(next['openai']).toEqual({ model: 'gpt-a', baseUrl: 'https://x/v1' })
    expect(next['anthropic']).toEqual({ model: 'claude-a' })

    const cleared = applyProviderPatch(next, 'openai', { model: null })
    expect(cleared['openai']).toEqual({ baseUrl: 'https://x/v1' })

    const emptied = applyProviderPatch(cleared, 'openai', { baseUrl: '' })
    expect(emptied['openai']).toBeUndefined()
  })
})

describe('SettingsStore v2', () => {
  it('per-provider patches preserve other providers and keep legacy mirrors synced', async () => {
    const { store } = await makeStore()
    await store.updateV2({ provider: { providerId: 'openai', model: 'gpt-1' } })
    await store.updateV2({ provider: { providerId: 'anthropic', model: 'claude-1' } })
    expect(store.viewV2().providers['openai']).toEqual({ model: 'gpt-1' })
    expect(store.viewV2().providers['anthropic']).toEqual({ model: 'claude-1' })

    // Switching the active provider mirrors its entry onto the legacy fields.
    await store.updateV2({ providerId: 'openai' })
    expect(store.settings.model).toBe('gpt-1')
    await store.updateV2({ providerId: 'anthropic' })
    expect(store.settings.model).toBe('claude-1')
    // Demo entry was never materialized.
    expect(store.settings.providers?.['demo']).toBeUndefined()
  })

  it('v1 writes patch the active provider entry only', async () => {
    const { store } = await makeStore()
    await store.updateV2({ provider: { providerId: 'openai', model: 'gpt-1' } })
    await store.updateV2({ providerId: 'openai' })
    await store.update({ model: 'gpt-2' })
    expect(store.viewV2().providers['openai']).toEqual({ model: 'gpt-2' })
    expect(store.settings.model).toBe('gpt-2')
  })

  it('persists bargeInMode and STT consent through v2 updates', async () => {
    const { store } = await makeStore()
    expect(store.viewV2().bargeInMode).toBe('auto')
    const { view, warnings } = await store.updateV2({
      bargeInMode: 'always',
      sttConsent: true
    })
    expect(warnings).toEqual([])
    expect(view.bargeInMode).toBe('always')
    expect(view.sttConsent).toBe(true)
    expect(store.settings.bargeInMode).toBe('always')
    expect(store.settings.sttConsent).toBe(true)
    const invalid = await store.updateV2({ bargeInMode: 'loud' as never })
    expect(invalid.view.bargeInMode).toBe('always')
    expect(invalid.warnings.some((warning) => JSON.stringify(warning).includes('bargeInMode'))).toBe(true)
  })

  it('maps nested stt/tts/streamingIntent patches onto flat fields', async () => {
    const { store } = await makeStore()
    const { view, warnings } = await store.updateV2({
      stt: { model: 'Xenova/whisper-small', language: 'ko' },
      tts: { voiceId: 'VoiceX', rate: 1.5, language: 'ja' },
      streamingIntent: { enabled: true },
      locale: 'hi'
    })
    expect(warnings).toEqual([])
    // Apple's on-device recognizer first unless the person picks Whisper only.
    expect(view.stt).toEqual({ model: 'Xenova/whisper-small', language: 'ko', engine: 'auto', server: { preset: 'openai', when: 'doubt' } })
    expect(view.tts).toEqual({ enabled: true, language: 'ja', voiceId: 'VoiceX', rate: 1.5, mode: 'platform', server: {} })
    const { view: whisperOnly } = await store.updateV2({ stt: { model: 'Xenova/whisper-small', language: 'ko', engine: 'whisper' } })
    expect(whisperOnly.stt.engine).toBe('whisper')
    // A service, or a server of one's own.
    const { view: groq } = await store.updateV2({ stt: { engine: 'server', server: { preset: 'custom', baseUrl: ' http://127.0.0.1:8000/v1 ', model: 'Systran/faster-whisper-small' } } })
    expect(groq.stt).toMatchObject({ engine: 'server', server: { preset: 'custom', baseUrl: 'http://127.0.0.1:8000/v1', model: 'Systran/faster-whisper-small' } })
    const { view: cleared } = await store.updateV2({ stt: { server: { preset: 'groq', baseUrl: '', model: '' } } })
    expect(cleared.stt.server).toEqual({ preset: 'groq', when: 'doubt' })
    expect(view.streamingIntent).toEqual({ enabled: true })
    expect(view.locale).toBe('hi')
    expect(store.settings.streamingIntentEnabled).toBe(true)
  })

  it('returns structured storage failure, never plaintext, when the secret store is unavailable', async () => {
    const unavailable: SecretStore = {
      isAvailable: async () => false,
      encrypt: async () => {
        throw new Error('no keychain')
      },
      decrypt: async () => ''
    }
    const { store, dir } = await makeStore(unavailable)
    const result = await store.updateV2({
      provider: { providerId: 'openai' },
      apiKey: 'sk-should-not-persist'
    })
    expect(result.view.apiKeyStored['openai']).toBe(false)
    expect(result.apiKey).toEqual({ saved: false, reason: 'secure-storage-unavailable' })
    expect(result.warnings).toContainEqual({
      code: 'key-storage-unsafe',
      messageKey: 'providers.keyStorageUnsafe',
      providerId: 'openai'
    })
    expect(existsSync(join(dir, 'secrets.json'))).toBe(false)
    expect(readFileSync(join(dir, 'settings.json'), 'utf8')).not.toContain('sk-should-not-persist')
  })

  it('reports encryption failure distinctly and stores nothing', async () => {
    const failing: SecretStore = {
      isAvailable: async () => true,
      encrypt: async () => {
        throw new Error('keychain locked')
      },
      decrypt: async () => ''
    }
    const { store, dir } = await makeStore(failing)
    const result = await store.updateV2({
      provider: { providerId: 'openai' },
      apiKey: 'sk-should-not-persist'
    })
    expect(result.apiKey).toEqual({ saved: false, reason: 'encryption-failed' })
    expect(result.warnings).toContainEqual({
      code: 'key-storage-unsafe',
      messageKey: 'providers.keyStorageUnsafe',
      providerId: 'openai'
    })
    expect(existsSync(join(dir, 'secrets.json'))).toBe(false)
  })

  it('warns on unexpected key prefixes without blocking the save', async () => {
    const fake: SecretStore = {
      isAvailable: async () => true,
      encrypt: async (plain) => Buffer.from(`enc:${plain}`),
      decrypt: async (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = await makeStore(fake)
    const wrong = await store.updateV2({
      provider: { providerId: 'openai' },
      apiKey: 'not-an-openai-key-123'
    })
    expect(wrong.apiKey).toEqual({ saved: true })
    expect(wrong.warnings).toContainEqual({
      code: 'key-prefix-unexpected',
      messageKey: 'providers.keyPrefixUnexpected',
      providerId: 'openai'
    })
    expect(wrong.view.apiKeyStored['openai']).toBe(true)

    const goodCases: Array<[string, string]> = [
      ['anthropic', 'sk-ant-api03-abcdefghijk'],
      ['gemini', 'AIzaSyA-abcdefghijklmnopqrstuvwxyz12345'],
      ['openrouter', 'sk-or-v1-abcdefghijk'],
      ['vercel', 'vck_abcdefghijklmnop']
    ]
    for (const [providerId, key] of goodCases) {
      const result = await store.updateV2({ provider: { providerId }, apiKey: key })
      expect(result.warnings).toEqual([])
      expect(result.apiKey).toEqual({ saved: true })
    }
    // openai-compatible accepts arbitrary server keys with no advisory.
    const compatible = await store.updateV2({
      provider: { providerId: 'openai-compatible' },
      apiKey: 'local-ollama-key-whatever'
    })
    expect(compatible.warnings).toEqual([])
  })

  it('Linux basic_text secret backend is treated as unavailable (never plaintext)', async () => {
    const calls: string[] = []
    const safe = {
      isAsyncEncryptionAvailable: async () => true,
      getSelectedStorageBackend: () => 'basic_text',
      encryptStringAsync: async (plain: string) => {
        calls.push(plain)
        return Buffer.from(plain)
      },
      decryptStringAsync: async (data: Buffer) => ({ result: data.toString() })
    }
    const linuxStore = createSafeStorageSecretStore(safe, 'linux')
    expect(await linuxStore.isAvailable()).toBe(false)

    const { store, dir } = await makeStore(linuxStore)
    const result = await store.updateV2({
      provider: { providerId: 'openai' },
      apiKey: 'sk-abcdefghijklmnop'
    })
    expect(result.apiKey).toEqual({ saved: false, reason: 'secure-storage-unavailable' })
    expect(result.warnings).toContainEqual({
      code: 'key-storage-unsafe',
      messageKey: 'providers.keyStorageUnsafe',
      providerId: 'openai'
    })
    expect(existsSync(join(dir, 'secrets.json'))).toBe(false)
    expect(calls).toEqual([])

    // The same backend on macOS/Windows is not subject to the Linux basic_text rule.
    const macStore = createSafeStorageSecretStore({ ...safe, getSelectedStorageBackend: () => 'basic_text' }, 'darwin')
    expect(await macStore.isAvailable()).toBe(true)
    // Safe Linux backends stay available.
    const keyring = createSafeStorageSecretStore(
      { ...safe, getSelectedStorageBackend: () => 'gnome_libsecret' },
      'linux'
    )
    expect(await keyring.isAvailable()).toBe(true)
  })

  it('clears the stored key when the baseUrl host changes, but keeps it for same-host path changes', async () => {
    const fake: SecretStore = {
      isAvailable: async () => true,
      encrypt: async (plain) => Buffer.from(`enc:${plain}`),
      decrypt: async (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = await makeStore(fake)
    await store.updateV2({
      provider: { providerId: 'openai', baseUrl: 'https://proxy-a.example/v1' },
      apiKey: 'sk-abcdefghijklmno'
    })
    expect(store.hasStoredApiKey('openai')).toBe(true)

    const sameHost = await store.updateV2({
      provider: { providerId: 'openai', baseUrl: 'https://proxy-a.example/v2' }
    })
    expect(store.hasStoredApiKey('openai')).toBe(true)
    expect(sameHost.warnings).toEqual([])

    const moved = await store.updateV2({
      provider: { providerId: 'openai', baseUrl: 'https://proxy-b.example/v1' }
    })
    expect(store.hasStoredApiKey('openai')).toBe(false)
    expect(moved.warnings).toContainEqual({
      code: 'base-url-changed-key-cleared',
      messageKey: 'providers.baseUrlChangedKeyCleared',
      providerId: 'openai'
    })
    expect(moved.view.apiKeyStored['openai']).toBe(false)
  })

  it('reports per-provider key source (stored wins over env) without mixing apiKeyStored', async () => {
    const fake: SecretStore = {
      isAvailable: async () => true,
      encrypt: async (plain) => Buffer.from(`enc:${plain}`),
      decrypt: async (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = await makeStore(fake)
    const previous = process.env.OPENAI_API_KEY
    process.env.OPENAI_API_KEY = 'sk-env-abcdefghijkl'
    try {
      await store.updateV2({ providerId: 'openai' })
      expect(store.providerKeySource('openai')).toEqual({
        stored: false,
        envVar: 'OPENAI_API_KEY',
        active: 'env'
      })
      let view = store.viewV2()
      expect(view.apiKeyStored['openai']).toBe(false)
      expect(view.providerKeySource['openai']).toEqual({
        stored: false,
        envVar: 'OPENAI_API_KEY',
        active: 'env'
      })
      expect(view.hasApiKey).toBe(true)

      await store.updateV2({ provider: { providerId: 'openai' }, apiKey: 'sk-stored-abcdefghij' })
      view = store.viewV2()
      expect(view.providerKeySource['openai']).toEqual({ stored: true, active: 'stored' })
      expect(view.apiKeyStored['openai']).toBe(true)
    } finally {
      if (previous === undefined) delete process.env.OPENAI_API_KEY
      else process.env.OPENAI_API_KEY = previous
    }
  })

  it('stores keys write-only and reports per-provider flags without leaking the secret', async () => {
    const fake: SecretStore = {
      isAvailable: async () => true,
      encrypt: async (plain) => Buffer.from(`enc:${plain}`),
      decrypt: async (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = await makeStore(fake)
    await store.updateV2({ provider: { providerId: 'openai', model: 'gpt-x' }, apiKey: 'sk-secret-123' })
    const view = store.viewV2()
    expect(view.apiKeyStored['openai']).toBe(true)
    expect(JSON.stringify(view)).not.toContain('sk-secret-123')
    expect(store.getApiKey('openai')).toBe('sk-secret-123')

    // Removing clears only that provider's secret.
    await store.updateV2({ provider: { providerId: 'openai' }, apiKey: null })
    expect(store.viewV2().apiKeyStored['openai']).toBe(false)
  })

  it('reads a saved key back after reopening, through the async safeStorage calls', async () => {
    const safe = {
      isAsyncEncryptionAvailable: async () => true,
      encryptStringAsync: async (plain: string) => Buffer.from(`enc:${plain}`),
      decryptStringAsync: async (data: Buffer) => ({ result: data.toString().replace(/^enc:/, '') })
    }
    const { store, dir } = await makeStore(createSafeStorageSecretStore(safe, 'darwin'))
    await store.updateV2({ provider: { providerId: 'openai' }, apiKey: 'sk-saved-abcdefghij' })
    expect(readFileSync(join(dir, 'secrets.json'), 'utf8')).not.toContain('sk-saved-abcdefghij')

    const reopened = await SettingsStore.open(dir, createSafeStorageSecretStore(safe, 'darwin'))
    expect(reopened.getApiKey('openai')).toBe('sk-saved-abcdefghij')
    expect(reopened.secureStorageAvailable).toBe(true)
    // A plain `new` store never decrypts anything.
    expect(new SettingsStore(dir).getApiKey('openai')).toBeUndefined()
  })

  it('keeps both changes when a key save overlaps another update', async () => {
    const slow: SecretStore = {
      isAvailable: async () => true,
      encrypt: (plain) => new Promise((resolve) => setTimeout(() => resolve(Buffer.from(`enc:${plain}`)), 5)),
      decrypt: async (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = await makeStore(slow)
    await Promise.all([
      store.updateV2({ provider: { providerId: 'openai' }, apiKey: 'sk-slow-abcdefghij' }),
      store.updateV2({ locale: 'ko' })
    ])
    expect(store.settings.locale).toBe('ko')
    expect(store.getApiKey('openai')).toBe('sk-slow-abcdefghij')
  })

  it('keeps 0700 directory and 0600 file permissions', async () => {
    const { store, dir } = await makeStore()
    await store.updateV2({ locale: 'ko' })
    if (process.platform === 'win32') {
      // Windows statSync().mode does not carry POSIX permission bits
      // (0o700/0o600 are meaningless there); the store chmod is best-effort.
      // Assert the observable contract instead: dir + file exist and the
      // settings round-trip through read/write without throwing.
      const settingsPath = join(dir, 'settings.json')
      expect(statSync(dir).isDirectory()).toBe(true)
      expect(existsSync(settingsPath)).toBe(true)
      expect(statSync(settingsPath).isFile()).toBe(true)
      expect(() => JSON.parse(readFileSync(settingsPath, 'utf8'))).not.toThrow()
      const reloaded = new SettingsStore(dir)
      expect(reloaded.settings.locale).toBe('ko')
      return
    }
    expect(statSync(dir).mode & 0o777).toBe(0o700)
    expect(statSync(join(dir, 'settings.json')).mode & 0o777).toBe(0o600)
  })

  it('keeps who does the small jobs, automatic until chosen, and drops what is not a choice (TASK-90)', async () => {
    const { store, dir } = await makeStore()
    expect(toSettingsViewV2(store.settings, () => false).sideModel).toBe('auto')
    await store.updateV2({ sideModel: 'plan-ollama/deepseek-v4.1-flash:1214' })
    expect(new SettingsStore(dir).settings.sideModel).toBe('plan-ollama/deepseek-v4.1-flash:1214')
    expect(normalizeSettings({ ...DEFAULT_SETTINGS, sideModel: '../../etc' }).settings.sideModel).toBeUndefined()
  })

  it('toSettingsViewV2 mirrors the active entry and merged sub-objects', () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      providerId: 'openai',
      providers: { openai: { model: 'gpt-x', baseUrl: 'https://b/v1' } },
      model: 'gpt-x',
      sttLanguage: 'ko',
      ttsVoiceId: 'V1',
      ttsRate: 1.25,
      streamingIntentEnabled: true
    }
    const view = toSettingsViewV2(settings as never, (id) => id === 'openai')
    expect(view.model).toBe('gpt-x')
    expect(view.baseUrl).toBe('https://b/v1')
    expect(view.hasApiKey).toBe(true)
    expect(view.apiKeyStored['openai']).toBe(true)
    expect(view.apiKeyStored['demo']).toBe(false)
    expect(view.providerKeySource['openai']).toEqual({ stored: true, active: 'stored' })
    expect(view.providerKeySource['demo']).toEqual({ stored: false, active: 'none' })
    expect(view.stt.language).toBe('ko')
    expect(view.tts).toEqual({ enabled: true, language: 'auto', voiceId: 'V1', rate: 1.25, mode: 'platform', server: {} })
    expect(view.streamingIntent.enabled).toBe(true)
    expect(view.stt.model).toBe('auto')
  })
})
