import type { Action } from '@shared/actions'
import { knownTarget, onlyToSee, placeUrl, searchUrl, SITE_NAMES } from './known-names'
import { bareName } from './bare-name'
import { withoutHungOn } from './hung-on'
import { titleOnService } from './watching'
import { asksToBeShown, parseLocalCommand, plainWords, type LocalCommandContext } from './local-commands'
import { isChained, searchedFor } from './own-search'
import { firstWillDo } from './said-parts'

// "유튜브에서 아이유 검색해서 첫 번째 영상 틀어줘": where the first part leads is known without a model, and so is the page a
// song is found on. That page opens at once; the model takes over on it, one look and one answer (1-4 s) further on.

type Opening = Extract<Action, { type: 'open-app' }>
interface PageFirst {
  action: Opening
  rest: string
  /** Of what it finds, the first will do. */
  first?: string
}

/** How a first part ends in the middle of a sentence, and how it would end if it were all. */
const KO_JOINTS: ReadonlyArray<[RegExp, string]> = [
  [/검색(?:하고(?:\s*나서)?|해서|한\s*(?:다음|뒤|후)에?)/g, '검색해줘'],
  [/찾(?:고(?:\s*나서)?|아서|아보고|은\s*(?:다음|뒤|후)에?)/g, '찾아줘'],
  [/(?:열고(?:\s*나서)?|열어서|연\s*(?:다음|뒤|후)에?)/g, '열어줘'],
  [/(?:켜고(?:\s*나서)?|켜서|키고|켠\s*(?:다음|뒤|후)에?)/g, '켜줘'],
  [/(?:띄우고|띄워서|띄운\s*(?:다음|뒤|후)에?)/g, '열어줘'],
  [/(?:들어\s?가(?:서|고)|들어\s?간\s*(?:다음|뒤|후)에?|(?:접속|이동)(?:해서|하고|한\s*(?:다음|뒤|후)에?)|(?<=[에로\s])가서)/g, '들어가줘']
]
const JA_JOINTS = /(?:検索して|開いて|探して)(?=[、,\s]*[^、,\s])(?!\s*(?:ください|くれ|もらえ|ほしい))/g
const ZH_JOINTS = /[，,]?\s*(?:然后|然後|再|并|並|接着)(?=\S)/g
/** After "and" there has to be something to do: "salt and pepper" is one thing to look for. */
const EN_DEED =
  "(?:open|play|click|press|tap|read|write|add|find|show|tell|copy|pick|choose|select|download|watch|go|scroll|sort|filter|put|save|send|summari[sz]e|compare|check|buy|order|book|get|log|sign|turn|make|create|start|reply|give|see|look|type|enter|fill|search|note|list|translate)"
const EN_JOINTS = new RegExp(`,?\\s+(?:and\\s+then|then|and)\\s+(?=${EN_DEED}\\b)|,\\s+(?=${EN_DEED}\\b)`, 'gi')

/** "유튜브 열고 싶지 않아", "구글 열고 있어?": nothing follows, it is one verb. */
const NO_DEED = /^(?:싶|있(?:어|는|나|니|었|습)|나니|보니|났|난\s)/

/** Asked how it is done, not to do it. */
const HOW_TO = /방법|하는\s*법|\bhow\s+to\b|やり方|方法/i

/** A page the request begins with and what is still to do on it, or null: then the model starts, as before. */
export function pageFirst(input: string, context?: LocalCommandContext): PageFirst | null {
  const plain = withoutHungOn(input)
  return beginsOn(input, context) ?? (plain === undefined ? null : beginsOn(plain, context))
}

