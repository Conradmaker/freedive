import type { Action } from '@shared/actions'
import { SITE_NAMES, searchUrl } from './known-names'

// "귀멸의 칼날 틀어줘": where a film or a series plays depends on what the person pays for, which no screen says. Asked once,
// kept as a memory note, and opened there from then on (TASK-85).

interface Service {
  /** Its first name in `SITES`. */
  site: string
  ko: string
  en: string
}
/** In the order they are offered. */
const SERVICES: readonly Service[] = [
  { site: 'netflix', ko: '넷플릭스', en: 'Netflix' },
  { site: 'tving', ko: '티빙', en: 'TVING' },
  { site: 'wavve', ko: '웨이브', en: 'Wavve' },
  { site: 'disneyplus', ko: '디즈니+', en: 'Disney+' },
  { site: 'watcha', ko: '왓챠', en: 'Watcha' },
  { site: 'laftel', ko: '라프텔', en: 'Laftel' },
  { site: 'coupangplay', ko: '쿠팡플레이', en: 'Coupang Play' },
  { site: 'primevideo', ko: '프라임 비디오', en: 'Prime Video' },
  { site: 'appletv', ko: '애플 TV', en: 'Apple TV' }
]
export const WATCH_AT: ReadonlySet<string> = new Set(SERVICES.map((one) => one.site))
const OFFERED = 4

const WATCH = [
  /^(.+?)\s*(?:을|를)?\s*(?:좀\s*)?(?:틀어|재생\s*(?:해|시켜)?|보고\s*싶어|볼래|보자|볼게)\s*(?:줘요?|주세요|줄래)?[.!~]*$/,
  /^(?:(?:can|could)\s+you\s+)?(?:please\s+)?(?:play|put\s+on|watch|(?:i\s+(?:want|would\s+like)|i'd\s+like|let's)\s+(?:to\s+)?watch)\s+(.+?)[.!]*$/i,
  /^(.+?)\s*(?:を|が)?\s*(?:再生して|流して|つけて|見たい|観たい)(?:です|ください|くれる)?[。!]*$/,
  /^(?:请|帮我)?(?:播放|放|我想看|我要看)\s*(.+?)[。!]*$/,
  /^(.+?)\s+(?:चलाओ|चला\s+दो|लगाओ|देखना\s+है)[।!]*$/
]
/** Songs, a player's own buttons, or something on the screen: nobody pays a film service for those. */
const NO_TITLE =
  /노래|음악|뮤직|앨범|플레이리스트|라디오|재생\s*목록|영상|동영상|유튜브|볼륨|소리|자막|이어서|다음|이전|처음부터|아까|방금|다시|첫|마지막|\d+\s*번|번째|^(?:이|그|저)(?:거|것|\s)|^(?:계속|좀|빨리)$|\b(?:songs?|music|album|playlist|radio|video|youtube|spotify|volume|sound|it|this|that|again|next|previous|last|first|second|out|outside)\b|音楽|曲|動画|これ|それ|次|前|歌|音乐|视频|这个|那个|下一|गाना|संगीत|वीडियो|यह/i

/** Not a title to look for: something of theirs, or whatever is good. */
const NOT_ONE = /^(?:아무|추천|재미|재밌|인기|신작|최신|볼\s*만한|내가|내\s|찜)|(?:목록|리스트|거)$|^(?:something|anything|a|an|any|some|my)\b|何か|なにか|おすすめ|人気の|随便|推荐|热门|कुछ|कोई/i

const plain = (text: string): string => text.toLowerCase().replace(/\s+/g, '')
const namesOf = ({ site }: Service): readonly string[] => SITE_NAMES.find((one) => one.names[0] === site)?.names ?? []
/** "넷플릭스랑 티빙": the services a sentence names, in the order said. */
function servicesIn(text: string): Service[] {
  const said = plain(text)
  const at = (service: Service): number => Math.min(...namesOf(service).map((name) => (said.includes(name) ? said.indexOf(name) : Infinity)))
  return SERVICES.filter((service) => at(service) < Infinity).sort((a, b) => at(a) - at(b))
}

