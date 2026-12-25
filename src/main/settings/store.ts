import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SettingsUpdateInput, SettingsView } from '@shared/bridge'
import type {
  ApiKeySaveResult,
  ProviderKeySource,
  SettingsUpdateInputV2,
  SettingsUpdateResultV2,
  SettingsViewV2,
  SettingsWarning
} from '@shared/settings-v2'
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
  isAvailable(): Promise<boolean>
  encrypt(plain: string): Promise<Buffer>
  decrypt(data: Buffer): Promise<string>
}

import { ENV_KEY_NAMES } from '@shared/env-keys'
import { compatPresetFor } from '@shared/compat-presets'
import { PLAN_PROVIDERS, planProvider } from '@shared/plan-providers'
export { ENV_KEY_NAMES }

const EXPECTED_KEY_PREFIXES: Record<string, string[]> = {
  openai: ['sk-'],
  'openai-realtime': ['sk-'],
  anthropic: ['sk-ant-'],
  gemini: ['AIza'],
  'gemini-live': ['AIza'],
  openrouter: ['sk-or-'],
  vercel: ['vck_'],
  ...Object.fromEntries(PLAN_PROVIDERS.flatMap((plan) => (plan.keyPrefix ? [[plan.id, [plan.keyPrefix]]] : [])))
}

/**
 * Returns the expected prefix when a pasted key does not start with any of
 * the provider's known prefixes. Advisory only: the key is still stored.
 * openai-compatible (and unknown providers) accept arbitrary server keys.
 */
export function unexpectedKeyPrefixFor(providerId: string, key: string): string | undefined {
  if (providerId === 'openai-compatible') return undefined
  const prefixes = EXPECTED_KEY_PREFIXES[providerId]
  if (!prefixes) return undefined
  return prefixes.some((prefix) => key.startsWith(prefix)) ? undefined : prefixes[0]
}

const DEFAULT_BASE_URLS: Record<string, string> = {
  openai: 'https://api.openai.com/v1',
  'openai-realtime': 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  'gemini-live': 'https://generativelanguage.googleapis.com/v1beta'
}

function effectiveHost(
  providerId: string,
  baseUrl: string | undefined,
  env: Record<string, string | undefined>
): string {
  const raw =
    baseUrl?.trim() ||
    DEFAULT_BASE_URLS[providerId] ||
    planProvider(providerId)?.regions[0].baseUrl ||
    (providerId === 'openai-compatible' ? env['FREEDIVE_COMPAT_BASE_URL']?.trim() : undefined)
  if (!raw) return ''
  try {
    return new URL(raw).hostname.toLowerCase()
  } catch {
    return raw
  }
}

