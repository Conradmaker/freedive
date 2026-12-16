export type StudioPermissionSimulation = 'allow-all' | 'deny-all' | 'needed' | 'default'

interface StudioHandle {
  setPermissionSimulation?(mode: StudioPermissionSimulation): void
  resetStudioState?(): void
}

function studioHandle(): StudioHandle | undefined {
  if (typeof window === 'undefined') return undefined
  return (window as unknown as { __freediveStudio?: StudioHandle }).__freediveStudio
}

/** Studio-only permission simulation (TASK-27 D-11): fake not-determined → granted. */
export function simulateStudioPermissions(mode: StudioPermissionSimulation): Promise<void> {
  studioHandle()?.setPermissionSimulation?.(mode)
  return Promise.resolve()
}

export function resetStudioState(): void {
  studioHandle()?.resetStudioState?.()
  if (typeof window !== 'undefined') window.location.assign('/studio.html?fresh=1')
}

export const STUDIO_SCENARIOS = [
  { id: '', labelKey: 'scenarioDefault' },
  { id: 'approval', labelKey: 'scenarioApproval' },
  { id: 'complete', labelKey: 'scenarioComplete' },
  { id: 'partial', labelKey: 'scenarioPartial' },
  { id: 'error', labelKey: 'scenarioError' },
  { id: 'steer', labelKey: 'scenarioSteer' },
  { id: 'done-asked', labelKey: 'scenarioDoneAsked' },
  { id: 'done-unverified', labelKey: 'scenarioDoneUnverified' },
  { id: 'done-stopped', labelKey: 'scenarioDoneStopped' }
] as const

export function studioUrlWithScenario(scenario: string): string {
  const params = new URLSearchParams()
  if (scenario) params.set('scenario', scenario)
  if (typeof window !== 'undefined') {
    const current = new URLSearchParams(window.location.search)
    const locale = current.get('locale')
    const theme = current.get('theme')
    if (locale) params.set('locale', locale)
    if (theme) params.set('theme', theme)
  }
  const query = params.toString()
  return `/studio.html${query ? `?${query}` : ''}`
}

export function navigateStudioScenario(scenario: string): void {
  if (typeof window !== 'undefined') window.location.assign(studioUrlWithScenario(scenario))
}
