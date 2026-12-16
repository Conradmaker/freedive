// Adapted from Freefall `audio/utterance.py` (MIT) — see THIRD_PARTY_NOTICES.md.
//
// Pre-transcription checks: silence never reaches STT or a cloud service,
// noise tags are stripped from transcripts, and a whole-utterance stop word
// stops the running task instead of being sent as a new request.

export const SILENCE_DBFS = -55
const WINDOW_SECONDS = 0.03

/** RMS level in dBFS (0..32768 full scale) for a PCM16 slice. */
export function rmsDbfs(pcm: ArrayLike<number>, start = 0, end = pcm.length): number {
  const from = Math.max(0, start)
  const to = Math.min(pcm.length, end)
  if (to <= from) return -120
  let sum = 0
  for (let i = from; i < to; i += 1) {
    const sample = pcm[i] ?? 0
    sum += sample * sample
  }
  const rms = Math.sqrt(sum / (to - from)) / 32768
  if (rms <= 0) return -120
  return 20 * Math.log10(rms)
}

/**
 * True when at least one 30 ms window is louder than -55 dBFS. Quieter
 * recordings (digital or near silence) are not transcribed or sent anywhere;
 * speech from any microphone sits well above this floor.
 */
export function heardSpeech(pcm: ArrayLike<number>, sampleRate: number): boolean {
  if (!sampleRate || sampleRate <= 0) return false
  const windowSamples = Math.max(1, Math.floor(sampleRate * WINDOW_SECONDS))
  const length = pcm.length
  for (let start = 0; start < length; start += windowSamples) {
    const end = Math.min(length, start + windowSamples)
    if (end <= start) break
    let sum = 0
    for (let i = start; i < end; i += 1) {
      const sample = pcm[i] ?? 0
      sum += sample * sample
    }
    const rms = Math.sqrt(sum / (end - start)) / 32768
    if (rms > 0 && 20 * Math.log10(rms) > SILENCE_DBFS) return true
  }
  return false
}

const NOISE_TAGS = /\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|[♪♫]+/g
const HAS_WORD = /[\p{L}\p{N}]/u

/** Spoken words only; "" when the transcript holds nothing but noise tags. */
export function cleanTranscript(text: string): string {
  if (!text) return ''
  const words = text.replace(NOISE_TAGS, ' ')
  if (!HAS_WORD.test(words)) return ''
  return words.replace(/\s+/g, ' ').trim()
}

export function normalizeForStop(text: string): string {
  const normalized = text
    .replace(/’/g, "'")
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .toLowerCase()
  let out = ''
  for (const ch of normalized) {
    if (ch === "'" || ch === '-') {
      out += ch
    } else if (/\p{P}/u.test(ch) || /\p{S}/u.test(ch)) {
      out += ' '
    } else {
      out += ch
    }
  }
  return out.replace(/\s+/g, ' ').trim().replace(/^['-]+|['-]+$/g, '')
}

const STOP_WORDS: ReadonlySet<string> = new Set(
  [
    // English
    'stop',
    'stop it',
    'stop now',
    'stop that',
    'stop stop',
    'cancel',
    'cancel that',
    'cancel it',
    'abort',
    'halt',
    'never mind',
    'nevermind',
    'freeze',
    // Korean
    '멈춰',
    '멈춰줘',
    '멈춰 주세요',
    '그만',
    '그만해',
    '그만둬',
    '정지',
    '중지',
    '취소',
    '스톱',
    // Japanese, Chinese
    '止めて',
    'やめて',
    'やめてください',
    'ストップ',
    '止まれ',
    '止まって',
    '停止',
    '停止して',
    '停',
    '停下',
    '停下吧',
    '停一下',
    '别动',
    '取消',
    // Hindi, Arabic, Russian
    'रुको',
    'रोको',
    'बंद करो',
    'रुक जाओ',
    'توقف',
    'وقف',
    'قف',
    'أوقف',
    'اوقف',
    'كفى',
    'إلغاء',
    'الغاء',
    'ألغ',
    'الغ',
    'стоп',
    'остановись',
    'хватит',
    'отмена',
    'прекрати',
    // European languages
    'arrête',
    'arrete',
    'arrêtez',
    'arretez',
    'arrête-toi',
    'arrête toi',
    'arrête ça',
    'stoppe',
    'annule',
    'annuler',
    'para',
    'pare',
    'detente',
    'alto',
    'cancela',
    'basta',
    'parar',
    'stopp',
    'abbrechen',
    'aufhören',
    'hör auf'
  ].map(normalizeForStop)
)

const POLITE_WORDS = [
  'hey',
  'ok',
  'okay',
  'please',
  'freedive',
  "s'il te plait",
  "s'il vous plait",
  'por favor',
  'bitte',
  'من فضلك',
  'कृपया',
  '제발',
  '부탁해',
  '부탁해요',
  '프리다이브'
].map(normalizeForStop)

const POLITE_SET = new Set(POLITE_WORDS)

function stripPolite(words: string[]): string[] {
  let start = 0
  let end = words.length
  while (start < end && POLITE_SET.has(words[start] ?? '')) start += 1
  while (end > start && POLITE_SET.has(words[end - 1] ?? '')) end -= 1
  // Two-word polite phrases ("s'il te plait") are checked as raw prefixes too.
  const joined = words.join(' ')
  for (const polite of POLITE_WORDS) {
    if (!polite.includes(' ')) continue
    if (joined.startsWith(`${polite} `)) return words.slice(polite.split(' ').length)
    if (joined.endsWith(` ${polite}`)) return words.slice(0, -polite.split(' ').length)
  }
  return words.slice(start, end)
}

/**
 * True only when the whole utterance is a stop word (optionally with polite
 * words or the same word repeated). "stop the timer" stays a normal request.
 */
export function isStopPhrase(text: string): boolean {
  const cleaned = cleanTranscript(text)
  if (!cleaned) return false
  const normalized = normalizeForStop(cleaned)
  if (!normalized) return false
  const words = stripPolite(normalized.split(' ').filter(Boolean))
  if (words.length === 0) return false
  const phrase = words.join(' ')
  if (STOP_WORDS.has(phrase)) return true
  return words.length <= 3 && words.length >= 2 && new Set(words).size === 1 && STOP_WORDS.has(words[0] ?? '')
}
