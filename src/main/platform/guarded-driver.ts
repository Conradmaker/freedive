import { abilitiesOf } from './abilities'
import type { PlatformDriver } from './types'

export interface EscapeGuardHooks {
  suppress: () => void
  restore: () => void
}

/**
 * Wraps a `PlatformDriver` so synthetic Escape keys sent by the agent never trigger
 * Freedive's own global Escape stop shortcut, while forwarding EVERY optional
 * platform capability (`refreshElements`, `pressElement`, `focusElement`,
 * `focusedField`, `activateApp`, `frontWindowBounds`, `invalidateElements`, `dispose`, etc.).
 */
export function wrapDriverWithEscapeGuard(
  driver: PlatformDriver,
  hooks: EscapeGuardHooks
): PlatformDriver {
  return {
    id: driver.id,
    label: driver.label,
    available: driver.available,
    ...(driver.unavailableReason !== undefined ? { unavailableReason: driver.unavailableReason } : {}),
    execute: async (action, ctx) => {
      const pressesEscape =
        !ctx.dryRun &&
        action.type === 'key' &&
        action.keys.some((k) => k.toLowerCase() === 'escape' || k.toLowerCase() === 'esc')
      if (!pressesEscape) return driver.execute(action, ctx)
      hooks.suppress()
      try {
        return await driver.execute(action, ctx)
      } finally {
        hooks.restore()
      }
    },
    releaseKeys: (signal) => driver.releaseKeys(signal),
    ...abilitiesOf(driver)
  }
}
