// Apple's recognizer writes Hindi in Latin letters ("Doosra wala chalao", "awaaz thodi kam karo"), and every rule for Hindi is in
// its own letters: not one of 19 spoken requests was understood without the brain (TASK-98). The words are found by their sound,
// each beside the words the rules are made of; English ones among them ("scroll", "tab") are known by how they are written.

import type { Near } from './sounds-like'

/** English words as they are written among Hindi ones. */
const BORROWED: Record<string, string> = {
  video: 'वीडियो', videos: 'वीडियो', tab: 'टैब', tag: 'टैब', mail: 'मेल', email: 'ईमेल', page: 'पेज', screen: 'स्क्रीन', full: 'फ़ुल', scroll: 'स्क्रॉल', second: 'सेकंड', seconds: 'सेकंड', minute: 'मिनट', minutes: 'मिनट',
  mute: 'म्यूट', unmute: 'अनम्यूट', volume: 'वॉल्यूम', sound: 'साउंड', speed: 'स्पीड', normal: 'नॉर्मल', subtitle: 'सबटाइटल', subtitles: 'सबटाइटल', caption: 'कैप्शन', captions: 'कैप्शन', on: 'ऑन', off: 'ऑफ़',
  theater: 'थिएटर', theatre: 'थिएटर', cinema: 'सिनेमा', mode: 'मोड', like: 'लाइक', skip: 'स्किप', ad: 'ऐड', play: 'प्ले', pause: 'पॉज़', stop: 'स्टॉप', music: 'म्यूज़िक', track: 'ट्रैक', film: 'फ़िल्म',
  brightness: 'ब्राइटनेस', dim: 'डिम', zoom: 'ज़ूम', in: 'इन', out: 'आउट', reset: 'रीसेट', text: 'टेक्स्ट', font: 'फ़ॉन्ट', size: 'साइज़', reload: 'रीलोड', refresh: 'रिफ़्रेश', new: 'न्यू', last: 'लास्ट', number: 'नंबर',
  bookmark: 'बुकमार्क', note: 'नोट', document: 'डॉक्यूमेंट', documents: 'डॉक्यूमेंट्स', folder: 'फ़ोल्डर', file: 'फ़ाइल', list: 'लिस्ट', icon: 'आइकन', view: 'व्यू', preview: 'प्रीव्यू', copy: 'कॉपी', paste: 'पेस्ट', undo: 'अनडू',
  window: 'विंडो', minimize: 'मिनिमाइज़', minimise: 'मिनिमाइज़', save: 'सेव', select: 'सेलेक्ट', result: 'रिज़ल्ट', product: 'प्रोडक्ट', link: 'लिंक', cart: 'कार्ट', basket: 'बास्केट', comment: 'कमेंट', comments: 'कमेंट्स',
  lyrics: 'लिरिक्स', shuffle: 'शफ़ल', repeat: 'रिपीट', loop: 'लूप', reply: 'रिप्लाई', forward: 'फ़ॉरवर्ड', archive: 'आर्काइव', unread: 'अनरीड', mark: 'मार्क', rename: 'रीनेम', duplicate: 'डुप्लीकेट', compress: 'कंप्रेस',
  zip: 'ज़िप', print: 'प्रिंट', trash: 'ट्रैश', delete: 'डिलीट', url: 'यूआरएल', download: 'डाउनलोड', downloads: 'डाउनलोड्स', desktop: 'डेस्कटॉप', bold: 'बोल्ड', please: 'प्लीज़', ok: 'ओके', first: 'फ़र्स्ट', theek: 'ठीक'
}

/** Small words, and how a sentence ends that only tells something: "arey yaar … bahut lamba hai". */
const SMALL: Record<string, string> = {
  arey: 'अरे', arre: 'अरे', are: 'अरे', yaar: 'यार', yar: 'यार', bhai: 'भाई', bhaiya: 'भाई', haan: 'हाँ', han: 'हाँ', ji: 'जी', na: 'ना', bas: 'बस', accha: 'अच्छा', acha: 'अच्छा', achha: 'अच्छा', zara: 'ज़रा', jara: 'ज़रा',
  hai: 'है', hain: 'हैं', hoon: 'हूँ', hun: 'हूँ', raha: 'रहा', rahi: 'रही', rahe: 'रहे', gaya: 'गया', gayi: 'गई', gaye: 'गए', tha: 'था', thi: 'थी', nahi: 'नहीं', nahin: 'नहीं', nahee: 'नहीं', bahut: 'बहुत', bohot: 'बहुत',
  mujhe: 'मुझे', main: 'मैं', abhi: 'अभी', kuch: 'कुछ', koi: 'कोई', haa: 'हाँ', nava: 'नया', naya: 'नया', shukriya: 'शुक्रिया', dhanyavad: 'धन्यवाद', dhanyavaad: 'धन्यवाद', jaldi: 'जल्दी', please: 'प्लीज़'
}

const CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n', त: 't', थ: 't', द: 'd', ध: 'd', न: 'n',
  प: 'p', फ: 'f', ब: 'b', भ: 'b', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'w', श: 's', ष: 's', स: 's', ह: 'h'
}
const VOWELS: Record<string, string> = { अ: 'a', आ: 'a', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ऋ: 'ri', ए: 'e', ऐ: 'e', ऑ: 'o', ओ: 'o', औ: 'o' }
const SIGNS: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'ॅ': 'e', 'े': 'e', 'ै': 'e', 'ॉ': 'o', 'ो': 'o', 'ौ': 'o' }

/** How a Hindi word sounds, in rough letters: "दूसरा" is "dusara", with an "a" wherever no other vowel is written. */
export function soundOfHindi(word: string): string {
  let out = ''
  const letters = [...word.normalize('NFD')]
  for (const [at, letter] of letters.entries()) {
    const consonant = CONSONANTS[letter]
    if (consonant) {
      const next = letters.slice(at + 1).find((one) => one !== '\u093c')
      out += consonant + (next !== undefined && (CONSONANTS[next] || VOWELS[next] || /[\u0901-\u0903]/.test(next)) ? 'a' : '')
    } else if (/[\u0901\u0902]/.test(letter)) out += 'n'
    else out += VOWELS[letter] ?? SIGNS[letter] ?? ''
  }
  return out
}

const SPELT: ReadonlyArray<readonly [RegExp, string]> = [
  [/chh?/g, 'C'], [/sh/g, 's'], [/ph/g, 'f'], [/([kgjtdb])h/g, '$1'], [/ck|q/g, 'k'], [/x/g, 'ks'], [/c/g, 'k'], [/z/g, 'j'], [/v/g, 'w'], [/ee|ii/g, 'i'], [/oo/g, 'u'], [/a[iy]|e[iy]/g, 'e'], [/a[uw](?![aeiou])|ou/g, 'o'],
  [/(.)\1+/g, '$1'], [/(?<=[aeiou])h$/, ''], [/C/g, 'c']
]
/** The same for a word written in Latin letters: "doosra" is "dusra". */
export const soundOfLatin = (word: string): string => SPELT.reduce((text, [from, to]) => text.replace(from, to), word.toLowerCase().replace(/[^a-z]/g, ''))

const ALIKE: Record<string, number> = { dt: 0.5, gk: 0.5, hk: 0.4, bp: 0.5, cj: 0.5, js: 0.6, bw: 0.5, dr: 0.4, lr: 0.5, mn: 0.5, fp: 0.4, ei: 0.4, ou: 0.4, ae: 0.5, ao: 0.5, iy: 0.4, uw: 0.4, au: 0.6 }
const lost = (letter: string): number => (letter === 'a' ? 0.3 : 'eiouhy'.includes(letter) ? 0.6 : 1)
function apart(one: string, other: string): number {
  let row = [0]
  for (const letter of other) row.push(row.at(-1)! + lost(letter))
  for (const letter of one) {
    const next = [row[0]! + lost(letter)]
    for (let at = 1; at <= other.length; at += 1) {
      const there = other[at - 1]!
      const swap = letter === there ? 0 : (ALIKE[[letter, there].sort().join('')] ?? ('aeiou'.includes(letter) === 'aeiou'.includes(there) ? 1 : 1.6))
      next.push(Math.min(row[at]! + lost(letter), next[at - 1]! + lost(there), row[at - 1]! + swap))
    }
    row = next
  }
  return row.at(-1)!
}

