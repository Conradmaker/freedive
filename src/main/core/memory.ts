import { isWorkflowNote, normalizeWorkflowName, workflowFromNote } from './workflows'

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

/**
 * What the model reads: the user's instructions, then non-routine memory notes.
 * Local voice routines (`When I say “...”, ...`) run locally before the LLM,
 * so excluding them keeps the system prompt smaller and cache-friendlier.
 */
export function withMemory(settings: { customInstructions?: string; memory?: string[] }): string {
  const nonRoutines = (settings.memory ?? []).filter(
    (note) => !ROUTINE_NOTE.test(note) && !isWorkflowNote(note)
  )
  return [settings.customInstructions ?? '', ...nonRoutines].filter(Boolean).join('\n')
}

/**
 * Spoken routines (Opensky's saved workflows, by voice): "when I say morning, open Mail and Calendar"
 * saves a memory note in one fixed form, so Settings lists, edits and forgets it like any other.
 * Saying the phrase alone then runs the saved request, instantly when it is an instant command.
 */
const ROUTINE: ReadonlyArray<{ pattern: RegExp; saved: (phrase: string) => string; full: string }> = [
  {
    pattern: /^(?:please\s+)?when(?:ever)?\s+I\s+say\s+["“'‘]?(.+?)["”'’]?\s*[,:]\s*([\s\S]+)$/i,
    saved: (phrase) => `Got it. Say “${phrase}” and I’ll do that.`,
    full: REMEMBER[0]!.full
  },
  {
    pattern: /^["“'‘]?(.+?)["”'’]?\s*(?:이)?라고\s*(?:말)?하면\s*,?\s*([\s\S]+)$/,
    saved: (phrase) => `알겠어요. “${phrase}”라고 하면 할게요.`,
    full: REMEMBER[1]!.full
  },
  {
    pattern: /^["“「]?(.+?)["”」]?\s*と言ったら\s*[、,]?\s*([\s\S]+)$/,
    saved: (phrase) => `わかりました。「${phrase}」と言えばやります。`,
    full: REMEMBER[2]!.full
  },
  {
    pattern: /^(?:当|當)我(?:说|說)\s*["“「]?(.+?)["”」]?\s*[，,]\s*(?:就)?\s*([\s\S]+)$/,
    saved: (phrase) => `好的，说“${phrase}”我就去做。`,
    full: REMEMBER[3]!.full
  }
]
const ROUTINE_NOTE = /^When I say “(.+)”, ([\s\S]+)$/
const phraseKey = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[\s"“”'‘’「」.,!?。，！？、]+/gu, '')

export function parseRoutine(text: string): { note: string; saved: string; full: string } | null {
  for (const { pattern, saved, full } of ROUTINE) {
    const match = pattern.exec(text.trim())
    const phrase = match?.[1]?.trim()
    const request = match?.[2]?.trim().replace(/[.。！!]+$/u, '')
    if (phrase && request && phrase.length <= 40) {
      return { note: `When I say “${phrase}”, ${request}`.slice(0, 200), saved: saved(phrase), full }
    }
  }
  return null
}

// "save that as routine morning": the request just made becomes a routine (Skydive P2: save a sequence that worked).
const SAVE_LAST: readonly RegExp[] = [
  /^(?:please\s+)?(?:save|make)\s+(?:that|this|it)\s+(?:as\s+)?(?:a\s+)?routine\s+(?:called\s+|named\s+)?["“'‘]?(.+?)["”'’]?[.!]?$/i,
  /^(?:방금\s*(?:거|것|그거)|이거|그거)\s*(?:를|을)?\s*["“'‘]?(.+?)["”'’]?\s*(?:라는\s*)?루틴으로\s*저장(?:해)?\s*(?:줘요?|주세요)?[.!]?$/,
  /^(?:今の|それ|これ)を?\s*[「“]?(.+?)[」”]?\s*(?:という)?\s*ルーティン(?:として|で)\s*保存して(?:ください)?[。!]?$/,
  /^(?:把)?(?:刚才的|剛才的|这个|這個)\s*(?:保存|存)(?:为|為|成)\s*(?:例程|流程)\s*["“「]?(.+?)["”」]?[。!]?$/
]

/** "save that as routine …" with the last request: the same routine note and reply as "when I say …". */
export function parseSaveLast(text: string, lastRequest: string | undefined): { note: string; saved: string; full: string } | null {
  for (const [index, pattern] of SAVE_LAST.entries()) {
    const phrase = pattern.exec(text.trim())?.[1]?.trim()
    if (phrase && phrase.length <= 40 && lastRequest) {
      const { saved, full } = ROUTINE[index]!
      return { note: `When I say “${phrase}”, ${lastRequest}`.slice(0, 200), saved: saved(phrase), full }
    }
  }
  return null
}

/** The saved request for this phrase, if a routine note has it. */
export function routineFor(notes: readonly string[], text: string): string | undefined {
  const key = phraseKey(text)
  for (const note of notes) {
    const match = ROUTINE_NOTE.exec(note)
    if (match && key && phraseKey(match[1]!) === key) return match[2]
  }
  return undefined
}

const FORGET_PATTERNS: ReadonlyArray<{ pattern: RegExp; lang: 'en' | 'ko' | 'ja' | 'zh' }> = [
  { pattern: /^(?:please\s+)?forget\s+(?:that\s+|the\s+note\s+(?:about\s+)?|about\s+)?([\s\S]+)$/i, lang: 'en' },
  { pattern: /^(.+?)\s*(?:에\s*대한\s*)?(?:기억|메모)(?:을|를)?\s*(?:지워|삭제해|잊어)\s*(?:줘요?|주세요)?$|^(.+?)\s*잊어\s*(?:줘요?|주세요)?$/, lang: 'ko' },
  { pattern: /^(.+?)の?(?:記憶|メモ)を?(?:忘れ|消去|削除)して(?:ください)?$/, lang: 'ja' },
  { pattern: /^(?:请|請)?(?:忘记|忘記|删除记忆|刪除記憶)\s*[:：]?\s*([\s\S]+)$/, lang: 'zh' }
]

const MEMORY_LIST_PATTERNS: ReadonlyArray<{ pattern: RegExp; lang: 'en' | 'ko' | 'ja' | 'zh' }> = [
  { pattern: /^(?:what\s+do\s+you\s+remember|list\s+(?:my\s+)?(?:memory|memories|notes)|show\s+(?:my\s+)?(?:memory|saved\s+notes))\s*[?.!]*$/i, lang: 'en' },
  { pattern: /^(?:내가\s*기억하라고\s*한\s*(?:거|것)\s*뭐야|기억(?:\s*하고\s*있는\s*거|\s*목록|\s*리스트)\s*(?:보여\s*(?:줘요?|주세요)|알려\s*(?:줘요?|주세요)|뭐야))\s*[?？.!]*$/, lang: 'ko' },
  { pattern: /^(?:何を覚えてる|何を覚えていますか|メモリ一覧)[?？。]*$/, lang: 'ja' },
  { pattern: /^(?:你记住了什么|你記住了什麼|查看记忆|列出记忆)[?？。]*$/, lang: 'zh' }
]

/** Parse a spoken "forget <topic>" request so memory can be managed hands-free. */
export function parseForget(text: string): { query: string; lang: 'en' | 'ko' | 'ja' | 'zh' } | null {
  const trimmed = text.trim().replace(/[.。！!]+$/u, '')
  for (const { pattern, lang } of FORGET_PATTERNS) {
    const match = pattern.exec(trimmed)
    const query = match?.slice(1).find(Boolean)?.trim()
    if (query && query.length >= 2 && query.length <= 120) return { query, lang }
  }
  return null
}

/** Detect "what do you remember?" / "기억 목록 보여줘". */
export function asksMemoryList(text: string): { lang: 'en' | 'ko' | 'ja' | 'zh' } | null {
  const trimmed = text.trim()
  for (const { pattern, lang } of MEMORY_LIST_PATTERNS) {
    if (pattern.test(trimmed)) return { lang }
  }
  return null
}

/** Remove memory notes matching `query` (case-insensitive substring), leaving routines/workflows intact. */
export function forgetNotes(
  notes: readonly string[],
  query: string
): { next: string[]; removed: number } {
  const needle = query.trim().toLowerCase()
  if (!needle) return { next: [...notes], removed: 0 }
  const next: string[] = []
  let removed = 0
  for (const note of notes) {
    const isProtected = ROUTINE_NOTE.test(note) || isWorkflowNote(note)
    if (!isProtected && note.toLowerCase().includes(needle)) {
      removed += 1
      continue
    }
    next.push(note)
  }
  return { next, removed }
}

/** Explicitly remove a saved workflow note by name (called by `delete workflow <name>`). */
export function forgetWorkflowNote(
  notes: readonly string[],
  workflowName: string
): { next: string[]; removed: boolean } {
  const target = normalizeWorkflowName(workflowName)
  if (!target) return { next: [...notes], removed: false }
  const next: string[] = []
  let removed = false
  for (const note of notes) {
    const parsed = workflowFromNote(note)
    if (parsed && normalizeWorkflowName(parsed.name) === target) {
      removed = true
      continue
    }
    next.push(note)
  }
  return { next, removed }
}
