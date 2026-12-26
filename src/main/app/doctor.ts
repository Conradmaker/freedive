import { accessSync, constants, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { desktopCapturer } from 'electron'
import type { DoctorCheck, DoctorReport, DoctorReportV2, PermissionStatus, PlatformInfo } from '@shared/bridge'
import type { ProviderDescriptor, ProviderStatusInfo } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import {
  defaultSttCacheDir,
  inspectSttModelCache,
  type SttCacheStatus
} from '../audio/stt'
import { resolveSttLanguage } from '../audio/stt'
import { sttModelFor, sttModelInfo } from '@shared/stt-models'
import type { PlatformDriver } from '../platform/types'
import type { SettingsStore } from '../settings/store'

export interface DoctorContext {
  driver: PlatformDriver
  store: SettingsStore
  permissions: () => PermissionStatus[]
  secretStorageAvailable: boolean
  platformInfo: PlatformInfo
  checkProvider: (providerId: string) => Promise<ProviderStatusInfo>
  /** v2 parallel check; falls back to checkProvider mapping when absent. */
  checkProviderV2?: (providerId: string) => Promise<ProviderStatusV2>
  providerDescriptors?: Pick<ProviderDescriptor, 'id' | 'label'>[]
  /** Skip the live desktopCapturer probe when unavailable (e.g. some CI runners). */
  skipCaptureProbe?: boolean
  /** Live LocalStt status; when omitted doctor inspects the model cache on disk. */
  sttStatus?: SttCacheStatus | (() => SttCacheStatus)
  /** Model cache root override (defaults to defaultSttCacheDir()). */
  sttCacheDir?: string
  /** Explicit persistent download consent, when known by the caller. */
  sttConsent?: boolean
}

const localModel = ({ store: { settings } }: DoctorContext): string => sttModelFor(settings.sttModel, resolveSttLanguage(settings.sttLanguage))

function resolveSttStatus(ctx: DoctorContext): SttCacheStatus {
  const model = localModel(ctx)
  const cacheDir = ctx.sttCacheDir ?? defaultSttCacheDir()
  if (ctx.sttStatus) {
    try {
      const status = typeof ctx.sttStatus === 'function' ? ctx.sttStatus() : ctx.sttStatus
      if (status) return status
    } catch {
      // fall through to filesystem inspection
    }
  }
  const inspection = inspectSttModelCache(model, cacheDir)
  return {
    model,
    loaded: false,
    loading: false,
    cacheState: inspection.state,
    cached: inspection.state === 'complete',
    loadedOffline: false,
    downloadBlockedByConsent: false,
    consentConfigured: ctx.sttConsent === true,
    consentGranted: ctx.sttConsent === true,
    corruptCacheCleanups: 0,
    cacheDir
  }
}

export function nativeHelpersCheck(ctx: DoctorContext): DoctorReportV2['checks'][number] | null {
  if (ctx.platformInfo.os !== 'macos') return null
  const binNames = ['freedive-ax', 'freedive-eyes', 'freedive-speech', 'freedive-names'] as const
  const roots = [
    join(process.resourcesPath ?? '', 'bin'),
    join(process.cwd(), 'resources', 'bin')
  ]
  const found: string[] = []
  const missing: string[] = []
  for (const bin of binNames) {
    const exists = roots.some((root) => root && existsSync(join(root, bin)))
    if (exists) found.push(bin)
    else missing.push(bin)
  }
  return {
    id: 'native-helpers',
    group: 'input',
    labelKey: 'doctor.nativeHelpers',
    status: missing.length === 0 ? 'ok' : 'warn',
    detail:
      missing.length === 0
        ? `All macOS native helpers ready (${found.join(', ')}).`
        : `Missing macOS native helpers: ${missing.join(', ')} (run pnpm build:native).`
  }
}

function sttCheckFor(ctx: DoctorContext): DoctorReportV2['checks'][number] {
  const model = localModel(ctx)
  let status: SttCacheStatus
  try {
    status = resolveSttStatus(ctx)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return {
      id: 'stt',
      group: 'audio',
      labelKey: 'doctor.stt',
      status: 'warn',
      detailKey: 'doctor.sttError',
      detailParams: { model, error: message },
      detail: `The speech model ${model} status could not be read: ${message}`
    }
  }
  const effectiveModel = sttModelInfo(status.model || model)?.name ?? (status.model || model)
  const recoveryNote =
    status.corruptCacheCleanups > 0
      ? ' A corrupt/partial local cache was cleaned and is re-downloaded only after consent.'
      : ''
  const base = { id: 'stt', group: 'audio' as const, labelKey: 'doctor.stt' }
  if (status.server) {
    return {
      ...base,
      status: 'ok',
      detailKey: status.onDevice ? 'doctor.sttServer' : 'doctor.sttServerOnly',
      detailParams: { model: effectiveModel },
      detail: status.onDevice ? 'This computer reads first; the service you picked when it is unsure.' : `The service you picked answers first; ${effectiveModel} when it cannot.`
    }
  }
  if (status.onDevice) {
    return {
      ...base,
      status: 'ok',
      detailKey: 'doctor.sttOnDevice',
      detailParams: { model: effectiveModel },
      detail: `Apple on-device speech recognition answers first; ${effectiveModel} only when it cannot. Audio stays on this Mac.`
    }
  }

  if (status.downloadBlockedByConsent) {
    return {
      ...base,
      status: 'warn',
      detailKey: 'doctor.sttConsentRequired',
      detailParams: { model: effectiveModel },
      detail: `The speech model ${effectiveModel} is not downloaded. Explicit consent is required before the first download; audio stays local.${recoveryNote}`
    }
  }
  if (status.lastError) {
    return {
      ...base,
      status: 'warn',
      detailKey: 'doctor.sttError',
      detailParams: { model: effectiveModel, error: status.lastError },
      detail: `The speech model ${effectiveModel} failed to load: ${status.lastError}.${recoveryNote}`
    }
  }
  if (status.loading) {
    return {
      ...base,
      status: 'ok',
      detailKey: 'doctor.sttLoading',
      detailParams: { model: effectiveModel },
      detail: `The speech model ${effectiveModel} is loading. Audio stays local.`
    }
  }
  if (status.loadedOffline || status.cacheState === 'complete') {
    return {
      ...base,
      status: 'ok',
      detailKey: 'doctor.sttCached',
      detailParams: { model: effectiveModel },
      detail: `The speech model ${effectiveModel} is cached locally${status.loadedOffline ? ' and loaded offline' : ''}; no download is needed. Audio stays local.${recoveryNote}`
    }
  }
  if (status.loaded) {
    return {
      ...base,
      status: 'ok',
      detailKey: 'doctor.sttLoaded',
      detailParams: { model: effectiveModel },
      detail: `The speech model ${effectiveModel} is loaded without a local model cache. Audio stays local.`
    }
  }
  if (status.cacheState === 'corrupt' || status.cacheState === 'incomplete') {
    return {
      ...base,
      status: 'warn',
      detailKey: 'doctor.sttCacheIncomplete',
      detailParams: { model: effectiveModel, cacheState: status.cacheState },
      detail: `The speech model ${effectiveModel} has a ${status.cacheState} local cache; it is cleaned before the next download, which requires explicit consent. Audio stays local.`
    }
  }
  if (status.consentGranted) {
    return {
      ...base,
      status: 'warn',
      detailKey: 'doctor.sttNotDownloadedConsented',
      detailParams: { model: effectiveModel },
      detail: `The speech model ${effectiveModel} is not downloaded yet; download consent is granted and the model downloads on first use. Audio stays local.${recoveryNote}`
    }
  }
  return {
    ...base,
    status: 'warn',
    detailKey: 'doctor.sttNotDownloaded',
    detailParams: { model: effectiveModel },
    detail: `The speech model ${effectiveModel} is not downloaded yet; it downloads only after explicit consent. Audio stays local.${recoveryNote}`
  }
}

function binaryAvailable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

const PERMISSION_LABEL_KEYS: Record<PermissionStatus['kind'], string> = {
  screen: 'doctor.permissionScreen',
  accessibility: 'doctor.permissionAccessibility',
  microphone: 'doctor.permissionMicrophone'
}

const PERMISSION_DETAIL_KEYS: Record<PermissionStatus['status'], string> = {
  granted: 'doctor.permissionGranted',
  denied: 'doctor.permissionDenied',
  'not-determined': 'doctor.permissionNotDetermined',
  restricted: 'doctor.permissionRestricted',
  unavailable: 'doctor.permissionUnavailable'
}

function providerV1ToV2(status: ProviderStatusInfo): ProviderStatusV2 {
  const ready = status.status === 'ready'
  const missing = status.status === 'missing-cli'
  const notConfigured = status.status === 'not-configured'
  return {
    providerId: status.providerId,
    health: ready
      ? 'ready'
      : notConfigured
        ? 'not-configured'
        : status.status === 'unauthenticated'
          ? 'unauthenticated'
          : missing
            ? 'unreachable'
            : 'error',
    layers: {
      configured: !notConfigured,
      connected: ready || status.status === 'unauthenticated' ? true : notConfigured ? null : false,
      authenticated: ready ? true : status.status === 'unauthenticated' ? false : null
    },
    detail: status.detail,
    checkedAt: Date.now(),
    version: status.version,
    authSource: 'none'
  }
}

/**
 * Environment diagnostics: input driver, screen capture, permissions, storage,
 * speech backends and provider readiness. Checks run in parallel and perform
 * no billable model calls. DoctorReportV2 carries structured groups, i18n
 * label keys and a severity summary so the UI never string-matches labels.
 */
export async function runDoctorV2(ctx: DoctorContext): Promise<DoctorReportV2> {
  const inputCheck: DoctorReportV2['checks'][number] = {
    id: 'input-driver',
    group: 'input',
    labelKey: 'doctor.inputDriver',
    status: ctx.driver.available ? 'ok' : 'error',
    detailKey: ctx.driver.available ? 'doctor.inputDriverOk' : 'doctor.inputDriverUnavailable',
    detailParams: { driver: `${ctx.driver.label} (${ctx.driver.id})` },
    detail: ctx.driver.available
      ? `${ctx.driver.label} (${ctx.driver.id}). Rehearsal never sends input.`
      : (ctx.driver.unavailableReason ?? 'Input driver unavailable; Freedive can only rehearse.'),
    blocking: !ctx.driver.available
  }

  const captureCheckPromise: Promise<DoctorReportV2['checks'][number]> = (async (): Promise<DoctorReportV2['checks'][number]> => {
    if (ctx.skipCaptureProbe) {
      const check: DoctorReportV2['checks'][number] = {
        id: 'screen-capture',
        group: 'capture',
        labelKey: 'doctor.screenCapture',
        status: 'warn',
        detailKey: 'doctor.captureSkipped',
        detail: 'Capture probe skipped in this environment.'
      }
      return check
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 64, height: 36 }
      })
      const usable = sources.filter((source) => !source.thumbnail.isEmpty()).length
      if (usable > 0) {
        const check: DoctorReportV2['checks'][number] = {
          id: 'screen-capture',
          group: 'capture',
          labelKey: 'doctor.screenCapture',
          status: 'ok',
          detailKey: 'doctor.captureOk',
          detailParams: { count: usable },
          detail: `${usable} screen source${usable === 1 ? '' : 's'} captured (desktopCapturer).`
        }
        return check
      }
      const check: DoctorReportV2['checks'][number] = {
        id: 'screen-capture',
        group: 'capture',
        labelKey: 'doctor.screenCapture',
        status: 'warn',
        detailKey: 'doctor.captureEmpty',
        detail: 'desktopCapturer returned no usable screen frames. Check screen recording permission.'
      }
      return check
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const check: DoctorReportV2['checks'][number] = {
        id: 'screen-capture',
        group: 'capture',
        labelKey: 'doctor.screenCapture',
        status: 'error',
        detailKey: 'doctor.captureFailed',
        detailParams: { message },
        detail: `Screen capture check failed: ${message}`,
        blocking: true
      }
      return check
    }
  })()

  let permissions: PermissionStatus[] = []
  try {
    permissions = ctx.permissions()
  } catch {
    permissions = []
  }
  const permissionChecks: DoctorReportV2['checks'] = permissions.map((permission) => {
    const denied = permission.status === 'denied' || permission.status === 'restricted'
    const granted = permission.status === 'granted'
    return {
      id: `permission-${permission.kind}`,
      group: 'permission' as const,
      labelKey: PERMISSION_LABEL_KEYS[permission.kind],
      status: granted ? ('ok' as const) : denied ? ('error' as const) : ('warn' as const),
      detailKey: PERMISSION_DETAIL_KEYS[permission.status],
      detailParams: permission.settingsHint ? { hint: permission.settingsHint } : undefined,
      detail: `${permission.status}${permission.settingsHint ? ` · ${permission.settingsHint}` : ''}`,
      blocking: denied
    }
  })

  const storageCheck: DoctorReportV2['checks'][number] = (() => {
    try {
      const mode = statSync(ctx.store.dir).mode & 0o777
      const ok = mode === 0o700
      const check: DoctorReportV2['checks'][number] = {
        id: 'settings-directory',
        group: 'storage',
        labelKey: 'doctor.settingsDirectory',
        status: ok ? 'ok' : 'warn',
        detailKey: ok ? 'doctor.storageOk' : 'doctor.storageModeWarn',
        detailParams: { mode: mode.toString(8) },
        detail: `${ctx.store.dir} has mode ${mode.toString(8)}${ok ? '' : ' (expected 700)'}`
      }
      return check
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const check: DoctorReportV2['checks'][number] = {
        id: 'settings-directory',
        group: 'storage',
        labelKey: 'doctor.settingsDirectory',
        status: 'error',
        detailKey: 'doctor.storageUnreadable',
        detailParams: { message },
        detail: `Cannot read settings directory: ${message}`,
        blocking: true
      }
      return check
    }
  })()

  const secureCheck: DoctorReportV2['checks'][number] = {
    id: 'secure-storage',
    group: 'storage',
    labelKey: 'doctor.secureStorage',
    status: ctx.secretStorageAvailable ? 'ok' : 'warn',
    detailKey: ctx.secretStorageAvailable ? 'doctor.secureStorageOk' : 'doctor.secureStorageUnavailable',
    detail: ctx.secretStorageAvailable
      ? 'Electron safeStorage is available; API keys are encrypted at rest.'
      : 'Secure storage is unavailable; keys can still come from environment variables.'
  }

  const ttsBinary =
    process.platform === 'darwin'
      ? '/usr/bin/say'
      : process.platform === 'win32'
        ? 'powershell.exe'
        : binaryAvailable('/usr/bin/spd-say')
          ? '/usr/bin/spd-say'
          : binaryAvailable('/usr/bin/espeak-ng')
            ? '/usr/bin/espeak-ng'
            : binaryAvailable('/usr/bin/espeak')
              ? '/usr/bin/espeak'
              : ''
  const ttsCheck: DoctorReportV2['checks'][number] = {
    id: 'tts',
    group: 'audio',
    labelKey: 'doctor.tts',
    status: ttsBinary ? 'ok' : 'warn',
    detailKey: ttsBinary ? 'doctor.ttsOk' : 'doctor.ttsMissing',
    detailParams: ttsBinary ? { backend: ttsBinary } : undefined,
    detail: ttsBinary
      ? `Backend: ${ttsBinary}`
      : 'No local TTS binary found; speech output is disabled, text stays available.'
  }

  const sttCheck: DoctorReportV2['checks'][number] = sttCheckFor(ctx)

  const activeProviderId = ctx.store.settings.providerId
  const providerIds = (ctx.providerDescriptors ?? []).map((descriptor) => descriptor.id)
  const providerChecksPromise: Promise<DoctorReportV2['checks']> = Promise.all(
    providerIds.map(async (providerId): Promise<DoctorReportV2['checks'][number]> => {
      const descriptor = ctx.providerDescriptors?.find((candidate) => candidate.id === providerId)
      const label = descriptor?.label ?? providerId
      const isActive = providerId === activeProviderId
      try {
        const statusV2 = ctx.checkProviderV2
          ? await ctx.checkProviderV2(providerId)
          : providerV1ToV2(await ctx.checkProvider(providerId))
        const ready = statusV2.health === 'ready'
        const optionalUnconfigured =
          !isActive && (statusV2.health === 'not-configured' || statusV2.health === 'unknown')
        const blocking =
          isActive &&
          (statusV2.health === 'not-configured' ||
            statusV2.health === 'unauthenticated' ||
            statusV2.health === 'error' ||
            statusV2.health === 'unreachable')
        return {
          id: `provider-${providerId}`,
          group: 'provider',
          labelKey: 'doctor.providerCheck',
          status:
            ready || optionalUnconfigured
              ? 'ok'
              : statusV2.health === 'error' && isActive
                ? 'error'
                : 'warn',
          detailKey: statusV2.detailKey,
          detailParams: { ...statusV2.detailParams, provider: label },
          detail: statusV2.detail ?? statusV2.health,
          blocking,
          ...(optionalUnconfigured ? { unconfigured: true } : {})
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return {
          id: `provider-${providerId}`,
          group: 'provider',
          labelKey: 'doctor.providerCheck',
          status: 'warn',
          detailParams: { provider: label },
          detail: message,
          blocking: false
        }
      }
    })
  )

  const [probed, providerChecks] = await Promise.all([captureCheckPromise, providerChecksPromise])
  // Without Screen Recording the probe can only fail: point at the permission (reported just below) instead of
  // repeating its cause as a second blocking error with the raw OS message.
  const screenAllowed = !permissions.some((permission) => permission.kind === 'screen' && permission.status !== 'granted')
  const captureCheck: DoctorReportV2['checks'][number] =
    screenAllowed || probed.status === 'ok'
      ? probed
      : {
          id: 'screen-capture',
          group: 'capture',
          labelKey: 'doctor.screenCapture',
          status: 'warn',
          detailKey: 'doctor.captureNeedsPermission',
          detail: 'Allow Screen Recording first; Freedive cannot see the screen without it.'
        }
  const nativeHelpers = nativeHelpersCheck(ctx)
  const checks = [inputCheck, ...(nativeHelpers ? [nativeHelpers] : []), captureCheck, ...permissionChecks, storageCheck, secureCheck, ttsCheck, sttCheck, ...providerChecks]
  return {
    summary: {
      ok: checks.filter((check) => check.status === 'ok').length,
      warn: checks.filter((check) => check.status === 'warn').length,
      error: checks.filter((check) => check.status === 'error').length,
      blocking: checks.filter((check) => check.blocking).length
    },
    checks,
    platform: ctx.platformInfo
  }
}