class MemorySecretStore implements SecretStore {
  async isAvailable(): Promise<boolean> {
    return false
  }
  async encrypt(): Promise<Buffer> {
    throw new Error('No secure storage available')
  }
  async decrypt(): Promise<string> {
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
  /** Saved keys, decrypted once by `open()`: the OS calls are async, reads here are not. */
  private keys: Record<string, string> = {}
  private secure = false
  /** Set by the app when the shortcut can't be registered; shown, never saved (Opensky HOME-3). */
  hotkeyTaken = false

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
  /** Open the store and decrypt saved API keys (a store made with `new` sees none). */
  static async open(dir: string, secretStore: SecretStore): Promise<SettingsStore> {
    const store = new SettingsStore(dir, secretStore)
    store.secure = await secretStore.isAvailable().catch(() => false)
    if (!store.secure) return store
    for (const [providerId, encrypted] of Object.entries(store.readSecrets())) {
      // A key that no longer decrypts counts as missing; saving a new one replaces it.
      const key = await secretStore.decrypt(Buffer.from(encrypted, 'base64')).catch(() => undefined)
      if (key) store.keys[providerId] = key
    }
    return store
  }

  /** Whether keys can be saved encrypted (checked when the store opened). */
  get secureStorageAvailable(): boolean {
    return this.secure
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
    return this.keys[providerId]
  }

  hasApiKey(providerId: string): boolean {
    if (this.keys[providerId]) return true
    const envNames = [...this.serviceKeyEnv(providerId), ...(ENV_KEY_NAMES[providerId] ?? [])]
    return envNames.some((name) => Boolean(process.env[name]))
  }

  /** True only when a decryptable key exists in secure storage (env excluded). */
  hasStoredApiKey(providerId: string): boolean {
    return this.getApiKey(providerId) !== undefined
  }

  /** Resolve a key from secure storage first, then environment variables. */
  resolveApiKey(providerId: string, env: Record<string, string | undefined> = process.env): string | undefined {
    const stored = this.getApiKey(providerId)
    if (stored) return stored
    const envNames = [...this.serviceKeyEnv(providerId), ...(ENV_KEY_NAMES[providerId] ?? [])]
    for (const name of envNames) {
      const value = env[name]
      if (value) return value
    }
    return undefined
  }

  /** An OpenAI-compatible address of a known service reads that service's own key variable first (GROQ_API_KEY …). */
  private serviceKeyEnv(providerId: string): string[] {
    if (providerId !== 'openai-compatible') return []
    const settings = this.loaded
    const baseUrl =
      settings.providers?.['openai-compatible']?.baseUrl ?? (settings.providerId === 'openai-compatible' ? settings.baseUrl : undefined)
    return compatPresetFor(baseUrl)?.keyEnv ?? []
  }

  view(): SettingsView {
    const view = toSettingsView(this.loaded, this.hasApiKey(this.loaded.providerId))
    return this.hotkeyTaken ? { ...view, hotkeyTaken: true } : view
  }

  viewV2(): SettingsViewV2 {
    return toSettingsViewV2(
      this.loaded,
      (providerId) => this.hasApiKey(providerId),
      (providerId) => this.providerKeySource(providerId)
    )
  }

  /** Structured effective key source; stored always wins over environment. */
  providerKeySource(
    providerId: string,
    env: Record<string, string | undefined> = process.env
  ): ProviderKeySource {
    if (this.getApiKey(providerId)) return { stored: true, active: 'stored' }
    for (const name of [...this.serviceKeyEnv(providerId), ...(ENV_KEY_NAMES[providerId] ?? [])]) {
      if (env[name]) return { stored: false, envVar: name, active: 'env' }
    }
    return { stored: false, active: 'none' }
  }

  /** Where the effective key for a provider comes from ('stored' | 'env' | 'none'). */
  apiKeySource(providerId: string): 'stored' | 'env' | 'none' {
    return this.providerKeySource(providerId).active
  }

  /** Encrypt a key before an update reads the settings, so the rest of the update runs without a pause. */
  private async seal(value: string | null | undefined): Promise<Buffer | undefined> {
    const key = value?.trim()
    if (!key || !this.secure) return undefined
    return this.secretStore.encrypt(key).catch(() => undefined)
  }

  private removeApiKey(providerId: string): void {
    const secrets = this.readSecrets()
    delete secrets[providerId]
    delete this.keys[providerId]
    this.writeSecrets(secrets)
  }

  private saveApiKey(
    providerId: string,
    value: string | null,
    sealed: Buffer | undefined,
    warnings: Array<string | SettingsWarning>
  ): ApiKeySaveResult {
    if (value === null || value.trim() === '') {
      this.removeApiKey(providerId)
      return { saved: true }
    }
    const key = value.trim()
    const unexpected = unexpectedKeyPrefixFor(providerId, key)
    if (unexpected) {
      warnings.push({
        code: 'key-prefix-unexpected',
        messageKey: 'providers.keyPrefixUnexpected',
        providerId
      })
    }
    if (!sealed) {
      warnings.push({
        code: 'key-storage-unsafe',
        messageKey: 'providers.keyStorageUnsafe',
        providerId
      })
      return { saved: false, reason: this.secure ? 'encryption-failed' : 'secure-storage-unavailable' }
    }
    const secrets = this.readSecrets()
    secrets[providerId] = sealed.toString('base64')
    this.keys[providerId] = key
    this.writeSecrets(secrets)
    return { saved: true }
  }

  /**
   * v2 update: per-provider map patches, write-only key, merged stt/tts/
   * streamingIntent. Warnings are returned to the caller — never discarded
   * (ux-gap defect #7). The active provider's legacy mirrors stay in sync
   * so the v1 view and the orchestrator keep working.
   */
  async updateV2(input: SettingsUpdateInputV2): Promise<SettingsUpdateResultV2> {
    // The only await: after it the update runs in one go, so overlapping updates cannot undo each other.
    const sealed = await this.seal(input.apiKey)
    const warnings: Array<string | SettingsWarning> = []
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
    assign('bargeInMode', input.bargeInMode)
    assign('brainRouting', input.brainRouting)
    assign('decider', input.decider)
    if (input.deciderServices) assign('deciderServices', { ...this.loaded.deciderServices, ...input.deciderServices })
    assign('sideModel', input.sideModel)
    assign('sttConsent', input.sttConsent)
    assign('hotkey', input.hotkey)
    assign('pushToTalk', input.pushToTalk)
    assign('autoListen', input.autoListen)
    assign('reducedMotion', input.reducedMotion)
    assign('approvalCountdownSec', input.approvalCountdownSec)
    assign('onboardingComplete', input.onboardingComplete)
    assign('localCommands', input.localCommands)
    assign('learnNames', input.learnNames)
    assign('promptInjectionGuard', input.promptInjectionGuard)
    assign('excludedApps', input.excludedApps)
    assign('sessionBudgetMinutes', input.sessionBudgetMinutes)
    assign('warnAtPercent', input.warnAtPercent)
    assign('maxStepsPerTurn', input.maxStepsPerTurn)
    assign('customInstructions', input.customInstructions)
    assign('memory', input.memory)
    assign('facts', input.facts)
    assign('learnFacts', input.learnFacts)
    assign('droppedHabits', input.droppedHabits)
    assign('keepFocus', input.keepFocus)
    assign('updateCheckDaily', input.updateCheckDaily)
    assign('updateInstall', input.updateInstall)
    assign('allowControl', input.allowControl)
    assign('slowSpeech', input.slowSpeech)
    assign('fastReplies', input.fastReplies)
    if (input.stt !== undefined) {
      assign('sttModel', input.stt.model)
      assign('sttLanguage', input.stt.language)
      assign('sttEngine', input.stt.engine)
      if (input.stt.server !== undefined) {
        assign('sttServerPreset', input.stt.server.preset)
        assign('sttServerWhen', input.stt.server.when)
        // '' clears back to the preset's own.
        assign('sttServerBaseUrl', input.stt.server.baseUrl?.trim())
        assign('sttServerModel', input.stt.server.model?.trim())
      }
    }
    if (input.tts !== undefined) {
      assign('ttsEnabled', input.tts.enabled)
      assign('ttsLanguage', input.tts.language)
      if (input.tts.voiceId !== undefined) patch['ttsVoiceId'] = input.tts.voiceId || undefined
      if (input.tts.rate !== undefined) patch['ttsRate'] = input.tts.rate
      assign('ttsMode', input.tts.mode)
      if (input.tts.cloudVoice !== undefined) patch['ttsCloudVoice'] = input.tts.cloudVoice || undefined
      if (input.tts.server !== undefined) {
        // '' clears back to the preset's own.
        assign('ttsServerBaseUrl', input.tts.server.baseUrl?.trim())
        assign('ttsServerModel', input.tts.server.model?.trim())
        assign('ttsServerVoice', input.tts.server.voice?.trim())
      }
    }
    if (input.streamingIntent !== undefined) {
      assign('streamingIntentEnabled', input.streamingIntent.enabled)
    }

    const { settings, warnings: applyWarnings } = applySettingsUpdate(this.loaded, patch)
    warnings.push(...applyWarnings)

    if (input.provider !== undefined && input.provider.providerId) {
      const providerId = input.provider.providerId
      if (input.provider.baseUrl !== undefined && input.apiKey === undefined) {
        const previousBaseUrl = this.loaded.providers?.[providerId]?.baseUrl
        const nextBaseUrl =
          input.provider.baseUrl === null ? undefined : input.provider.baseUrl.trim() || undefined
        const hostChanged =
          effectiveHost(providerId, previousBaseUrl, process.env) !==
          effectiveHost(providerId, nextBaseUrl, process.env)
        if (hostChanged && this.keys[providerId]) {
          this.removeApiKey(providerId)
          warnings.push({
            code: 'base-url-changed-key-cleared',
            messageKey: 'providers.baseUrlChangedKeyCleared',
            providerId
          })
        }
      }
      settings.providers = applyProviderPatch(settings.providers ?? {}, providerId, {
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

    let apiKey: ApiKeySaveResult | undefined
    if (input.apiKey !== undefined) {
      const targetId = input.provider?.providerId ?? settings.providerId
      apiKey = this.saveApiKey(targetId, input.apiKey, sealed, warnings)
    }

    this.save(settings)
    this.warnings = []
    return { view: this.viewV2(), warnings, ...(apiKey ? { apiKey } : {}) }
  }

  async update(input: SettingsUpdateInput): Promise<{ view: SettingsView; warnings: string[] }> {
    const sealed = await this.seal(input.apiKey)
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
      // v1 callers only understand plain string warnings; keep its wording.
      const result = this.saveApiKey(settings.providerId, input.apiKey, sealed, [])
      if (!result.saved) {
        warnings.push('Secure storage is unavailable; the API key was not saved')
      }
    }

    this.save(settings)
    this.warnings = []
    return { view: this.view(), warnings }
  }
}
