import type { PermissionStatus } from '@shared/bridge'

export interface PermissionSummary {
  /** denied | restricted — needs the user's action. */
  attention: PermissionStatus[]
  /** not-determined — never requested yet (kept separate from attention). */
  notDetermined: PermissionStatus[]
  granted: PermissionStatus[]
}

export function summarizePermissions(permissions: PermissionStatus[]): PermissionSummary {
  return {
    attention: permissions.filter(
      (permission) => permission.status === 'denied' || permission.status === 'restricted'
    ),
    notDetermined: permissions.filter((permission) => permission.status === 'not-determined'),
    granted: permissions.filter((permission) => permission.status === 'granted')
  }
}