/** Readable names for the terminal report (the app shows translated ones). */
const CLI_LABEL: Record<string, string> = {
  'input-driver': 'Input driver',
  'native-helpers': 'Native macOS helpers',
  'screen-capture': 'Screen capture',
  'permission-screen': 'Screen Recording permission',
  'permission-accessibility': 'Accessibility permission',
  'permission-microphone': 'Microphone permission',
  'settings-directory': 'Settings folder',
  'secure-storage': 'Secure key storage',
  tts: 'Text-to-speech',
  stt: 'Local speech-to-text'
}

/**
 * Environment diagnostics: input driver, screen capture, permissions, config
 * permissions, secure storage, speech backends and provider readiness.
 * Checks perform no billable model calls and no loopback assumptions.
 */
export async function runDoctor(ctx: DoctorContext): Promise<DoctorReport> {
  void ctx
  const v2 = await runDoctorV2(ctx)
  const checks: DoctorCheck[] = v2.checks.map((check) => ({
    id: check.id,
    label: check.id.startsWith('provider-')
      ? `Provider: ${check.id.slice('provider-'.length)}`
      : (CLI_LABEL[check.id] ?? check.id),
    status: check.status,
    detail: check.detail ?? check.labelKey
  }))
  return {
    ok: checks.every((check) => check.status !== 'error'),
    checks,
    platform: v2.platform
  }
}
