import type { Action } from '@shared/actions'
import type { ScreenElement } from './element-table'
import { assessAction } from './risk'
import { meaningPick, meaningRequest, type WordPick } from './word-pick'

/** The one listed control a part means, when a press of it needs nobody's approval. */
export function partPick<T extends ScreenElement>(part: string, elements: readonly T[] | null | undefined): WordPick<T> | undefined {
  if (!meaningRequest(part)) return undefined
  const picked = meaningPick(part, elements)
  if (!picked) return undefined
  return assessAction(partClick(picked.element)).risk === 'safe' ? picked : undefined
}

export function partClick(element: ScreenElement): Action {
  return { type: 'click', x: element.x, y: element.y, label: element.label }
}