function beginsOn(input: string, context?: LocalCommandContext): PageFirst | null {
  const text = plainWords(input)
  if (text.length < 8 || text.length > 400 || asksToBeShown(text) || HOW_TO.test(text)) return null
  const playing = playOn(text, context) ?? watchOn(input) ?? placeIn(text) ?? blogsAbout(text)
  if (playing) return playing
  const cuts: Array<{ head: string; rest: string }> = []
  const cut = (at: number, length: number, end: string): void => {
    const rest = text.slice(at + length).replace(/^[\s,，、]+/, '')
    if (at > 0 && rest.length >= 2 && !NO_DEED.test(rest)) cuts.push({ head: `${text.slice(0, at)}${end}`.trim(), rest })
  }
  for (const [joint, end] of KO_JOINTS) for (const found of text.matchAll(joint)) if (/^[\s,]/.test(text.slice(found.index + found[0].length))) cut(found.index, found[0].length, end)
  for (const found of text.matchAll(JA_JOINTS)) cut(found.index, found[0].length, found[0])
  for (const found of text.matchAll(ZH_JOINTS)) cut(found.index, found[0].length, '')
  for (const found of text.matchAll(EN_JOINTS)) cut(found.index, found[0].length, '')
  // As far as it goes by itself: "크롬 열고 유튜브에서 재즈 찾아서" is one page, in that browser.
  for (const { head, rest } of cuts.sort((a, b) => b.head.length - a.head.length)) {
    const [action, ...more] = parseLocalCommand(head, context)?.actions ?? []
    if (action?.type === 'open-app' && more.length === 0 && /^https?:\/\//i.test(action.app)) return { action, rest }
  }
  return null
}

/**
 * While the person is still speaking: the page these words lead to, once what follows can no longer belong to them.
 * "유튜브에서 아이유 검색해서 (첫 번째 영상 틀어줘)" loads while the rest is said. "…검색하고" may still become "검색하고 싶지 않아".
 */
export function pageSoFar(input: string, context?: LocalCommandContext): Opening | null {
  const text = plainWords(input)
  // Any word does for what is not said yet.
  return (pageFirst(text, context) ?? (text.endsWith('고') ? null : pageFirst(`${text} 계속`, context)))?.action ?? null
}

const SAID_THERE: ReadonlyArray<[RegExp, (site: string, words: string) => string]> = [
  [/[가-힣]/, (site, words) => `${site}에서 ${words}`],
  [/[ぁ-ヿ]/, (site, words) => `${site}で${words}`],
  [/[ऀ-ॿ]/, (site, words) => `${site} पर ${words}`],
  [/[一-鿿]/, (site, words) => `在${site}${words}`],
  [/^/, (site, words) => `${words} on ${site}`]
]
/** "유튜브 들어가고 거기서 뽀로로 틀어줘": the site again. */
const THERE = /^(?:거기(?:에)?서?|여기서|그\s?안에서|(?:in\s+|on\s+)?there|on\s+it|そこで|そこから|在?那(?:里|裡|儿|兒)面?|वहाँ|वहां)[\s,、，]*(?=\S{2})|\s+(?:(?:in\s+|on\s+)?there|on\s+it)$/i
/** What is said next of a site that the part before it opened, as if it were named there: "유튜브 열고 (재즈 틀어 줘)", "open Amazon and (search for desk lamps)". */
export function pageOn(at: string, input: string, context?: LocalCommandContext): PageFirst | null {
  const plain = withoutHungOn(input)
  return goesTo(at, input, context) ?? (plain === undefined ? null : goesTo(at, plain, context))
}

function goesTo(at: string, input: string, context?: LocalCommandContext): PageFirst | null {
  const site = SITE_NAMES.find(({ url }) => url === at)?.names[0]
  const text = plainWords(input).replace(THERE, '')
  if (!site || asksToBeShown(text) || HOW_TO.test(text)) return null
  const asked = searchedFor(text)
  const found = asked && searchUrl(site, asked.words)
  if (found) return { action: { type: 'open-app', app: found }, rest: '' }
  const place = placeUrl(at, text)
  if (place) return { action: { type: 'open-app', app: place }, rest: onlyToSee(at, text) ? '' : text }
  const said = SAID_THERE.find(([script]) => script.test(text))![1](site, text)
  const page = playOn(said, context) ?? watchOn(said)
  return page && { ...page, rest: text }
}

/** "유튜브에서 아이유 노래 틀어줘", "play lofi on YouTube": its search page, and the model chooses there. */
const PLAY = [
  /^(.*?(?:유튜브|유투브|youtube))\s*(?:에서|로|에|을|를)?\s*(?:들어가서|열고|열어서|켜고|켜서|가서)?\s+(.+?)\s*(?:을|를)?\s*(?:좀\s*)?(?:틀어|재생|들려|보여)(?:해)?\s*(?:줘요?|주세요)?$/i,
  /^()play\s+(.+?)\s+(?:on|in|from)\s+youtube$/i,
  /^()(?:open|go\s+to|start)\s+youtube\s+(?:and|then|and\s+then)\s+(?:play|put\s+on|watch)\s+(.+)$/i,
  /^(.*?ユーチューブ|.*?YouTube)で\s*(.+?)\s*を?\s*(?:再生して|流して|かけて|見せて)(?:ください|くれる)?$/i,
  /^()(?:请|請|帮我|幫我)?\s*(?:打开|打開|在|用|去|到)?\s*(?:YouTube|油管)\s*(?:上面?|里面?|裡)?\s*(?:播放|放|播|看|听|聽)(?:一下|一首|一个|一個|一?[点點些])?\s*(.+?)$/i,
  /^()(?:youtube|यू\s?ट्यूब)\s*(?:पर|में|पे)\s+(.+?)\s*(?:को\s+)?(?:चलाओ|चलाएं|चलाइए|चला\s*(?:दो|दीजिए)|बजाओ|बजा\s*दो|लगाओ|लगा\s*दो|सुनाओ)$/i
]
/** Something on the page or in the player, not what to look for. */
const ON_THE_PAGE =
  /첫|두\s*번째|\d\s*번|번째|마지막|구독|재생\s*목록|목록|이어(?!폰|링)|(?:^|\s)탭(?:$|\s)|볼륨|^소리|최근|시청|기록|쇼츠|이거|그거|저거|(?:^|\s)이\s*영상|(?:^|\s)(?:다음|이전)\s?(?:영상|동영상|곡|노래|거|꺼|편|화)?$|아무|추천|인기|댓글|자막|설정|\b(?:first|second|last|next|previous|this|that|it|subscriptions?|playlists?|history|shorts|volume|something|anything|trending|comments?)\b|最初|次の|これ|それ|チャンネル登録|履歴|第[一二三四五\d]|下一|上一|这个|這個|那个|那個|订阅|訂閱|推荐|推薦|记录|紀錄|पहला|पहली|दूसरा|दूसरी|अगला|अगली|पिछला|पिछली|(?:^|\s)(?:यह|ये|वह|वो)(?:\s|$)|सब्सक्रिप्शन|हिस्ट्री/i

/** "유튜브 들어가서 내 구독 목록 확인해봐", "show my YouTube subscriptions": that page, not the front page to look for it on. */
function placeIn(text: string): { action: Opening; rest: string } | null {
  const url = placeNamed(text)
  return url && !url.later ? { action: { type: 'open-app', app: url.at }, rest: text } : null
}

/** "진관사 템플스테이 다녀온 사람 블로그 찾아서 …": no site was named, and in Korean the blogs are Naver's. Not one's own, not a site's. */
const BLOGS_ABOUT = /^(.{2,60}?)\s*블로그\s*(?:에\s*)?(?:글|후기|리뷰|포스팅|포스트)?(?:들)?\s*(?:을|를|에서|로)?\s*(?:좀\s*)?(?:찾아|검색|읽어|읽고|봐|보고|보여|알려)/
const NOT_A_TOPIC = /에서|들어가|열고|켜고|네이버|티스토리|구글|다음|브런치|미디엄|벨로그|^(?:이|그|저|내|제|우리|저희|나의|저의)(?:\s|$)|(?:^|\s)(?:내|제|우리)$|[,.]|\b(?:naver|tistory|google|medium|velog)\b/i
const WHO_WROTE = /\s*(?:다녀온|갔다\s*온|가\s*본|먹어\s*본|써\s*본|사용해\s*본|해\s*본|간|산|쓴)\s*(?:사람|분)(?:들)?(?:이|의|이\s*쓴)?$/
function blogsAbout(text: string): { action: Opening; rest: string } | null {
  const topic = BLOGS_ABOUT.exec(text)?.[1]?.trim()
  if (!topic || NOT_A_TOPIC.test(topic) || /[가-힣]고\s(?!싶)/.test(topic)) return null
  const about = WHO_WROTE.test(topic) ? `${topic.replace(WHO_WROTE, '')} 후기` : topic
  const app = about.length > 3 || !/후기$/.test(about) ? searchUrl('naver', `${about.replace(/\s*후기$/, '')} 블로그 후기`) : undefined
  return app ? { action: { type: 'open-app', app }, rest: text } : null
}

/** "넷플릭스에서 오징어 게임 틀어줘": that service's search for the title. */
function watchOn(said: string): { action: Opening; rest: string } | null {
  const asked = titleOnService(said)
  return asked ? { action: { type: 'open-app', app: asked.url }, rest: said } : null
}

const YOUTUBE = /유튜브|유투브|\byoutube\b|ユーチューブ|油管|यूट्यूब/i
/** Something is done before the site is named: "선크림 장바구니에 담고 유튜브 …", "add it to the cart and open my YouTube …". */
const NOTHING_BEFORE = /^(?:(?:인터넷|웹|브라우저|컴퓨터)\S*\s\S+|(?:ブラウザ|ネット)\S*|\S*(?:심심|피곤|우울|졸려|힘들어|추워|더워|비\s?와|눈\s?와)해?서|.*[^\s]*(?:았|었|였|했|났|갔|왔|됐|랐|렸|졌|쳤|겼|켰|꼈|섰|잤|샀|탔|봤|줬|췄|웠|뒀)고)\s*$/
const DEED_BEFORE = /(?:고|서|다음에?|뒤에?|후에?|,)\s|\b(?:and|then)\b|(?:して|って|んで|たら)[、,\s]?|て[、,\s]*$|然后|然後|，|और|फिर/i

function placeNamed(text: string): { at: string; later: boolean } | undefined {
  const named = YOUTUBE.exec(text)
  if (!named) return undefined
  const before = text.slice(0, named.index)
  const later = DEED_BEFORE.test(before)
  const at = placeUrl(knownTarget('youtube')!, later ? text.slice(named.index) : text)
  return at ? { at, later } : undefined
}

/** A page that a later part of the request is about, so that part goes straight to it. */
export function placeAhead(input: string): string | undefined {
  const named = placeNamed(plainWords(input))
  return named?.later ? named.at : undefined
}

function playOn(text: string, context?: LocalCommandContext): PageFirst | null {
  for (const pattern of PLAY) {
    const [, where = '', what = ''] = pattern.exec(text) ?? []
    const query = bareName(what).replace(/(?:を)?(?:探して|検索して|見つけて|さがして)$/, '').replace(/^(\S+\s\S.*?)\s+for\s+me$/i, '$1').replace(/^(?:me\s+)?(?:some|a\s+(?:bit|little)\s+of|a\s+few|an?)\s+(?=\S)/i, '')
    if (query.length < 2 || query.length > 80 || ON_THE_PAGE.test(query) || isChained(query) || !searchUrl('youtube', query)) continue
    const app = searchUrl('youtube', query)!
    // "크롬에서 유튜브 …": the browser that was named.
    const opened = where ? parseLocalCommand(`${where} 열어줘`, context)?.actions[0] : undefined
    const browser = opened?.type === 'open-app' ? opened.browser : undefined
    // "엄마한테 문자 보내고 유튜브에서 빗소리 틀어 줘": that comes first, and must not be passed over.
    const before = where.slice(0, Math.max(where.search(YOUTUBE), 0))
    if (!browser && DEED_BEFORE.test(before) && !NOTHING_BEFORE.test(before)) return null
    // "아이유 노래": the first it finds will do; "20분짜리 요가" is chosen by the model.
    return { action: { type: 'open-app', app, ...(browser ? { browser } : {}) }, rest: text, ...(firstWillDo(query) ? { first: query } : {}) }
  }
  return null
}
