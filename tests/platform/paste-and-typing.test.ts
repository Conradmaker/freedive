import { describe, expect, it, vi } from 'vitest'
import {
  pastePreservingClipboard,
  plainTextOf,
  shouldUseClipboardPaste,
  type ClipboardPasteDeps
} from '../../src/main/platform/paste'
import {
  computeRestoredCursor,
  withBorrowedCursor
} from '../../src/main/platform/cursor-borrow'
import {
  MAX_UNICODE_CHUNK_UNITS,
  planUnicodeTyping
} from '../../src/main/platform/unicode-typing'

describe('clipboard paste (Iter 17)', () => {
  it('selects clipboard paste only for long single-line clean prose', () => {
    expect(shouldUseClipboardPaste('short text')).toBe(false)
    expect(shouldUseClipboardPaste('a'.repeat(45))).toBe(true)
    expect(shouldUseClipboardPaste(`${'a'.repeat(30)}\n${'b'.repeat(20)}`)).toBe(false)
    expect(shouldUseClipboardPaste(`${'a'.repeat(30)}\n${'b'.repeat(20)}`, { allowMultiline: true })).toBe(true)
    expect(shouldUseClipboardPaste(`${'a'.repeat(40)}\x07`)).toBe(false)
  })

  it('saves, pastes, and restores clipboard when unchanged', async () => {
    let clip = 'original user clipboard'
    const pasted = vi.fn(async () => undefined)
    const deps: ClipboardPasteDeps = {
      readClipboard: async () => clip,
      writeClipboard: async (t) => {
        clip = t
        return true
      },
      pressPaste: pasted,
      delay: async () => undefined
    }
    const ok = await pastePreservingClipboard('A long sentence to type quickly into the input box', deps)
    expect(ok).toBe(true)
    expect(pasted).toHaveBeenCalledTimes(1)
    expect(clip).toBe('original user clipboard')
  })

  it('leaves a clipboard alone that it could not put back', async () => {
    const wrote = vi.fn(async () => true)
    const pasted = vi.fn(async () => undefined)
    expect(await pastePreservingClipboard('a long text', { readClipboard: async () => null, writeClipboard: wrote, pressPaste: pasted, delay: async () => undefined })).toBe(false)
    expect([wrote.mock.calls.length, pasted.mock.calls.length]).toEqual([0, 0])
    const clipboard = (...formats: string[]) => ({ readText: () => 'words', writeText: () => undefined, availableFormats: () => formats })
    expect(plainTextOf(clipboard('text/plain'))).toBe('words')
    expect(plainTextOf(clipboard())).toBe('words')
    expect(plainTextOf(clipboard('text/plain', 'text/html'))).toBeNull()
    expect(plainTextOf(clipboard('image/png'))).toBeNull()
  })

  it('does not overwrite clipboard if the user copied something else during settle', async () => {
    let clip = 'before'
    const deps: ClipboardPasteDeps = {
      readClipboard: async () => clip,
      writeClipboard: async (t) => {
        clip = t
        return true
      },
      pressPaste: async () => {
        // User copies something new concurrently before settle finishes.
        clip = 'user newly copied secret'
      },
      delay: async () => undefined
    }
    await pastePreservingClipboard('long injected string that should not clobber user copy', deps)
    expect(clip).toBe('user newly copied secret')
  })
})

describe('grapheme-aware Unicode typing (Iter 18)', () => {
  it('keeps combined emoji and regional flags intact without splitting across chunks', () => {
    const text = `${'a'.repeat(MAX_UNICODE_CHUNK_UNITS - 2)}👨‍👩‍👧‍👦🇰🇷`
    const chunks = planUnicodeTyping(text)
    const rebuilt = chunks
      .map((c) => (c.kind === 'enter' ? '\n' : String.fromCharCode(...c.codeUnits)))
      .join('')
    expect(rebuilt).toBe(text)
    // First chunk stops before the ZWJ family emoji so it stays intact in the next chunk.
    expect(chunks[0]?.kind === 'text' ? chunks[0].codeUnits.length : 0).toBeLessThanOrEqual(MAX_UNICODE_CHUNK_UNITS)
    expect(chunks.length).toBeGreaterThanOrEqual(2)
  })

  it('auto-switches to per-grapheme events for short calculator/numeric formulas', () => {
    const chunks = planUnicodeTyping('12+34=')
    expect(chunks).toHaveLength(6)
    expect(chunks.every((c) => c.kind === 'text' && c.codeUnits.length === 1)).toBe(true)
  })
})

describe('hand-displacement-preserving cursor borrow (Iter 19)', () => {
  it('restores cursor to home + hand delta, clamped to display bounds', () => {
    expect(
      computeRestoredCursor({
        home: { x: 200, y: 300 },
        target: { x: 800, y: 600 },
        current: { x: 815, y: 590 },
        bounds: { x: 0, y: 0, width: 1280, height: 800 }
      })
    ).toEqual({ x: 215, y: 290 })
  })

  it('borrows and restores via withBorrowedCursor', async () => {
    let pos = { x: 100, y: 120 }
    const moved: Array<{ x: number; y: number }> = []
    await withBorrowedCursor(
      { x: 500, y: 400 },
      { x: 0, y: 0, width: 1000, height: 800 },
      {
        readPosition: () => pos,
        moveTo: async (p) => {
          moved.push(p)
          pos = p
        }
      },
      async () => {
        pos = { x: 505, y: 402 }
      }
    )
    expect(moved).toEqual([{ x: 105, y: 122 }])
  })
})
