import { accessSync, constants, statSync } from 'node:fs'
import { desktopCapturer } from 'electron'
import type { DoctorCheck, DoctorReport, PermissionStatus, PlatformInfo } from '@shared/bridge'
import type { ProviderStatusInfo } from '@shared/provider'
import type { PlatformDriver } from '../platform/types'
import type { SettingsStore } from '../settings/store'

export interface DoctorContext {
  driver: PlatformDriver
  store: SettingsStore
  permissions: () => PermissionStatus[]
  secretStorageAvailable: boolean
  platformInfo: PlatformInfo
  checkProvider: (providerId: string) => Promise<ProviderStatusInfo>
  /** Skip the live desktopCapturer probe when unavailable (e.g. some CI runners). */
  skipCaptureProbe?: boolean
}

function binaryAvailable(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

/**
 * Environment diagnostics: input driver, screen capture, permissions, config
 * permissions, secure storage, speech backends and provider readiness.
 * Checks perform no billable model calls and no loopback assumptions.
 */
export async function runDoctor(ctx: DoctorContext): Promise<DoctorReport> {
  const checks: DoctorCheck[] = []

  checks.push({
    id: 'input-driver',
    label: 'Input driver',
    status: ctx.driver.available ? 'ok' : 'error',
    detail: ctx.driver.available
      ? `${ctx.driver.label} (${ctx.driver.id}). Dry-run mode never injects input.`
      : ctx.driver.unavailableReason ?? 'Input driver unavailable; use Dry-run mode.'
  })

  if (ctx.skipCaptureProbe) {
    checks.push({
      id: 'screen-capture',
      label: 'Screen capture',
      status: 'warn',
      detail: 'Capture probe skipped in this environment.'
    })
  } else {
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 64, height: 36 }
      })
      const usable = sources.filter((source) => !source.thumbnail.isEmpty()).length
      checks.push({
        id: 'screen-capture',
        label: 'Screen capture',
        status: usable > 0 ? 'ok' : 'warn',
        detail:
          usable > 0
            ? `${usable} screen source(s) captured successfully (desktopCapturer).`
            : 'desktopCapturer returned no usable screen frames. Check screen recording permission.'
      })
    } catch (error) {
      checks.push({
        id: 'screen-capture',
        label: 'Screen capture',
        status: 'error',
        detail: `Capture probe failed: ${error instanceof Error ? error.message : String(error)}`
      })
    }
  }

  let permissions: PermissionStatus[] = []
  try {
    permissions = ctx.permissions()
  } catch {
    permissions = []
  }
  for (const permission of permissions) {
    checks.push({
      id: `permission-${permission.kind}`,
      label: `Permission: ${permission.kind}`,
      status: permission.status === 'granted' ? 'ok' : permission.status === 'denied' ? 'warn' : 'warn',
      detail: `${permission.status}${permission.settingsHint ? ` · ${permission.settingsHint}` : ''}`
    })
  }

  try {
    const mode = statSync(ctx.store.dir).mode & 0o777
    checks.push({
      id: 'settings-directory',
      label: 'Settings directory permissions',
      status: mode === 0o700 ? 'ok' : 'warn',
      detail: `${ctx.store.dir} has mode ${mode.toString(8)}${mode === 0o700 ? '' : ' (expected 700)'}`
    })
  } catch (error) {
    checks.push({
      id: 'settings-directory',
      label: 'Settings directory permissions',
      status: 'error',
      detail: `Cannot read settings directory: ${error instanceof Error ? error.message : String(error)}`
    })
  }

  checks.push({
    id: 'secure-storage',
    label: 'Secure key storage',
    status: ctx.secretStorageAvailable ? 'ok' : 'warn',
    detail: ctx.secretStorageAvailable
      ? 'Electron safeStorage is available; API keys are encrypted at rest.'
      : 'Secure storage is unavailable; keys can still come from environment variables.'
  })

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
  checks.push({
    id: 'tts',
    label: 'Text-to-speech',
    status: ttsBinary ? 'ok' : 'warn',
    detail: ttsBinary
      ? `Backend: ${ttsBinary}`
      : 'No local TTS binary found; speech output is disabled, text stays available.'
  })

  checks.push({
    id: 'stt',
    label: 'Local speech-to-text',
    status: 'ok',
    detail: `Transformers.js Whisper (${ctx.store.settings.sttModel}); model downloads on first use with consent. Audio stays local.`
  })

  const providerIds = [
    'demo',
    'openai',
    'anthropic',
    'gemini',
    'openai-compatible',
    'openai-realtime',
    'cli-codex',
    'cli-claude',
    'cli-antigravity'
  ]
  for (const providerId of providerIds) {
    try {
      const status = await ctx.checkProvider(providerId)
      checks.push({
        id: `provider-${providerId}`,
        label: `Provider: ${providerId}`,
        status:
          status.status === 'ready'
            ? 'ok'
            : status.status === 'error'
              ? 'warn'
              : 'warn',
        detail: `${status.status}${status.detail ? ` · ${status.detail}` : ''}`
      })
    } catch (error) {
      checks.push({
        id: `provider-${providerId}`,
        label: `Provider: ${providerId}`,
        status: 'warn',
        detail: error instanceof Error ? error.message : String(error)
      })
    }
  }

  return {
    ok: checks.every((check) => check.status !== 'error'),
    checks,
    platform: ctx.platformInfo
  }
}
