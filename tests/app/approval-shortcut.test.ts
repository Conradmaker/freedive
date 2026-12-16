import { expect, it, vi } from 'vitest'
import { bindApprovalShortcut } from '../../src/main/app/approval-shortcut'

it.each(['win32', 'linux', 'darwin'] as const)('never registers global approval for a proposal on %s', os => {
  const shortcuts = { register: vi.fn(() => true), unregister: vi.fn() }
  bindApprovalShortcut(shortcuts, os, { id: 'proposal', mcpProposal: true }, vi.fn())
  if (os === 'win32') bindApprovalShortcut(shortcuts, os, { id: 'ordinary' }, vi.fn())
  expect(shortcuts.register).not.toHaveBeenCalled()
})

it.each(['linux', 'darwin'] as const)('releases only the current approval shortcut on %s', os => {
  const register = vi.fn((_key: string, _run: () => void) => true)
  const shortcuts = { register, unregister: vi.fn() }
  const respond = vi.fn()
  const release = bindApprovalShortcut(shortcuts, os, { id: 'current' }, respond)
  const callback = register.mock.calls[0]![1]
  callback()
  release?.()
  release?.()
  callback()
  expect(respond).toHaveBeenCalledExactlyOnceWith('current')
  expect(shortcuts.unregister).toHaveBeenCalledExactlyOnceWith('CommandOrControl+Shift+Enter')
  register.mockReturnValueOnce(false)
  bindApprovalShortcut(shortcuts, os, { id: 'next' }, respond)?.()
  expect(shortcuts.unregister).toHaveBeenCalledTimes(1)
})
