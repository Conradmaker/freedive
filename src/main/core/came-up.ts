import type { Action } from '@shared/actions'
import { askedOnScreen } from './done-check'
import type { ScreenElement } from './element-table'

/**
 * A cookie window came up over a sign-up form while the reply was still being carried out. The buttons beneath it could
 * be pressed all the same (accessibility reaches through), the form refused, and the request ended "verified" (TASK-65,
 * gpt-6-luna, two of two). What nobody had seen when the reply was written is looked at before anything else is pressed.
 */

type Listed = Pick<ScreenElement, 'role' | 'label'> & { dialog?: number | undefined }

const keyOf = (element: Listed): string => `${element.role.toLowerCase()}:${element.label.trim().toLowerCase()}`

export interface CameUp {
  /** Their numbers in the list as it is now. */
  dialogs: ReadonlySet<number>
  /** What can be pressed there. */
  names: string[]
}

/** The dialogs on screen now that were not there `before`; null when there is none. */
export function dialogsCameUp(before: readonly Listed[] | null | undefined, now: readonly Listed[] | null | undefined): CameUp | null {
  if (!before || !now) return null
  const known = new Set(before.filter((element) => element.dialog !== undefined).map(keyOf))
  const open = new Map<number, Listed[]>()
  for (const element of now) {
    if (element.dialog !== undefined) open.set(element.dialog, [...(open.get(element.dialog) ?? []), element])
  }
  const fresh = [...open].filter(([, own]) => !own.some((element) => known.has(keyOf(element))))
  if (fresh.length === 0) return null
  const names = fresh.flatMap(([, own]) => own.filter((element) => /button|link/i.test(element.role)).map((element) => element.label.trim()))
  return { dialogs: new Set(fresh.map(([dialog]) => dialog)), names: [...new Set(names)].slice(0, 5) }
}

/**
 * `before` without the dialogs that have closed since. "Save, Don't Save, Cancel" comes up once for each note: the second
 * one was taken for the first, still open, and a request ended "verified" under it (gpt-6-luna).
 */
export function withoutClosed<T extends Listed>(before: readonly T[], now: readonly Listed[] | null | undefined): readonly T[] {
  if (!now) return before
  const there = new Set(now.filter((element) => element.dialog !== undefined).map(keyOf))
  const open = new Set(before.filter((element) => element.dialog !== undefined && there.has(keyOf(element))).map((element) => element.dialog))
  return before.some((element) => element.dialog !== undefined && !open.has(element.dialog)) ? before.filter((element) => element.dialog === undefined || open.has(element.dialog)) : before
}

export const SAVES_IT = /^(?:save(?: changes)?|저장|변경\s*(?:내용|사항)\s*저장|保存|変更を保存|保存更改|सहेजें)$/i
const DROPS_IT = /^(?:don['’]?t save|discard(?: changes)?|저장\s*안\s*함|저장하지\s*않(?:음|기)|변경\s*(?:내용|사항)\s*(?:취소|버리기)|버리기|保存しない|(?:変更を)?破棄|不保存|放弃(?:更改)?|न सहेजें|सहेजें नहीं)$/i
const NOT_TO_BE_SAVED = /without saving|(?:do not|don['’]?t|never) save|discard|저장\s*(?:은\s*)?(?:하지\s*(?:말|않|마)|안\s*하|말고|없이)|버리|保存せず|保存しない|破棄|不(?:要|用)?保存|放弃|बिना सहेजे|मत सहेज/i

/**
 * "Save, Don't Save, Cancel" came up over a change this request made: the change was asked for, so it is kept, and no brain
 * has to be asked (two of five calls on a two-note request, 12-24). The name of the button that keeps it; undefined for any
 * other question, for one that wants a file name first, and when the request says not to save.
 */
export function keepsChange(before: readonly Listed[] | null | undefined, now: readonly Listed[] | null | undefined, request: string): string | undefined {
  if (!before || !now || NOT_TO_BE_SAVED.test(request)) return undefined
  const cameUp = dialogsCameUp(before, now)
  const names = cameUp?.names ?? askedOnScreen(before, now)
  if (!names?.some((name) => DROPS_IT.test(name))) return undefined
  const known = new Set(before.map(keyOf))
  if (now.some((one) => /textfield|textarea|combobox/i.test(one.role) && (cameUp ? one.dialog !== undefined && cameUp.dialogs.has(one.dialog) : !known.has(keyOf(one))))) return undefined
  return names.find((name) => SAVES_IT.test(name))
}

/** Text the last step was to type and did not: skipped after something went wrong, and not typed in that step after all. */
export function skippedTyping(results: readonly string[], acts: ReadonlyArray<{ action: Action; field?: string } | undefined>): Untyped[] {
  const typed = typedNow(results, acts)
  return results.flatMap((result, index) => {
    const act = acts[index]
    // Left out the third time around: it was typed, twice.
    if (!/^(?:skipped|error)/.test(result) || result.startsWith('skipped: typed twice before') || act?.action.type !== 'type' || !act.action.text.trim() || typed.has(act.action.text.trim())) return []
    return [{ text: act.action.text.trim(), ...(act.field ? { field: act.field } : {}) }]
  })
}

export interface Untyped {
  text: string
  field?: string
}

/** What was really typed in this step. */
export function typedNow(results: readonly string[], acts: ReadonlyArray<{ action: Action } | undefined>): Set<string> {
  return new Set(acts.flatMap((act, index) => (act?.action.type === 'type' && results[index]?.startsWith('ok') ? [act.action.text.trim()] : [])))
}

/**
 * What `before` still lacks once this step's own typing is counted: the text itself, or another one put into its field.
 */
export function stillUntyped(before: readonly Untyped[], results: readonly string[], acts: ReadonlyArray<{ action: Action; field?: string } | undefined>): Untyped[] {
  const typed = typedNow(results, acts)
  const fields = new Set(acts.flatMap((act, index) => (act?.action.type === 'type' && act.field && results[index]?.startsWith('ok') ? [act.field] : [])))
  return before.filter((one) => !typed.has(one.text) && !(one.field && fields.has(one.field)))
}

/** Sends, pays or orders, by its own name or by what the brain says it does. */
const GOES_OUT =
  /\b(?:send|submit|post|publish|reply|pay|buy|purchase|(?:place )?order|check ?out|book)\b|보내기|전송|제출|게시|올리기|등록|결제|구매|주문|예약|送信|投稿|公開|提出|支払|購入|注文|予約|发送|發送|提交|发布|發布|支付|购买|購買|下单|预订|भेजें|जमा करें|भुगतान/i
export const goesOut = (action: Action): boolean => action.type === 'click' && (action.effect === 'sends' || action.effect === 'pays' || GOES_OUT.test(action.label ?? ''))

/** Where the words it names stand, instead of a place read off the picture. */
export function placedAt(action: Extract<Action, { type: 'click' | 'move' }>, place: { x: number; y: number }): Action {
  const { byName: _byName, ...rest } = action
  return { ...rest, ...place }
}
