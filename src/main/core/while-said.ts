import type { SoundNow } from '@shared/system-keys'
import { soundsUnfinished } from '../audio/sentence-end'
import type { Everyday } from './everyday-asks'
import { everydayAsks } from './everyday-said'
import { SITE_NAMES } from './known-names'
import { parseLocalCommand, type LocalCommand } from './local-commands'
import { searchedFor } from './own-search'
import { cutsOf, isRemark, putRight, withoutRemarks, type Cut } from './said-parts'
import { withoutTold } from './told-behind'

// "두 번째 영상 틀고 자막 켠 다음에 …": the first part of a request is known a second before the last word of it is said. What
// two readings in a row begin with alike is taken as said (LocalAgreement-2 of whisper_streaming); a part is closed when the
// place it is cut at lies within that. Of 237 requests in parts, read as they were spoken, 95 had a first part that needs no
// brain, known a median of 1.0 s before the end; of 200 sayings meant to mislead, one began something, a search (TASK-97).

const LETTER = /[\p{L}\p{M}\p{N}]/u
const lettersOf = (text: string): string[] => [...text.normalize('NFC').toLowerCase()].filter((one) => LETTER.test(one))
const plain = (text: string): string => lettersOf(text).join('')

/** How many letters both readings begin with; spaces and commas come and go between them. */
export function saidAlike(before: string, now: string): number {
  const [a, b] = [lettersOf(before), lettersOf(now)]
  let same = 0
  while (same < a.length && same < b.length && a[same] === b[same]) same += 1
  return same
}

/** A part that is over: as a request of its own, and the letters it was said with, up to where the next part begins. */
export interface SaidPart {
  head: string
  upTo: string
  /** A pause came behind it, and it was all that had been said. Words that follow without an "and" belong to it: it was not over. */
  whole?: true
}

/** Behind a breath anything can come: "소리 좀 키워 아 … 아니다 됐어". */
const BREATH = /^(?:[\s,.!…、。，]|아+|어+|음+|응+|야|저|그|근데|그런데|uh+|um+|oh|ah|hm+|wait|sorry|oops|well|あ[ーあっ]*|え[ーえ]*(?:っと)?|ん[ーん]*|うーん|呃|嗯|啊|哦|诶|अरे|ओह|हम्म)+$/iu

/** What the person has said for sure, cut where a part of it is over: the shortest first part first. */
export function closedParts(before: string, now: string): SaidPart[] {
  // "두 번째 아니 세 번째": what is meant in the end takes the whole sentence.
  if (putRight(now)) return []
  const [sure, all, said] = [saidAlike(before, now), lettersOf(now), now.trim().normalize('NFC').replace(/[.!。！]+$/u, '')]
  // "소리 좀 줄여 줘 너무 시끄러워 …": it is over there, and only told about from then on.
  const asked = withoutTold(said)
  const told = asked === undefined ? '' : said.slice(asked.length)
  return [...cutsOf(now), ...(asked === undefined || BREATH.test(told) ? [] : [{ head: asked, rest: told }])]
    // "시끄러워서 …": why it is asked. What is asked for comes behind it, and the volume went down twice.
    .filter(({ rest }) => !isRemark(said.slice(0, said.length - rest.length)))
    .map(({ head, rest }) => ({ head, upTo: all.slice(0, all.length - lettersOf(rest).length).join('') }))
    .filter(({ upTo }) => [...upTo].length <= sure)
    .sort((a, b) => a.head.length - b.head.length)
}

/** Both are asked for in the same everyday words, whatever is remarked beside them. */
function sameAsk(one: string, other: string): boolean {
  const [asked, wanted] = [everydayAsks(one), everydayAsks(other)]
  return asked !== undefined && wanted !== undefined && JSON.stringify(asked) === JSON.stringify(wanted)
}

/** The same thing to do, in words that were read a little differently. */
function sameDeed(one: string, other: string): boolean {
  if (everydayAsks(one) && everydayAsks(other)) return sameAsk(one, other)
  const [looked, sought] = [searchedFor(one)?.words, searchedFor(other)?.words]
  if (looked !== undefined && sought !== undefined) return plain(looked) === plain(sought)
  // "유튜브 들어가", and in the end "YouTube 들어가".
  const [does, did] = [parseLocalCommand(one), parseLocalCommand(other)]
  return does !== null && did !== null && JSON.stringify(does.actions) === JSON.stringify(did.actions)
}

