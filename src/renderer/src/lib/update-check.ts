import { useEffect, useRef } from 'react'
import { getBridge } from '../bridge'
import { useT } from '../i18n'
import { useAppStore } from '../store/app-store'

const CHECKED_KEY = 'freedive.updateCheckedAt'
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Asks GitHub once a day, only after you turn it on (Opensky UPD-1). It speaks up only for a new version; a failed
 * check stays quiet and the next hour tries again (UPD-6). The day is kept across restarts. With `install` on, a copy
 * that can replace itself fetches the new version too, and says so once it waits for the next quit.
 */
export function useDailyUpdateCheck(enabled: boolean, install = false): void {
  const t = useT()
  useEffect(() => {
    if (!enabled) return
    const tick = (): void => {
      if (Date.now() - Number(localStorage.getItem(CHECKED_KEY) ?? 0) < DAY_MS) return
      void useAppStore
        .getState()
        .checkUpdate()
        .then((update) => {
          if (update.status === 'failed') return
          localStorage.setItem(CHECKED_KEY, String(Date.now()))
          if (update.status !== 'available') return
          if (install && update.installable) void getBridge().invoke('updates.download')
          else useAppStore.getState().pushToast(t('settings', 'updatesToast', { version: update.version }))
        })
    }
    const first = setTimeout(tick, 10_000)
    const hourly = setInterval(tick, HOUR_MS)
    return () => {
      clearTimeout(first)
      clearInterval(hourly)
    }
  }, [enabled, install, t])

  const ready = useAppStore((state) => (typeof state.update === 'object' && state.update.status === 'ready' ? state.update.version : undefined))
  const told = useRef<string>(undefined)
  useEffect(() => {
    if (!ready || told.current === ready) return
    told.current = ready
    // Settings says it in its own row, and a notice would lie over the restart button.
    if (useAppStore.getState().screen !== 'settings') useAppStore.getState().pushToast(t('settings', 'updatesReady', { version: ready }))
  }, [ready, t])
}
