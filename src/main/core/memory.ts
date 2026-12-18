/**
 * Spoken memory (Skydive's Memory): "remember that …" or "from now on, …"
 * adds one line to the custom instructions every session reads, without a
 * model call. The reply is in the language the request used. Only a final
 * transcript is checked, so a half-heard sentence is never saved.
 */
const REMEMBER: ReadonlyArray<{ pattern: RegExp; saved: string; full: string }> = [
  {
    pattern: /^(?:please\s+)?(?:remember(?:\s+that|\s*:)|from\s+now\s+on\s*,?)\s*([\s\S]+)$/i,
    saved: 'Got it. I’ll remember that.',
    full: 'Your instructions are full. Make room in Settings first.'
  },
  {
    // "앞으로는" only: a bare "앞으로" is "go forward".
    pattern: /^(?:기억해\s*(?:줘|주세요|둬)?\s*[:：,]|앞으로는\s*,?)\s*([\s\S]+)$/,
    saved: '기억해 둘게요.',
    full: '지침이 가득 찼어요. 설정에서 먼저 줄여 주세요.'
  },
  {
    pattern: /^(?:覚えて(?:おいて)?(?:ください)?\s*[:：、,]|これからは\s*[、,]?)\s*([\s\S]+)$/,
    saved: '覚えておきます。',
    full: '指示がいっぱいです。先に設定で減らしてください。'
  },
  {
    pattern: /^(?:记住|記住|以后|以後|从现在起|從現在起)\s*[:：，,]\s*([\s\S]+)$/,
    saved: '我会记住的。',
    full: '指示已满，请先在设置中删减。'
  },
  {
    pattern: /^(?:याद\s+रखो|याद\s+रखें|अब\s+से)\s*[:：,]\s*([\s\S]+)$/,
    saved: 'याद रखूँगा।',
    full: 'निर्देश भर गए हैं। पहले सेटिंग्स में जगह बनाएँ।'
  }
]

/** Room for the line in custom instructions (their 1000-character cap). */
export const MAX_INSTRUCTIONS = 1000

export function parseRemember(text: string): { note: string; saved: string; full: string } | null {
  for (const { pattern, saved, full } of REMEMBER) {
    const note = pattern.exec(text.trim())?.[1]?.trim().replace(/[.。！!]+$/u, '')
    if (note && !note.endsWith('?') && !note.endsWith('？')) return { note: note.slice(0, 200), saved, full }
  }
  return null
}

/** The instructions with `note` added on its own line, or null when it does not fit. */
export function withNote(instructions: string, note: string): string | null {
  if (instructions.split('\n').includes(note)) return instructions
  const next = instructions ? `${instructions}\n${note}` : note
  return next.length <= MAX_INSTRUCTIONS ? next : null
}
