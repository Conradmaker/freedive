import type { Action } from '@shared/actions'

/**
 * A pop-up menu that a request opened (two-app bench 2026-12-23). A brain asked for "재고가 올 때까지 보류" where the menu
 * says "보류"; nothing was chosen, the menu stayed open, and an open menu swallows the next click: three steps ran idle.
 */

const MENU_ITEM = /menu ?item/i
export const isMenuItem = (role: string): boolean => MENU_ITEM.test(role)
const flat = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()

export function menuItems(elements: ReadonlyArray<{ role: string; label: string }> | null | undefined): string[] {
  return (elements ?? []).filter((one) => MENU_ITEM.test(one.role) && one.label.trim()).map((one) => one.label)
}

/** The item of the open menu that was asked for: the one of that name, else the one meant. */
export const itemFor = (asked: string, items: readonly string[]): string | undefined => items.find((item) => flat(item) === flat(asked)) ?? itemMeant(asked, items)

/**
 * The one item of the open menu whose whole name is in what was asked for ("보류" in "재고가 올 때까지 보류"). Only within the menu
 * that was just opened, only when no item has the very name, and never the other way round: "Delete" is not "Delete all".
 */
export function itemMeant(asked: string, items: readonly string[]): string | undefined {
  const said = flat(asked)
  if (!said || items.some((item) => flat(item) === said)) return undefined
  const inside = items.filter((item) => {
    const own = flat(item)
    const at = said.indexOf(own)
    return own.length >= 2 && at >= 0 && !/[\p{L}\p{N}]/u.test(said[at - 1] ?? ' ') && !/[\p{L}\p{N}]/u.test(said[at + own.length] ?? ' ')
  })
  return inside.length === 1 ? inside[0] : undefined
}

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
