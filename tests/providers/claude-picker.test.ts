import { describe, expect, it, vi } from 'vitest'
import type { AcpChild } from '../../src/main/providers/cli/antigravity-acp'
import { ClaudeControlPicker, readClaudePick } from '../../src/main/providers/cli/claude-picker'
import { ClaudeResidentClient } from '../../src/main/providers/cli/claude-resident'

const elements = [
  { id: 3, role: 'radio', label: 'Light', x: 100, y: 40, on: false },
  { id: 4, role: 'radio', label: 'Dark', x: 200, y: 40, on: true },
  { id: 5, role: 'button', label: 'Delete', x: 300, y: 40, disabled: true }
]
const signal = (): AbortSignal => new AbortController().signal

/** Claude Code in stream-json: the words as they come, then (or never) the result. */
function claude(reply: { text?: string; error?: boolean; exits?: boolean; endless?: boolean }) {
  const written: string[] = []
  const spawn = (): AcpChild => {
    let line: (text: string) => void = () => undefined
    let exit: (reason: string) => void = () => undefined
    return {
      write(text) {
        written.push(text)
        queueMicrotask(() => {
          if (reply.exits) return exit('exit 1')
          for (const part of reply.text?.match(/.{1,3}/g) ?? []) line(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: part } } }))
          if (reply.text) line(JSON.stringify({ type: 'stream_event', event: { type: 'content_block_stop' } }))
          if (!reply.endless) line(JSON.stringify({ type: 'result', is_error: reply.error === true }))
        })
      },
      onLine: (listener) => (line = listener),
      onExit: (listener) => (exit = listener),
      kill: () => undefined
    }
  }
  return { written, picker: new ClaudeControlPicker({ client: new ClaudeResidentClient({ spawn, primerLine: (text) => text }) }) }
}

describe('Claude’s smallest model as the fast-click decider on the subscription', () => {
  it('sends the words and the control names, and answers before the turn has ended', async () => {
    const { written, picker } = claude({ text: '3 0.97', endless: true })
    expect(await picker.pick('밝은 걸로 바꿔 줘', elements, signal())).toEqual({ element: 3, confidence: 0.97 })
    expect(written).toHaveLength(1)
    expect(written[0]).toContain('밝은 걸로 바꿔 줘')
    expect(written[0]).toContain('#4 [radio] \\"Dark\\" (on)')
    expect(written[0]).not.toContain('Delete')
    picker.close()
    expect(picker.available).toBe(false)
  })

  it('takes only a listed number with how sure it is', () => {
    expect(readClaudePick(' #4 1', elements)).toEqual({ element: 4, confidence: 1 })
    for (const reply of ['none', '9 0.99', '3', '3 0.9 because it is light', 'I would press 3 0.9', '']) expect(readClaudePick(reply, elements)).toBeNull()
  })

  it('is left alone for a while when Claude cannot start or the plan is used up', async () => {
    const used = claude({ error: true })
    expect(await used.picker.pick('바꿔 줘', elements, signal())).toBeNull()
    expect(used.picker.available).toBe(false)
    const missing = claude({ exits: true })
    await expect(missing.picker.pick('바꿔 줘', elements, signal())).rejects.toThrow()
    expect(missing.picker.available).toBe(false)
    vi.useFakeTimers({ now: Date.now() + 11 * 60_000 })
    expect(missing.picker.available).toBe(true)
    vi.useRealTimers()
  })
})
