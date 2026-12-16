import type { Action, ScrollDirection } from '@shared/actions'

export interface LocalCommand {
  actions: Action[]
  description: string
}

const DIRECTIONS: readonly ScrollDirection[] = ['up', 'down', 'left', 'right']

/**
 * Fixed commands that never need a model. They keep common navigation instant
 * and free, and bypass inference, transport and provider cost entirely.
 */
export function parseLocalCommand(input: string, options: { strict?: boolean } = {}): LocalCommand | null {
  const text = input.trim()
  if (!text) return null

  const scroll = /^scroll\s+(up|down|left|right)(?:\s+(\d{1,2}))?$/i.exec(text)
  if (scroll) {
    const direction = scroll[1] as ScrollDirection
    const amount = Math.min(50, Math.max(1, Number(scroll[2] ?? 3)))
    if (options.strict && scroll[2] && amount !== Number(scroll[2])) return null
    return {
      actions: [{ type: 'scroll', direction, amount }],
      description: `Scroll ${direction} (local command)`
    }
  }

  const click = /^click(?:\s+at)?\s+(\d{1,4})[,\s]+(\d{1,4})$/i.exec(text)
  if (click) {
    const x = Math.min(1000, Number(click[1]))
    const y = Math.min(1000, Number(click[2]))
    if (options.strict && (x !== Number(click[1]) || y !== Number(click[2]))) return null
    return {
      actions: [{ type: 'click', x, y }],
      description: `Click ${x},${y} (local command)`
    }
  }

  const open = /^open\s+(.{1,60})$/i.exec(text)
  if (open && open[1]) {
    // Avoid swallowing sentences like "open the file and edit the first line".
    const target = open[1].trim()
    if (!/\b(and|then|please|the\s+\w+\s+\w+)\b/i.test(target)) {
      return {
        actions: [{ type: 'open-app', app: target }],
        description: `Open ${target} (local command)`
      }
    }
  }

  const wait = /^wait\s+(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds)?$/i.exec(text)
  if (wait) {
    const value = Number(wait[1])
    const unit = (wait[2] ?? 'ms').toLowerCase()
    const requestedMs = unit === 'ms' ? value : value * 1000
    const ms = Math.min(60000, Math.max(0, requestedMs))
    if (options.strict && ms !== requestedMs) return null
    return {
      actions: [{ type: 'wait', ms: Math.round(ms) }],
      description: `Wait ${Math.round(ms)} ms (local command)`
    }
  }

  const type = /^type\s+([\s\S]+)$/i.exec(text)
  if (type && type[1]) {
    const value = type[1].trim()
    if (value.length > 0 && value.length <= 4000) {
      return {
        actions: [{ type: 'type', text: value }],
        description: `Type text (local command)`
      }
    }
  }

  if (DIRECTIONS.includes(text.toLowerCase() as ScrollDirection)) {
    return {
      actions: [{ type: 'scroll', direction: text.toLowerCase() as ScrollDirection, amount: 3 }],
      description: `Scroll ${text.toLowerCase()} (local command)`
    }
  }

  return null
}
