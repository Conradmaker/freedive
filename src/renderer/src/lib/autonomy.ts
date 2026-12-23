import type { ApprovalMode } from '@shared/events'

/** Up to which level a kind of action still asks. `always` is locked: it asks with full access too. */
export type AsksUpTo = 'ask' | 'risky-only' | 'always'

/** What Freedive does, with the level that lets it go ahead. tests/ui/autonomy.test.tsx holds each row against the engine's own rules. */
export const AUTONOMY = [
  { id: 'click', name: 'autonomyClick', asks: 'ask' },
  { id: 'write', name: 'autonomyWrite', asks: 'ask' },
  { id: 'open', name: 'autonomyOpen', asks: 'ask' },
  { id: 'send', name: 'autonomySend', asks: 'risky-only' },
  { id: 'terminal', name: 'autonomyTerminal', asks: 'risky-only' },
  { id: 'close', name: 'autonomyClose', asks: 'risky-only' },
  { id: 'delete', name: 'autonomyDelete', asks: 'always' },
  { id: 'pay', name: 'autonomyPay', asks: 'always' }
] as const satisfies ReadonlyArray<{ id: string; name: string; asks: AsksUpTo }>

export const asksFirst = (asks: AsksUpTo, mode: ApprovalMode): boolean => asks === 'always' || mode === 'ask' || (mode === 'risky-only' && asks === 'risky-only')
