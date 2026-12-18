/**
 * Spoken memory (Skydive's Memory): "remember that …" or "from now on, …"
 * saves one note every session reads, without a model call. Notes live apart
 * from the custom instructions, so Settings can list them and reset them
 * without touching what the user wrote. The reply is in the language the
 * request used. Only a final transcript is checked, so a half-heard sentence
 * is never saved.
 */
const REMEMBER: ReadonlyArray<{ pattern: RegExp; saved: string; full: string }> = [
  {
    pattern: /^(?:please\s+)?(?:remember(?:\s+that|\s*:)|from\s+now\s+on\s*,?)\s*([\s\S]+)$/i,
    saved: 'Got it. I’ll remember that.',
    full: 'Memory is full. Forget a note in Settings first.'
  },
  {
    // "앞으로는" only: a bare "앞으로" is "go forward".
    pattern: /^(?:기억해\s*(?:줘|주세요|둬)?\s*[:：,]|앞으로는\s*,?)\s*([\s\S]+)$/,
    saved: '기억해 둘게요.',
    full: '기억이 가득 찼어요. 설정에서 하나를 지워 주세요.'
  },
  {
    pattern: /^(?:覚えて(?:おいて)?(?:ください)?\s*[:：、,]|これからは\s*[、,]?)\s*([\s\S]+)$/,
    saved: '覚えておきます。',
    full: 'メモリがいっぱいです。先に設定で1つ削除してください。'
  },
  {
    pattern: /^(?:记住|記住|以后|以後|从现在起|從現在起)\s*[:：，,]\s*([\s\S]+)$/,
    saved: '我会记住的。',
    full: '记忆已满，请先在设置中删除一条。'
  },
  {
    pattern: /^(?:याद\s+रखो|याद\s+रखें|अब\s+से)\s*[:：,]\s*([\s\S]+)$/,
    saved: 'याद रखूँगा।',
    full: 'मेमोरी भर गई है। पहले सेटिंग्स में एक नोट हटाएँ।'
  }
]

/** How many notes memory keeps (the settings schema's cap). */
export const MAX_NOTES = 10

export function parseRemember(text: string): { note: string; saved: string; full: string } | null {
  for (const { pattern, saved, full } of REMEMBER) {
    const note = pattern.exec(text.trim())?.[1]?.trim().replace(/[.。！!]+$/u, '')
    if (note && !note.endsWith('?') && !note.endsWith('？')) return { note: note.slice(0, 200), saved, full }
  }
  return null
}

/** The notes with `note` added, or null when memory is full. */
export function addNote(notes: string[], note: string): string[] | null {
  if (notes.includes(note)) return notes
  return notes.length < MAX_NOTES ? [...notes, note] : null
}

/** What the model reads: the user's instructions, then what it was asked to remember. */
export function withMemory(settings: { customInstructions?: string; memory?: string[] }): string {
  return [settings.customInstructions ?? '', ...(settings.memory ?? [])].filter(Boolean).join('\n')
}
