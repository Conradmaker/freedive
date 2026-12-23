import { useAppStore } from '../store/app-store'

export const BUSY_PHASES: ReadonlySet<string> = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

/** A task is running: every step reads the brain anew, so it may not be changed under it. */
export function useRunBusy(): boolean {
  return useAppStore((state) => BUSY_PHASES.has(state.phase) || Boolean(state.pendingApproval))
}
