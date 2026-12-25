/** Kinds of thing people have a place of their own for. */
export const PURPOSES = ['watch', 'maps', 'shop', 'music', 'search', 'news', 'chat', 'mail', 'calendar', 'notes', 'translate', 'food', 'browser'] as const
export type Purpose = (typeof PURPOSES)[number]

/** What the person said of themselves, or does again and again: kept in the background for later requests (`core/facts.ts`). */
export interface MemoryFact {
  id: string
  /** One line, in the language they said it in. */
  text: string
  /** Words of the requests it matters for; none: it goes with every request. */
  cues: string[]
  /** Where they do a kind of thing, by a name Freedive knows ("netflix", "navermap", "KakaoTalk"). */
  does?: { what: Purpose; where: string }
  /** Said by them, or seen from what they ask for again and again. */
  from: 'said' | 'habit'
  at: number
}

export const MAX_FACTS = 60
export const FACT_MAX = 160
export const CUES_MAX = 12
export const CUE_MAX = 24