/** How it sounds, roughly: Korean in its single letters, and a site by one of its names. */
const soundOf = (words: string): string[] =>
  [...SITE_NAMES.reduce((said, { names }) => names.slice(1).reduce((one, name) => one.replace(name, names[0]!), said), plain(words)).normalize('NFD')]

/** How many letters have to change for the one to be the other (Levenshtein). */
function apart(one: readonly string[], other: readonly string[]): number {
  let row = other.map((_, at) => at + 1)
  for (const [at, letter] of one.entries()) {
    let [corner, left] = [at, at + 1]
    row = row.map((above, to) => {
      left = Math.min(above + 1, left + 1, corner + (letter === other[to] ? 0 : 1))
      corner = above
      return left
    })
  }
  return row.at(-1) ?? one.length
}

const means = (words: string): boolean => everydayAsks(words) !== undefined || searchedFor(words) !== undefined || parseLocalCommand(words) !== null
/** So much of a part may be read differently in the end, and by so many letters it may be longer or shorter then. */
const MISREAD_SHARE = 0.25
const MISREAD_LETTERS = 3
/** "유튜브 열지 말고", "别打开": one letter away, and the opposite. */
const REFUSED = /말고|지\s?(?:마|말|않)|않|\b(?:not|don['’]?t|never|without)\b|ない|ません|ずに|别|別|不|没|मत|नहीं/iu
/** As near to each other by sound, and each of them somewhere else: "뒤로" and "위로", "두 번째" and "세 번째". */
const WHERE =
  /위|아래|밑|뒤|앞|왼|오른|옆|다음|이전|첫|두|세|네|다섯|여섯|일곱|여덟|아홉|켜|꺼|끄|올|올려|내려|닫|\d+|up|down|back|forward|left|right|next|previous|first|second|third|fourth|fifth|last|close|on|off|上|下|左|右|前|后|後|次|戻|進|开|關|关|閉|第.|ऊपर|नीचे|पीछे|आगे|अगल|पिछल|पहल|दूसर|तीसर|चौथ|बंद|चालू/giu
const wheres = (letters: string): string => (letters.match(WHERE) ?? []).join()

/**
 * "유튜브 열고" while it was said, and "YouTube 열국" in the end: how many letters of these words are that part, read a little
 * differently. Undefined where they mean something of their own: "볼륨 내리고" is not "볼륨 올리고", however alike they sound.
 */
function misread(words: string, cuts: readonly Cut[], { upTo }: SaidPart): number | undefined {
  const long = [...upTo].length
  if ([words, ...cuts.map(({ head }) => head)].some((one) => lettersOf(one).length <= long + MISREAD_LETTERS && means(one))) return undefined
  if (REFUSED.test(words) && !REFUSED.test(upTo)) return undefined
  const [letters, wanted] = [lettersOf(words), soundOf(upTo)]
  let best: { count: number; off: number; whole: boolean } | undefined
  // The same name in other letters is longer or shorter: "YouTube" and "유튜브".
  for (let count = 1; count <= Math.min(letters.length, long * 3); count += 1) {
    const said = soundOf(letters.slice(0, count).join(''))
    if (Math.abs(said.length - wanted.length) > MISREAD_LETTERS) continue
    const [off, whole] = [apart(said, wanted), endsWord(words, count)]
    if (!best || off < best.off || (off === best.off && whole && !best.whole)) best = { count, off, whole }
  }
  return best && best.off <= wanted.length * MISREAD_SHARE && wheres(letters.slice(0, best.count).join('')) === wheres(upTo) ? best.count : undefined
}

/** What comes behind so many letters, as it is written. */
function after(words: string, letters: number): string {
  let [at, left] = [0, letters]
  for (const one of words.normalize('NFC')) {
    if (left === 0) break
    at += one.length
    if (LETTER.test(one)) left -= 1
  }
  return words.normalize('NFC').slice(at)
}

const endsWord = (words: string, letters: number): boolean => !/^[\p{L}\p{M}\p{N}]/u.test(after(words, letters))
/** The words behind so many letters. */
const behind = (words: string, letters: number): string => after(words, letters).replace(/^[^\p{L}\p{N}"“‘'「]+/u, '')

/** What is left to say or to do after these parts, in the person's words; undefined when the words do not begin with them. */
export function restAfter(words: string, parts: readonly SaidPart[]): string | undefined {
  let rest = words
  for (const { head, upTo, whole } of parts) {
    // "10초만 뒤로 가 봐, 방금 뭐라고 했지", "잠깐 꺼 봐, 전화 왔어": what comes behind it asks for nothing more.
    if (plain(rest).startsWith(upTo) && (plain(withoutRemarks(rest)) === upTo || sameAsk(rest, head))) {
      rest = ''
      continue
    }
    const cuts: Cut[] = cutsOf(rest)
    const cut = cuts.find((one) => plain(one.head) === plain(head))
    if (cut) rest = cut.rest
    // Run together in the end, or it stopped there: "소리 줄이고", with nothing said behind it.
    else if (!whole && plain(rest).startsWith(upTo)) rest = behind(rest, [...upTo].length)
    else if (plain(rest) === plain(head) || sameDeed(rest, head)) rest = ''
    // "Search for cat", "search for cat videos".
    else if (whole) return undefined
    else {
      const alike = cuts.find((one) => sameDeed(one.head, head))
      const letters = alike ? 0 : misread(rest, cuts, { head, upTo })
      if (letters === undefined) return undefined
      rest = alike ? alike.rest : behind(rest, letters)
    }
  }
  return rest
}

/** What can be taken back or does no harm, should the rest of the sentence turn out otherwise. */
const HARMLESS = new Set<Everyday['ask'] | 'press' | 'search' | 'write'>([
  'pause', 'play', 'next', 'previous', 'restart', 'theater', 'seek', 'to-time', 'speed', 'faster', 'slower', 'captions', 'fullscreen', 'mute', 'volume', 'volume-to', 'brightness',
  'shuffle', 'repeat', 'lyrics', 'back', 'new-tab', 'next-tab', 'previous-tab', 'last-tab', 'tab', 'reopen-tab', 'scroll', 'zoom', 'zoom-reset', 'bigger', 'next-page', 'previous-page',
  'to-top', 'to-bottom', 'search-box', 'search', 'cart', 'comments', 'item', 'sort', 'app', 'folder', 'parent-folder', 'pane', 'list-view', 'icon-view', 'column-view', 'quick-look',
  'sidebar', 'terminal', 'commands', 'line', 'new', 'new-window', 'new-message', 'reply', 'next-message', 'next-unread', 'unreads', 'select-all', 'direct-messages'
])
/** What only leads somewhere. A button of a name can do anything. */
const LEADS = /link|tab|row|cell|outline|radio/i

/** Whether a part may be done while the rest of the sentence is still being said. */
export function mayBeginEarly({ actions, everyday, numbered }: LocalCommand, roleOf: (label: string) => string | undefined): boolean {
  if (numbered || actions.length === 0) return false
  if (everyday && everyday !== 'press') return HARMLESS.has(everyday)
  return actions.every((action) => action.type === 'done' || action.type === 'open-app' || action.type === 'scroll' || (action.type === 'click' && !action.menu && LEADS.test(roleOf(action.label ?? '') ?? '')))
}

/** Sites and apps where opening a thing plays it. */
const PLAYS_THERE = /youtube|netflix|넷플릭스|spotify|soundcloud|twitch|tving|티빙|wavve|웨이브|watcha|왓챠|disney\+|prime video|치지직|chzzk|melon|멜론|지니뮤직|bilibili|哔哩|niconico|ニコニコ|hotstar|music|음악|ミュージック|音乐|podcast|팟캐스트|vlc|iina|quicktime/i
const STARTS_SOUND = new Set<string>(['play', 'restart', 'next', 'previous', 'repeat', 'shuffle'])
const RUNS_FOR = /\d+\s*(?:초|seconds?|秒|秒钟|सेकंड)$|^\d+:\d{2}/

/**
 * A song that starts while the person still speaks goes into the microphone with the rest of the sentence. Where something plays
 * already nothing gets worse, and silent speakers tell nobody.
 */
export function wouldBeHeard({ everyday, asked, actions }: LocalCommand, where: string, sound: SoundNow | null | undefined): boolean {
  if (sound?.playing || sound?.muted || sound?.volume === 0) return asked?.ask === 'mute' && !asked.on
  if (asked?.ask === 'mute') return !asked.on
  if (everyday && STARTS_SOUND.has(everyday)) return true
  return PLAYS_THERE.test(where) && actions.some((action) => action.type === 'click' && (everyday === 'item' || RUNS_FOR.test(action.label ?? '')))
}

/** What to do next of what was said, and what is left of the words then. */
interface Onward {
  rest: string
}

/** What the engine does for a sentence that is still being said. */
export interface PartsDoer<Row extends Onward, Begun> {
  now: () => number
  /** Whether anything may be begun on these words, as far as they go. */
  may: (words: string) => boolean
  /** The next thing to do for these words, on the screen as the part before left it; null when that takes the brain. */
  find: (said: string, begun: Begun | undefined, signal: AbortSignal) => Promise<Row | null>
  /** Does it, and tells how things stand then; undefined when it has to wait for the end of the sentence. */
  begin: (row: Row, said: string, begun: Begun | undefined) => Promise<Begun | undefined>
  /** How the whole of it goes on from there is known from before: nothing has to be looked for. */
  knows?: (words: string, begun: Begun) => boolean
}

/** How far a sentence had come when it was over. */
export interface HeardOut<Row, Begun> {
  begun: Begun
  /** What is still to do, in the person's words; '' when that was all. */
  rest: string
  /** The last part that was begun is not what was said in the end. */
  wrong?: true
  /** What comes next, when that is known already; null when it is known to be the brain's. */
  next?: Row | null
}

/** "틀어줘", for a page that was opened to play the first of what it finds; and the same with more to do after it. */
export const PLAY_IT = '틀어줘'
export const playItAnd = (rest: string): string => (rest ? `틀고 ${rest}` : PLAY_IT)

/** "볼륨 줄이고 …": that part is over, whatever comes after it. Something to do, for the cut to be seen. */
const ONWARD: ReadonlyArray<readonly [RegExp, string]> = [[/[가-힣]/, ' 눌러 줘'], [/[\u3040-\u30ff]/, '、押して'], [/[\u4e00-\u9fff]/, '，点击'], [/[\u0900-\u097f]/, ' दबाओ'], [/^/, ' click']]
/** Two readings of nearly the same sound say nothing about each other. */
const APART_MS = 250
/** For so long what was found ahead is taken without looking again. */
const FOUND_MS = 1200
/** How often one part may take another step on its way: an app opened first, a page moved on to its list. */
const ROUNDS = 9

/**
 * A sentence that is still being said. A part of it that is over is done at once, one after the other as in a turn; what makes a
 * sound, asks first or cannot be taken back waits for the end, and everything behind it does too.
 */
export class WhileSaid<Row extends Onward, Begun> {
  private readings: Array<{ text: string; at: number; still: boolean; whole: boolean }> = []
  private readonly parts: SaidPart[] = []
  /** Parts nothing is known to do for: a longer one may still be something. */
  private readonly tried = new Set<string>()
  private begun: Begun | undefined
  /** The part being done now. */
  private doing: SaidPart | undefined
  /** A part that is under way, and what is left of it. */
  private open: { part: SaidPart; left: string } | undefined
  private waits = false
  private found: { part?: SaidPart; words: string; row: Row | null; at: number } | undefined
  private readonly looking = new AbortController()
  private going: Promise<void> | undefined
  private ahead: { words: string; stop: AbortController; done: Promise<void> } | undefined
  private pauses = 0
  private over = false
  /** When its first words were read. */
  readonly since: number

  constructor(private readonly doer: PartsDoer<Row, Begun>) {
    this.since = doer.now()
  }

  /** What was done of it so far. */
  get done(): Begun | undefined {
    return this.begun
  }

  /** A part of it is being looked for or done now. */
  get busy(): boolean {
    return this.doing !== undefined
  }

  /** What is still to do of these words; undefined when nothing was done of them. */
  restOf(text: string): string | undefined {
    return this.begun === undefined ? undefined : this.left(text)
  }

  /** The words so far, read once more. `still`: nothing has been said since. `whole`: they are something to do as they stand. */
  hear(text: string, still = false, whole = false): void {
    if (this.over || !text.trim()) return
    const unfinished = still && soundsUnfinished(text)
    const said = unfinished ? text.trim() + ONWARD.find(([script]) => script.test(text))![1] : text
    this.readings = [...this.readings.slice(-5), { text: said, at: this.doer.now(), still, whole: whole && still && !unfinished }]
    this.going ??= this.go()
      .catch(() => undefined)
      .finally(() => (this.going = undefined))
  }

  /** Nothing of it is under way any more. */
  async settled(): Promise<void> {
    while (this.going) await this.going
  }

  private async go(): Promise<void> {
    for (let part = this.nextPart(); part; part = this.nextPart()) {
      this.doing = part
      if (await this.did(part)) this.parts.push(part)
      else this.tried.add(this.mark(part))
      this.doing = undefined
    }
  }

  private readonly mark = (part: SaidPart): string => `${this.parts.length}|${part.upTo}`

  private nextPart(): SaidPart | undefined {
    const now = this.readings.at(-1)
    if (this.over || this.waits || this.open || !now) return undefined
    const before = now.still ? now : this.readings.findLast((one) => now.at - one.at >= APART_MS)
    const [was, is] = [before, now].map((one) => one && restAfter(one.text, this.parts))
    if (!was || !is) return undefined
    const all: SaidPart[] = now.whole ? [{ head: is.trim(), upTo: plain(is), whole: true }] : []
    const part = [...closedParts(was, is), ...all].find((one) => !this.tried.has(this.mark(one)))
    return part && this.doer.may(now.text) ? part : undefined
  }

  /** One part, to its end. */
  private async did(part: SaidPart): Promise<boolean> {
    let said = part.head
    for (let round = 0; round < ROUNDS; round += 1) {
      const row = await this.doer.find(said, this.begun, this.looking.signal).catch(() => null)
      if (!row) return false
      const begun = this.over ? undefined : await this.doer.begin(row, said, this.begun).catch(() => undefined)
      if (!begun) {
        this.found = { part, words: said, row, at: this.doer.now() }
        this.waits = true
        return false
      }
      ;[this.begun, said] = [begun, row.rest]
      this.open = said ? { part, left: said } : undefined
      if (!said) return true
    }
    return false
  }

  /** What is still to do of these words; undefined when they do not begin with what was done. */
  private left(text: string): string | undefined {
    if (this.open?.left !== PLAY_IT) return restAfter(text, this.parts)
    const after = restAfter(text, [...this.parts, this.open.part])
    return after === undefined ? undefined : playItAnd(after)
  }

  /** What was found for them already; undefined when they have to be looked at first. */
  private known(text: string, rest: string): Row | null | undefined {
    const { found } = this
    if (!found || this.doer.now() - found.at > FOUND_MS) return undefined
    if (!found.part) return plain(found.words) === plain(rest) ? found.row : undefined
    const after = restAfter(text, [...this.parts, found.part])
    if (after === undefined || !found.row) return undefined
    return { ...found.row, rest: found.row.rest === PLAY_IT ? playItAnd(after) : found.row.rest ? rest : after }
  }

  /**
   * A pause: these may be all the words. What is over is done, and what comes next is looked for while it is made sure that nothing
   * more is said. 'brain' when that has to be asked; undefined when nothing of it was begun.
   */
  async pause(text: string): Promise<'known' | 'brain' | undefined> {
    this.hear(text, true)
    const pause = this.pauses
    await this.settled()
    if (this.begun === undefined) return undefined
    const rest = this.over || pause !== this.pauses ? undefined : this.left(text)
    if (rest === undefined || (rest && this.doer.knows?.(text, this.begun))) return 'known'
    if (rest && this.known(text, rest) === undefined && plain(this.ahead?.words ?? '') !== plain(rest)) {
      this.ahead?.stop.abort()
      const stop = new AbortController()
      const look = async (): Promise<void> => {
        const row = await this.doer.find(rest, this.begun, stop.signal).catch(() => null)
        if (!stop.signal.aborted) this.found = { words: rest, row, at: this.doer.now() }
      }
      this.ahead = { words: rest, stop, done: look() }
    }
    const { ahead } = this
    await ahead?.done
    return !ahead?.stop.signal.aborted && rest && this.known(text, rest) === null ? 'brain' : 'known'
  }

  /** More is said: what was looked for behind the pause was for other words. */
  goesOn(): void {
    this.pauses += 1
    this.ahead?.stop.abort()
    this.ahead = undefined
    if (this.found && !this.found.part) this.found = undefined
  }

  /** Nobody waits for it any more. */
  drop(): void {
    this.over = true
    this.looking.abort()
    this.goesOn()
  }

  /** The sentence is over; undefined when nothing of it was begun. */
  async finish(text: string): Promise<HeardOut<Row, Begun> | undefined> {
    this.over = true
    // What is being looked for was not said after all.
    if (this.doing && restAfter(text, [...this.parts, this.doing]) === undefined) this.looking.abort()
    await this.settled()
    const { begun } = this
    const rest = begun === undefined ? undefined : this.left(text)
    if (rest === undefined || plain(this.ahead?.words ?? '') !== plain(rest)) this.goesOn()
    await this.ahead?.done
    if (begun === undefined) return undefined
    if (rest === undefined) return { begun, rest: restAfter(text, this.open ? this.parts : this.parts.slice(0, -1)) ?? text, wrong: true }
    const next = rest ? this.known(text, rest) : undefined
    return { begun, rest, ...(next === undefined ? {} : { next }) }
  }
}
