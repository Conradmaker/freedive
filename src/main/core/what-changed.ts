import type { ScreenElement } from './element-table'

/**
 * What the step before did, read off the two lists of controls (open-skydive/Freefall #2887 measured it: fewer steps and
 * more of them right). The brain sees one picture at a time and otherwise has to guess what is new on it. Only names from
 * the list it is sent anyway: nothing else about the window goes along.
 */

type Listed = Pick<ScreenElement, 'role' | 'label' | 'on' | 'value' | 'disabled'>

const NAMES_MAX = 8
const nameOf = (element: Listed): string => element.label.replace(/\s+/g, ' ').trim()
const keyOf = (element: Listed): string => `${element.role.toLowerCase()}:${nameOf(element).toLowerCase()}`
const stateOf = (element: Listed): string => [element.on === undefined ? '' : element.on ? 'on' : 'off', element.value ?? '', element.disabled ? 'disabled' : ''].filter(Boolean).join(', ')

const some = (names: readonly string[]): string => {
  const own = [...new Set(names)]
  return `${own.slice(0, NAMES_MAX).join(', ')}${own.length > NAMES_MAX ? ` and ${own.length - NAMES_MAX} more` : ''}`
}

export const NOTHING_LISTED = 'nothing in the list of controls'

/** One line for the brain, or undefined when nothing can be said. `clean` makes a name from the screen safe to quote. */
export function whatChanged(before: readonly Listed[] | undefined, now: readonly Listed[] | undefined, clean: (name: string) => string): string | undefined {
  if (!before || !now || before.length === 0 || now.length === 0) return undefined
  const quoted = (element: Listed): string => `"${clean(nameOf(element))}"`
  const was = new Map(before.map((element) => [keyOf(element), element]))
  const is = new Map(now.map((element) => [keyOf(element), element]))
  const added = [...is].filter(([key]) => !was.has(key)).map(([, element]) => element)
  const gone = [...was].filter(([key]) => !is.has(key)).map(([, element]) => element)
  // Another page or window: its list says all there is to say.
  if (is.size - added.length < Math.min(was.size, is.size) / 2) return undefined
  const turned = [...is].flatMap(([key, element]) => {
    const old = was.get(key)
    if (!old || stateOf(old) === stateOf(element)) return []
    return [`${quoted(element)} is now ${clean(stateOf(element)) || 'enabled'}${stateOf(old) ? ` (was ${clean(stateOf(old))})` : ''}`]
  })
  const parts = [
    ...(added.length > 0 ? [`new: ${some(added.map(quoted))}`] : []),
    ...(gone.length > 0 ? [`gone: ${some(gone.map(quoted))}`] : []),
    ...(turned.length > 0 ? [some(turned)] : [])
  ]
  return parts.length > 0 ? parts.join('; ') : NOTHING_LISTED
}
