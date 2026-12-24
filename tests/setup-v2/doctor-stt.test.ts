import { WHISPER_BASE } from '@shared/stt-models'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { PlatformInfo } from '@shared/bridge'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { runDoctorV2, type DoctorContext } from '../../src/main/app/doctor'
import type { SttCacheStatus } from '../../src/main/audio/stt'
import { modelCachePath } from '../../src/main/audio/stt'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

const platformInfo: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake',
  captureDriver: 'fake',
  displays: [],
  capabilities: {
    voice: true,
    localStt: true,
    tts: true,
    accessibility: true,
    passwordFieldDetection: false
  }
}

const driver: PlatformDriver = {
  id: 'fake-driver',
  label: 'Fake driver',
  available: true,
  async execute() {
    return { ok: true }
  },
  async releaseKeys() {}
}

function readyStatus(providerId: string): ProviderStatusV2 {
  return {
    providerId,
    health: 'ready',
    layers: { configured: true, connected: true, authenticated: true },
    checkedAt: 1
  }
}

function makeContext(cacheDir: string, overrides: Partial<DoctorContext> = {}): DoctorContext {
  const storeDir = makeTempDir('freedive-doctor-store-')
  return {
    driver,
    store: new SettingsStore(storeDir),
    permissions: () => [],
    secretStorageAvailable: true,
    platformInfo,
    checkProvider: async (providerId) => ({ providerId, status: 'ready', detail: 'ok' }),
    checkProviderV2: async (providerId) => readyStatus(providerId),
    providerDescriptors: [],
    skipCaptureProbe: true,
    sttCacheDir: cacheDir,
    ...overrides
  }
}

function fullStatus(overrides: Partial<SttCacheStatus> = {}): SttCacheStatus {
  return {
    model: WHISPER_BASE,
    loaded: false,
    loading: false,
    cacheState: 'missing',
    cached: false,
    loadedOffline: false,
    downloadBlockedByConsent: false,
    consentConfigured: true,
    consentGranted: false,
    corruptCacheCleanups: 0,
    cacheDir: '/tmp/freedive-cache',
    ...overrides
  }
}

