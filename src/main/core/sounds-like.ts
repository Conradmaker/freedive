// "창타다" for "창 닫아", "맨 미드로 죽" for "맨 밑으로 쭉": short commands are what a recognizer gets wrong most, as it has no sentence
// to go by. The words Freedive knows are few, so a sentence that says nothing here is compared with them by sound, and the nearest
// one that does say something is what was meant (candidates by sound from a list, then the whole judged: arXiv 2506.06117). Of 287
// one-step requests in the Mac's voices Apple's recognizer got 206 right; with its other readings and this 258 are (TASK-98).

/** A word as Freedive's rules write it, and the sounds it is made of. */
export interface SoundWord {
  text: string
  sounds: Uint8Array
  /** Syllables in Korean, words elsewhere. */
  count: number
  /** No further off than this, where the word is so short that others sound like it: "티비" is no "티빙", "집에" no "딥엘". */
  most?: number
}
/** A sentence near to what was heard, and how far from it: about one for a sound that is another one. */
export interface Near {
  text: string
  off: number
}

// Small letters are the stops and nasals that close a syllable: they are barely heard. The rest of the capitals are for Latin.
const SOUNDS = [...'ㄱㄲㅋkㄷㄸㅌtㅂㅃㅍpㅅㅆㅈㅉㅊㄴnㅁmㄹlㅎgFWYㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const NUMBER = new Map(SOUNDS.map((sound, at) => [sound, at]))
const KINDS: Record<string, string> = { K: 'ㄱㄲㅋk', T: 'ㄷㄸㅌt', P: 'ㅂㅃㅍp', S: 'ㅅㅆ', C: 'ㅈㅉㅊ', N: 'ㄴn', M: 'ㅁm', R: 'ㄹl', H: 'ㅎ', G: 'g', F: 'F', W: 'W', Y: 'Y' }
const kindOf = (sound: string): string | undefined => Object.keys(KINDS).find((kind) => KINDS[kind]!.includes(sound))
/** Two kinds of consonant, and how unlike they are; any other two are 1. */
const UNLIKE: Record<string, number> = {
  CT: 0.5, CS: 0.6, ST: 0.7, NR: 0.5, MN: 0.5, GN: 0.4, GM: 0.4, HK: 0.6, HT: 0.8, HP: 0.8, KT: 0.8, KP: 0.8, PT: 0.8, MP: 0.7, NT: 0.7, RT: 0.7, GK: 0.6, FP: 0.3, FH: 0.6, PW: 0.6, FW: 0.6, WY: 0.8
}
const VOWELS_UNLIKE: Record<string, number> = {
  ㅐㅔ: 0, ㅐㅖ: 0.2, ㅔㅖ: 0.1, ㅓㅗ: 0.4, ㅡㅜ: 0.3, ㅡㅓ: 0.4, ㅗㅜ: 0.4, ㅏㅓ: 0.5, ㅣㅡ: 0.6, ㅏㅑ: 0.3, ㅓㅕ: 0.3, ㅗㅛ: 0.3, ㅜㅠ: 0.3, ㅏㅘ: 0.4, ㅓㅝ: 0.3, ㅗㅝ: 0.4, ㅜㅝ: 0.4, ㅐㅙ: 0.3, ㅔㅚ: 0.3,
  ㅔㅞ: 0.3, ㅐㅚ: 0.3, ㅐㅞ: 0.3, ㅙㅚ: 0, ㅙㅞ: 0, ㅚㅞ: 0, ㅟㅣ: 0.4, ㅢㅣ: 0.2, ㅡㅢ: 0.4, ㅏㅐ: 0.6, ㅓㅔ: 0.6, ㅏㅔ: 0.7, ㅐㅣ: 0.8, ㅔㅣ: 0.7, ㅐㅓ: 0.6, ㅏㅗ: 0.7, ㅐㅡ: 0.8, ㅔㅡ: 0.8
}
const closes = (sound: string): boolean => /[a-z]/.test(sound)
function unlike(one: string, other: string): number {
  if (one === other) return 0
  const [a, b] = [kindOf(one), kindOf(other)]
  if (a && b) return a === b ? 0.25 : (UNLIKE[[a, b].sort().join('')] ?? 1) * (closes(one) && closes(other) ? 0.7 : 1)
  return a || b ? 2 : (VOWELS_UNLIKE[one + other] ?? VOWELS_UNLIKE[other + one] ?? 1)
}
/** What it costs that a sound was not heard, or one too many. */
const dropped = (sound: string): number => (kindOf(sound) ? (sound === 'ㅎ' ? 0.4 : closes(sound) ? 0.55 : 0.8) : sound === 'ㅡ' ? 0.6 : 0.9)
const SIZE = SOUNDS.length
const COST = Float32Array.from(SOUNDS.flatMap((one) => SOUNDS.map((other) => unlike(one, other))))
const DROPPED = Float32Array.from(SOUNDS.map(dropped))

/** How far two rows of sounds are from each other; Infinity once it is more than `most`. */
export function apartBySound(one: Uint8Array, other: Uint8Array, most = Infinity): number {
  const row = new Float32Array(other.length + 1)
  for (let j = 0; j < other.length; j += 1) row[j + 1] = row[j]! + DROPPED[other[j]!]!
  for (const sound of one) {
    let corner = row[0]!
    let least = (row[0] = corner + DROPPED[sound]!)
    for (let j = 1; j <= other.length; j += 1) {
      const above = row[j]!
      const next = other[j - 1]!
      const by = Math.min(above + DROPPED[sound]!, row[j - 1]! + DROPPED[next]!, corner + COST[sound * SIZE + next]!)
      corner = above
      row[j] = by
      if (by < least) least = by
    }
    if (least > most) return Infinity
  }
  return row[other.length]!
}

const FIRST = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ']
const MIDDLE = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const LAST = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ']
/** How a consonant sounds at the end of a syllable. */
const CLOSED: Record<string, string> = { ㄱ: 'k', ㄲ: 'k', ㅋ: 'k', ㄴ: 'n', ㄷ: 't', ㅌ: 't', ㅅ: 't', ㅆ: 't', ㅈ: 't', ㅊ: 't', ㄹ: 'l', ㅁ: 'm', ㅂ: 'p', ㅍ: 'p', ㅇ: 'g' }

/** Korean syllables as they are said, each sound with its syllable: "닫아" is "다다", "밑으로" is "미트로". */
function koreanSounds(syllables: readonly string[]): Array<readonly [string, number]> {
  const parts = syllables.map((one) => {
    const code = one.charCodeAt(0) - 0xac00
    return [FIRST[Math.floor(code / 588)]!, MIDDLE[Math.floor((code % 588) / 28)]!, LAST[code % 28]!] as const
  })
  return parts.flatMap(([first, middle, last], at): Array<readonly [string, number]> => {
    const said: string[] = first === 'ㅇ' ? [middle] : [first, middle]
    const [end, more] = [last[0], last[1]]
    if (end) {
      // Before a syllable that begins with a vowel the consonant is said with that one.
      const carried = parts[at + 1]?.[0] === 'ㅇ' && end !== 'ㅇ'
      if (carried && !more) said.push(...(end === 'ㅎ' ? [] : [end]))
      else said.push(...(CLOSED[end] ? [CLOSED[end]] : []), ...(carried && more && more !== 'ㅎ' ? [more] : []))
    }
    return said.map((sound) => [sound, at] as const)
  })
}

const HANGUL = /[가-힣]/
const numbers = (sounds: readonly string[]): Uint8Array => Uint8Array.from(sounds.flatMap((sound) => NUMBER.get(sound) ?? []))
const koreanWord = (text: string): SoundWord => {
  const syllables = [...text].filter((one) => HANGUL.test(one))
  return { text, count: syllables.length, sounds: numbers(koreanSounds(syllables).map(([sound]) => sound)) }
}
/** Words that others sound like all the time: "소리 어" is as likely "소리 꺼", and "카드 열어 줘" is what it says. */
const TOO_LIKE = new Set(['업', '다운', '카트'])
/** Words to look for, by how many syllables they have. */
export type Lexicon = ReadonlyArray<readonly SoundWord[]>
/** `names`: what things are called, rather than the words of a rule. */
export function lexiconOf(words: Iterable<string>, names: Iterable<string> = []): Lexicon {
  const by: SoundWord[][] = []
  const add = (one: SoundWord): void => void (one.count > 0 && !TOO_LIKE.has(one.text) && (by[one.count] ??= []).push(one))
  for (const word of new Set(words)) add(koreanWord(word))
  for (const name of new Set(names)) add({ ...koreanWord(name), ...(name.length < 3 ? { most: SHORT_NAME } : {}) })
  return by
}
/** So far off a name of two syllables may be. */
const SHORT_NAME = 0.5

/** So much of one word may be another sound, */
const WORD_SHARE = 0.36
/** and so much of all that was said, up to this in any case: of 81 nearer than that 78 were right, and of 7 farther off 5. */
const SAID_SHARE = 0.145
const FARTHEST = 1.25
/** Shorter than this everything sounds like something: "커피" is no "카피". Longer, and it is no short command. */
const SHORTEST = 3
const LONGEST = 18
/** A word more that has to be another one makes it a little less likely, */
const EACH = 0.05
/** and one that is a word as it was heard much less: "다음 창으로 넘겨". */
const IS_A_WORD = 0.4
/** Of so many words that could be meant the nearest are tried two at a time. */
const PAIRED = 90

/** What was heard as a verb was one: "켜" is no "꺼", and "풀어" no "틀어". */
const VERB =
  /(?:켜|꺼|열어|닫아|틀어|줄여|키워|올려|내려|높여|낮춰|돌려|멈춰|풀어|걸어|눌러|찾아|바꿔|만들어|보내|남겨|넣어|빼|해제|취소|추가|삭제)(?=(?:놔|놓아|둬|버려|가|와|봐|보자|볼래|줘|주[가-힣]*|줄[가-힣]*|라|요|봐요|봐라|줘요|야지|야\s?돼|야\s?해|도\s?돼|서|고|다가)*$)/
/** What turns a sentence round, points at something or asks stays too. */
const KEPT = [
  VERB,
  /^(?:왜|뭐|뭘|뭔|누가|누구|언제|어디|어떻게|어떤|무슨|몇|안|못|이거|그거|저거|이것|그것|저것|이건|그건|저건|여기|거기|저기)(?=(?:를|을|는|은|가|도|만|에|로|다|서|요|야)*$)/,
  /^(?:다음|이전|다른|모든|전부|말고|앞|뒤|위|아래|밑|옆|왼쪽|오른쪽|처음|마지막|끝)|(?:지|하지|말지)\s?마|않아|안\s?돼|싫어|없어|없네/,
  // Other things there are to do or to see: they are the brain's.
  /^(?:구독|알림|로그인|로그아웃|회원|결제|주문|배송|예약|예매|전송|업로드|설치|업데이트|번역|요약|비교|추천|계산|신청|문의|캡처|녹화|녹음)/
]

interface Swap {
  from: number
  to: number
  word: string
  off: number
}

/** Where the words are that no other is put in place of. */
const keptIn = (said: string, rules: readonly RegExp[] = KEPT): Array<{ from: number; word: string }> =>
  [...said.matchAll(/[가-힣]+/g)].flatMap((word) => rules.flatMap((rule) => {
    const found = rule.exec(word[0])
    return found ? [{ from: word.index + found.index, word: found[0] }] : []
  }))

/**
 * Sentences that sound nearly like this one, with one or two stretches of it said as words of the list: the nearest first. Most
 * of them mean nothing; that is for the caller to see.
 */
export function nearly(input: string, words: Lexicon): Near[] {
  const said = input.normalize('NFC')
  const places = [...said.matchAll(/[가-힣]/g)].map(({ index }) => index)
  if (places.length < SHORTEST || places.length > LONGEST) return []
  const syllables = places.map((at) => said[at]!)
  const sounds = koreanSounds(syllables)
  const most = Math.min(FARTHEST, sounds.length * SAID_SHARE)
  // "볼륨 30으로": nothing reaches across a number or a word in other letters.
  const joined = places.map((at, one) => one > 0 && !/[\p{L}\p{N}]/u.test(said.slice(places[one - 1]! + 1, at)))
  const stays = keptIn(said)
  const kept = places.map((at) => stays.some(({ from, word }) => at >= from && at < from + word.length))
  const starts = [...syllables.keys(), syllables.length].map((at) => sounds.findIndex(([, of]) => of >= at)).map((at) => (at < 0 ? sounds.length : at))
  const all = numbers(sounds.map(([sound]) => sound))
  const swaps: Swap[] = []
  for (let from = 0; from < syllables.length; from += 1) {
    for (let to = from + 1; to <= Math.min(syllables.length, from + words.length) && !kept[to - 1] && (to === from + 1 || joined[to - 1]); to += 1) {
      const [heard, here] = [all.subarray(starts[from], starts[to]), syllables.slice(from, to).join('')]
      const more = EACH + (words[to - from]?.some(({ text }) => text === here) ? IS_A_WORD : 0)
      for (const count of [to - from, to - from + 1, to - from - 1]) {
        for (const word of words[count] ?? []) {
          const limit = Math.min(most - more, word.most ?? word.sounds.length * WORD_SHARE)
          if (word.text === here || Math.abs(word.sounds.length - heard.length) * 0.4 > limit) continue
          const off = apartBySound(heard, word.sounds, limit)
          if (off <= limit) swaps.push({ from, to, word: word.text, off: off + more })
        }
      }
    }
  }
  swaps.sort((a, b) => a.off - b.off)
  const write = (...chosen: Swap[]): string => {
    let [out, at] = ['', 0]
    for (const { from, to, word } of chosen.sort((a, b) => a.from - b.from)) {
      out += said.slice(at, places[from]) + word
      at = places[to - 1]! + 1
    }
    return out + said.slice(at)
  }
  const found = swaps.map((one) => ({ off: one.off, swaps: [one] }))
  const near = swaps.slice(0, PAIRED)
  for (const [at, one] of near.entries()) {
    for (const other of near.slice(at + 1)) {
      if (one.off + other.off > most) break
      if (one.to <= other.from || other.to <= one.from) found.push({ off: one.off + other.off, swaps: [one, other] })
    }
  }
  return found.sort((a, b) => a.off - b.off).slice(0, LOOKED_AT).map((one) => ({ text: write(...one.swaps), off: one.off }))
}

/** No more than this many are looked at: the person waits. */
const LOOKED_AT = 160
/** Another reading of the same clip is as likely as one that sounds this much further off. */
const NEXT_READING = 0.1
/** What means something else has to sound this much less like it. */
const CLEARLY = 0.3

/** "Close this app" is no "close this tab", nor "don't close it" its opposite. */
const EN_KEPT = /\b(?:apps?|windows?|pages?|files?|folders?|not|don't|never|no)\b/gi
/** The readings of one clip, the likeliest first, and what sounds nearly like them; none that lost the verb of the first one, unless any of them will do. */
export function nearReadings(readings: readonly string[], near: (said: string) => Near[], anyVerb = false): Near[] {
  const first = readings[0] ?? ''
  const verbs = anyVerb ? [] : [...keptIn(first, [VERB]).map(({ word }) => word), ...(first.toLowerCase().match(EN_KEPT) ?? [])]
  return readings.flatMap((said, at) => {
    if (at > 0 && verbs.some((verb) => !said.toLowerCase().includes(verb))) return []
    const less = at * NEXT_READING
    return [...(at > 0 ? [{ text: said, off: less }] : []), ...near(said).map(({ text, off }) => ({ text, off: off + less }))]
  })
}

/**
 * The nearest of them that means something; undefined when there is none, or when one that means something else is about as near.
 * `means`: what a sentence comes to, so that two ways to say one thing are the same.
 */
export function nearestMeant(near: readonly Near[], means: (text: string) => string | undefined): string | undefined {
  const seen = new Set<string>()
  let best: (Near & { is: string }) | undefined
  for (const { text, off } of [...near].sort((a, b) => a.off - b.off)) {
    if (off > (best ? best.off + CLEARLY : FARTHEST) || seen.size >= LOOKED_AT) break
    if (seen.has(text)) continue
    seen.add(text)
    const is = means(text)
    if (is === undefined) continue
    if (best && is !== best.is) return undefined
    best ??= { text, off, is }
  }
  return best?.text
}
