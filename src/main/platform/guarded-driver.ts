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
    ...(driver.pointerPosition ? { pointerPosition: () => driver.pointerPosition!() } : {}),
    ...(driver.pressedInputs ? { pressedInputs: () => driver.pressedInputs!() } : {}),
    ...(driver.isSecureFieldFocused
      ? { isSecureFieldFocused: () => driver.isSecureFieldFocused!() }
      : {}),
    ...(driver.focusedField ? { focusedField: () => driver.focusedField!() } : {}),
    ...(driver.activeApp ? { activeApp: () => driver.activeApp!() } : {}),
    ...(driver.refreshActiveApp ? { refreshActiveApp: () => driver.refreshActiveApp!() } : {}),
    ...(driver.frontWindowBounds ? { frontWindowBounds: () => driver.frontWindowBounds!() } : {}),
    ...(driver.appBehindFreedive ? { appBehindFreedive: () => driver.appBehindFreedive!() } : {}),
    ...(driver.lockTarget ? { lockTarget: (on) => driver.lockTarget!(on) } : {}),
    ...(driver.backgroundTarget ? { backgroundTarget: () => driver.backgroundTarget!() } : {}),
    ...(driver.visibleElements ? { visibleElements: (b) => driver.visibleElements!(b) } : {}),
    ...(driver.refreshElements ? { refreshElements: (b) => driver.refreshElements!(b) } : {}),
    ...(driver.invalidateElements ? { invalidateElements: () => driver.invalidateElements!() } : {}),
    ...(driver.pressElement ? { pressElement: (h) => driver.pressElement!(h) } : {}),
    ...(driver.pressIfCovered ? { pressIfCovered: (h) => driver.pressIfCovered!(h) } : {}),
    ...(driver.noteLink && driver.followedLink ? { noteLink: (h) => driver.noteLink!(h), followedLink: (h) => driver.followedLink!(h) } : {}),
    ...(driver.readPageNames ? { readPageNames: () => driver.readPageNames!() } : {}),
    ...(driver.readPageText ? { readPageText: () => driver.readPageText!() } : {}),
    ...(driver.readTexts ? { readTexts: () => driver.readTexts!() } : {}),
    ...(driver.revealNamed ? { revealNamed: (label, bounds) => driver.revealNamed!(label, bounds) } : {}),
    ...(driver.placeNamed ? { placeNamed: (label, bounds) => driver.placeNamed!(label, bounds) } : {}),
    ...(driver.placeNow ? { placeNow: (handle, bounds) => driver.placeNow!(handle, bounds) } : {}),
    ...(driver.reachesElement ? { reachesElement: (handle) => driver.reachesElement!(handle) } : {}),
    ...(driver.focusElement ? { focusElement: (h) => driver.focusElement!(h) } : {}),
    ...(driver.setElement ? { setElement: (h, value) => driver.setElement!(h, value) } : {}),
    ...(driver.menuCommands ? { menuCommands: () => driver.menuCommands!() } : {}),
    ...(driver.refreshMenu ? { refreshMenu: () => driver.refreshMenu!() } : {}),
    ...(driver.pressMenu ? { pressMenu: (path) => driver.pressMenu!(path) } : {}),
    ...(driver.hasApp ? { hasApp: (name) => driver.hasApp!(name) } : {}),
    ...(driver.installedApps ? { installedApps: () => driver.installedApps!() } : {}),
    ...(driver.playing ? { playing: (ignore) => driver.playing!(ignore) } : {}),
    ...(driver.windowsAt ? { windowsAt: (points, ignore) => driver.windowsAt!(points, ignore) } : {}),
    ...(driver.activateApp ? { activateApp: (name) => driver.activateApp!(name) } : {}),
    ...(driver.dispose ? { dispose: () => driver.dispose!() } : {}),
    ...(driver.resolveApp ? { resolveApp: (q, askRunning) => driver.resolveApp!(q, askRunning) } : {})
  }
}
