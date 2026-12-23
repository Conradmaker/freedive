import type {
  DoctorReportV2,
  PermissionKind,
  PermissionStatus,
  SettingsUpdateInputV2,
  SettingsViewV2
} from '@shared/bridge'
import type { ProviderDescriptor } from '@shared/provider'
import type { ProviderStatusV2 } from '@shared/provider-status'
import type { ApiKeySaveResult, SettingsWarning } from '@shared/settings-v2'
import { create } from 'zustand'
import { getBridge } from '../bridge'

export interface SettingsUpdateOutcome {
  view?: SettingsViewV2
  warnings: Array<string | SettingsWarning>
  apiKey?: ApiKeySaveResult
}

/**
 * TASK-13 setup surface: settings v2, provider 3-layer status, doctor v2 and
 * permission helpers. Kept separate from the session store (TASK-12 owns
 * app-store.ts / reducer.ts) so both can evolve without colliding. Reads
 * tolerate the studio bridge, which returns bare views for updateV2.
 */
export interface SetupStore {
  settingsV2?: SettingsViewV2
  /** True once the first settings-v2 fetch has settled (success or failure). */
  settingsV2Hydrated: boolean
  statusesV2: Record<string, ProviderStatusV2>
  doctorV2?: DoctorReportV2
  doctorV2Running: boolean
  settingsWarnings: Array<string | SettingsWarning>
  /** Middle answer time (ms) measured on this computer, by `provider/model`. */
  modelSpeeds: Record<string, number>
  /** Providers being asked in the background whether they are connected. */
  asking: number
  /** Wizard step lives here so leaving and returning to onboarding keeps position. */
  /** Progressive counter for checkAllV2 events. */
  checkingProgress?: { completed: number; total: number }
  init(): Promise<void>
  refreshSettingsV2(): Promise<void>
  updateSettingsV2(input: SettingsUpdateInputV2): Promise<SettingsUpdateOutcome>
  refreshStatusesV2(): Promise<void>
  checkProviderV2(providerId: string): Promise<ProviderStatusV2 | undefined>
  refreshModelsV2(providerId: string): Promise<ProviderStatusV2 | undefined>
  checkAllProvidersV2(): Promise<void>
  /**
   * Fresh settings and speeds for the model list, and a look at the providers not checked yet. Those with a key or a
   * CLI are asked once in the background; the answers come in as they arrive.
   */
  prepareModels(providers: readonly ProviderDescriptor[]): Promise<void>
  applyProviderStatusEvent(
    providerId: string,
    statusV2?: ProviderStatusV2,
    progress?: { completed: number; total: number }
  ): void
  runDoctorV2(): Promise<void>
  openPermissionSettings(kind: PermissionKind): Promise<PermissionStatus | undefined>
  browseCli(providerId?: string): Promise<string | null>
  setLocalePreference(locale: SettingsViewV2['locale']): Promise<void>
}

function unwrapUpdateResult(result: unknown): SettingsUpdateOutcome {
  if (result && typeof result === 'object' && 'view' in (result as Record<string, unknown>)) {
    const wrapped = result as {
      view: SettingsViewV2
      warnings?: Array<string | SettingsWarning>
      apiKey?: ApiKeySaveResult
    }
    return {
      view: wrapped.view,
      warnings: wrapped.warnings ?? [],
      ...(wrapped.apiKey ? { apiKey: wrapped.apiKey } : {})
    }
  }
  return { view: result as SettingsViewV2, warnings: [] }
}

let initStarted = false

/** A provider whose state is not known is asked about at most this often. */
const ASK_AGAIN_MS = 5 * 60_000
const ASK_AT_ONCE = 3
const askedAt = new Map<string, number>()

const known = (status: ProviderStatusV2 | undefined): boolean => status !== undefined && status.health !== 'unknown'

/** Worth asking about: a CLI (its sign-in is only known once asked), a saved key, or an address of one's own. */
function mayBeConnected(provider: ProviderDescriptor, settings: SettingsViewV2 | undefined): boolean {
  if (provider.kind === 'demo') return false
  if (provider.kind === 'cli') return true
  if (provider.id === 'openai-compatible') return Boolean(settings?.providers?.[provider.id]?.baseUrl)
  return (settings?.providerKeySource?.[provider.id]?.active ?? 'none') !== 'none'
}

