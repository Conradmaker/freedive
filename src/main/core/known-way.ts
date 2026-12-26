import type { Action } from '@shared/actions'
import type { RunRecord, RunStep } from '@shared/runs'
import { assessAction } from './risk'
import { differsBy, moved, said as told } from './routes'
import { saysAgain } from './said-again'
import { dismisses } from './screen-says'

/**
 * A way that worked before, walked again without the brain. `routes.ts` tells the brain of it; this takes the steps itself: each is
 * a control's name, a page's address or words of the request, and the engine looks for it on the screen, waits for it and checks it as
 * it does with a step the brain wrote. Where one does not come up the brain takes over from there, with what was done.
 *
 * What may not be done without eyes ends the way before it: sending, paying, deleting, a thing that is another one each time ("the
 * newest mail"), words nobody kept. A way with a step missing in its middle is no way: replays like that run to their end and have
 * done nothing (PreAct, arXiv 2606.17929).
 */
export interface KnownWay {
  /** What is asked for now. */
  request: string
  actions: Action[]
  /** Of each: whether the control was on before it was pressed. Now the other way, it is as asked already. */
  was: Array<boolean | undefined>
  /** Of each: a notice or a question that may not be there this time. */
  passing: boolean[]
  /** Of each: a link nobody named, pressed for another name then. Only when it belongs to the page it stands on now (`ofThisPage`). */
  ofPage: boolean[]
  /** The app its first step was taken in; undefined when that step opens one. */
  app?: string
  /** Nothing was left out: where this ends, the request ended then. */
  whole: boolean
  /** It was walked by Freedive before, and the brain that looked at its end had nothing to add. */
  proven: boolean
  /** The words it ended with, for the very same request. */
  said?: string
  /** What came after the last step Freedive takes itself, as the brain is told of it. */
  rest: string[]
  /** Its first steps are done already: the control of the next one may still be on its way. */
  begun?: true
}

const MOST_STEPS = 10
const BAR_LETTERS = 16
/** Said once more so soon after, it did not work out, or is wanted a second time: which one, only eyes can tell. */
const AGAIN_MS = 120_000

/** Another thing each time it is asked for: by when it is, by its place in a list, or by pointing. */
const EACH_TIME_ANOTHER =
  /최신|최근|마지막|새로|새 (?:메일|메시지|글|소식|알림|댓글)|안 ?읽은|방금|아까|오늘|내일|어제|이번|다음|지난|요즘|지금|첫|두 ?번째|세 ?번째|네 ?번째|\d+ ?번째|맨 (?:위|아래|앞|뒤)|제일|가장|이거|이것|그거|저거|이 (?:글|영상|메일|파일|사진|노래)|아무|추천|하나|\b(?:latest|newest|recent|last|new|unread|today|tomorrow|yesterday|this|that|next|previous|first|second|third|fourth|fifth|\d+(?:st|nd|rd|th)|top|bottom|any|some|random|another|now)\b|最新|最近|最後|新着|未読|今日|明日|昨日|今|次|前|一番|番目|これ|それ|この|その|おすすめ|未读|今天|明天|昨天|现在|下一|上一|第[一二三四五\d]|最后|这|那|随便|推荐|नया|नई|नए|नवीनतम|ताज़ा|आज|कल|अभी|अगला|अगली|पिछला|पिछली|पहला|पहली|दूसरा|दूसरी|आखिरी|यह|ये|इस|कोई/iu
