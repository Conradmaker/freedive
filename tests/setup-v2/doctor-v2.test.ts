import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PermissionStatus, PlatformInfo } from '@shared/bridge'
import type { ProviderStatusInfo } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import { runDoctor, runDoctorV2, type DoctorContext } from '../../src/main/app/doctor'
import type { PlatformDriver } from '../../src/main/platform/types'
import { SettingsStore } from '../../src/main/settings/store'

const dirs: string[] = []

function makeStore(): SettingsStore {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-doctor-'))
  dirs.push(dir)
  return new SettingsStore(dir)
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

const platformInfo: PlatformInfo = {
  os: 'macos',
  arch: 'arm64',
  release: 'test',
  inputDriver: 'fake',
  captureDriver: 'fake',
  displays: [],
  capabilities: { voice: true, localStt: true, tts: true, accessibility: true, passwordFieldDetection: false }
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
    detailKey: 'errors.providerReady',
    checkedAt: 1
  }
}

function baseContext(overrides: Partial<DoctorContext> = {}): DoctorContext {
  return {
    driver,
    store: makeStore(),
    permissions: () => [
      { kind: 'screen', status: 'granted', canRequest: false },
      { kind: 'accessibility', status: 'granted', canRequest: false },
      { kind: 'microphone', status: 'granted', canRequest: false }
    ] satisfies PermissionStatus[],
    secretStorageAvailable: true,
    platformInfo,
    checkProvider: async (providerId): Promise<ProviderStatusInfo> => ({
      providerId,
      status: 'ready',
      detail: 'ok'
    }),
    checkProviderV2: async (providerId) => readyStatus(providerId),
    providerDescriptors: [
      { id: 'demo', label: 'Demo' },
      { id: 'openai', label: 'OpenAI' }
    ],
    skipCaptureProbe: true,
    ...overrides
  }
}

