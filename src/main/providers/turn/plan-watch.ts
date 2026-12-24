/**
 * Listens to a plan as it is written. Step's models stream only without JSON mode, and then one reply in thirty is none: it opens with a mark for a
 * tool call and goes on in a language of its own, or loses the thread within the JSON and writes on for half a minute (step-5, 12-25: 32 s and
 * 38 s for a reply that could not be used). Both are heard at once, the first by its first letter.
 */
export type Heard = 'waiting' | 'fine' | 'no plan' | 'broken'

export class PlanWatch {
  private readonly open: Array<'{' | '['> = []
  private started = false
  private ended = false
  private inText = false
  private escaped = false
  /** What may come next in what is open. */
  private next: 'key' | 'colon' | 'value' | 'more' = 'value'
  private word = false
  private heard: Heard = 'waiting'

  push(piece: string): Heard {
    for (const letter of piece) {
      if (this.heard === 'no plan' || this.heard === 'broken' || this.ended) break
      this.take(letter)
    }
    return this.heard
  }

  private take(letter: string): void {
    if (!this.started) {
      if (/[\s`]/.test(letter)) return
      // ```json
      if (letter !== '{' && this.heard === 'waiting' && !/[json]/.test(letter)) this.heard = 'no plan'
      if (letter !== '{') return
      this.started = true
      this.heard = 'fine'
    }
    if (this.inText) {
      if (this.escaped) this.escaped = false
      else if (letter === '\\') this.escaped = true
      else if (letter === '"') { this.inText = false; this.next = this.next === 'key' ? 'colon' : 'more' }
      return
    }
    if (this.word) {
      if (/[\w.+-]/.test(letter)) return
      this.word = false
      this.next = 'more'
    }
    if (/\s/.test(letter)) return
    if (letter === '}' || letter === ']') {
      const closes = this.open.pop()
      if (closes !== (letter === '}' ? '{' : '[') || this.next === 'colon' || (this.next === 'value' && letter === '}')) { this.heard = 'broken'; return }
      if (this.open.length === 0) this.ended = true
      this.next = 'more'
      return
    }
    switch (this.next) {
      case 'key':
        if (letter === '"') this.inText = true
        else this.heard = 'broken'
        return
      case 'colon':
        if (letter === ':') this.next = 'value'
        else this.heard = 'broken'
        return
      case 'more':
        if (letter === ',') this.next = this.open.at(-1) === '{' ? 'key' : 'value'
        else this.heard = 'broken'
        return
      case 'value':
        if (letter === '"') this.inText = true
        else if (letter === '{' || letter === '[') { this.open.push(letter); this.next = letter === '{' ? 'key' : 'value' }
        else if (/[\w.+-]/.test(letter)) this.word = true
        else this.heard = 'broken'
    }
  }
}