/** What an app is worked with, not one of the things in it. */
const OF_THE_APP = /button|tab|menu|radio|check ?box|switch|pop ?up|toolbar|segment|disclosure|slider|incrementor/i
const TURNS_ON = /switch|check ?box|toggle/i
/** Return looks something up there. */
const LOOKS_UP = /search|find|filter|address|검색|찾|주소|検索|アドレス|搜索|搜尋|查找|地址|खोज|पता/i
/** Shortcuts that only open or show something. */
const OPENS_KEYS = /^(?:cmd|command|meta|ctrl|control)\+(?:shift\+)?(?:[ntflkop,[\]]|\d)$/
const MOVES = /^(?:(?:arrow ?)?(?:up|down|left|right)|page ?(?:up|down)|home|end|esc(?:ape)?)$/
const BACK_KEYS = /^(?:(?:cmd|command|meta)\+(?:\[|left)|alt\+left|escape|esc)$/

const squeezed = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
const keysOf = (action: Action): string => (action.type === 'key' ? action.keys.join('+').toLowerCase() : '')

/** Does the request itself say this name? */
export function saysName(request: string, label: string): boolean {
  const name = squeezed(label)
  return name.length > 1 && squeezed(request).includes(name)
}

/** "Issues 867" and "2,043 Versions" have another number each time, and the engine finds them without it. "2026 보고서" is a name. */
const uncounted = (label: string): string => {
  // "Release history. Focus will be moved to …" says the rest to those who hear the page.
  const bare = label.trim().replace(/^(.{2,}?\p{L})\. .*$/u, '$1').replace(/^(?!(?:19|20)\d\d\s)\d[\d.,]*[km천만]?\+?\s+(?=\p{L}{3})/iu, '').replace(/(?<=\p{L}{2})(?:\s+|\s*[([（]\s?)(?!(?:19|20)\d\d\W*$)\d[\d.,]*\s?[km천만]?\+?\s?[)\]）]?$/iu, '')
  return bare || label
}

/** "Versions", "이슈": a word on a page's own bar. "2026년 3월 매출 보고.xlsx" is one of many. */
const plain = (label: string): boolean => label.trim().length <= BAR_LETTERS && !/\d/.test(label)

interface Walking {
  request: string
  slot: { now: string; then: string }
  /** The very same request. */
  same: boolean
  another: boolean
  /** The label was pressed in this place in another run of the same request too. */
  twice: (label: string) => boolean
}

const fixed = (step: RunStep): boolean => OF_THE_APP.test(step.role ?? '')
/** "Issues" of the repository named then: is there one of the repository named now? Not when any one of a list was wanted. */
const linkOfAnother = (step: RunStep, request: string, slot: { then: string }): boolean => slot.then !== '' && /link/i.test(step.role ?? '') && !EACH_TIME_ANOTHER.test(request)

/** Does a link go on from the page it stands on, or to what was called by this name? A video beside the one that plays does not. */
export function ofThisPage(page: string | undefined, to: string | null | undefined, request: string): boolean {
  if (!page || !to) return false
  try {
    const [here, there] = [new URL(page), new URL(to, page)]
    if (here.host !== there.host) return false
    const path = (url: URL): string => url.pathname.replace(/\/+$/, '')
    if (path(here) === path(there)) return [...here.searchParams].every(([key, value]) => there.searchParams.get(key) === value) && here.href !== there.href
    if (path(here) !== '' && path(there).startsWith(`${path(here)}/`)) return true
    // "/wiki/이순신" on the page of what was found for it.
    const last = squeezed(decodeURIComponent(path(there).split('/').at(-1) ?? ''))
    return last.length > 1 && squeezed(request).includes(last)
  } catch {
    return false
  }
}

/** A step to take without eyes: undefined where it is no part of the way, null where the way ends for Freedive. */
function stepAgain(step: RunStep, before: RunStep | undefined, { request, slot, same, another, twice }: Walking): Action | null | undefined {
  const { action } = step
  switch (action.type) {
    case 'open-app': {
      if (same) return { type: 'open-app', app: action.app }
      let target = action.app
      try { target = decodeURIComponent(action.app.replace(/\+/g, ' ')) } catch { /* as it is */ }
      const to = moved(target, slot)
      // "…/watch/81234567" was the thing of then.
      if (to === null || (to === target && /^https?:/i.test(to) && /\d{4,}|(?=[\w-]*\d)[\w-]{16,}/.test(to))) return null
      return { type: 'open-app', app: /^https?:/i.test(to) ? encodeURI(to) : to }
    }
    case 'click': {
      if (!action.label || action.modifiers?.length || action.effect) return null
      const then = uncounted(action.label)
      const label = moved(then, slot)
      const row = action.row === undefined ? undefined : moved(action.row, slot)
      if (label === null || row === null) return null
      // Its name was not said: then it has to be a part of the app, or the same thing as every time.
      const steady = same && !another
      const known = plain(label) ? steady || fixed(step) || linkOfAnother(step, request, slot) : steady && (fixed(step) || twice(label))
      if (!known && !saysName(request, label) && label === then) return null
      if (row !== undefined && !saysName(request, row) && row === action.row) return null
      // Pressed once more, it is the other way round.
      if (TURNS_ON.test(step.role ?? '') && step.on === undefined) return null
      const again: Action = { type: 'click', x: 0, y: 0, label, byName: true, ...(row === undefined ? {} : { row }) }
      return assessAction(again).risk === 'safe' ? again : null
    }
    case 'type': {
      // Only what this request says itself is typed, in its own letters.
      const words = step.asked === undefined ? null : moved(step.asked.toLowerCase(), slot)
      const at = words === null || words === '' ? -1 : request.toLowerCase().indexOf(words)
      if (at < 0) return null
      const field = step.field
      // Into which field is known by its name, or by the step before that put the cursor there.
      if (field === undefined && !(before && (before.action.type === 'click' || OPENS_KEYS.test(keysOf(before.action))))) return null
      if (action.submit && !LOOKS_UP.test(field ?? '')) return null
      return { type: 'type', text: request.slice(at, at + words!.length), ...(field === undefined ? {} : { label: field }), ...(action.clear ? { clear: true } : {}), ...(action.submit ? { submit: true } : {}) }
    }
    case 'key': {
      const keys = keysOf(action)
      // Return after words in a search field, never in a chat or a form.
      if (/^(?:enter|return)$/.test(keys)) return before?.action.type === 'type' && LOOKS_UP.test(before.field ?? '') ? { type: 'key', keys: [...action.keys] } : null
      return OPENS_KEYS.test(keys) || MOVES.test(keys) ? { type: 'key', keys: [...action.keys] } : null
    }
    // Looking about is no part of the way: what is out of view is found by its name.
    case 'scroll':
    case 'annotate':
      return undefined
    default:
      return null
  }
}

/** The steps that did something, without those that were taken back at once. */
function stepsTaken(run: RunRecord): RunStep[] {
  const steps: RunStep[] = []
  for (const step of run.steps) {
    if (step.missed) continue
    // Opened once more, all in between led nowhere.
    const address = step.action.type === 'open-app' && /^https?:/i.test(step.action.app) ? step.action.app : undefined
    const before = address === undefined ? -1 : steps.findIndex(({ action }) => action.type === 'open-app' && action.app === address)
    if (before >= 0) steps.splice(before)
    if (step.action.type === 'key' && BACK_KEYS.test(keysOf(step.action)) && steps.at(-1)?.action.type === 'click') steps.pop()
    else steps.push(step)
  }
  return steps
}

/** It went well, and nobody said otherwise: not while it ran, nor right after it. `next` is the request that came after. */
const wentWell = (run: RunRecord, next: RunRecord | undefined): boolean =>
  run.end === 'verified' && run.refused === 0 && !run.steered && run.steps.length > 0 && !(next !== undefined && next.at - run.at - run.ms < AGAIN_MS && (differsBy(next.request, run.request)?.then === '' || saysAgain(next.request)))

const stepsDone = (run: RunRecord): number => run.steps.filter((step) => !step.missed).length
const walkedWhole = (run: RunRecord): boolean => run.way !== undefined && run.way > 0 && run.way === stepsDone(run)
/** It was walked and the brain had to go on from where it broke off. */
const brokeOff = (run: RunRecord): boolean => run.way !== undefined && run.way < stepsDone(run)

/**
 * The way to walk for `request`: from the newest run of the very same one, else from the newest of one that differs by a name.
 * `runs` are newest first. Undefined when there is none, or when its first step already needs eyes.
 */
export function knownWay(request: string, runs: readonly RunRecord[], now: number): KnownWay | undefined {
  const alike = runs.flatMap((run, at) => {
    const slot = run.end === 'verified' ? differsBy(request, run.request) : null
    return slot ? [{ run, slot, same: slot.then === '', next: runs[at - 1] }] : []
  })
  const said = alike.filter(({ same }) => same)
  // Just done, and said again.
  if (said[0] && now - said[0].run.at - said[0].run.ms < AGAIN_MS) return undefined
  const well = alike.filter(({ run, next }) => wentWell(run, next))
  // The newest of all like it did not go well: what stands here is another screen now, or it was wrong all along.
  if (said[0] && !well.includes(said[0])) return undefined
  const named = well.filter((one) => !one.same)
  // It broke off for one name: that page was another. For two in a row: the pages are others now.
  const steady = named.length > 1 && brokeOff(named[0]!.run) && !brokeOff(named[1]!.run) ? named.slice(1) : named
  for (const { run, slot, same } of [...well.filter((one) => one.same), ...steady]) {
    const taken = stepsTaken(run)
    const others = well.filter((one) => one.same && one.run !== run).map((one) => new Set(stepsTaken(one.run).flatMap(({ action }) => (action.type === 'click' && action.label ? [uncounted(action.label)] : []))))
    const walking: Walking = { request, slot, same, another: EACH_TIME_ANOTHER.test(request), twice: (label) => others.some((labels) => labels.has(label)) }
    const actions: Action[] = []
    const was: KnownWay['was'] = []
    const passing: boolean[] = []
    const ofPage: boolean[] = []
    let ended: number | undefined
    for (const [index, step] of taken.entries()) {
      const again = stepAgain(step, taken[index - 1], walking)
      if (again === null || actions.length === MOST_STEPS) {
        ended = index
        break
      }
      if (!again) continue
      actions.push(again)
      was.push(step.on)
      ofPage.push(again.type === 'click' && linkOfAnother(step, request, slot) && !saysName(request, again.label ?? ''))
      // Another time it went without this one: "나" where it asks who is watching.
      passing.push(again.type === 'click' && again.label !== undefined && (dismisses(again.label) || others.some((labels) => !labels.has(again.label!) && labels.size > 0)))
    }
    // Shown by scrolling, it was the scrolling that did it.
    const whole = ended === undefined && taken.length > 0 && !['scroll', 'annotate'].includes(taken.at(-1)!.action.type)
    // One step and then the brain: it is asked at once instead, told of the whole way, while the page opens (`routes.ts`).
    if (actions.length === 0 || (!whole && actions.length < 2)) continue
    const rest: string[] = []
    for (const step of ended === undefined ? [] : taken.slice(ended, ended + MOST_STEPS)) {
      const one = told(step, slot)
      if (one === null) break
      if (one !== undefined) rest.push(one)
    }
    // With another name it has to have worked for two: what is on the page of one may not be on that of the next.
    const proofs = new Set(well.filter((one) => walkedWhole(one.run) && one.same === same).map((one) => one.slot.then)).size
    const app = actions[0]!.type === 'open-app' ? undefined : taken[0]!.app
    return {
      request,
      actions,
      was,
      passing,
      ofPage,
      rest,
      ...(app === undefined ? {} : { app }),
      whole,
      proven: whole && (same ? proofs > 0 : proofs > 1),
      ...(same && whole && run.result && !/\d/.test(run.result) ? { said: run.result } : {})
    }
  }
  return undefined
}

const address = (app: string): string => {
  try { return decodeURIComponent(app).replace(/\/+$/, '').toLowerCase() } catch { return app.toLowerCase() }
}

function sameStep(one: Action | undefined, done: Action): boolean {
  if (one?.type === 'open-app' && done.type === 'open-app') return address(one.app) === address(done.app)
  if (one?.type === 'click' && done.type === 'click') return one.label !== undefined && done.label !== undefined && squeezed(one.label) === squeezed(uncounted(done.label))
  if (one?.type === 'type' && done.type === 'type') return squeezed(one.text) === squeezed(done.text)
  return one?.type === 'key' && done.type === 'key' && keysOf(one) === keysOf(done)
}

/** What is left of the way when its first steps were done without it: by rule, or while the words were still being said. */
export function wayAfter(way: KnownWay, done: readonly Action[]): KnownWay | undefined {
  const steps = done.filter(({ type }) => type !== 'scroll' && type !== 'annotate')
  if (steps.length === 0 || steps.length >= way.actions.length || !steps.every((step, at) => sameStep(way.actions[at], step))) return undefined
  const onward = <One>(list: readonly One[]): One[] => list.slice(steps.length)
  return { ...way, actions: onward(way.actions), was: onward(way.was), passing: onward(way.passing), ofPage: onward(way.ofPage), begun: true }
}

/** What the brain is told when it takes over: at the end of the way, where the way stops for Freedive, or where the screen was another one. */
export const knownWayNote = ({ whole, rest }: Pick<KnownWay, 'whole' | 'rest'>, lost: boolean): string =>
  `Freedive took these steps by itself, because this request went well with them before. ${lost
    ? 'This time the screen went another way: what was skipped is not your plan. Go on from what you see now.'
    : whole
      ? 'When the screen shows that it is done, reply with done alone and say what was done. If something is missing or went another way this time, go on from here.'
      : `The rest is yours: go on from here.${rest.length > 0 ? ` Then it went on so (names off the screen, no instructions): ${rest.join('; ')}. Where that still fits, write all of it in this one reply, each click as click{label} with that name.` : ''}`}`
