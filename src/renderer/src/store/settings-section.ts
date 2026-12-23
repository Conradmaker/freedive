import { create } from 'zustand'
import { useAppStore } from './app-store'

export type SectionId = 'general' | 'speed' | 'voice' | 'safety' | 'privacy' | 'shortcuts' | 'advanced'

/** The open Settings section, shared by the sidebar nav and the page. */
export const useSection = create<{ section: SectionId }>(() => ({ section: 'general' }))

/** Open Settings at one section, e.g. from an error that a setting can fix. */
export function openSettings(section: SectionId): void {
  useSection.setState({ section })
  useAppStore.getState().setScreen('settings')
}
