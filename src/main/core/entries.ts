// A list whose items show what is in them only once they are pressed, beside the list: mail, orders, claims to approve. Opened one by
// one, a call each, eight claims took the whole request (step-5, 12-25). Freedive presses through them itself and reads what each shows.
import { assessAction } from './risk'
import type { ScreenElement } from './element-table'

const words = (text: string): number => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean).length
const ENTRY_ROLE = /button$|row|cell|list ?item|link/i
const CHOOSER = /popup|radio|check|switch|toggle|menu|tab/i

/** One of several alike that stand under one another, as wide as a line of text and named with what is in it; no button that does something. */
export function isEntry(one: ScreenElement, all: readonly ScreenElement[]): boolean {
  if (!ENTRY_ROLE.test(one.role) || CHOOSER.test(one.role) || (one.width ?? 0) < 180 || words(one.whole ?? one.label) < 3) return false
  const alike = all.filter((other) => other !== one && other.role === one.role && Math.abs(other.x - one.x) < 4 && Math.abs((other.width ?? 0) - one.width!) < 4 && Math.abs(other.y - one.y) > 8)
  return alike.length >= 2 && assessAction({ type: 'click', x: 0, y: 0, label: one.label }).risk === 'safe'
}

/** What a page says now that it did not before: the details of the item that was pressed. */
export function detailsIn(before: string, now: string): string {
  const had = new Set(before.split('\n').map((line) => line.trim()))
  return now.split('\n').filter((line) => line.trim() && !had.has(line.trim())).join('\n')
}

/** Buttons each named after its own item ("3월 5일 대체식 신청", "Remove Dana Whitlock"): how many share the words of what they do. */
export function namedAlike(labels: readonly string[]): number {
  const often = new Map<string, Set<string>>()
  for (const label of labels) {
    const all = label.trim().split(/\s+/)
    if (all.length < 2) continue
    for (const key of [`…${all.at(-1)!}`, `${all[0]!}…`]) if (/\p{L}{2}/u.test(key) && !/\d/.test(key)) often.set(key, (often.get(key) ?? new Set()).add(label))
  }
  return Math.max(0, ...[...often.values()].map((own) => own.size))
}
