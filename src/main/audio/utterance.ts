// Adapted from Freefall `audio/utterance.py` (MIT) — see THIRD_PARTY_NOTICES.md.
//
// Pre-transcription checks: silence never reaches STT or a cloud service,
// noise tags are stripped from transcripts, and a whole-utterance stop word
// stops the running task instead of being sent as a new request.

export const SILENCE_DBFS = -55
const WINDOW_SECONDS = 0.03
export const ECHO_OVERLAP_THRESHOLD = 0.6

const CJK_CHAR = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u
const WORD_CHAR = /[\p{L}\p{N}]/u

function normalizeEchoText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{Mn}/gu, '')
    .normalize('NFKC')
    .toLowerCase()
}

/**
 * Tokens used for TTS echo comparison: words for alphabetic languages and
 * overlapping character bigrams for CJK (Korean/Chinese/Japanese), where
 * whitespace tokenization would hide partial echoes.
 */
export function echoTokens(text: string): string[] {
  const tokens: string[] = []
  let word = ''
  let cjk: string[] = []
  const flushWord = (): void => {
    if (word) {
      tokens.push(word)
      word = ''
    }
  }
  const flushCjk = (): void => {
    if (cjk.length === 1) tokens.push(cjk[0]!)
    else if (cjk.length > 1) {
      for (let i = 0; i < cjk.length - 1; i += 1) tokens.push(`${cjk[i]}${cjk[i + 1]}`)
    }
    cjk = []
  }
  for (const ch of normalizeEchoText(text)) {
    if (CJK_CHAR.test(ch)) {
      flushWord()
      cjk.push(ch)
    } else if (WORD_CHAR.test(ch)) {
      // CJK spaces/punctuation are ignored so bigrams still span word
      // boundaries; a non-CJK word ends the current CJK run.
      flushCjk()
      word += ch
    } else {
      flushWord()
    }
  }
  flushWord()
  flushCjk()
  return tokens
}

/**
 * Fraction of transcript tokens present in the recent spoken TTS text
 * (multiset overlap, 0..1). Uses tokens + CJK bigrams, punctuation-insensitive.
 */
export function speechOverlapRatio(
  transcript: string,
  spoken: string | readonly string[]
): number {
  const source = echoTokens(transcript)
  if (source.length === 0) return 0
  const spokenTexts = typeof spoken === 'string' ? [spoken] : spoken
  const pool = new Map<string, number>()
  for (const text of spokenTexts) {
    for (const token of echoTokens(text)) {
      pool.set(token, (pool.get(token) ?? 0) + 1)
    }
  }
  if (pool.size === 0) return 0
  let matched = 0
  for (const token of source) {
    const available = pool.get(token) ?? 0
    if (available > 0) {
      matched += 1
      pool.set(token, available - 1)
    }
  }
  return matched / source.length
}

