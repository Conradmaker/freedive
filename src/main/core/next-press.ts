import type { Action } from '@shared/actions'
import { asksToKnow, clauses, doneTooSoon, NARROWS, sameScript } from './done-check'
import { moreThanAPress } from './quick-pick'

/**
 * A request in several parts comes down to one press more often than not: "깃허브에서 electron 검색해서 … 릴리스 목록 보여 줘" ends
 * with one link. The brain took 1.0 to 2.6 s for each page of it, a decision model takes 0.5 s for a name (TASK-76), so it is
 * asked beside the brain for the part that comes next, when that part is told by a name.
 */
export interface NextPress {
  /** The part in the person's own words. */
  text: string
  /** What comes after it; '' when it is the last one. */
  rest: string
}

// "로 간 다음", "눌러 줘", "정렬해 줘": a part done by pressing something.
const PRESSES =
  /(?:누르|눌러|누른|클릭|열[어고]|연\s|들어[가간]|이동|(?:으?로|에)\s?(?:가|간|갔)|보여|선택|골라|고른|정렬|바꿔|바꾸|전환|켜|꺼|끄고)|\b(?:go to|open|click|press|show|select|choose|sort|switch|turn (?:on|off))\b|開[いけ]|押し|クリック|選[んび]|移動|並[べび]|打开|点击|選擇|选择|切换|排序/i
// Which one it is has to be seen or compared: "첫 번째 기사", "가장 싼 것", "이거".
const HAS_TO_LOOK =
  /번째|\d|맨\s?(?:위|아래|처음|앞|끝)|가장|제일|최신|최근|마지막|이거|그거|저거|이것|그것|\b(?:first|second|third|last|latest|newest|top|bottom|this|that|most|\w{3,}est)\b|一番|最初|最後|最新|これ|それ|第[一二三]|这个|那个|最/i

const stems = (text: string): string[] => (text.normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => word.length >= 2)
/** Both name the same thing: "릴리스 목록 열기" and "릴리스 목록 보여 줘". The verb says nothing: "보여", "열기". */
const share = (a: string, b: string): boolean => {
  const other = stems(b)
  return stems(a).some((word) => !PRESSES.test(word) && other.some((one) => word.slice(0, 2) === one.slice(0, 2) && (word.startsWith(one) || one.startsWith(word) || word.slice(0, -1) === one.slice(0, word.length - 1))))
}
const oneThing = (left: string): boolean => clauses(left).length === 1 && !/[,;·\n、，；]|\s(?:및|와|과)\s|\b(?:and|then)\b|→/i.test(left)
const told = (part: string): boolean => part.length <= 60 && PRESSES.test(part) && !HAS_TO_LOOK.test(part) && !moreThanAPress(part) && !asksToKnow(part)

/**
 * The next part of the request, when it is one press on something with a name. `onPage`: what is to be done on the page Freedive
 * has just opened by itself. `left`: what the brain wrote is still to do; only when that is the last part and nothing else.
 */
export function nextPress(request: string, known: { onPage?: string; left?: string }): NextPress | undefined {
  if (known.onPage !== undefined) {
    const [text, ...more] = clauses(known.onPage)
    return text !== undefined && told(text) ? { text, rest: more.join(' ') } : undefined
  }
  const parts = clauses(request)
  const last = parts.at(-1)
  if (parts.length < 2 || last === undefined || !known.left?.trim() || !oneThing(known.left) || HAS_TO_LOOK.test(known.left)) return undefined
  return told(last) && share(known.left, last) ? { text: last, rest: '' } : undefined
}

// "낮은 가격순", "리뷰 많은 순", "sort by price": the whole of it has to be on the control. "가격" is a filter.
const ORDER = /((?:[가-힣]+\s)?[가-힣]+순)(?:으로|대로)?(?=\s|$)/u
const bare = (text: string): string => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/**
 * The control a decision model chose can stand for this part. What narrows or sorts a list has to be on it word for word:
 * "최근에 업로드된 동영상" was pressed for "이번 주에 올라온 영상만" (clef, 12-24). Another name in the same script has to share a
 * word with the part; one in another script ("Releases" for "릴리스 목록") is the model's to know.
 */
export function standsFor(part: string, label: string, option = false): boolean {
  const [name, said] = [bare(label), bare(part)]
  if (name.length < 2) return false
  const order = ORDER.exec(part)?.[1]
  if (order !== undefined) return name.includes(bare(order))
  if (NARROWS.test(part)) return said.includes(name)
  return (!sameScript(part, label) || share(label, part)) && !doneTooSoon(part, { type: 'click', x: 0, y: 0, label } as Action, option)
}

const LIMIT = /\d[\d,.]*\s?(?:만|천|억)?\s?(?:원|円|元|달러|%|점|km|m|개|명)?\s?(?:이하|이상|미만|초과|以下|以上|未満|以内)|(?:원|円|元)\s?[~–-]\s?\d|\d\s?(?:만|천)?\s?[~–-]\s?\d[\d,.]*\s?(?:만|천)?\s?(?:원|円|元)|[₩$€¥]\s?\d[\d,.]*\s?[~–-]\s?[₩$€¥]?\s?\d|(?:under|below|over|above|up to|at least|less than|more than)\s?[₩$€¥]?\d|[₩$€¥]\s?\d[\d,.]*\s?(?:(?:and|&|or)\s?)?(?:under|below|over|above|less|more|\+)/i

/**
 * "4만원 이하", pressed for "낮은 가격순으로 정렬해 줘" (gemma4:31b, 12-24): the list was sorted, and short of everything dearer.
 * True when the control sets a limit in numbers and the person named no number at all.
 */
export const unaskedLimit = (label: string, said: string): boolean => LIMIT.test(label) && !/\d|[일이삼사오육칠팔구십백천만]\s?(?:원|점|개|명|천|만)|\b(?:hundred|thousand|ten|twenty|fifty)\b/iu.test(said)

export const UNASKED_LIMIT_FEEDBACK =
  'Held back: that would leave out part of the list, and the request sets no such limit. Do only what was asked: to sort, open the control that shows how the list is sorted now and choose from it.'
