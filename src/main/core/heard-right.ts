// What a person most likely said, where it was heard as something that means nothing here: "창타다" is "창 닫아". First the other
// readings the recognizer had of the same clip, then what sounds nearly like them (sounds-like.ts, hindi-in-latin.ts). Only
// Freedive's own everyday things are found that way, never words to search or to type, and what they do goes through the same
// checks as ever. Of 308 things people say to each other at home and at work one came out as a request (TASK-98).

import { soundsUnfinished } from '../audio/sentence-end'
import { everydayAsk, hindiWords, koreanWords } from './everyday-asks'
import { everydayAsks } from './everyday-said'
import { deedsInHindi, hindiReader } from './hindi-in-latin'
import { withoutHungOn } from './hung-on'
import { koreanNames, lettersSaid } from './known-names'
import { piecesOf } from './said-parts'
import { lexiconOf, nearestMeant, nearly, nearReadings, type Lexicon, type Near } from './sounds-like'
import { withoutTold } from './told-behind'

export interface HeardWith {
  /** The words say something as they are: a rule knows them, or a name on screen. */
  known: (words: string) => boolean
  /** Another reading is taken for something on screen that has this name, never for words to search. */
  named?: (words: string) => boolean
  /** The site or the app that the words open and that there is; undefined when they do something else. */
  opens?: (words: string) => string | undefined
  /** What the apps here are called, besides the names everybody knows. */
  apps?: readonly string[]
  /** The language that was listened for. */
  language?: string
}

/** Longer than this it is an account of something, and no request with a reason. */
const LONG_HINDI = 16

/** In the other languages only what is written as another word again and again, and makes no sense as that one. */
const WRITTEN_AS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:sword|sought|stored|sorted|short)(?=\s+(?:(?:it|them|these|this)\s+)?by\b)/i, 'sort'],
  [/\bstroll(?=\s+(?:up|down|back|to)\b)/i, 'scroll'],
  [/\b(up|down)\s+a\s+big\b/i, '$1 a bit'],
  [/\b(this|that|the|new|next|previous|last|first|second|third|other)\s+(?:tap|tub)\b/i, '$1 tab'],
  [/\bcommand\s+(?:pallet|palate|pellet)\b/i, 'command palette'],
  [/1(?:0,?|,)?000(?=[上下])/, '一番'],
  [/1(?:0,?|,)?000[秒町](?=のやつ|まで戻)/, '一番上'],
  [/((?:もう)?ちょい|(?:もう)?ちょっと|もう少し)した[。.！!]*$/, '$1下'],
  [/([上下]一)夜/, '$1页'],
  [/资料[加家]/, '资料夹'],
  // The same sound, and only one of the two is ever asked for.
  [/自(?=(?:体)?(?:放大|变大|调大|调小|缩小|太小))/, '字'],
  [/(?<=(?:一下|一点|一[首个]|全屏|字幕|出去|回去))巴/, '吧'],
  [/^A(?=[一-鿿])/, '诶'],
  [/^別途(?=(?:ごめん|すみません|ちょっと|動画|音|画面|字幕|次|これ|この))/, 'えっと、'],
  [/\bone\.\s?(\d)(?=\s*(?:x|times|speed)\b)/i, '1.$1'],
  [/翻回(?=上一)/, '返回']
]

/** How "열어" and "켜 봐" come out behind a name: "나무 위키 히어로", "리마인더 키어과". Only for a site or an app that there is. */
const OPENED_AS = /\s*(?:히어[로러]|에어[로러]|(?:켜|키어|큐어|키워)\s?(?:과|가|와))[.?!]*$/
/** By sound a name is looked for only where something is opened, */
const OPENS = /(?:켜|열|실행|띄|들어가|접속|비워|키워)[가-힣\s]{0,6}[.?!]*$/
/** the words of a rule have to be nearer where it is one word that is opened, */
const OPENS_ONE = /^\S+\s+(?:좀\s*)?(?:켜|열|실행|띄|들어가|접속)[가-힣\s]{0,6}[.?!]*$/
const OPENED_FARTHEST = 0.8
/** and beside it only the verb may be another one: "구글 어스 열어 줘" is no "구글 어서 열어 줘". */
const OPENERS = ['켜', '켜줘', '켜봐', '열어', '열어줘', '열어봐', '띄워', '띄워줘', '띄워봐', '실행', '들어가', '들어가줘', '줘', '봐', '줄래', '해줘']
/** Names that begin alike are told apart by what follows: "네이버 페이" is no "네이버 메일". */
const FAMILY = /^(?:네이버|구글|카카오(?!톡)|다음|애플)./

const asWritten = (said: string): string => WRITTEN_AS.reduce((one, [heard, meant]) => one.replace(heard, meant), said)

let korean: Lexicon | undefined
let hindi: ((said: string) => Near[]) | undefined
const soundsNear = (language?: string) => (said: string): Near[] => {
  // Anything can be opened by its name: "문자 열어 줘" is no "문서 열어 줘".
  if (/[가-힣]/.test(said)) return nearly(said, (korean ??= lexiconOf(koreanWords()))).filter(({ off }) => off <= OPENED_FARTHEST || !OPENS_ONE.test(said))
  const text = asWritten(language === 'hi' ? deedsInHindi(said) : said)
  return [...(text === said ? [] : [{ text, off: 0 }]), ...(language === 'hi' ? (hindi ??= hindiReader(hindiWords()))(said) : [])]
}

