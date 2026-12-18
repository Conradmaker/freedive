import type { KeyboardEvent } from 'react'

// Recent typed requests, newest first, shared by the window and the panel
// (same origin). ↑ in an empty box brings the last one back, like a shell.
const KEY = 'freedive.recentRequests'
const MAX = 20

export function recentRequests(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

export function rememberRequest(text: string): void {
  const list = [text, ...recentRequests().filter((item) => item !== text)].slice(0, MAX)
  try {
    localStorage.setItem(KEY, JSON.stringify(list))
  } catch {
    // Storage full or blocked: recall is a convenience.
  }
}

/** Settings › Privacy › Clear history. */
export function forgetRequests(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear when storage is blocked.
  }
}

/** ↑/↓ step through recent requests while the box is empty or shows one. */
export function recallKey(event: KeyboardEvent, draft: string, setDraft: (text: string) => void): void {
  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
  const list = recentRequests()
  const index = list.indexOf(draft)
  if (draft && index < 0) return
  const next = event.key === 'ArrowUp' ? list[index + 1] : index > 0 ? list[index - 1] : ''
  if (next === undefined || next === draft) return
  event.preventDefault()
  setDraft(next)
}