/** True when the transcript is mostly a repeat of what TTS just spoke. */
export function isEchoTranscript(
  transcript: string,
  spoken: string | readonly string[],
  threshold = ECHO_OVERLAP_THRESHOLD
): boolean {
  const cleaned = cleanTranscript(transcript)
  if (!cleaned) return false
  return speechOverlapRatio(cleaned, spoken) >= threshold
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
/**
 * What Whisper writes for noise or silence, learned from video captions: never a request, and heard
 * mid-task it would steer the task (Opensky `local-services.js`). Only a whole transcript counts.
 */
const PHANTOM_LINES = new Set(
  [
    'you',
    'thank you',
    'thank you so much',
    'thanks for watching',
    'thank you for watching',
    'please subscribe',
    'like and subscribe',
    'subtitles by',
    'amara.org',
    'bye bye',
    '시청해주셔서 감사합니다',
    '시청해 주셔서 감사합니다',
    '구독과 좋아요 부탁드립니다',
    '구독과 좋아요',
    '자막 제공',
    'mbc 뉴스',
    'kbs 뉴스',
    'sbs 뉴스',
    'ご視聴ありがとうございました',
    'チャンネル登録お願いします',
    '字幕提供',
    '谢谢观看',
    '谢谢大家',
    '请订阅',
    '請訂閱',
    'देखने के लिए धन्यवाद'
  ].map((line) => normalizeForStop(line).replace(/\s/g, ''))
)

/**
 * A hesitation sound alone ("음…", "um", "えーと", "嗯") is no request: sent on, a subscription brain spends a
 * whole round (about 2 s) on it and may act on a guess. Sounds that can mean yes ("어", "응", "네", "ok") stay,
 * since they may answer a question Freedive asked.
 */
const HESITATION_ONLY = /^(?:(?:으?음+|흠+|um+|uh+m*|hmm+|erm+|えー+と?|えっと|うーん|嗯+|呃+)[\s,.…~!?？。、]*)+$/i

/** Detects Whisper filler/stutter hallucinations ("the the the the", "어 어 어 어", "아아아아아아"). */
export function isRepeatedSyllableHallucination(text: string): boolean {
  const cleaned = text.trim().toLowerCase()
  if (!cleaned) return false
  // Single non-digit character repeated 6+ times (e.g. "아아아아아아", "aaaaaa").
  if (/^([^\s\d])\1{5,}$/u.test(cleaned.replace(/\s+/g, ''))) return true
  const tokens = cleaned.split(/\s+/).filter(Boolean)
  if (tokens.length >= 4) {
    const first = tokens[0]!
    if (first.length <= 4 && tokens.every((t) => t === first)) return true
  }
  return false
}

/** Spoken words only; "" for noise tags or a line Whisper makes up from noise. */
export function cleanTranscript(text: string): string {
  if (!text) return ''
  const words = text.replace(NOISE_TAGS, ' ')
  if (!HAS_WORD.test(words)) return ''
  const collapsed = words.replace(/\s+/g, ' ').trim()
  if (PHANTOM_LINES.has(normalizeForStop(collapsed).replace(/\s/g, ''))) return ''
  if (isRepeatedSyllableHallucination(collapsed)) return ''
  if (HESITATION_ONLY.test(collapsed)) return ''
  return collapsed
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
    // Said while something is going wrong (Freefall #2791): nothing more is done, and "go on" takes it up again.
    'wait',
    'wait a second',
    'wait a minute',
    'wait a moment',
    'hold on',
    'hang on',
    'hold it',
    // Korean
    '멈춰',
    // "Stop" said to a Korean Mac.
    '스톱',
    '스탑',
    '멈춰줘',
    '멈춰 줘',
    '멈춰 주세요',
    '그만',
    '그만해',
    '그만둬',
    '정지',
    '중지',
    '취소',
    '멈춰 봐',
    '멈춰봐',
    '그만 멈춰',
    '잠깐',
    '잠깐만',
    '잠깐만요',
    '잠시만',
    '잠시만요',
    '기다려',
    '기다려 봐',
    '기다려봐',
    '기다려 줘',
    '기다려줘',
    '잠깐 기다려',
    '잠깐만 기다려',
    // Japanese, Chinese
    '止めて',
    'やめて',
    'やめてください',
    'ストップ',
    '止まれ',
    '止まって',
    '待って',
    'ちょっと待って',
    '待った',
    '停止',
    '停止して',
    '停',
    '停下',
    '停下吧',
    '停一下',
    '别动',
    '等一下',
    '等等',
    '等一等',
    '慢着',
    '取消',
    // Hindi, Arabic, Russian
    'रुको',
    'रोको',
    'बंद करो',
    'रुक जाओ',
    'रुकिए',
    'एक मिनट',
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
  '프리다이브',
  // "이제 그만", "거기서 멈춰", "just stop": the same words, said with a little more.
  '이제',
  '일단',
  '지금',
  '거기서',
  '좀',
  'just',
  'now',
  'もう'
].map(normalizeForStop)

const POLITE_SET = new Set(POLITE_WORDS)

const NO_WORDS = new Set(['no', 'nope', 'oh', '아니', '아니야', '아니요', '야', 'いや', 'いいえ', '不', '不是', 'नहीं'].map(normalizeForStop))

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
  // "No, stop." "아니 멈춰." Never a "no" alone: that answers a question.
  if (words.length > 1 && NO_WORDS.has(words[0] ?? '') && isStopPhrase(words.slice(1).join(' '))) return true
  // "잠깐 멈춰", "wait, stop": two of them, one after the other. It went on working through that (TASK-85).
  if (words.length <= 6 && words.some((_, at) => at > 0 && STOP_WORDS.has(words.slice(0, at).join(' ')) && STOP_WORDS.has(words.slice(at).join(' ')))) return true
  return words.length <= 3 && words.length >= 2 && new Set(words).size === 1 && STOP_WORDS.has(words[0] ?? '')
}