/** "피그만 띄워 줘", "매일 켜 줘", "나무 위키 히어로": what the clip may be where it opens a site or an app that there is. */
function openings(readings: readonly string[], apps: readonly string[] = []): Near[] {
  const said = readings.flatMap((one) => (OPENED_AS.test(one) ? [one, one.replace(OPENED_AS, ' 열어')] : OPENS.test(one) ? [one] : []))
  if (said.length === 0) return []
  const names = [...koreanNames(), ...apps.map((name) => name.replace(/\s/g, '')).filter((name) => /^[가-힣]+$/.test(name))]
  const lexicon = lexiconOf(OPENERS, names.filter((name) => name.length > 1 && !FAMILY.test(name)))
  return [{ text: said[0]!, off: 0 }, ...nearReadings(said, (one) => (/[가-힣]/.test(one) ? nearly(lettersSaid(one), lexicon) : []), true)]
}

/** "nava note banao abhi kuch yaad rakhna hai": read up to a verb, for what is told behind it is in no rule's words. */
const HI_TOLD = /\s(?:hai|hain|ho+n?|hun|raha|rahi|rahe|gaya|gayi|gaye|tha|thi|nahin?|laga|lagi|lagta)[.!?।]*$/i
const HI_VERB = /(?:ो|ओ|िए|िये|ें)$/
function rightHindi(words: string, heard: HeardWith): string | undefined {
  const said = words.trim().split(/\s+/)
  if (!HI_TOLD.test(words) || said.length > LONG_HINDI) return undefined
  for (let upTo = said.length - 2; upTo > 1; upTo -= 1) {
    const right = rightWhole([said.slice(0, upTo).join(' ')], heard)
    if (right && HI_VERB.test(right)) return `${right} ${said.slice(upTo).join(' ')}`
  }
  return undefined
}

const plain = (words: string): string => words.toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '')

/** What is thrown away was said in so many words, or it is asked for again. */
const THROWS_AWAY = new Set(['trash', 'junk'])

function rightWhole(readings: readonly string[], heard: HeardWith): string | undefined {
  const own = new Set(readings)
  const near = nearReadings(readings, soundsNear(heard.language))
  const opening = heard.opens ? openings(readings, heard.apps) : []
  const mayOpen = new Set([...opening.map(({ text }) => text), ...(heard.language === 'hi' ? near.map(({ text }) => text) : [])])
  return nearestMeant([...near, ...opening], (words) => {
    const asked = [(heard.language === 'hi' ? everydayAsks(words) : everydayAsk(words)) ?? []].flat()
    if (asked.some(({ ask }) => THROWS_AWAY.has(ask))) return undefined
    return asked.length > 0 ? JSON.stringify(asked) : ((mayOpen.has(words) ? heard.opens?.(words) : undefined) ?? (own.has(words) && heard.named?.(words) ? plain(words) : undefined))
  })
}

/** The part of a sentence put in its place: the last one stands there as it is, the verb of any other goes on ("바꿔" for "바꾸고"). */
function putIn(said: string, part: string, right: string): string | undefined {
  if (said.endsWith(part)) return said.slice(0, said.length - part.length) + right
  const verb = part.slice(part.lastIndexOf(' ') + 1)
  const stem = part.slice(0, part.length - verb.length)
  const at = stem ? said.indexOf(stem) : -1
  return at < 0 || !right.endsWith(` ${verb}`) ? undefined : said.slice(0, at) + right.slice(0, right.length - verb.length) + said.slice(at + stem.length)
}

/** The words as they were most likely said; the same words when they say something, or when nothing near them does. */
export function heardRight(words: string, others: readonly string[], heard: HeardWith): string {
  if (heard.known(words) || soundsUnfinished(words)) return words
  const written = asWritten(words)
  if (written !== words && heard.known(written)) return written
  // "Arijit Singh ke gaane search karo" is what was said, in other letters than the rules have.
  const own = heard.language === 'hi' ? deedsInHindi(words) : words
  if (own !== words && heard.known(own)) return own
  const whole = rightWhole([words, ...others], heard)
  if (whole) return whole
  // "음 그냥 1.5배속으로 들어줄래", "소리 좀 줄여조 너무 커": beside small words, and with a reason behind it, no sentence is like it.
  const less = withoutTold(words)
  const bare = withoutHungOn(less ?? words) ?? less
  const lean = bare === undefined || soundsUnfinished(bare) ? undefined : heard.known(bare) ? bare : rightWhole([bare], heard)
  const hindi = heard.language === 'hi' && !lean ? rightHindi(words, heard) : undefined
  if (hindi) return hindi
  if (lean) {
    const full = less === undefined ? lean : `${lean} ${words.trim().slice(less.length).replace(/^[\s,.!?。、，！？…]+/u, '')}`
    return heard.known(full) ? full : lean
  }
  // "다운로드 들어가서 날짜 손으로 정렬해 줘": one part of it is known, and the other sounds like something that is.
  const said = own.trim().normalize('NFC').replace(/[.!。！]+$/u, '')
  const parts = piecesOf(said)
  if (parts.length < 2 || !parts.some(heard.known)) return words
  const alike = others.map((other) => piecesOf(other.trim().normalize('NFC').replace(/[.!。！]+$/u, ''))).filter((other) => other.length === parts.length)
  let right = said
  for (const [at, part] of parts.entries()) {
    const found = heard.known(part) ? undefined : rightWhole([...new Set([part, ...alike.map((other) => other[at]!)])], heard)
    right = (found && putIn(right, part, found)) ?? right
  }
  return right === said ? words : right
}
