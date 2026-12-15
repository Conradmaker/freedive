export type UnicodeTypingChunk =
  | { kind: 'text'; codeUnits: number[] }
  | { kind: 'enter' }

/** CGEventKeyboardSetUnicodeString works reliably with small buffers. */
export const MAX_UNICODE_CHUNK_UNITS = 20

/**
 * Split text for layout-independent Unicode typing (macOS CGEvent, Windows
 * KEYEVENTF_UNICODE). The characters are sent as Unicode code units, so the
 * active keyboard layout (ANSI, ISO, Korean, …) cannot alter what is typed.
 *
 * - `\n` becomes a Return key press; `\r` is dropped (CRLF collapses to one press).
 * - Chunks stay within MAX_UNICODE_CHUNK_UNITS code units.
 * - A surrogate pair (emoji, rare CJK) is never split across chunks.
 */
export function planUnicodeTyping(text: string): UnicodeTypingChunk[] {
  const chunks: UnicodeTypingChunk[] = []
  let current: number[] = []
  const flush = (): void => {
    if (current.length > 0) {
      chunks.push({ kind: 'text', codeUnits: current })
      current = []
    }
  }

  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i)
    if (code === 13) continue
    if (code === 10) {
      flush()
      chunks.push({ kind: 'enter' })
      continue
    }
    const isHighSurrogate = code >= 0xd800 && code <= 0xdbff
    const next = i + 1 < text.length ? text.charCodeAt(i + 1) : 0
    const isPair = isHighSurrogate && next >= 0xdc00 && next <= 0xdfff
    const needed = isPair ? 2 : 1
    if (current.length + needed > MAX_UNICODE_CHUNK_UNITS) flush()
    current.push(code)
    if (isPair) {
      current.push(next)
      i += 1
    }
  }
  flush()
  return chunks
}
