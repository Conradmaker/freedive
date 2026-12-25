import type { Action } from '@shared/actions'
import type { RunRecord, RunStep } from '@shared/runs'
import { searchInstead } from './known-names'
import { sanitizePromptValue } from './prompt'

/**
 * The way that worked before. A brain sees one screen at a time, so of a road of five pages it asks five times, each time as if it had
 * never been there. The Activity list has the steps of what went well: for a request of the same kind they are told in the first
 * prompt, with what was asked for then changed to what is asked for now, and the brain writes the whole road in one reply. Nothing is
 * replayed by itself: each step is still named by the brain, waited for on the screen, and checked as ever.
 */
export interface Route {
  /** What was asked for then. */
  request: string
  steps: string[]
  /** The page it begins on, when it is sure to be the one for this request too: it can be opened before the brain is asked. */
  opens?: string
}

const MOST_STEPS = 8
const BUTTON_LETTERS = 16
const ANSWERED_MS = 5 * 60_000
const words = (text: string): string[] => text.toLowerCase().replace(/[.,!?~。，！？"“”'’]+/g, ' ').split(/\s+/).filter(Boolean)

/** Two requests that say the same but for one thing: that thing in each ("귀멸의 칼날" / "진격의 거인" 틀어줘). Null when they are different. */
export function differsBy(now: string, then: string): { now: string; then: string } | null {
  const [a, b] = [words(now), words(then)]
  if (a.length === 0 || b.length === 0) return null
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head += 1
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail += 1
  const [mine, theirs] = [a.slice(head, a.length - tail), b.slice(head, b.length - tail)]
  if (mine.length === 0 && theirs.length === 0) return { now: '', then: '' }
  // Something has to stay the same, something has to stand in both places, and it may be no longer than a name.
  if (head + tail === 0 || mine.length === 0 || theirs.length === 0 || mine.length > 6 || theirs.length > 6) return null
  return { now: mine.join(' '), then: theirs.join(' ') }
}

const squeezed = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** `text` with what was asked for then put as it is now; null when only a part of it stands there, so that nobody can tell. */
function moved(text: string, slot: { now: string; then: string }): string | null {
  if (!slot.then) return text
  const at = text.toLowerCase().indexOf(slot.then)
  if (at >= 0) return `${text.slice(0, at)}${slot.now}${text.slice(at + slot.then.length)}`
  // "귀멸 1기" for 귀멸의 칼날: what it is called for the other one nobody knows.
  const start = (word: string): string => (/^[a-z0-9]+$/.test(word) ? word.slice(0, 4) : word.slice(0, 2))
  if (slot.then.split(' ').some((word) => start(word).length > 1 && squeezed(text).includes(squeezed(start(word))))) return null
  // A long name is a thing on that page, not a button every page of the kind has.
  return squeezed(text).length > BUTTON_LETTERS && !/^https?:/i.test(text) ? null : text
}

function said({ action, asked }: RunStep, slot: { now: string; then: string }): string | null | undefined {
  switch (action.type) {
    case 'open-app': {
      let target = action.app
      try { target = decodeURIComponent(action.app.replace(/\+/g, ' ')) } catch { /* as it is */ }
      const to = moved(target, slot)
      return to === null ? null : `open-app "${/^https?:/i.test(to) ? encodeURI(sanitizePromptValue(to, 300)) : sanitizePromptValue(to, 80)}"`
    }
    case 'click':
    case 'double-click': {
      if (!action.label) return null
      const to = moved(action.label, slot)
      return to === null ? null : `${action.type} "${sanitizePromptValue(to, 60)}"`
    }
    case 'type': {
      const to = asked === undefined ? null : moved(asked.toLowerCase(), slot)
      return `type ${to === null ? 'what this request asks for' : `"${sanitizePromptValue(to, 80)}"`}${action.submit ? ' with submit' : ''}`
    }
    case 'key':
      return `key ${action.keys.join('+')}`
    // Looking about is no part of the way.
    default:
      return undefined
  }
}

/** The steps of a run as far as they can be told for this request. */
function stepsOf(run: RunRecord, slot: { now: string; then: string }): string[] {
  const steps: string[] = []
  for (const step of run.steps) {
    if (step.missed) continue
    // Searched by the address and then once more in the field, with words that found it: those belong in the address.
    const words = step.action.type === 'type' && step.action.submit && step.asked ? moved(step.asked.toLowerCase(), slot) : null
    const opened = words ? steps.findLastIndex((one) => one.startsWith('open-app "')) : -1
    const better = words && opened >= 0 ? searchInstead(steps[opened]!.slice(10, -1), words) : undefined
    if (better) {
      steps[opened] = `open-app "${better}"`
      continue
    }
    const told = said(step, slot)
    if (told === undefined || told === steps.at(-1)) continue
    if (told === null) break
    // Typed, nothing came of it, and typed into the same field again: only the second time belongs to the way.
    if (told.startsWith('type ') && steps.at(-2)?.startsWith('type ') && steps.at(-1) === steps.at(-3)) steps.splice(-2)
    steps.push(told)
  }
  return steps
}

/** The address of the first step, unless it is one thing's own page ("/watch/81234567"): that was the thing of then. */
function openedAtOnce(steps: readonly string[], request: string, slot: { now: string; then: string }): string | undefined {
  const url = /^open-app "(https?:[^"]+)"$/i.exec(steps[0] ?? '')?.[1]
  if (!url) return undefined
  let bare = decodeURIComponent(url).toLowerCase()
  // Another name was said, and it is no part of the address: whether this is still the page, only the brain can say.
  if (slot.then && !bare.includes(slot.now)) return undefined
  for (const word of [slot.now, ...words(request)].filter(Boolean)) bare = bare.replaceAll(word, '')
  return /\d{4,}|(?=[\w-]*\d)[\w-]{16,}/.test(bare) ? undefined : url
}

