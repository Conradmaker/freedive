import type { ApprovalRequest } from '@shared/events'

const ACCELERATOR = 'CommandOrControl+Shift+Enter'

/** Bind one ordinary request by ID. A late key must never approve its replacement. */
export function bindApprovalShortcut(
  shortcuts: { register(key: string, run: () => void): boolean; unregister(key: string): void },
  platform: NodeJS.Platform,
  request: Pick<ApprovalRequest, 'id' | 'mcpProposal'>,
  approve: (id: string) => void
): (() => void) | undefined {
  if (platform === 'win32' || request.mcpProposal) return
  const { id } = request
  let bound = false
  try {
    bound = shortcuts.register(ACCELERATOR, () => {
      if (bound) approve(id)
    })
  } catch {
    return
  }
  if (!bound) return
  return () => {
    if (!bound) return
    bound = false
    shortcuts.unregister(ACCELERATOR)
  }
}