/** What is done, and what joins one thing to the next. */
const DEEDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:search|khoj)\s?(?:kar\s?ke|kar(?=\s+\S)|ke)\b/gi, 'सर्च करके'],
  [/\b(?:(?:search|khoj)\s?kar(?:o|\s?do|na|iye|\s?dijiye)|khojo)\b/gi, 'सर्च करो'],
  [/\bdh(?:oo|u)n?dh?\s?(?:kar\s?ke|kar|ke)\b/gi, 'ढूंढ के'],
  [/\bdh(?:oo|u)n?dh?\s?(?:o|ho|do|na)\b/gi, 'ढूंढो'],
  [/\bkhol\s?(?:kar\s?ke|kar|ke)\b/gi, 'खोल के'],
  [/\b(?:mein|mei|me)\s+ja\s?(?:a?ke|a?kar)\b/gi, 'में जाके'],
  [/\s+(?:aur\s+)?(?:phir|fir)\s+/gi, ' फिर '],
  [/\s+aur\s+/gi, ' और '],
  [/^(youtube)\s+(?:pe|par|mein|me)\s+(.+?)\s+(?:(?:chala|laga|baja|suna)\s?(?:o|do|na)|play\s+kar(?:o|\s?do))(?=\s+और\s|\s+फिर\s|$)/i, '$1 पर $2 चलाओ'],
  [/(?<=\S)\s+(?:kholo|khol\s?(?:do|dena|dijiye|iye|na)|hulu|halo|(?:open|chalu|start)\s+kar(?:o|\s?do|na))$/i, ' खोलो']
]
/** What is done stands in its own letters again, and what it is done with stays as it was heard: "Arijit Singh ke gaane सर्च करो". */
export const deedsInHindi = (words: string): string => DEEDS.reduce((text, [from, to]) => text.replace(from, to), words.trim().replace(/[.!?।]+$/, ''))

/** So much of a word may be another sound. */
const WORD_SHARE = 0.3
/** Longer than this it is no short command, not even with a reason behind it. */
const LONGEST = 14
/** So many ways to read one word, and one sentence. */
const PER_WORD = 3
const PER_SENTENCE = 40

/** Every word is looked for by itself here, and most are another one by how they are spelt only. */
const EASIER = 0.8
/** So many words are kept with what they may be: the readings of one clip have nearly all of them in common. */
const REMEMBERED = 400

/** Reads a sentence in Latin letters as it may be written in Hindi, the likeliest first; a word that is none stays as it is. */
export function hindiReader(words: readonly string[]): (said: string) => Near[] {
  const sounds = words.map((word) => [word, soundOfHindi(word)] as const).filter(([, sound]) => sound.length > 1)
  const known = new Map<string, Near[]>()
  const near = (token: string): Near[] => {
    const before = known.get(token)
    if (before) return before
    const [borrowed, sound] = [BORROWED[token] ?? SMALL[token], soundOfLatin(token)]
    const found = sound.length < 2 ? [] : sounds.flatMap(([text, own]) => {
      const off = apart(sound, own)
      return off <= own.length * WORD_SHARE ? [{ text, off }] : []
    })
    const all = [...(borrowed ? [{ text: borrowed, off: 0 }] : []), ...found.sort((a, b) => a.off - b.off).slice(0, PER_WORD)]
    if (known.size >= REMEMBERED) known.clear()
    known.set(token, all)
    return all
  }
  return (said) => {
    const tokens = said.trim().split(/\s+/).map((word) => word.replace(/[.,!?।]+$/, ''))
    if (tokens.length < 2 || tokens.length > LONGEST || /[^\p{Script=Latin}\p{N}\p{P}\s]/u.test(said)) return []
    let ways: Array<Near & { upTo: number }> = [{ text: '', off: 0, upTo: 0 }]
    while (ways.some(({ upTo }) => upTo < tokens.length)) {
      ways = ways
        .flatMap((way): Array<Near & { upTo: number }> => {
          if (way.upTo >= tokens.length) return [way]
          const add = (more: number) => ({ text, off }: Near) => ({ text: `${way.text} ${text}`.trim(), off: way.off + off, upTo: way.upTo + more })
          const [one, two] = [tokens[way.upTo]!, tokens[way.upTo + 1]]
          const alone = near(one.toLowerCase())
          // "thoda ho par scroll karo": one word may be heard as two.
          const both = two && !BORROWED[one.toLowerCase()] ? near((one + two).toLowerCase()).map(({ text, off }) => ({ text, off: off + 0.2 })) : []
          return [...(alone.length > 0 ? alone : [{ text: one, off: 0 }]).map(add(1)), ...both.map(add(2))]
        })
        .sort((a, b) => a.off - b.off)
        .slice(0, PER_SENTENCE)
    }
    return ways.map(({ text, off }) => ({ text, off: off * EASIER }))
  }
}