describe('doctor STT consent and cache state', () => {
  it('reports a missing model honestly as not downloaded and requiring explicit consent', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const report = await runDoctorV2(makeContext(cacheDir))
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('warn')
    expect(stt.detailKey).toBe('doctor.sttNotDownloaded')
    expect(stt.detailParams).toEqual({ model: 'Whisper Base' })
    expect(stt.detail).toContain('not downloaded')
    expect(stt.detail).toContain('explicit consent')
    expect(stt.detail).toContain('Audio stays local')
    expect(stt.detail).not.toContain('with consent')
    expect(stt.blocking).toBeUndefined()
  })

  it('with Apple on-device recognition answering first, no Whisper download is asked for', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const report = await runDoctorV2(makeContext(cacheDir, { sttStatus: fullStatus({ onDevice: true, downloadBlockedByConsent: true }) }))
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('ok')
    expect(stt.detailKey).toBe('doctor.sttOnDevice')
    expect(stt.detail).toContain('stays on this Mac')
  })

  it('names the transcription server when one answers first', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const report = await runDoctorV2(makeContext(cacheDir, { sttStatus: fullStatus({ server: true, onDevice: true }) }))
    expect(report.checks.find((check) => check.id === 'stt')!.detailKey).toBe('doctor.sttServer')
  })

  it('reports a complete local cache as cached and offline-ready', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const modelDir = modelCachePath(WHISPER_BASE, cacheDir)!
    mkdirSync(join(modelDir, 'onnx'), { recursive: true })
    writeFileSync(join(modelDir, 'config.json'), JSON.stringify({ model_type: 'whisper' }))
    writeFileSync(join(modelDir, 'tokenizer.json'), JSON.stringify({ version: '1.0' }))
    writeFileSync(join(modelDir, 'tokenizer_config.json'), JSON.stringify({}))
    writeFileSync(join(modelDir, 'preprocessor_config.json'), JSON.stringify({}))
    writeFileSync(join(modelDir, 'onnx', 'encoder_model.onnx'), Buffer.from('encoder'))
    writeFileSync(join(modelDir, 'onnx', 'decoder_model_merged.onnx'), Buffer.from('decoder'))

    const report = await runDoctorV2(makeContext(cacheDir))
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('ok')
    expect(stt.detailKey).toBe('doctor.sttCached')
    expect(stt.detail).toContain('cached locally')
    expect(stt.detail).toContain('no download is needed')
  })

  it('reports corrupt or incomplete caches without claiming they are ready', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const modelDir = modelCachePath(WHISPER_BASE, cacheDir)!
    mkdirSync(modelDir, { recursive: true })
    writeFileSync(join(modelDir, 'config.json'), '{broken')

    const report = await runDoctorV2(makeContext(cacheDir))
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('warn')
    expect(stt.detailKey).toBe('doctor.sttCacheIncomplete')
    expect(stt.detailParams).toEqual({ model: 'Whisper Base', cacheState: 'corrupt' })
    expect(stt.detail).toContain('corrupt local cache')
    expect(stt.detail).toContain('explicit consent')
  })

  it('reflects consent granted before the first download', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const report = await runDoctorV2(makeContext(cacheDir, { sttConsent: true }))
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('warn')
    expect(stt.detailKey).toBe('doctor.sttNotDownloadedConsented')
    expect(stt.detail).toContain('not downloaded yet')
    expect(stt.detail).toContain('download consent is granted')
  })

  it('uses live LocalStt status for blocked, offline-loaded, loading and error states', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')

    const blocked = await runDoctorV2(
      makeContext(cacheDir, {
        sttStatus: () =>
          fullStatus({
            lastError: 'consent required',
            downloadBlockedByConsent: true,
            consentGranted: false
          })
      })
    )
    const blockedCheck = blocked.checks.find((check) => check.id === 'stt')!
    expect(blockedCheck.status).toBe('warn')
    expect(blockedCheck.detailKey).toBe('doctor.sttConsentRequired')
    expect(blockedCheck.detail).toContain('Explicit consent is required')

    const offline = await runDoctorV2(
      makeContext(cacheDir, {
        sttStatus: fullStatus({
          loaded: true,
          loadedOffline: true,
          cached: true,
          cacheState: 'complete'
        })
      })
    )
    const offlineCheck = offline.checks.find((check) => check.id === 'stt')!
    expect(offlineCheck.status).toBe('ok')
    expect(offlineCheck.detailKey).toBe('doctor.sttCached')
    expect(offlineCheck.detail).toContain('loaded offline')

    const loading = await runDoctorV2(
      makeContext(cacheDir, { sttStatus: fullStatus({ loading: true }) })
    )
    const loadingCheck = loading.checks.find((check) => check.id === 'stt')!
    expect(loadingCheck.status).toBe('ok')
    expect(loadingCheck.detailKey).toBe('doctor.sttLoading')

    const failed = await runDoctorV2(
      makeContext(cacheDir, {
        sttStatus: fullStatus({ lastError: 'network interrupted' })
      })
    )
    const failedCheck = failed.checks.find((check) => check.id === 'stt')!
    expect(failedCheck.status).toBe('warn')
    expect(failedCheck.detailKey).toBe('doctor.sttError')
    expect(failedCheck.detail).toContain('network interrupted')
    expect(failedCheck.detailParams).toEqual({
      model: 'Whisper Base',
      error: 'network interrupted'
    })
  })

  it('falls back to disk inspection when the live status callback throws', async () => {
    const cacheDir = makeTempDir('freedive-doctor-cache-')
    const report = await runDoctorV2(
      makeContext(cacheDir, {
        sttStatus: () => {
          throw new Error('status unavailable')
        }
      })
    )
    const stt = report.checks.find((check) => check.id === 'stt')!
    expect(stt.status).toBe('warn')
    expect(stt.detailKey).toBe('doctor.sttNotDownloaded')
  })
})
