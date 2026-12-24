// Freedive's own voice comes back through the microphone, and people talk over it. What the recognizer then writes is a
// mixture: "Photo 2 as it starved now" for "Photo 2 has its star now", or "이번 사진에 별표를 알았어요. 그만해" with the
// person's word behind it. Compared word by word, the first read as a person (it cut itself short) and the second as an
// echo (the stop was lost), measured on 2026-12-24 (TASK-85). So both are written as they sound, letter by letter, the
// stretch Freedive was saying is found in what was heard, and only the words around it are the person's.

const LETTER = /[\p{L}\p{N}]/u
/** One of these says as much as two letters of an alphabet. */
const WHOLE_SOUND = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u
const HANGUL = /\p{Script=Hangul}/u
/** So many letters in a row are an echo; fewer are words two people may share ("star", "별표"). */
const ECHO_LETTERS = 8
/** Or this much of all that was heard. */
const ECHO_SHARE = 0.75
/** A short word counts only when Freedive said that very word: "네" is an answer though "하겠네요" holds it. */
const SHORT_LETTERS = 5

const KO_DIGITS = ['영', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구']
const EN_SMALL = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ')
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

function koreanNumber(n: number): string {
  if (n === 0) return KO_DIGITS[0]!
  let said = ''
  for (const [unit, name] of [[1000, '천'], [100, '백'], [10, '십'], [1, '']] as const) {
    const digit = Math.floor(n / unit) % 10
    if (digit > 0) said += `${digit === 1 && unit > 1 ? '' : KO_DIGITS[digit]}${name}`
  }
  return said
}

function englishNumber(n: number): string {
  if (n < 20) return EN_SMALL[n]!
  if (n < 100) return `${EN_TENS[Math.floor(n / 10)]}${n % 10 ? EN_SMALL[n % 10] : ''}`
  if (n < 1000) return `${EN_SMALL[Math.floor(n / 100)]}hundred${n % 100 ? englishNumber(n % 100) : ''}`
  return `${englishNumber(Math.floor(n / 1000))}thousand${n % 1000 ? englishNumber(n % 1000) : ''}`
}

/** Vowels and doubled consonants the recognizer takes for one another ("이어서" as "이 여자"). */
const SOUNDS_LIKE = new Map([...'\u1163\u1161 \u1167\u1165 \u116d\u1169 \u1172\u116e \u1166\u1162 \u1168\u1162 \u1164\u1162 \u1101\u1100 \u1104\u1103 \u1108\u1107 \u110a\u1109 \u110d\u110c'.split(' ')].map((pair) => [pair[0]!, pair[1]!]))

/** Letters as they sound: Korean by its parts, "2번" as "이번", "Photo 2" as "photo two". */
function letters(text: string, korean: boolean, latin: boolean): string[] {
  const spelled = text.replace(/\d+/g, (digits) => {
    const n = Number(digits)
    return digits.length > 4 || (!korean && !latin) ? digits : korean ? koreanNumber(n) : englishNumber(n)
  })
  const out: string[] = []
  for (const ch of spelled.normalize('NFKD').replace(/\p{Mn}/gu, '').toLowerCase()) {
    if (!LETTER.test(ch)) continue
    out.push(SOUNDS_LIKE.get(ch) ?? ch)
    if (WHOLE_SOUND.test(ch)) out.push(`${ch}+`)
  }
  return out
}

/** Words, or single characters where words are not set apart (Chinese, Japanese). */
function units(text: string): string[] {
  return text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]|[^\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+|\s+/gu) ?? []
}