export const useSetupStore = create<SetupStore>()((set, get) => ({
  settingsV2: undefined,
  settingsV2Hydrated: false,
  statusesV2: {},
  doctorV2: undefined,
  doctorV2Running: false,
  settingsWarnings: [],
  modelSpeeds: {},
  asking: 0,
  checkingProgress: undefined,

  async init() {
    if (initStarted && get().settingsV2Hydrated) return
    initStarted = true
    await get().refreshSettingsV2()
    void get().refreshStatusesV2()
  },

  async refreshSettingsV2() {
    try {
      const view = await getBridge().invoke('settings.getV2')
      set((state) => ({ settingsV2: view ?? state.settingsV2, settingsV2Hydrated: true }))
    } catch {
      // studio without v2 falls back to undefined; v1 screens still work.
      // Hydration still counts as settled so the shell stops waiting.
      set({ settingsV2Hydrated: true })
    }
  },

  async updateSettingsV2(input) {
    try {
      const result = await getBridge().invoke('settings.updateV2', input)
      const { view, warnings, apiKey } = unwrapUpdateResult(result)
      set((state) => ({
        settingsV2: view ?? state.settingsV2,
        settingsWarnings: warnings
      }))
      return { view, warnings, ...(apiKey ? { apiKey } : {}) }
    } catch {
      return { warnings: ['settings update failed'] }
    }
  },

  async refreshStatusesV2() {
    try {
      const list = await getBridge().invoke('providers.statusV2')
      set((state) => ({
        statusesV2: {
          ...state.statusesV2,
          // A provider the main process has not looked at since a change keeps what was last known of it.
          ...Object.fromEntries(
            list.filter((status) => known(status) || !known(state.statusesV2[status.providerId])).map((status) => [status.providerId, status])
          )
        }
      }))
    } catch {
      // best effort
    }
  },

  async checkProviderV2(providerId) {
    try {
      const status = await getBridge().invoke('providers.checkV2', providerId)
      set((state) => ({ statusesV2: { ...state.statusesV2, [providerId]: status } }))
      return status
    } catch {
      return undefined
    }
  },

  async refreshModelsV2(providerId) {
    try {
      const status = await getBridge().invoke('providers.refreshModelsV2', providerId)
      set((state) => ({ statusesV2: { ...state.statusesV2, [providerId]: status } }))
      return status
    } catch {
      return undefined
    }
  },

  async prepareModels(providers) {
    void getBridge()
      .invoke('app.getState')
      .then((state) => state?.modelSpeeds && set({ modelSpeeds: state.modelSpeeds }))
      .catch(() => undefined)
    // Another window may have changed them.
    await get().refreshSettingsV2()
    if (Object.keys(get().statusesV2).length === 0) await get().refreshStatusesV2()
    const now = Date.now()
    const waiting = providers.filter(
      (provider) =>
        !known(get().statusesV2[provider.id]) &&
        mayBeConnected(provider, get().settingsV2) &&
        now - (askedAt.get(provider.id) ?? 0) > ASK_AGAIN_MS
    )
    if (waiting.length === 0) return
    for (const provider of waiting) askedAt.set(provider.id, now)
    set((state) => ({ asking: state.asking + waiting.length }))
    const ask = async (): Promise<void> => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        await get().checkProviderV2(next.id)
        set((state) => ({ asking: state.asking - 1 }))
      }
    }
    await Promise.all(Array.from({ length: ASK_AT_ONCE }, ask))
  },

  async checkAllProvidersV2() {
    const total = Math.max(1, Object.keys(get().statusesV2).length)
    set({ checkingProgress: { completed: 0, total } })
    try {
      const list = await getBridge().invoke('providers.checkAllV2')
      set({
        statusesV2: Object.fromEntries(list.map((status) => [status.providerId, status])),
        checkingProgress: undefined
      })
    } catch (error) {
      set({ checkingProgress: undefined })
      throw error
    }
  },

  applyProviderStatusEvent(providerId, statusV2, progress) {
    set((state) => ({
      ...(statusV2
        ? { statusesV2: { ...state.statusesV2, [providerId]: statusV2 } }
        : {}),
      ...(progress && state.checkingProgress
        ? {
            checkingProgress:
              progress.completed >= progress.total ? undefined : progress
          }
        : {})
    }))
  },

  async runDoctorV2() {
    set({ doctorV2Running: true })
    try {
      const doctor = await getBridge().invoke('doctor.runV2')
      set({ doctorV2: doctor })
    } catch {
      // keep the previous report; the screen shows its empty state
    } finally {
      set({ doctorV2Running: false })
    }
  },

  async openPermissionSettings(kind) {
    try {
      const status = await getBridge().invoke('permissions.openSettings', kind)
      return status
    } catch {
      return undefined
    }
  },

  async browseCli(providerId) {
    try {
      return await getBridge().invoke('cli.browse', providerId)
    } catch {
      return null
    }
  },

  async setLocalePreference(locale) {
    await get().updateSettingsV2({ locale })
  }
}))
