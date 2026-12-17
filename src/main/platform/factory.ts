import { DryRunDriver } from './dry-run'
import { LinuxDriver } from './linux'
import { MacOsDriver } from './macos'
import { WindowsDriver } from './windows'
import type { PlatformDriver } from './types'

export type SupportedPlatform = 'macos' | 'windows' | 'linux'

export function currentPlatform(): SupportedPlatform {
  if (process.platform === 'darwin') return 'macos'
  if (process.platform === 'win32') return 'windows'
  return 'linux'
}

class DryRunFallback extends DryRunDriver {
  constructor(label: string) {
    super('dry-run-forced', label)
  }
}

export function createPlatformDriver(
  platform: SupportedPlatform = currentPlatform(),
  env: Record<string, string | undefined> = process.env,
  dipToScreen?: (point: { x: number; y: number }) => { x: number; y: number }
): PlatformDriver {
  if (env['FREEDIVE_FORCE_DRY_RUN'] === '1') {
    return new DryRunFallback('Forced dry-run input via FREEDIVE_FORCE_DRY_RUN=1')
  }
  if (platform === 'macos') return new MacOsDriver()
  if (platform === 'windows') return new WindowsDriver(dipToScreen)
  return new LinuxDriver()
}