describe('runDoctorV2', () => {
  it('produces structured groups, i18n keys and a severity summary', async () => {
    const report = await runDoctorV2(baseContext())
    const groups = new Set(report.checks.map((check) => check.group))
    expect(groups).toEqual(new Set(['input', 'capture', 'permission', 'storage', 'audio', 'provider']))
    for (const check of report.checks) {
      expect(check.labelKey).toBeTruthy()
      expect(check.detail ?? check.detailKey).toBeTruthy()
    }
    expect(report.summary.blocking).toBe(0)
    expect(report.summary.error).toBe(0)
    expect(report.summary.ok).toBe(report.checks.filter((c) => c.status === 'ok').length)
  })

  it('denied permission is error + blocking; not-determined is warn', async () => {
    const report = await runDoctorV2(
      baseContext({
        permissions: () => [
          { kind: 'screen', status: 'denied', canRequest: true },
          { kind: 'accessibility', status: 'not-determined', canRequest: true },
          { kind: 'microphone', status: 'granted', canRequest: false }
        ]
      })
    )
    const screen = report.checks.find((c) => c.id === 'permission-screen')!
    const accessibility = report.checks.find((c) => c.id === 'permission-accessibility')!
    expect(screen).toMatchObject({ status: 'error', blocking: true, group: 'permission' })
    expect(accessibility).toMatchObject({ status: 'warn' })
    expect(report.summary.blocking).toBeGreaterThanOrEqual(1)
  })

  it('only active unauthenticated provider blocks; inactive optional providers stay non-blocking', async () => {
    const started: string[] = []
    const inactiveReport = await runDoctorV2(
      baseContext({
        checkProviderV2: async (providerId) => {
          started.push(providerId)
          await new Promise((resolve) => setTimeout(resolve, providerId === 'demo' ? 25 : 1))
          return providerId === 'demo'
            ? readyStatus(providerId)
            : {
                providerId,
                health: 'unauthenticated',
                layers: { configured: true, connected: true, authenticated: false },
                detailKey: 'errors.providerUnauthenticated',
                checkedAt: 1
              }
        }
      })
    )
    const demo = inactiveReport.checks.find((c) => c.id === 'provider-demo')!
    const inactiveOpenai = inactiveReport.checks.find((c) => c.id === 'provider-openai')!
    expect(demo.status).toBe('ok')
    expect(inactiveOpenai).toMatchObject({ status: 'warn', blocking: false })
    expect(inactiveOpenai.detailParams?.['provider']).toBe('OpenAI')
    expect(started).toEqual(expect.arrayContaining(['demo', 'openai']))

    // When openai IS the active provider, unauthenticated blocks.
    const ctx = baseContext({
      checkProviderV2: async (providerId) =>
        providerId === 'demo'
          ? readyStatus(providerId)
          : {
              providerId,
              health: 'unauthenticated',
              layers: { configured: true, connected: true, authenticated: false },
              detailKey: 'errors.providerUnauthenticated',
              checkedAt: 1
            }
    })
    ctx.store.save({ ...ctx.store.settings, providerId: 'openai' })
    const activeReport = await runDoctorV2(ctx)
    expect(activeReport.checks.find((c) => c.id === 'provider-openai')).toMatchObject({
      status: 'warn',
      blocking: true
    })
  })

  it('falls back to the v1 provider check when no v2 checker is supplied', async () => {
    const ctx = baseContext({
      checkProviderV2: undefined,
      checkProvider: async (providerId) => ({
        providerId,
        status: providerId === 'demo' ? 'ready' : 'unauthenticated',
        detail: providerId === 'demo' ? 'ok' : 'bad key'
      })
    })
    ctx.store.save({ ...ctx.store.settings, providerId: 'openai' })
    const report = await runDoctorV2(ctx)
    expect(report.checks.find((c) => c.id === 'provider-demo')?.status).toBe('ok')
    expect(report.checks.find((c) => c.id === 'provider-openai')?.blocking).toBe(true)
  })

  it('unavailable input driver and missing secure storage surface honestly', async () => {
    const report = await runDoctorV2(
      baseContext({
        driver: { ...driver, available: false, unavailableReason: 'no driver here' },
        secretStorageAvailable: false
      })
    )
    const input = report.checks.find((c) => c.id === 'input-driver')!
    const secure = report.checks.find((c) => c.id === 'secure-storage')!
    expect(input).toMatchObject({ status: 'error', blocking: true })
    expect(input.detail).toContain('no driver here')
    expect(secure.status).toBe('warn')
    expect(report.summary.blocking).toBeGreaterThanOrEqual(1)
  })

  it('points capture at the Screen Recording permission instead of a second raw error', async () => {
    const report = await runDoctorV2(
      baseContext({
        permissions: () => [
          { kind: 'screen', status: 'denied', canRequest: false },
          { kind: 'accessibility', status: 'granted', canRequest: false },
          { kind: 'microphone', status: 'granted', canRequest: false }
        ]
      })
    )
    expect(report.checks.find((c) => c.id === 'screen-capture')).toMatchObject({
      status: 'warn',
      detailKey: 'doctor.captureNeedsPermission'
    })
    expect(report.checks.find((c) => c.id === 'screen-capture')?.blocking).toBeFalsy()
    expect(report.checks.find((c) => c.id === 'permission-screen')).toMatchObject({ status: 'error', blocking: true })
  })

  it('provider check throwing degrades to warn instead of crashing the report', async () => {
    const report = await runDoctorV2(
      baseContext({
        checkProviderV2: vi.fn(async () => {
          throw new Error('probe exploded')
        })
      })
    )
    const check = report.checks.find((c) => c.id === 'provider-demo')!
    expect(check.status).toBe('warn')
    expect(check.detail).toContain('probe exploded')
  })

  it('v1 wrapper keeps the legacy {ok, checks[{id,label,status,detail}]} shape', async () => {
    const report = await runDoctor(baseContext())
    expect(report.ok).toBe(true)
    expect(report.checks.length).toBeGreaterThan(0)
    for (const check of report.checks) {
      expect(typeof check.id).toBe('string')
      expect(typeof check.label).toBe('string')
      expect(['ok', 'warn', 'error']).toContain(check.status)
    }
    expect(report.checks.find((c) => c.id === 'provider-openai')?.label).toBe('Provider: openai')
    // The terminal report names checks in words, not internal keys.
    expect(report.checks.find((c) => c.id === 'input-driver')?.label).toBe('Input driver')
    expect(report.checks.find((c) => c.id === 'permission-screen')?.label).toBe('Screen Recording permission')
  })
})
