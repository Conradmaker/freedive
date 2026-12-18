import { useEffect } from 'react'
import { useT } from '../i18n'
import { useAppStore } from '../store/app-store'

const CHECKED_KEY = 'freedive.updateCheckedAt'
const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/**
 * Asks GitHub once a day, only after you turn it on (Opensky UPD-1). It speaks up only for a new version; a failed
 * check stays quiet and the next hour tries again (UPD-6). The day is kept across restarts.
 */
export function useDailyUpdateCheck(enabled: boolean): void {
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
          if (update.status === 'available') {
            useAppStore.getState().pushToast(t('settings', 'updatesToast', { version: update.version }))
          }
        })
    }
    const first = setTimeout(tick, 10_000)
    const hourly = setInterval(tick, HOUR_MS)
    return () => {
      clearTimeout(first)
      clearInterval(hourly)
    }
  }, [enabled, t])
}
