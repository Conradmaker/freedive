import { describe, expect, it } from 'vitest'
import {
  MAX_UNICODE_CHUNK_UNITS,
  planUnicodeTyping,
  type UnicodeTypingChunk
} from '../../src/main/platform/unicode-typing'

function unitsOf(chunks: UnicodeTypingChunk[]): number[] {
  return chunks.flatMap((chunk) => (chunk.kind === 'text' ? chunk.codeUnits : []))
}

function textOf(chunks: UnicodeTypingChunk[]): string {
  return String.fromCharCode(...unitsOf(chunks))
}

function everyTextChunkWithinLimit(chunks: UnicodeTypingChunk[]): boolean {
  return chunks.every((chunk) => chunk.kind === 'enter' || chunk.codeUnits.length <= MAX_UNICODE_CHUNK_UNITS)
}

function splitsSurrogatePair(chunks: UnicodeTypingChunk[]): boolean {
  let pendingHigh = false
  for (const unit of unitsOf(chunks)) {
    if (pendingHigh) {
      if (unit < 0xdc00 || unit > 0xdfff) return true
      pendingHigh = false
      continue
    }
    if (unit >= 0xd800 && unit <= 0xdbff) pendingHigh = true
    else if (unit >= 0xdc00 && unit <= 0xdfff) return true
  }
  return pendingHigh
}

describe('planUnicodeTyping (layout-independent typing)', () => {
  it('splits long ASCII text into bounded chunks without changing it', () => {
    const text = 'The quick brown fox jumps over the lazy dog 0123456789'
    const chunks = planUnicodeTyping(text)
    expect(chunks.length).toBeGreaterThan(1)
    expect(everyTextChunkWithinLimit(chunks)).toBe(true)
    expect(textOf(chunks)).toBe(text)
  })

  it('keeps ISO/Option punctuation and Korean text intact', () => {
    const text = '¡Hola! ¿Qué tal? €5 — 한국어 입력 테스트'
    const chunks = planUnicodeTyping(text)
    expect(everyTextChunkWithinLimit(chunks)).toBe(true)
    expect(textOf(chunks)).toBe(text)
    expect(textOf(chunks)).not.toContain('\uFFFD')
  })

  it('never splits surrogate pairs (emoji and rare CJK) across chunks', () => {
    // 19 ASCII units then an emoji pair: the pair must move to the next chunk.
    const text = `${'a'.repeat(19)}😀𠮷${'b'.repeat(25)}😀`
    const chunks = planUnicodeTyping(text)
    expect(splitsSurrogatePair(chunks)).toBe(false)
    expect(everyTextChunkWithinLimit(chunks)).toBe(true)
    expect(textOf(chunks)).toBe(text)
  })

  it('turns newlines into Return key chunks and collapses CRLF', () => {
    const chunks = planUnicodeTyping('line one\r\nline two\n\nline four')
    expect(chunks.filter((chunk) => chunk.kind === 'enter')).toHaveLength(3)
    expect(textOf(chunks)).toBe('line oneline twoline four')
    expect(chunks[0]).toEqual({ kind: 'text', codeUnits: Array.from('line one', (c) => c.charCodeAt(0)) })
  })

  it('returns no chunks for empty or newline-only edge input', () => {
    expect(planUnicodeTyping('')).toEqual([])
    expect(planUnicodeTyping('\r')).toEqual([])
    expect(planUnicodeTyping('\n')).toEqual([{ kind: 'enter' }])
  })
})
