import type { PlatformDriver } from './types'

/** What a driver can do beyond the few things every one can. */
type Ability = {
  [K in keyof PlatformDriver]-?: undefined extends PlatformDriver[K] ? (NonNullable<PlatformDriver[K]> extends (...args: never[]) => unknown ? K : never) : never
}[keyof PlatformDriver]

/**
 * Handed on by hand in two places, `linkTargets`, the row of `revealNamed` and `resolveApp` were forgotten: every bench had
 * them and the app did not (TASK-88). One that is missing here does not compile.
 */
const ABILITIES = {
  activateApp: true,
  activeApp: true,
  appBehindFreedive: true,
  appCalled: true,
  backgroundTarget: true,
  dispose: true,
  focusedField: true,
  focusElement: true,
  followedLink: true,
  frontWindowBounds: true,
  hasApp: true,
  installedApps: true,
  invalidateElements: true,
  isSecureFieldFocused: true,
  linkTargets: true,
  lockTarget: true,
  menuCommands: true,
  noteLink: true,
  pageLinks: true,
  allLinks: true,
  bringUp: true,
  placeNamed: true,
  placeNow: true,
  playing: true,
  pointerPosition: true,
  pressedInputs: true,
  pressElement: true,
  pressIfCovered: true,
  pressMenu: true,
  reachesElement: true,
  readPageNames: true,
  readPageText: true,
  readTexts: true,
  labelsNow: true,
  refreshActiveApp: true,
  refreshElements: true,
  refreshMenu: true,
  resolveApp: true,
  revealNamed: true,
  rowTexts: true,
  setElement: true,
  soundNow: true,
  visibleElements: true,
  windowsAt: true
} satisfies Record<Ability, true>

/** Everything this driver can do, with whatever it is asked. */
export function abilitiesOf(driver: PlatformDriver): Pick<PlatformDriver, Ability> {
  const own = driver as unknown as Record<string, (...given: unknown[]) => unknown>
  return Object.fromEntries(
    Object.keys(ABILITIES).flatMap((name) => (typeof own[name] === 'function' ? [[name, (...given: unknown[]) => own[name]!(...given)]] : []))
  )
}
