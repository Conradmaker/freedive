import type { FreediveBridge } from '@shared/bridge'
import { createStudioBridge, StudioBridge } from './studio'

let cached: FreediveBridge | undefined

/** Returns the Electron preload bridge, or the browser studio mock. */
export function getBridge(): FreediveBridge {
  if (cached) return cached
  const fromPreload = (window as unknown as { freedive?: FreediveBridge }).freedive
  if (fromPreload) {
    cached = fromPreload
    return cached
  }
  const studio = createStudioBridge()
  cached = studio as unknown as FreediveBridge
  ;(window as unknown as { __freediveStudio?: StudioBridge }).__freediveStudio = studio
  return cached
}

export function isStudioBridge(): boolean {
  return getBridge().kind === 'studio'
}

/** Test hook: swap the cached bridge (jsdom tests drive the studio/electron fakes). */
export function __setBridgeForTests(bridge: FreediveBridge | undefined): void {
  cached = bridge
}
