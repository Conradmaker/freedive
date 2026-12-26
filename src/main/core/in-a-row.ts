import type { Everyday } from './everyday-asks'
import type { LocalCommand } from './local-commands'
import { aboutIt } from './said-again'

// "첫 번째 영상 열어 줘", "전체 화면으로", "소리 좀 줄여 줘": said one after the other, faster than a page can come. Each of them
// is a request of its own, so each is done when the one before it is, and none takes the place of another. Only what is said
// about the one before ("아니 세 번째 거", "취소"), or can only be meant in its place ("두 번째 거", "세 번째 거"), changes it (TASK-99).

/** A request that needs no brain, as far as it is not done: its words, and the step it comes to when that is known. */
export interface Undone {
  said: string
  local: LocalCommand | null
}

/**
 * Where a new request goes. `behind`: it is done after it. `instead`: only the new one is wanted. `joined`: it says how the one
 * before was meant. `dropped`: that one is not wanted any more, and nothing else is. `once`: it is being done already.
 */
export type Place = 'behind' | 'instead' | 'joined' | 'dropped' | 'once'

/** Of these the last one said counts: nobody wants two places in a list one after the other, or two orders of it. */
const ONE_OF = new Set<Everyday['ask']>(['item', 'sort', 'to-time', 'speed', 'volume-to', 'folder', 'pane', 'tab'])
/** Said twice they are done twice. All else is as it should be once it is done, or is turned back by the second time. */
const ADDS_UP = new Set<Everyday['ask']>([
  'volume', 'brightness', 'zoom', 'scroll', 'seek', 'faster', 'slower', 'next', 'previous', 'next-page', 'previous-page', 'back', 'next-tab', 'previous-tab',
  'new-tab', 'reopen-tab', 'close-tab', 'next-message', 'next-unread', 'undo', 'redo', 'duplicate', 'paste', 'line', 'new', 'new-window', 'parent-folder', 'archive', 'trash', 'junk'
])

const plain = (said: string): string => said.toLowerCase().replace(/[\s.,!?…。、，！？।]+/gu, '')
const deeds = (one: Undone): string | undefined => one.local?.actions.length ? JSON.stringify(one.local.actions) : undefined

/** `undone`: the last one that is not done yet; undefined when all that was said before is done. */
export function placeInRow(next: Undone, undone: Undone | undefined): Place {
  if (!undone) return 'behind'
  const about = aboutIt(next.said)
  if (about) return about === 'not' ? 'dropped' : about === 'again' ? 'once' : 'joined'
  const [asked, before] = [next.local?.asked?.ask, undone.local?.asked?.ask]
  const same = plain(next.said) === plain(undone.said) || (deeds(next) !== undefined && deeds(next) === deeds(undone))
  if (same) return asked && ADDS_UP.has(asked) ? 'behind' : next.local?.actions.some((action) => action.type === 'type') ? 'behind' : 'once'
  return asked !== undefined && asked === before && ONE_OF.has(asked) ? 'instead' : 'behind'
}
