import type {
  DoctorReportV2,
  PermissionKind,
  PermissionStatus,
  SettingsUpdateInputV2,
  SettingsViewV2
} from '@shared/bridge'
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
  /** Wizard step lives here so leaving and returning to onboarding keeps position. */
  onboardingStep: number
  /** Progressive counter for checkAllV2 events. */
  checkingProgress?: { completed: number; total: number }
  init(): Promise<void>
  refreshSettingsV2(): Promise<void>
  updateSettingsV2(input: SettingsUpdateInputV2): Promise<SettingsUpdateOutcome>
  refreshStatusesV2(): Promise<void>
  checkProviderV2(providerId: string): Promise<ProviderStatusV2 | undefined>
  refreshModelsV2(providerId: string): Promise<ProviderStatusV2 | undefined>
  checkAllProvidersV2(): Promise<void>
  applyProviderStatusEvent(
    providerId: string,
    statusV2?: ProviderStatusV2,
    progress?: { completed: number; total: number }
  ): void
  setOnboardingStep(step: number): void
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

export const useSetupStore = create<SetupStore>()((set, get) => ({
  settingsV2: undefined,
  settingsV2Hydrated: false,
  statusesV2: {},
  doctorV2: undefined,
  doctorV2Running: false,
  settingsWarnings: [],
  onboardingStep: 0,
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
      set({ settingsV2: view, settingsV2Hydrated: true })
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
          ...Object.fromEntries(list.map((status) => [status.providerId, status]))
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

  setOnboardingStep(step) {
    set({ onboardingStep: Math.max(0, Math.min(1, Math.floor(step))) })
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
