const OPEN = '<think>'
const CLOSE = '</think>'

/**
 * Some models write their thinking in front of the answer, in `<think>…</think>`, as part of the same text. It often
 * holds a draft of the plan, and the first action of a draft must not run while the model is still making up its mind.
 * Only what stands before the answer is left out: the same words inside the answer (text to type) stay.
 */
export class LeadingThoughts {
  private held = ''
  private state: 'before' | 'thinking' | 'answer' = 'before'

  /** The part of this piece that belongs to the answer. */
  push(piece: string): string {
    if (this.state === 'answer') return piece
    this.held += piece
    for (;;) {
      if (this.state === 'thinking') {
        const end = this.held.indexOf(CLOSE)
        if (end < 0) {
          // The end mark may be cut in two.
          this.held = this.held.slice(-(CLOSE.length - 1))
          return ''
        }
        this.held = this.held.slice(end + CLOSE.length)
        this.state = 'before'
      }
      const start = this.held.trimStart()
      if (start.startsWith(OPEN)) {
        this.held = start.slice(OPEN.length)
        this.state = 'thinking'
        continue
      }
      if (OPEN.startsWith(start)) return ''
      this.state = 'answer'
      const answer = this.held
      this.held = ''
      return answer
    }
  }

  /** What was held back when the text ended (a lone "<th"). */
  end(): string {
    const rest = this.state === 'before' ? this.held : ''
    this.held = ''
    return rest
  }
}

export function withoutLeadingThoughts(text: string): string {
  const thoughts = new LeadingThoughts()
  return thoughts.push(text) + thoughts.end()
}