/** The stretch of `heard` that sounds most like a stretch of `spoken` (Smith–Waterman), and which letters are the same. */
function likest(heard: readonly string[], spoken: readonly string[]): { score: number; from: number; to: number; same: Set<number> } {
  const width = spoken.length + 1
  const score = new Int16Array((heard.length + 1) * width)
  let best = 0
  let end = 0
  for (let i = 1; i <= heard.length; i += 1) {
    for (let j = 1; j < width; j += 1) {
      const at = i * width + j
      const value = Math.max(0, score[at - width - 1]! + (heard[i - 1] === spoken[j - 1] ? 1 : -1), score[at - width]! - 1, score[at - 1]! - 1)
      score[at] = value
      if (value > best) [best, end] = [value, at]
    }
  }
  const same = new Set<number>()
  let at = end
  while (score[at]! > 0) {
    const [i, j] = [Math.floor(at / width), at % width]
    const equal = heard[i - 1] === spoken[j - 1]
    if (score[at] === score[at - width - 1]! + (equal ? 1 : -1)) {
      if (equal) same.add(i - 1)
      at -= width + 1
    } else at -= score[at] === score[at - width]! - 1 ? width : 1
  }
  return { score: best, from: Math.floor(at / width), to: Math.floor(end / width), same }
}

/** How much of a few words is also in what Freedive says (0..1): "여자 다음" for "이어서 다음" is half its own. */
export function likeOwnVoice(heard: string, spoken: readonly string[]): number {
  const all = spoken.join(' ')
  const korean = HANGUL.test(all) || HANGUL.test(heard)
  const latin = /\p{Script=Latin}/u.test(all)
  const line = letters(heard, korean, latin)
  return line.length === 0 ? 0 : likest(line, letters(all, korean, latin)).score / line.length
}

/** How alike two sentences sound (0..1), whichever way round. */
export function soundsAlike(a: string, b: string): number {
  return Math.min(likeOwnVoice(a, [b]), likeOwnVoice(b, [a]))
}

/**
 * What was heard, without what Freedive was just saying. `own` tells whether any of it was; the rest is the person's,
 * and empty when nobody else spoke.
 */
export function withoutOwnVoice(heard: string, spoken: readonly string[]): { rest: string; own: boolean } {
  const all = spoken.join(' ')
  const korean = HANGUL.test(all) || HANGUL.test(heard)
  const latin = /\p{Script=Latin}/u.test(all)
  const parts = units(heard).map((text) => ({ text, letters: letters(text, korean, latin), own: false }))
  const theirs = spoken.map((one) => letters(one, korean, latin))
  if (theirs.every((one) => one.length === 0)) return { rest: heard.trim(), own: false }
  // Two sentences are never one stretch.
  const said = theirs.flatMap((one, n) => [...one, `|${n}`])
  const words = new Set(units(all).map((word) => letters(word, korean, latin).join('')))
  // What Freedive says may come in two stretches, with the person between them.
  for (let round = 0; round < 4; round += 1) {
    const left = parts.filter((part) => !part.own && part.letters.length > 0)
    const line = left.flatMap((part) => part.letters)
    if (line.length === 0) break
    if (line.length <= SHORT_LETTERS) {
      if (left.every((part) => words.has(part.letters.join('')))) for (const part of left) part.own = true
      break
    }
    const { score, from, to, same } = likest(line, said)
    if (score < ECHO_LETTERS && !(to - from >= line.length * ECHO_SHARE && score >= line.length / 2)) break
    let start = 0
    let any = false
    for (const part of left) {
      const next = start + part.letters.length
      let count = 0
      for (let i = Math.max(start, from); i < Math.min(next, to); i += 1) if (same.has(i)) count += 1
      if (count * 2 >= part.letters.length) any = part.own = true
      start = next
    }
    if (!any) break
  }
  const own = parts.some((part) => part.own)
  if (!own) return { rest: heard.trim(), own }
  // One odd word in the middle of its own sentence is that sentence misread ("Photo 2 and star now").
  const spelt = parts.filter((part) => part.letters.length > 0)
  spelt.forEach((part, n) => {
    if (!part.own && spelt[n - 1]?.own && spelt[n + 1]?.own) part.own = true
  })
  const rest = parts.filter((part) => !part.own).map((part) => part.text).join('').replace(/\s+/g, ' ').replace(/^[\s\p{P}]+/u, '').trim()
  return { rest: LETTER.test(rest) ? rest : '', own }
}
