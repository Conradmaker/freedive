import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FrameGate, hashFrame, targetSize } from '../../src/main/capture/frame-pipeline'
import { SettingsStore, type SecretStore } from '../../src/main/settings/store'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const posix = process.platform !== 'win32'
/** Assert POSIX mode bits; chmod is a no-op on Windows (profile ACLs apply). */
function expectMode(path: string, expected: number): void {
  if (posix) expect(statSync(path).mode & 0o777).toBe(expected)
}

const dirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-store-test-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

class FakeSecretStore implements SecretStore {
  async isAvailable(): Promise<boolean> {
    return true
  }
  async encrypt(plain: string): Promise<Buffer> {
    return Buffer.from(`enc:${plain}`, 'utf8')
  }
  async decrypt(data: Buffer): Promise<string> {
    return data.toString('utf8').replace(/^enc:/, '')
  }
}

describe('frame pipeline', () => {
  it('hashes frames deterministically', () => {
    expect(hashFrame(Buffer.from('abc'))).toBe(hashFrame(Buffer.from('abc')))
    expect(hashFrame(Buffer.from('abc'))).not.toBe(hashFrame(Buffer.from('abd')))
  })

  it('downscales the longest edge without upscaling', () => {
    expect(targetSize(2880, 1800, 1280)).toEqual({ width: 1280, height: 800 })
    expect(targetSize(800, 600, 1280)).toEqual({ width: 800, height: 600 })
    expect(targetSize(0, 0, 1280)).toEqual({ width: 0, height: 0 })
    expect(targetSize(1000, 3000, 1280)).toEqual({ width: 427, height: 1280 })
  })

  it('emits a frame only when the hash changes and the interval elapsed', () => {
    const gate = new FrameGate({ minIntervalMs: 250 })
    expect(gate.consider('a', 1000)).toBe(true)
    expect(gate.consider('a', 1500)).toBe(false)
    expect(gate.consider('b', 1100)).toBe(false) // too soon
    expect(gate.consider('b', 1300)).toBe(true)
    expect(gate.consider('b', 2000)).toBe(false)
    expect(gate.emittedCount).toBe(2)
  })

  it('respects maxFrames', () => {
    const gate = new FrameGate({ minIntervalMs: 0, maxFrames: 2 })
    expect(gate.consider('a', 1)).toBe(true)
    expect(gate.consider('b', 2)).toBe(true)
    expect(gate.consider('c', 3)).toBe(false)
  })

  it('ignores tiny perceptual noise and emits on threshold or heartbeat', () => {
    const thumb = (value: number) => ({
      width: 16,
      height: 16,
      data: new Uint8Array(256).fill(value)
    })
    const gate = new FrameGate({
      minIntervalMs: 0,
      perceptual: { threshold: 1.5, heartbeatMs: 2000 }
    })
    expect(gate.consider('a', 1000, thumb(100))).toBe(true)
    // Different bytes, but the grayscale difference is below 1.5.
    expect(gate.consider('b', 1100, thumb(101))).toBe(false)
    expect(gate.consider('c', 1200, thumb(140))).toBe(true)
    expect(gate.consider('d', 1300, thumb(140))).toBe(false)
    // Unchanged screen is emitted after the 2 s heartbeat.
    expect(gate.consider('e', 3200, thumb(140))).toBe(true)
    gate.reset()
    expect(gate.consider('f', 3300, thumb(140))).toBe(true)
  })
})

describe('SettingsStore', () => {
  it('keeps "send only the front window" off by default and persists it', async () => {
    const dir = join(tempDir(), 'freedive-home')
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    expect(store.view().captureFrontOnly).toBe(false)
    await store.update({ captureFrontOnly: true })
    expect((await SettingsStore.open(dir, new FakeSecretStore())).view().captureFrontOnly).toBe(true)
  })

  it('creates the settings directory with 0700 and files with 0600', async () => {
    const base = tempDir()
    const dir = join(base, 'freedive-home')
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    await store.update({ theme: 'dark' })
    expectMode(dir, 0o700)
    expectMode(store.settingsPath, 0o600)
    expect(store.settings.theme).toBe('dark')
  })

  it('tightens permissions of an existing world-readable directory (Freefall #17)', async () => {
    const dir = tempDir()
    chmodSync(dir, 0o755)
    await SettingsStore.open(dir, new FakeSecretStore())
    expectMode(dir, 0o700)
  })

  it('falls back to defaults when settings.json is corrupt', async () => {
    const dir = tempDir()
    writeFileSync(join(dir, 'settings.json'), '{ not json', 'utf8')
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    expect(store.settings.mode).toBe(DEFAULT_SETTINGS.mode)
    expect(store.loadWarnings[0]).toContain('could not be parsed')
  })

  it('stores API keys encrypted and never returns them in the settings view', async () => {
    const dir = tempDir()
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    await store.update({ providerId: 'openai' })
    const result = await store.update({ apiKey: 'sk-secret-key-123456789' })
    expect(result.view.hasApiKey).toBe(true)
    expect(JSON.stringify(result.view)).not.toContain('sk-secret-key')
    const secretsFile = readFileSync(store.secretsPath, 'utf8')
    expect(secretsFile).not.toContain('sk-secret-key-123456789')
    expect(store.getApiKey('openai')).toBe('sk-secret-key-123456789')
    expectMode(store.secretsPath, 0o600)
    await store.update({ apiKey: null })
    expect(store.getApiKey('openai')).toBeUndefined()
    expect(store.hasApiKey('openai')).toBe(false)
  })

  it('does not save keys when secure storage is unavailable', async () => {
    const dir = tempDir()
    const unavailable: SecretStore = {
      isAvailable: async () => false,
      encrypt: async () => {
        throw new Error('no')
      },
      decrypt: async () => {
        throw new Error('no')
      }
    }
    const store = await SettingsStore.open(dir, unavailable)
    const result = await store.update({ providerId: 'openai', apiKey: 'sk-blocked-key-123456789' })
    expect(result.warnings.some((w) => w.includes('unavailable'))).toBe(true)
    expect(result.view.hasApiKey).toBe(false)
  })

  it('resolves keys from environment variables as a fallback', async () => {
    const dir = tempDir()
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    expect(store.resolveApiKey('gemini', { GEMINI_API_KEY: 'env-key' })).toBe('env-key')
    expect(store.resolveApiKey('openai', {})).toBeUndefined()
  })

  it('rejects invalid updates while keeping valid ones (Freefall #51)', async () => {
    const dir = tempDir()
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    const result = await store.update({ approvalMode: 'yolo' as never, actionSpeed: 'fast' })
    expect(result.warnings.some((w) => w.includes('approvalMode'))).toBe(true)
    expect(store.settings.approvalMode).toBe(DEFAULT_SETTINGS.approvalMode)
    expect(store.settings.actionSpeed).toBe('fast')
  })

  it('persists cliPath and clears it with null', async () => {
    const dir = tempDir()
    const store = await SettingsStore.open(dir, new FakeSecretStore())
    await store.update({ cliPath: '/usr/local/bin/codex' })
    expect(store.settings.cliPath).toBe('/usr/local/bin/codex')
    await store.update({ cliPath: null })
    expect(store.settings.cliPath).toBeUndefined()
  })
})
