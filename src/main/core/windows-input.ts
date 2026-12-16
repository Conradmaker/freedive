import type { Action } from '@shared/actions'
import type { OperationProgress } from '@shared/bridge'

export function requiresWindow(action: Action['type']): boolean {
  return ['click', 'double-click', 'right-click', 'move', 'drag', 'type', 'key', 'scroll'].includes(action)
}

/** Only send display-safe details to the operation title, never text or key names. */
export function operationDetails(action: Action): Pick<OperationProgress, 'point' | 'waitMs' | 'scroll'> {
  switch (action.type) {
    case 'click':
    case 'double-click':
    case 'right-click':
    case 'move':
      return { point: { x: action.x, y: action.y } }
    case 'drag':
      return { point: action.from }
    case 'scroll':
      return {
        scroll: { direction: action.direction, amount: action.amount },
        ...(action.x != null && action.y != null && { point: { x: action.x, y: action.y } })
      }
    case 'wait':
      return { waitMs: action.ms }
    default:
      return {}
  }
}
