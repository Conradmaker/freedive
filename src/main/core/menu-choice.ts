import type { Action } from '@shared/actions'
import { NUMBER, plainNumbers, valueOf } from './rows-on-page'

/**
 * A pop-up menu that a request opened (two-app bench 2026-12-23). A brain asked for "재고가 올 때까지 보류" where the menu
 * says "보류"; nothing was chosen, the menu stayed open, and an open menu swallows the next click: three steps ran idle.
 */

const MENU_ITEM = /menu ?item/i
export const isMenuItem = (role: string): boolean => MENU_ITEM.test(role)
const flat = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
/** "2,500만 원 이하" and "2,500만원 이하" are one name. */
const tight = (text: string): string => flat(text).replace(/[\s,]+/g, '')

export function menuItems(elements: ReadonlyArray<{ role: string; label: string }> | null | undefined): string[] {
  return (elements ?? []).filter((one) => MENU_ITEM.test(one.role) && one.label.trim()).map((one) => one.label)
}

const FROM = /이상|이후|부터|초과|\b(?:from|over|above|at least|or (?:more|later|newer|above)|and (?:up|newer|later|above)|since)\b|\d\s?\+|以上|以降|以后|から/i
const UP_TO = /이하|이전|까지|미만|이내|\b(?:under|below|up to|at most|or (?:less|earlier|older|below)|and under|until)\b|以下|以内|以前|まで|未満/i
/** "2022년 이후" → from 2022: one number, and which way from it. */
function limitIn(text: string): string | undefined {
  const plain = plainNumbers(text)
  const found = [...plain.matchAll(new RegExp(NUMBER.source, 'giu'))]
  const [from, to] = [FROM.test(plain), UP_TO.test(plain)]
  return found.length === 1 && from !== to ? `${valueOf(found[0]![2]!, found[0]![3])}${from ? '+' : '-'}` : undefined
}

/** The item of the open menu that was asked for: the one of that name, else the one meant. */
export const itemFor = (asked: string, items: readonly string[], request?: string): string | undefined => items.find((item) => flat(item) === flat(asked)) ?? itemMeant(asked, items, request)

/**
 * The one item of the open menu whose whole name is in what was asked for ("보류" in "재고가 올 때까지 보류"). Only within the menu
 * that was just opened, only when no item has the very name, and never the other way round: "Delete" is not "Delete all".
 */
export function itemMeant(asked: string, items: readonly string[], request?: string): string | undefined {
  const said = flat(asked)
  if (!said || items.some((item) => flat(item) === said)) return undefined
  const spaced = items.filter((item) => tight(item) === tight(asked))
  if (spaced.length === 1) return spaced[0]
  // "2022년" where the menu has "2022년 이후", and that is what the request says (step-5, 12-25).
  const whole = request ? items.filter((item) => tight(asked).length >= 2 && tight(item).startsWith(tight(asked)) && tight(request).includes(tight(item))) : []
  if (whole.length === 1) return whole[0]
  const inside = items.filter((item) => {
    const own = flat(item)
    const at = said.indexOf(own)
    return own.length >= 2 && at >= 0 && !/[\p{L}\p{N}]/u.test(said[at - 1] ?? ' ') && !/[\p{L}\p{N}]/u.test(said[at + own.length] ?? ' ')
  })
  if (inside.length === 1) return inside[0]
  // "2022년식 이상" where the menu says "2022년 이후": the same number, and the same way from it.
  const limit = limitIn(asked)
  const alike = limit ? items.filter((item) => limitIn(item) === limit) : []
  if (alike.length === 1) return alike[0]
  // "2023" for "2023년", "3명" for "3": the same number, where one of the two is nothing but the number (step-5, 12-25).
  const number = /^\d+/.exec(said)?.[0]
  if (!number || said.length > number.length + 3) return undefined
  const same = items.filter((item) => { const own = flat(item).match(/\d+/g) ?? []; return own.length === 1 && own[0] === number && (said === number || flat(item) === number) })
  return same.length === 1 ? same[0] : undefined
}

const MORE = /늘리|증가|올리|플러스|더하기|^\+$|\b(?:increase|increment|plus|one more)\b|増や|增加|बढ़ा/i
const FEWER = /줄이|감소|내리|마이너스|빼기|^[-−–]$|\b(?:decrease|decrement|minus|one less|remove)\b|減ら|减少|घटा/i
const PUTS = /담기|추가|주문|발주|\badd\b|\border\b|カートに|追加|注文|加入|添加|जोड़ें/i
/** What a button in a row does to the number of it: one more on the counter, one less, or what the counter says put in. */
export const countsAs = (label: string): 'more' | 'fewer' | 'puts' | undefined =>
  FEWER.test(label.trim()) ? 'fewer' : MORE.test(label.trim()) ? 'more' : PUTS.test(label) && !/수량|quantity|qty|数量/i.test(label) ? 'puts' : undefined

/**
 * "장바구니 담기", planned before the page was seen, where the button is called "담기" (step-5, 12-25). For the button in a named
 * row only: the one name on the page that is the end or the beginning of what was asked for, or the other way round.
 */
export function buttonMeant(asked: string, names: readonly string[]): string | undefined {
  const words = (text: string): string[] => flat(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const said = words(asked)
  const within = (small: string[], large: string[]): boolean =>
    small.length > 0 && small.length < large.length && (small.every((word, at) => word === large[at]) || small.every((word, at) => word === large[large.length - small.length + at]))
  const hits = [...new Set(names)].filter((name) => !EVERY.test(name) && (within(words(name), said) || within(said, words(name))))
  if (hits.length === 1) return hits[0]
  // "수량 증가" where it is called "수량 늘리기".
  const does = countsAs(asked)
  const alike = does === 'more' || does === 'fewer' ? [...new Set(names)].filter((name) => countsAs(name) === does) : []
  return alike.length === 1 ? alike[0] : undefined
}
const EVERY = /모두|전체|전부|\b(?:all|every)\b|すべて|全部/i

/**
 * "Click #10, Jan 13 Wed" where #10 is the picker "Date": the words are the choice, not the control. Undefined when they are the
 * picker's own name, or what it reads already.
 */
export function choiceNamed(words: string | undefined, picker: { label: string; value?: string }): string | undefined {
  const said = flat(words ?? '')
  const own = flat(picker.label)
  if (!said || said === flat(picker.value ?? '') || (own && (said.includes(own) || own.includes(said)))) return undefined
  return words
}

/** This action goes to something other than the open menu, which would swallow it. */
export function passesMenuBy(action: Action, role: string | undefined): boolean {
  if (action.type === 'type' || action.type === 'drag') return true
  return (action.type === 'click' || action.type === 'double-click' || action.type === 'triple-click' || action.type === 'right-click') && role !== undefined && !MENU_ITEM.test(role)
}
