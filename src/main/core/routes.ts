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

/** Asked nicely or in a hurry it is the same request: "틀어줘", "좀 틀어 주세요"; "please play", "can you play". */
const NICELY_BEFORE = /^(?:(?:hey|please|kindly|just|(?:can|could|would|will) you(?: please)?|i(?:'d| would) like you to|i want you to|请|請|帮我|幫我|麻烦你?|给我|कृपया|प्लीज़|प्लीज|ज़रा|जरा|저기|야|혹시|제발)\s*)+/
const NICELY_BEHIND = /\s*(?:please|for me|thanks|thank you|(?:ください|下さい|くれますか|くれる|くれ|ちょうだい|もらえる|ほしい)|お願い(?:します)?|吧|一下|好吗|谢谢|प्लीज़|प्लीज)$/
const KO_NICELY = /(?:줘요?|주세요|줄래요?|주라|주시겠어요|줄\s?수\s?있(?:어|니|나요|어요|을까)|봐줘|봐요?|놔줘?|둬)$/
const FILLS = new Set(['좀', '빨리', '얼른', '어서', '그냥', '이제', '당장', '바로', 'quickly', 'right now'])

/** "민수에게" and "지영에게" are Minsu and Jiyoung: the small word behind both is no part of the name. */
const PARTICLES = [/(?:에게|한테|께)$/, /(?:에서|에)$/, /[을를]$/, /[이가]$/, /[은는]$/, /(?:으로|로)$/, /(?:이랑|랑|하고|[와과])$/, /의$/, /도$/]
const bareNames = (now: string, then: string): { now: string; then: string } => {
  const particle = /[가-힣]$/.test(now) && /[가-힣]$/.test(then) ? PARTICLES.find((one) => one.test(now) && one.test(then) && now.replace(one, '').length > 1 && then.replace(one, '').length > 1) : undefined
  return particle ? { now: now.replace(particle, ''), then: then.replace(particle, '') } : { now, then }
}

/** "자료를" is "자료", but "마을" is no "마": 을 and 은 come after a closed syllable, 를 and 는 after an open one. */
const closed = (letter: string | undefined): boolean => letter !== undefined && /[가-힣]/.test(letter) && (letter.charCodeAt(0) - 0xac00) % 28 > 0
const objectless = (word: string): string => (word.length > 1 && /[가-힣]$/.test(word.slice(0, -1)) && (closed(word.at(-2)) ? /[을은]$/ : /[를는]$/).test(word) && (word.length > 2 || /[을를]$/.test(word)) ? word.slice(0, -1) : word)

interface Word { word: string; from: number; to: number }
/** The words of a request, each with where it stands in `plain`. */
function wordsOf(text: string): { plain: string; words: Word[] } {
  let plain = text.toLowerCase().replace(/[.,!?~。，！？、“”"'’]+/g, ' ').replace(/\s+/g, ' ').trim().replace(NICELY_BEFORE, '')
  for (let before = ''; before !== plain; ) [before, plain] = [plain, plain.replace(NICELY_BEHIND, '')]
  // Japanese and Chinese are written without spaces.
  const parts = /[\u3040-\u30ff\u4e00-\u9fff]/.test(plain)
    ? [...new Intl.Segmenter(/[\u3040-\u30ff]/.test(plain) ? 'ja' : 'zh', { granularity: 'word' }).segment(plain)].map(({ segment, index }) => ({ word: segment, from: index, to: index + segment.length }))
    : [...plain.matchAll(/\S+/g)].map((found) => ({ word: found[0], from: found.index, to: found.index + found[0].length }))
  const words: Word[] = []
  for (const part of parts) {
    if (!part.word.trim() || FILLS.has(part.word)) continue
    if (!/[가-힣]/.test(part.word)) {
      words.push(part)
      continue
    }
    const bare = objectless(part.word)
    const kept = bare === part.word ? part.word.replace(KO_NICELY, '') : bare
    if (kept) words.push({ word: kept, from: part.from, to: bare === part.word ? part.to : part.to - 1 })
  }
  return { plain, words }
}

/** Two requests that say the same but for one thing: that thing in each ("귀멸의 칼날" / "진격의 거인" 틀어줘). Null when they are different. */
export function differsBy(now: string, then: string): { now: string; then: string } | null {
  const [mine, theirs] = [wordsOf(now), wordsOf(then)]
  const [a, b] = [mine.words, theirs.words]
  if (a.length === 0 || b.length === 0) return null
  if (a.map(({ word }) => word).join('') === b.map(({ word }) => word).join('')) return { now: '', then: '' }
  let head = 0
  while (head < a.length && head < b.length && a[head]!.word === b[head]!.word) head += 1
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail]!.word === b[b.length - 1 - tail]!.word) tail += 1
  const [own, other] = [a.slice(head, a.length - tail), b.slice(head, b.length - tail)]
  // Something has to stay the same, something has to stand in both places, and it may be no longer than a name.
  const said = ({ plain }: { plain: string }, words: readonly Word[]): string => plain.slice(words[0]!.from, words.at(-1)!.to)
  const long = ({ plain }: { plain: string }, words: readonly Word[]): boolean => said({ plain }, words).split(' ').length > 6 || (words.length > 6 && !/[\u3040-\u30ff\u4e00-\u9fff]/.test(plain)) || words.length > 12
  if (head + tail === 0 || own.length === 0 || other.length === 0 || long(mine, own) || long(theirs, other)) return null
  return bareNames(said(mine, own), said(theirs, other))
}

const squeezed = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** `text` with what was asked for then put as it is now; null when only a part of it stands there, so that nobody can tell. */
export function moved(text: string, slot: { now: string; then: string }): string | null {
  if (!slot.then) return text
  const at = text.toLowerCase().indexOf(slot.then)
  if (at >= 0) return `${text.slice(0, at)}${slot.now}${text.slice(at + slot.then.length)}`
  // "귀멸 1기" for 귀멸의 칼날: what it is called for the other one nobody knows.
  const start = (word: string): string => (/^[a-z0-9]+$/.test(word) ? word.slice(0, 4) : word.slice(0, 2))
  if (slot.then.split(' ').some((word) => start(word).length > 1 && squeezed(text).includes(squeezed(start(word))))) return null
  // A long name is a thing on that page, not a button every page of the kind has.
  return squeezed(text).length > BUTTON_LETTERS && !/^https?:/i.test(text) ? null : text
}

/** A step as the brain is told of it; null when it can not be told for this request, undefined when it is no part of the way. */
export function said({ action, asked }: RunStep, slot: { now: string; then: string }): string | null | undefined {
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
