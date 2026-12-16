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

/**
 * One shared permission-count sentence for onboarding, readiness and Drive
 * preflight (TASK-27 D-08): attention = denied|restricted only, not-determined
 * is reported separately as "not asked yet".
 */
export function permissionSummaryText(
  permissions: PermissionStatus[],
  t: (ns: 'onboarding' | 'common', key: string, params?: Record<string, string | number>) => string
): string {
  const summary = summarizePermissions(permissions)
  const parts: string[] = []
  if (summary.attention.length > 0) {
    parts.push(t('onboarding', 'deniedCount', { count: summary.attention.length }))
  }
  if (summary.notDetermined.length > 0) {
    parts.push(t('onboarding', 'notDeterminedCount', { count: summary.notDetermined.length }))
  }
  if (parts.length === 0) return t('onboarding', 'allGranted')
  return parts.join(' · ')
}

export function permissionAttentionLabel(
  permissions: PermissionStatus[],
  t: (ns: 'onboarding' | 'common', key: string, params?: Record<string, string | number>) => string
): string {
  const summary = summarizePermissions(permissions)
  const parts: string[] = []
  if (summary.attention.length > 0) {
    parts.push(t('onboarding', 'deniedCount', { count: summary.attention.length }))
  }
  if (summary.notDetermined.length > 0) {
    parts.push(t('onboarding', 'notDeterminedCount', { count: summary.notDetermined.length }))
  }
  return parts.join(' · ')
}
