import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SettingsUpdateInput, SettingsView } from '@shared/bridge'
import type { SettingsUpdateInputV2, SettingsViewV2 } from '@shared/settings-v2'
import {
  applyProviderPatch,
  applySettingsUpdate,
  DEFAULT_SETTINGS,
  normalizeSettings,
  toSettingsView,
  toSettingsViewV2,
  type FreediveSettings
} from '../core/settings'

export interface SecretStore {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(data: Buffer): string
}

export const ENV_KEY_NAMES: Record<string, string[]> = {
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY'],
  'openai-compatible': ['FREEDIVE_COMPAT_API_KEY', 'OPENAI_API_KEY']
}

class MemorySecretStore implements SecretStore {
  isAvailable(): boolean {
    return false
  }
  encrypt(): Buffer {
    throw new Error('No secure storage available')
  }
  decrypt(): string {
    throw new Error('No secure storage available')
  }
}

/**
 * Settings and secrets storage. The directory is forced to 0700 and files to
 * 0600 (an earlier open-source implementation created ~/.freefall 0755 and then
 * refused to start). API keys go through Electron safeStorage (Keychain, DPAPI,
 * libsecret) and are never returned to the renderer.
 */
export class SettingsStore {
  readonly dir: string
  readonly settingsPath: string
  readonly secretsPath: string
  private readonly secretStore: SecretStore
  private warnings: string[] = []
  private loaded: FreediveSettings

  constructor(dir: string, secretStore: SecretStore = new MemorySecretStore()) {
    this.dir = dir
    this.settingsPath = join(dir, 'settings.json')
    this.secretsPath = join(dir, 'secrets.json')
    this.secretStore = secretStore
    this.ensureDir()
    this.loaded = this.readSettings()
  }

  private ensureDir(): void {
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    try {
      chmodSync(this.dir, 0o700)
    } catch {
      // best effort on filesystems without POSIX permissions
    }
  }

  private readSettings(): FreediveSettings {
    if (!existsSync(this.settingsPath)) {
      return { ...DEFAULT_SETTINGS, excludedApps: [...DEFAULT_SETTINGS.excludedApps] }
    }
    try {
      const raw = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as unknown
      const normalized = normalizeSettings(raw)
      this.warnings = normalized.warnings
      return normalized.settings
    } catch {
      this.warnings = ['settings.json could not be parsed; using safe defaults']
      return { ...DEFAULT_SETTINGS, excludedApps: [...DEFAULT_SETTINGS.excludedApps] }
    }
  }

  private writeFile(path: string, content: string): void {
    this.ensureDir()
    const temp = `${path}.tmp`
    writeFileSync(temp, content, { encoding: 'utf8', mode: 0o600 })
    renameSync(temp, path)
    try {
      chmodSync(path, 0o600)
    } catch {
      // ignore
    }
  }

  get settings(): FreediveSettings {
    return this.loaded
  }

  get loadWarnings(): string[] {
    return [...this.warnings]
  }

  save(next: FreediveSettings): void {
    this.loaded = next
    this.writeFile(this.settingsPath, `${JSON.stringify(next, null, 2)}\n`)
  }