/** The film or series asked for with no word on where; undefined for anything else. */
export function titleToWatch(said: string): string | undefined {
  const text = said.trim()
  if (text.length > 80) return undefined
  const title = WATCH.map((pattern) => pattern.exec(text)?.[1]?.trim()).find(Boolean)
  return title && title.length >= 2 && !NO_TITLE.test(title) && servicesIn(title).length === 0 ? title : undefined
}

const FILLER = /^(?:(?:아니야?|아|어|음|그래|그럼|그냥|no|oh|well|ok(?:ay)?)[\s,]+)*(?:(?:그거|이거|그건|이건|저거)\s*말고[\s,]*)?/i
/**
 * The service said with the title: "넷플릭스에서 오징어 게임 틀어줘", "play Squid Game on Netflix", "在Netflix上播放鱿鱼游戏". Its search
 * page opens at once, and a title that was only chosen does not count as playing there either.
 */
export function titleOnService(said: string): { title: string; url: string } | undefined {
  const text = said.trim().replace(FILLER, '')
  if (text.length > 80) return undefined
  const services = servicesIn(text)
  if (services.length !== 1) return undefined
  const service = services[0]!
  const name = `(?:${namesOf(service).map((one) => [...one].map((letter) => letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')).sort((a, b) => b.length - a.length).join('|')})`
  const rest = [
    new RegExp(`^${name}\\s*(?:앱\\s*)?(?:에서|으로|로|열어서|열고|들어가서|켜서|켜고|가서)\\s+(.+)$`, 'i'),
    new RegExp(`^(?:open|go\\s+to|start)\\s+${name}(?:\\s+and(?:\\s+then)?|,?\\s+then)\\s+(.+)$`, 'i'),
    new RegExp(`^(.+?)\\s+(?:on|in|from)\\s+${name}[.!]*$`, 'i'),
    new RegExp(`^${name}\\s*(?:で|を開いて)[、,\\s]*(.+)$`, 'i'),
    new RegExp(`^(?:请|帮我)?(?:在|用|打开|去)\\s*${name}\\s*(?:上面|上|里)?[，,\\s]*(.+)$`, 'i'),
    new RegExp(`^${name}\\s+(?:पर|में|खोलकर)\\s+(.+)$`, 'i')
  ].map((pattern) => pattern.exec(text)?.[1]?.trim()).find(Boolean)
  const asked = rest?.replace(/^看(?!看)/, '我想看')
  const title = asked && WATCH.map((pattern) => pattern.exec(asked)?.[1]?.trim()).find(Boolean)
  return title && title.length >= 2 && !NO_TITLE.test(title) && !NOT_ONE.test(title) ? { title, url: address(service, title) } : undefined
}
export const ON_SERVICE_NOTE = 'On a streaming service, choosing a title only opens its page: then press the play button there. Say it is playing only after that.'

