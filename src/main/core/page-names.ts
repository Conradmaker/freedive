import { cleanAxLabel, type ScreenElement } from './element-table'
import { sanitizePromptValue } from './prompt'
import { assessAction } from './risk'
import { accounted, contentWords } from './said-words'
import { sameUnit, units } from './ui-words'

/**
 * What a web page has out of view, by name (TASK-57 wave 7). The list of controls holds what is on screen, so on eight
 * sites nobody had tuned for, the model scrolled and looked two to four times for "Releases" or guessed "Next" where the
 * page says "51-100". With the names, `click{label}` scrolls there and clicks in the same step.
 */
export interface PageName {
  label: string
  role: string
  /** Several places are called this: known to be there, not offered. */
  several?: true
}

/** Names sent at most, and how many of them for what the request says. */
const LISTED = 60
const RELEVANT = 30
/** A name of a place or a button, not a headline. */
const SHORT = 26

const key = (label: string): string => label.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/** As the helper gives them: `[{label, role, places}]`. One name for several places says nothing about which. */
export function pageNames(raw: unknown): PageName[] {
  if (!Array.isArray(raw)) return []
  const out: PageName[] = []
  for (const item of raw as Array<{ label?: unknown; role?: unknown; places?: unknown } | null>) {
    if (!item || typeof item.label !== 'string' || typeof item.role !== 'string') continue
    const label = cleanAxLabel(item.label.slice(0, 80))
    if (key(label) !== '') out.push({ label, role: item.role, ...(typeof item.places === 'number' && item.places > 1 ? { several: true as const } : {}) })
  }
  return out
}

/** How much of the request this name is about; a word of another language counts by its meaning. */
function nearness(label: string, words: readonly string[], asked: ReturnType<typeof units>): number {
  const own = contentWords(label)
  const run = own.join(' ')
  const names = units(label)
  return words.filter((word) => accounted(word, own, run)).length + asked.filter((unit) => names.some((name) => sameUnit(unit, name))).length
}

function askedFor(text: string): [string[], ReturnType<typeof units>] {
  return [contentWords(text), units(text).filter((unit) => unit.means || unit.word.length > 1)]
}

/** The helper stops at 1,500 names: of a page with more it cannot be said that a name was not there. */
const WHOLE = 1400

/** Not on the page when its names were read: whatever is called this now came with the click since then. */
export function isNewOnPage(label: string, names: readonly PageName[] | null): boolean {
  return names !== null && names.length > 0 && names.length < WHOLE && !names.some((name) => key(name.label) === key(label))
}

/** Something on the page, in view or not, is called what the request says. */
export function pageSpeaksOf(text: string, names: readonly PageName[], onScreen: readonly { label: string }[]): boolean {
  const [words, asked] = askedFor(text)
  return [...onScreen, ...names].some((one) => nearness(one.label, words, asked) > 0)
}

/** The names out of view worth telling the model: what the request is about, then the short ones from both ends of the page. */
export function elsewhereOnPage(names: readonly PageName[] | null | undefined, onScreen: readonly Pick<ScreenElement, 'label'>[], text: string): string[] {
  const seen = new Set(onScreen.map((element) => key(element.label)))
  const listed = (names ?? []).filter((name) => {
    if (name.several) return false
    const own = key(name.label)
    // What deletes, sends or pays is looked at first, so it is not offered here.
    if (seen.has(own) || assessAction({ type: 'click', x: 0, y: 0, label: name.label }).risk !== 'safe') return false
    seen.add(own)
    return true
  })
  const [words, asked] = askedFor(text)
  const near = listed.map((name) => ({ name, near: nearness(name.label, words, asked) })).filter((entry) => entry.near > 0)
  const chosen = new Set(near.sort((a, b) => b.near - a.near).slice(0, RELEVANT).map((entry) => entry.name))
  const short = listed.filter((name) => !chosen.has(name) && [...name.label].length <= SHORT)
  const room = LISTED - chosen.size
  for (const name of short.length <= room ? short : [...short.slice(0, Math.ceil(room / 2)), ...short.slice(-Math.floor(room / 2))]) chosen.add(name)
  return listed.filter((name) => chosen.has(name)).map((name) => sanitizePromptValue(name.label, 80))
}