  private readSecrets(): Record<string, string> {
    if (!existsSync(this.secretsPath)) return {}
    try {
      const parsed = JSON.parse(readFileSync(this.secretsPath, 'utf8')) as Record<string, string>
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }

  private writeSecrets(secrets: Record<string, string>): void {
    this.writeFile(this.secretsPath, `${JSON.stringify(secrets, null, 2)}\n`)
  }

  getApiKey(providerId: string): string | undefined {
    const encrypted = this.readSecrets()[providerId]
    if (!encrypted) return undefined
    if (!this.secretStore.isAvailable()) return undefined
    try {
      return this.secretStore.decrypt(Buffer.from(encrypted, 'base64'))
    } catch {
      return undefined
    }
  }

  hasApiKey(providerId: string): boolean {
    if (Boolean(this.readSecrets()[providerId]) && this.secretStore.isAvailable()) return true
    const envNames = ENV_KEY_NAMES[providerId] ?? []
    return envNames.some((name) => Boolean(process.env[name]))
  }

  /** Resolve a key from secure storage first, then environment variables. */
  resolveApiKey(providerId: string, env: Record<string, string | undefined> = process.env): string | undefined {
    const stored = this.getApiKey(providerId)
    if (stored) return stored
    const envNames = ENV_KEY_NAMES[providerId] ?? []
    for (const name of envNames) {
      const value = env[name]
      if (value) return value
    }
    return undefined
  }

  view(): SettingsView {
    return toSettingsView(this.loaded, this.hasApiKey(this.loaded.providerId))
  }

  viewV2(): SettingsViewV2 {
    return toSettingsViewV2(this.loaded, (providerId) => this.hasApiKey(providerId))
  }

  /** Where the effective key for a provider comes from ('stored' | 'env' | 'none'). */
  apiKeySource(providerId: string): 'stored' | 'env' | 'none' {
    if (this.getApiKey(providerId)) return 'stored'
    const envNames = ENV_KEY_NAMES[providerId] ?? []
    if (envNames.some((name) => Boolean(process.env[name]))) return 'env'
    return 'none'
  }

  /**
   * v2 update: per-provider map patches, write-only key, merged stt/tts/
   * streamingIntent. Warnings are returned to the caller — never discarded
   * (ux-gap defect #7). The active provider's legacy mirrors stay in sync
   * so the v1 view and the orchestrator keep working.
   */
  updateV2(input: SettingsUpdateInputV2): { view: SettingsViewV2; warnings: string[] } {
    const warnings: string[] = []
    const patch: Record<string, unknown> = {}
    const assign = (key: string, value: unknown): void => {
      if (value !== undefined) patch[key] = value
    }
    assign('theme', input.theme)
    assign('locale', input.locale)
    assign('providerId', input.providerId)
    assign('mode', input.mode)
    assign('approvalMode', input.approvalMode)
    assign('actionSpeed', input.actionSpeed)
    assign('hotkey', input.hotkey)
    assign('pushToTalk', input.pushToTalk)
    assign('autoListen', input.autoListen)
    assign('reducedMotion', input.reducedMotion)
    assign('approvalCountdownSec', input.approvalCountdownSec)
    assign('onboardingComplete', input.onboardingComplete)
    assign('localCommands', input.localCommands)
    assign('promptInjectionGuard', input.promptInjectionGuard)
    assign('excludedApps', input.excludedApps)
    assign('sessionBudgetMinutes', input.sessionBudgetMinutes)
    assign('warnAtPercent', input.warnAtPercent)
    if (input.stt !== undefined) {
      assign('sttEnabled', input.stt.enabled)
      assign('sttModel', input.stt.model)
      assign('sttLanguage', input.stt.language)
    }
    if (input.tts !== undefined) {
      assign('ttsEnabled', input.tts.enabled)
      assign('ttsLanguage', input.tts.language)
      if (input.tts.voiceId !== undefined) patch['ttsVoiceId'] = input.tts.voiceId || undefined
      if (input.tts.rate !== undefined) patch['ttsRate'] = input.tts.rate
      assign('ttsMode', input.tts.mode)
      if (input.tts.cloudVoice !== undefined) patch['ttsCloudVoice'] = input.tts.cloudVoice || undefined
    }
    if (input.streamingIntent !== undefined) {
      assign('streamingIntentEnabled', input.streamingIntent.enabled)
      assign('streamingIntentFps', input.streamingIntent.fps)
      assign('streamingIntentMaxEdge', input.streamingIntent.maxEdge)
    }

    const { settings, warnings: applyWarnings } = applySettingsUpdate(this.loaded, patch)
    warnings.push(...applyWarnings)

    if (input.provider !== undefined && input.provider.providerId) {
      settings.providers = applyProviderPatch(settings.providers ?? {}, input.provider.providerId, {
        model: input.provider.model,
        baseUrl: input.provider.baseUrl,
        cliPath: input.provider.cliPath
      })
    }
    // Re-sync legacy mirrors with the (possibly new) active provider entry.
    // Delete absent mirrors instead of assigning undefined (own-key hygiene).
    const active = (settings.providers ?? {})[settings.providerId] ?? {}
    if (active.model !== undefined) settings.model = active.model
    else delete settings.model
    if (active.baseUrl !== undefined) settings.baseUrl = active.baseUrl
    else delete settings.baseUrl
    if (active.cliPath !== undefined) settings.cliPath = active.cliPath
    else delete settings.cliPath

    if (input.apiKey !== undefined) {
      const targetId = input.provider?.providerId ?? settings.providerId
      const secrets = this.readSecrets()
      if (input.apiKey === null || input.apiKey.trim() === '') {
        delete secrets[targetId]
      } else if (this.secretStore.isAvailable()) {
        try {
          secrets[targetId] = this.secretStore.encrypt(input.apiKey.trim()).toString('base64')
        } catch {
          warnings.push('Secure storage is unavailable; the API key was not saved')
        }
      } else {
        warnings.push('Secure storage is unavailable; the API key was not saved')
      }
      this.writeSecrets(secrets)
    }

    this.save(settings)
    this.warnings = []
    return { view: this.viewV2(), warnings }
  }

  update(input: SettingsUpdateInput): { view: SettingsView; warnings: string[] } {
    const patch: Record<string, unknown> = { ...input }
    delete patch['apiKey']
    delete patch['cliPath']
    const { settings, warnings } = applySettingsUpdate(this.loaded, patch)

    // v1 single-field writes target the active provider's entry so switching
    // providers never overwrites another provider's model/baseUrl/cliPath.
    if (input.model !== undefined || input.baseUrl !== undefined || input.cliPath !== undefined) {
      settings.providers = applyProviderPatch(settings.providers ?? {}, settings.providerId, {
        ...(input.model !== undefined ? { model: input.model ?? null } : {}),
        ...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl ?? null } : {}),
        ...(input.cliPath !== undefined ? { cliPath: input.cliPath } : {})
      })
      const active = settings.providers[settings.providerId] ?? {}
      if (active.model !== undefined) settings.model = active.model
      else delete settings.model
      if (active.baseUrl !== undefined) settings.baseUrl = active.baseUrl
      else delete settings.baseUrl
      if (active.cliPath !== undefined) settings.cliPath = active.cliPath
      else delete settings.cliPath
    }

    if (input.apiKey !== undefined) {
      const secrets = this.readSecrets()
      if (input.apiKey === null || input.apiKey === '') {
        delete secrets[settings.providerId]
      } else if (this.secretStore.isAvailable()) {
        secrets[settings.providerId] = this.secretStore.encrypt(input.apiKey).toString('base64')
      } else {
        warnings.push('Secure storage is unavailable; the API key was not saved')
      }
      this.writeSecrets(secrets)
    }

    this.save(settings)
    this.warnings = []
    return { view: this.view(), warnings }
  }
}