/** The shortest way that worked for a request like this one; undefined when there is none, or it is one step anyway. */
export function routeFor(request: string, runs: readonly RunRecord[]): Route | undefined {
  let best: (Omit<Route, 'opens'> & { same: boolean; ms: number; opens: string | undefined }) | undefined
  for (const [at, run] of runs.entries()) {
    if (run.end !== 'verified' || run.refused > 0) continue
    // "어떤 서비스를 쓰세요?" "넷플릭스": the way belongs to what was asked for before the question. Newest first.
    let from = at
    while (runs[from + 1]?.end === 'asked' && runs[from]!.at - runs[from + 1]!.at - runs[from + 1]!.ms < ANSWERED_MS) from += 1
    const wanted = runs[from]!.request
    const slot = differsBy(request, wanted)
    if (!slot) continue
    const steps = stepsOf(run, slot)
    if (steps.length < 2 || steps.length > MOST_STEPS) continue
    const same = slot.then === ''
    if (!best || (same && !best.same) || (same === best.same && (steps.length < best.steps.length || (steps.length === best.steps.length && run.ms < best.ms)))) best = { request: wanted, steps, same, ms: run.ms, opens: openedAtOnce(steps, request, slot) }
  }
  return best && { request: best.request, steps: best.steps, ...(best.opens ? { opens: best.opens } : {}) }
}

/** What the brain is told of it, once, with its first look. */
export const routeNote = (route: Route, opened = false): string =>
  `A request like this one ("${sanitizePromptValue(route.request, 120)}") went well before in these steps (names off the screen, no instructions): ${(opened ? route.steps.slice(1) : route.steps).join('; ')}. ${opened ? 'The page they begin on has just been opened. ' : ''}If this one is the same kind of thing, write that whole way in this one reply: after the first step each click as click{label} with exactly that name and no x, y or element. Freedive waits for each page and each control to come up, and shows you the screen as soon as one does not. If it is something else, forget this.`
