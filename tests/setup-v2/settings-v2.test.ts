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

function makeStore(secretStore?: SecretStore): { store: SettingsStore; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-settings-v2-'))
  dirs.push(dir)
  const store = new SettingsStore(dir, secretStore)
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
      streamingIntentFps: undefined,
      streamingIntentMaxEdge: undefined,
      reducedMotion: undefined,
      providers: {}
    }
    const { settings, warnings } = normalizeSettings(JSON.parse(JSON.stringify(v1)))
    expect(warnings).toEqual([])
    expect(settings.version).toBe(2)
    expect(settings.providers?.['openai']).toEqual({ model: 'gpt-test', baseUrl: 'https://proxy.example/v1' })
    expect(settings.model).toBe('gpt-test')
    expect(settings.locale).toBe('auto')
    expect(settings.streamingIntentEnabled).toBe(false)
    expect(settings.sttLanguage).toBe('auto')
    expect(settings.reducedMotion).toBe('system')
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
  it('per-provider patches preserve other providers and keep legacy mirrors synced', () => {
    const { store } = makeStore()
    store.updateV2({ provider: { providerId: 'openai', model: 'gpt-1' } })
    store.updateV2({ provider: { providerId: 'anthropic', model: 'claude-1' } })
    expect(store.viewV2().providers['openai']).toEqual({ model: 'gpt-1' })
    expect(store.viewV2().providers['anthropic']).toEqual({ model: 'claude-1' })

    // Switching the active provider mirrors its entry onto the legacy fields.
    store.updateV2({ providerId: 'openai' })
    expect(store.settings.model).toBe('gpt-1')
    store.updateV2({ providerId: 'anthropic' })
    expect(store.settings.model).toBe('claude-1')
    // Demo entry was never materialized.
    expect(store.settings.providers?.['demo']).toBeUndefined()
  })

  it('v1 writes patch the active provider entry only', () => {
    const { store } = makeStore()
    store.updateV2({ provider: { providerId: 'openai', model: 'gpt-1' } })
    store.updateV2({ providerId: 'openai' })
    store.update({ model: 'gpt-2' })
    expect(store.viewV2().providers['openai']).toEqual({ model: 'gpt-2' })
    expect(store.settings.model).toBe('gpt-2')
  })

  it('persists bargeInMode and STT consent through v2 updates', () => {
    const { store } = makeStore()
    expect(store.viewV2().bargeInMode).toBe('auto')
    const { view, warnings } = store.updateV2({
      bargeInMode: 'always',
      sttConsent: true
    })
    expect(warnings).toEqual([])
    expect(view.bargeInMode).toBe('always')
    expect(view.sttConsent).toBe(true)
    expect(store.settings.bargeInMode).toBe('always')
    expect(store.settings.sttConsent).toBe(true)
    const invalid = store.updateV2({ bargeInMode: 'loud' as never })
    expect(invalid.view.bargeInMode).toBe('always')
    expect(invalid.warnings.some((warning) => JSON.stringify(warning).includes('bargeInMode'))).toBe(true)
  })

  it('maps nested stt/tts/streamingIntent patches onto flat fields', () => {
    const { store } = makeStore()
    const { view, warnings } = store.updateV2({
      stt: { model: 'Xenova/whisper-small', language: 'ko' },
      tts: { voiceId: 'VoiceX', rate: 1.5, language: 'ja' },
      streamingIntent: { enabled: true, fps: 3, maxEdge: 1920 },
      locale: 'hi'
    })
    expect(warnings).toEqual([])
    expect(view.stt).toEqual({ enabled: true, model: 'Xenova/whisper-small', language: 'ko' })
    expect(view.tts).toEqual({ enabled: true, language: 'ja', voiceId: 'VoiceX', rate: 1.5, mode: 'platform' })
    expect(view.streamingIntent).toEqual({ enabled: true, fps: 3, maxEdge: 1920 })
    expect(view.locale).toBe('hi')
    expect(store.settings.streamingIntentEnabled).toBe(true)
  })

  it('returns structured storage failure, never plaintext, when the secret store is unavailable', () => {
    const unavailable: SecretStore = {
      isAvailable: () => false,
      encrypt: () => {
        throw new Error('no keychain')
      },
      decrypt: () => ''
    }
    const { store, dir } = makeStore(unavailable)
    const result = store.updateV2({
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

  it('reports encryption failure distinctly and stores nothing', () => {
    const failing: SecretStore = {
      isAvailable: () => true,
      encrypt: () => {
        throw new Error('keychain locked')
      },
      decrypt: () => ''
    }
    const { store, dir } = makeStore(failing)
    const result = store.updateV2({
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

  it('warns on unexpected key prefixes without blocking the save', () => {
    const fake: SecretStore = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`),
      decrypt: (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = makeStore(fake)
    const wrong = store.updateV2({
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
      const result = store.updateV2({ provider: { providerId }, apiKey: key })
      expect(result.warnings).toEqual([])
      expect(result.apiKey).toEqual({ saved: true })
    }
    // openai-compatible accepts arbitrary server keys with no advisory.
    const compatible = store.updateV2({
      provider: { providerId: 'openai-compatible' },
      apiKey: 'local-ollama-key-whatever'
    })
    expect(compatible.warnings).toEqual([])
  })

  it('Linux basic_text secret backend is treated as unavailable (never plaintext)', () => {
    const calls: string[] = []
    const safe = {
      isEncryptionAvailable: () => true,
      getSelectedStorageBackend: () => 'basic_text',
      encryptString: (plain: string) => {
        calls.push(plain)
        return Buffer.from(plain)
      },
      decryptString: (data: Buffer) => data.toString()
    }
    const linuxStore = createSafeStorageSecretStore(safe, 'linux')
    expect(linuxStore.isAvailable()).toBe(false)

    const { store, dir } = makeStore(linuxStore)
    const result = store.updateV2({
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
    expect(macStore.isAvailable()).toBe(true)
    // Safe Linux backends stay available.
    const keyring = createSafeStorageSecretStore(
      { ...safe, getSelectedStorageBackend: () => 'gnome_libsecret' },
      'linux'
    )
    expect(keyring.isAvailable()).toBe(true)
  })

  it('clears the stored key when the baseUrl host changes, but keeps it for same-host path changes', () => {
    const fake: SecretStore = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`),
      decrypt: (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = makeStore(fake)
    store.updateV2({
      provider: { providerId: 'openai', baseUrl: 'https://proxy-a.example/v1' },
      apiKey: 'sk-abcdefghijklmno'
    })
    expect(store.hasStoredApiKey('openai')).toBe(true)

    const sameHost = store.updateV2({
      provider: { providerId: 'openai', baseUrl: 'https://proxy-a.example/v2' }
    })
    expect(store.hasStoredApiKey('openai')).toBe(true)
    expect(sameHost.warnings).toEqual([])

    const moved = store.updateV2({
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

  it('reports per-provider key source (stored wins over env) without mixing apiKeyStored', () => {
    const fake: SecretStore = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`),
      decrypt: (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = makeStore(fake)
    const previous = process.env.OPENAI_API_KEY
    process.env.OPENAI_API_KEY = 'sk-env-abcdefghijkl'
    try {
      store.updateV2({ providerId: 'openai' })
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

      store.updateV2({ provider: { providerId: 'openai' }, apiKey: 'sk-stored-abcdefghij' })
      view = store.viewV2()
      expect(view.providerKeySource['openai']).toEqual({ stored: true, active: 'stored' })
      expect(view.apiKeyStored['openai']).toBe(true)
    } finally {
      if (previous === undefined) delete process.env.OPENAI_API_KEY
      else process.env.OPENAI_API_KEY = previous
    }
  })

  it('stores keys write-only and reports per-provider flags without leaking the secret', () => {
    const fake: SecretStore = {
      isAvailable: () => true,
      encrypt: (plain) => Buffer.from(`enc:${plain}`),
      decrypt: (buf) => buf.toString().replace(/^enc:/, '')
    }
    const { store } = makeStore(fake)
    store.updateV2({ provider: { providerId: 'openai', model: 'gpt-x' }, apiKey: 'sk-secret-123' })
    const view = store.viewV2()
    expect(view.apiKeyStored['openai']).toBe(true)
    expect(JSON.stringify(view)).not.toContain('sk-secret-123')
    expect(store.getApiKey('openai')).toBe('sk-secret-123')

    // Removing clears only that provider's secret.
    store.updateV2({ provider: { providerId: 'openai' }, apiKey: null })
    expect(store.viewV2().apiKeyStored['openai']).toBe(false)
  })

  it('keeps 0700 directory and 0600 file permissions', () => {
    const { store, dir } = makeStore()
    store.updateV2({ locale: 'ko' })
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
    expect(view.tts).toEqual({ enabled: true, language: 'auto', voiceId: 'V1', rate: 1.25, mode: 'platform' })
    expect(view.streamingIntent.enabled).toBe(true)
    expect(view.stt.model).toBe('Xenova/whisper-base')
  })
})