/** Said of a service they do not have, or left. */
const NOT_THIS = /안\s*(?:봐|본|써|쓴|함)|않|해지|끊|없|\b(?:not|no|never|don'?t|cancel\w*|without)\b|ない|解約|不|没|नहीं/i
/** "넷플릭스는 없고 티빙 봐": TVING. */
const servicesHad = (text: string): Service[] => [...new Set(text.split(/(?<=[가-힣]고|지만|는데)\s+|[,.;、，。]|\b(?:but|and)\b/i).filter((part) => !NOT_THIS.test(part)).flatMap(servicesIn))]
const rememberedServices = (memory: readonly string[]): Service[] => [...new Set(memory.flatMap(servicesHad))]
/** The sites a saved note sends such a request to: the person named them once, for this. */
export const watchSites = (memory: readonly string[]): string[] => rememberedServices(memory).map((service) => new URL(address(service, 'x')).hostname)

const address = (service: Service, title: string): string => searchUrl(service.site, title) ?? SITE_NAMES.find((one) => one.names[0] === service.site)!.url

/** What the brain is told with such a request: where to look, or to ask first. */
export function watchNote(title: string, memory: readonly string[], korean: boolean): string {
  const known = rememberedServices(memory)
  const song = `If it is a song or a singer instead, play it on YouTube: open-app "${searchUrl('youtube', title)}".`
  if (known.length > 0) {
    const [first, ...more] = known
    return `The user watches films, series and anime on ${known.map((one) => one.en).join(', ')} (their saved note). If the title asked for is one, do not ask: open-app "${address(first!, title)}", choose the title there, then press the play button on its page (choosing it plays nothing yet).${more.length > 0 ? ` Not there: open-app "${address(more[0]!, title)}".` : ''} ${song}`
  }
  const options = SERVICES.slice(0, OFFERED).map((one) => (korean ? one.ko : one.en))
  return `If the title asked for is a film, a series or an anime, it plays on whichever streaming service this user pays for, and nothing says which one. Then reply with one action only, ask: {"type":"ask","question":"<which service they subscribe to, in their language>","options":${JSON.stringify(options)}}. Open or search nothing before the answer, and do not settle for a trailer. ${song}`
}

/** A title that was chosen, or a profile, starts nothing: its page has a play button. On YouTube the video itself does. */
const STARTS = /재생|이어\s*보기|바로\s*보기|시청|감상|\d+\s*화|\b(?:play|resume|watch|episode)\b|再生|見る|播放|观看|चलाएँ|प्ले/i
export const playsNothing = (goal: string, acts: readonly Action[]): boolean =>
  (titleToWatch(goal) ?? titleOnService(goal)) !== undefined &&
  !acts.some((act) => (act.type === 'open-app' ? /youtube\.com|music/i.test(act.app) : (act.type === 'click' || act.type === 'double-click') && STARTS.test(act.label ?? '')))
export const NOT_PLAYING_FEEDBACK =
  'You wrote done, but no play button was pressed for this request: choosing a title only opens its page. Look at the screen: if it is playing, reply with done alone; if not, press its play button.'

const SAVED: Record<string, (names: string) => { note: string; said: string }> = {
  Korean: (names) => ({ note: `영화·드라마·애니는 ${names}에서 본다`, said: `앞으로 ${names}에서 틀게요. 기억해 뒀어요.` }),
  Japanese: (names) => ({ note: `映画・ドラマ・アニメは${names}で見る`, said: `これからは${names}で再生します。覚えておきました。` }),
  Chinese: (names) => ({ note: `电影、剧集和动画在${names}上看`, said: `以后就在${names}上播放，我记住了。` }),
  Hindi: (names) => ({ note: `फ़िल्में और सीरीज़ ${names} पर देखते हैं`, said: `अब से ${names} पर चलाऊँगा। याद रख लिया।` }),
  English: (names) => ({ note: `Films, series and anime: watch on ${names}`, said: `I’ll play them on ${names} from now on. Saved.` })
}

export interface WatchAnswer {
  /** The page the title is found on. */
  url: string
  note: string
  said: string
  /** The same, one for each service: what they leave later goes by itself. */
  each: Array<{ where: string; note: string }>
}
/** The answer to "which service?": where to go for the title, and what to keep. Null when it names none. */
export function answeredService(goal: string, answer: string, language: string | undefined): WatchAnswer | null {
  const title = titleToWatch(goal)
  if (title === undefined) return null
  const services = servicesHad(answer)
  if (services.length === 0) return null
  const words = SAVED[language ?? 'English'] ?? SAVED['English']!
  const called = (one: Service): string => (language === 'Korean' ? one.ko : one.en)
  return { url: address(services[0]!, title), ...words(services.map(called).join(', ')), each: services.map((one) => ({ where: one.site, note: words(called(one)).note })) }
}
