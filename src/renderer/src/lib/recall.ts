import { useSyncExternalStore, type KeyboardEvent } from 'react'

// Recent typed requests, newest first, shared by the window and the panel
// (same origin). ↑ in an empty box brings the last one back, like a shell.
const KEY = 'freedive.recentRequests'
const MAX = 20
const listeners = new Set<() => void>()
const changed = (): void => listeners.forEach((listener) => listener())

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
  changed()
}

/** What was said is recalled like what was typed; a word or two ("네", "stop") is an answer, not a request. */
export function rememberSpoken(text: string): void {
  const said = text.trim()
  if (said.length > 3 && !/^(?:yes|okay|stop|cancel|continue|carry on|go on|never mind)[.!]?$/i.test(said)) rememberRequest(said)
}

/** Settings › Privacy › Clear history. */
export function forgetRequests(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to clear when storage is blocked.
  }
  changed()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  // The panel is another window of the same origin.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** The recent requests as a live list, for the sidebar. */
export function useRecentRequests(): string[] {
  const raw = useSyncExternalStore(subscribe, () => {
    try {
      return localStorage.getItem(KEY) ?? ''
    } catch {
      return ''
    }
  })
  return raw ? recentRequests() : []
}

let reused: string | undefined
let onReuse: (() => void) | undefined

/** Puts a request back in the box to send or change; it never runs by itself. */
export function reuseRequest(text: string): void {
  reused = text
  onReuse?.()
}

/** The box takes what was picked, also when it was not on screen yet. */
export function takeReused(take: (text: string) => void): () => void {
  const run = (): void => {
    if (reused === undefined) return
    const text = reused
    reused = undefined
    take(text)
  }
  onReuse = run
  run()
  return () => {
    if (onReuse === run) onReuse = undefined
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
