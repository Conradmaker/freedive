export type UnicodeTypingChunk =
  | { kind: 'text'; codeUnits: number[] }
  | { kind: 'enter' }

/** CGEventKeyboardSetUnicodeString works reliably with small buffers (<= 18 UTF-16 units). */
export const MAX_UNICODE_CHUNK_UNITS = 18

export interface UnicodeTypingOptions {
  /** Send one grapheme cluster per event (for Calculator / numeric fields that drop batched keystrokes). */
  perGrapheme?: boolean
}

const SHORT_NUMERIC_OR_FORMULA = /^[0-9+\-*/=.,()% ]{1,16}$/

const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null

function segmentGraphemes(text: string): string[] {
  if (graphemeSegmenter) {
    const out: string[] = []
    for (const part of graphemeSegmenter.segment(text)) out.push(part.segment)
    return out
  }
  // Fallback when Intl.Segmenter is unavailable: keep surrogate pairs intact.
  const out: string[] = []
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
    if (code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      out.push(text.slice(i, i + 2))
      i += 1
    } else {
      out.push(text[i] ?? '')
    }
  }
  return out
}

function toCodeUnits(str: string): number[] {
  const units: number[] = []
  for (let i = 0; i < str.length; i += 1) units.push(str.charCodeAt(i))
  return units
}

/**
 * Split text for layout-independent Unicode typing (macOS CGEvent, Windows
 * KEYEVENTF_UNICODE). The characters are sent as Unicode code units, so the
 * active keyboard layout (ANSI, ISO, Korean, …) cannot alter what is typed.
 *
 * - `\n` becomes a Return key press; `\r` is dropped (CRLF collapses to one press).
 * - Grapheme clusters (combined emoji, flags, Hangul Jamo, accents) are never split.
 * - Short numeric/calculator strings auto-switch to 1 grapheme per event (Opensky).
 * - Prose chunks stay within MAX_UNICODE_CHUNK_UNITS UTF-16 code units.
 */
export function planUnicodeTyping(
  text: string,
  options: UnicodeTypingOptions = {}
): UnicodeTypingChunk[] {
  const chunks: UnicodeTypingChunk[] = []
  let current: number[] = []
  const flush = (): void => {
    if (current.length > 0) {
      chunks.push({ kind: 'text', codeUnits: current })
      current = []
    }
  }

  const perGrapheme = options.perGrapheme ?? SHORT_NUMERIC_OR_FORMULA.test(text)
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '')
  const graphemes = segmentGraphemes(normalized)

  for (const grapheme of graphemes) {
    if (grapheme === '\n') {
      flush()
      chunks.push({ kind: 'enter' })
      continue
    }
    const units = toCodeUnits(grapheme)
    if (perGrapheme) {
      flush()
      if (units.length <= MAX_UNICODE_CHUNK_UNITS) {
        chunks.push({ kind: 'text', codeUnits: units })
      } else {
        for (let i = 0; i < units.length; i += MAX_UNICODE_CHUNK_UNITS) {
          chunks.push({ kind: 'text', codeUnits: units.slice(i, i + MAX_UNICODE_CHUNK_UNITS) })
        }
      }
      continue
    }
    if (units.length > MAX_UNICODE_CHUNK_UNITS) {
      flush()
      for (let i = 0; i < units.length; i += MAX_UNICODE_CHUNK_UNITS) {
        chunks.push({ kind: 'text', codeUnits: units.slice(i, i + MAX_UNICODE_CHUNK_UNITS) })
      }
      continue
    }
    if (current.length + units.length > MAX_UNICODE_CHUNK_UNITS) flush()
    current.push(...units)
  }
  flush()
  return chunks
}
