// Adapted from Freefall `audio/utterance.py` (MIT) — see THIRD_PARTY_NOTICES.md.
//
// Pre-transcription checks: silence never reaches STT or a cloud service,
// noise tags are stripped from transcripts, and a whole-utterance stop word
// stops the running task instead of being sent as a new request.

export const SILENCE_DBFS = -55
const WINDOW_SECONDS = 0.03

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
    // "그만 그만 그만 그만!" is somebody who means it.
    if (first.length <= 4 && tokens.every((t) => t === first)) return !STOP_WORDS.has(normalizeForStop(first))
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
    'quit it',
    'stop doing that',
    "stop what you're doing",
    "don't do that",
    "don't do it",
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
    '그만하자',
    '그만하세요',
    '그만 해',
    '그만해 줘',
    '그만해줘',
    '그만 좀 해',
    '중단',
    '중단해',
    '중단해 줘',
    '중지해',
    '중지해 줘',
    '정지해',
    '정지해 줘',
    '멈춰라',
    '멈춰요',
    '멈추자',
    '멈추세요',
    '스톱해',
    '취소해',
    '취소해 줘',
    '취소해줘',
    '취소할게',
    '하지 마',
    '하지마',
    '그거 하지 마',
    '하지 말라고',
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
    'ストップして',
    'やめろ',
    '止めろ',
    'やめといて',
    '中止',
    '中止して',
    '中断',
    '中断して',
    'キャンセル',
    'キャンセルして',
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
    '停下来',
    '停住',
    '停一停',
    '住手',
    '中止',
    '终止',
    '終止',
    '别做了',
    '别弄了',
    '不要做了',
    '算了',
    '算了吧',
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
    'रुक जा',
    'रोक दो',
    'बस करो',
    'मत करो',
    'कैंसल',
    'कैंसिल',
    'कैंसल करो',
    'कैंसिल करो',
    'रद्द करो',
    'एक मिनट',
    // Apple's recognizer writes Hindi in Latin letters.
    'ruko',
    'roko',
    'ruk jao',
    'ruk jaao',
    'rukiye',
    'band karo',
    'bas karo',
    'rok do',
    'cancel karo',
    'ek minat',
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

/**
 * Said before a stop or behind it, and no part of it: "오케이 그만", "아 됐어 멈춰", "alright, just stop", "stop right there". Of 406
 * such ways to say it 228 were no stop: it went on working, or the video was paused in its place (TASK-100).
 */
const BESIDE_STOP = [
  'hey', 'yo', 'ok', 'okay', 'alright', 'all right', 'right', 'oh', 'ah', 'um', 'uh', 'hm', 'hmm', 'so', 'well', 'then', 'good', 'great', 'fine', 'please', 'just', 'now', 'freedive',
  'right now', 'right there', 'right here', 'right away', 'there', 'here', 'for a second', 'for a sec', 'for a moment', 'for a minute', 'for now', 'quickly', 'immediately', 'already', 'at once',
  'thanks', 'thank you', 'man', 'dude', 'can you', 'could you', 'would you', 'will you', 'you can', 'everything',
  "s'il te plait", "s'il vous plait", 'por favor', 'bitte', 'من فضلك',
  '제발', '부탁해', '부탁해요', '프리다이브', '헤이', '야', '아', '어', '음', '응', '네', '자', '저기', '저기요', '오케이', '오키', '그래', '그럼', '좋아', '됐어', '됐고', '됐다', '그냥', '이제', '일단', '지금',
  '거기서', '여기서', '거기까지', '여기까지', '좀', '다', '전부', '빨리', '얼른', '어서', '당장', '바로',
  'もう', 'あ', 'あっ', 'ああ', 'えっと', 'えーと', 'うん', 'はい', 'よし', 'ねえ', 'おい', 'じゃあ', 'ちょっと', 'オッケー', 'オーケー', '一旦', 'いったん', 'とりあえず', 'お願い', 'お願いします', '早く', 'はやく', 'すぐ',
  'すぐに', '今', '今すぐ', 'そこで', 'ここで', 'ください', '下さい', 'くれる', 'もらえる', 'ね', 'よ', 'フリーダイブ',
  '好', '好了', '好的', '行', '行了', '可以', '可以了', '嗯', '啊', '哦', '那', '那就', '就', '先', '快', '快点', '赶紧', '马上', '立刻', '现在', '请', '你', '给我', '到这里', '在这里', '吧', '了', '一下', '谢谢',
  'कृपया', 'प्लीज़', 'अरे', 'बस', 'ठीक है', 'अब', 'अच्छा', 'यार', 'भाई', 'ज़रा', 'अभी', 'तुरंत', 'जल्दी', 'यहीं', 'वहीं', 'ओके', 'सुनो', 'चलो'
]
/** Japanese and Chinese are written without spaces between the words. */
const [RUN_ON, SPACED] = [true, false].map((runOn) =>
  BESIDE_STOP.filter((word) => /^[぀-ヿー一-鿿]+$/.test(word) === runOn)
    .map(normalizeForStop)
    .sort((a, b) => b.length - a.length)
    .join('|')
)
const BEFORE_STOP = new RegExp(`^(?:(?:${SPACED}) |(?:${RUN_ON}) ?)+`)
const BEHIND_STOP = new RegExp(`(?: (?:${SPACED})| ?(?:${RUN_ON}))+$`)

const NO_WORDS = new Set(['no', 'nope', '아니', '아니야', '아니요', 'いや', 'いやいや', 'いいえ', '不', '不不', '不是', 'नहीं', 'nahin', 'nahi'].map(normalizeForStop))

const barely = (phrase: string): string => phrase.replace(BEFORE_STOP, '').replace(BEHIND_STOP, '')
/** Known with what stands before it as well: "ちょっと待って", "停一下". */
const saysStop = (phrase: string): boolean =>
  [phrase, phrase.replace(BEFORE_STOP, ''), phrase.replace(BEHIND_STOP, ''), barely(phrase)].some((one) => STOP_WORDS.has(one) || STOP_WORDS.has(one.replace(/^(\S+?)(?: ?\1)+$/, '$1')))

/**
 * True only when the whole utterance is a stop word (optionally with polite
 * words or the same word repeated). "stop the timer" stays a normal request.
 */
export function isStopPhrase(text: string): boolean {
  const cleaned = cleanTranscript(text)
  if (!cleaned) return false
  const normalized = normalizeForStop(cleaned)
  if (!normalized) return false
  const phrase = barely(normalized)
  if (saysStop(normalized)) return true
  const words = phrase.split(' ')
  // "No, stop." "아니 멈춰." Never a "no" alone: that answers a question.
  if (words.length > 1 && NO_WORDS.has(words[0] ?? '') && isStopPhrase(words.slice(1).join(' '))) return true
  // "잠깐 멈춰", "wait, stop": two of them, one after the other. It went on working through that (TASK-85).
  return words.length <= 6 && words.some((_, at) => at > 0 && saysStop(words.slice(0, at).join(' ')) && saysStop(words.slice(at).join(' ')))
}
