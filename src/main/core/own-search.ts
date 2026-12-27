import type { Action } from '@shared/actions'
import { bareName } from './bare-name'
import { withoutHungOn, withoutJoint } from './hung-on'
import { SITE_NAMES, knownTarget, searchUrl, spokenNames } from './known-names'
import type { LocalCommand } from './local-commands'
import { cutsOf, joined, putRight } from './said-parts'

// "무선 청소기 검색해 줘" in front of a shop is the shop's own search box, not Google: which box that is, what is to be written
// into it, and how an app is asked to search. Read off 24 real pages in five languages (2026-12-26).

type Listed = { label: string; role?: string; x: number; y: number; width?: number; height?: number; inPage?: boolean; disabled?: boolean }
interface SearchContext {
  platform?: string
  frontApp?: string | null
  title?: string | null
  elements?: readonly Listed[] | null
  /** The field with the cursor. */
  field?: { role: string; label: string } | null
  isBrowser?: boolean
  /** The part before it opened this app: "지도 열어서 강남역 검색해줘". */
  here?: boolean
}

/** What a box that looks things up is called. */
export const SEARCH_NAME = /검색|찾기|찾으|찾아보|\bsearch|\bfind\b|looking for|検索|探す|搜索|搜尋|搜一搜|查找|खोज|सर्च/i
const FIELD = /^(?:ax)?(?:text ?field|search ?field|combo ?box|text ?area)$/i
/** Looks through what is listed already: "결과 내 검색", "Filter by name". */
const WITHIN = /결과\s*내|목록에서|필터|\bwithin\b|\bfilter\b|絞り込|結果内|筛选|在结果中|फ़िल्टर/i

/** The box a page is searched with: named so, near the top, the widest of them; undefined when there is none or two alike. */
export function searchField<T extends Listed>(elements: readonly T[] | null | undefined): T | undefined {
  const boxes = (elements ?? [])
    .filter((one) => one.inPage !== false && !one.disabled && FIELD.test(one.role ?? '') && SEARCH_NAME.test(one.label) && !WITHIN.test(one.label) && one.y < 500)
    .sort((a, b) => (b.width ?? 0) - (a.width ?? 0) || a.y - b.y)
  const [first, second] = boxes
  // Two of one name: the one laid over the other, for a narrow window.
  return first && second && second.label !== first.label && (second.width ?? 0) > (first.width ?? 0) * 0.8 ? undefined : first
}

/** Behind which a page keeps its box: "검색 레이어 열기", "Search or jump to…". */
function searchButton<T extends Listed>(elements: readonly T[] | null | undefined): T | undefined {
  const all = (elements ?? []).filter((one) => one.inPage !== false && !one.disabled && /button/i.test(one.role ?? '') && one.y < 250 && SEARCH_NAME.test(one.label) && !WITHIN.test(one.label) && !/음성|voice|이미지|image|音声|语音|图片|बोलकर/i.test(one.label))
  return all.length === 1 ? all[0] : undefined
}

// --- what is to be looked up ---

const KO_POLITE = '(?:좀|한\\s?번|봐봐|봐|보자|보고|줘봐|줘요?|주라|줄래요?|주세요|주시겠어요|주실래요|주십시오|드려요|부탁해요?|부탁드려요|부탁|볼래|봅시다|바람|요)'
const KO_AGAIN = '(?:\\s*(?:다시|새로|한\\s?번|좀|빨리|바로|그냥|얼른)|\\s+(?:(?<!(?:내가|네가|나|너|우리|누가|바로|여기|그때)\\s)(?:이제|지금|먼저)|일단|우선|당장|어서|그|음+|어+))*'
const KO = new RegExp(`^(.+?)${KO_AGAIN}\\s*(?:검색|서치|써치)(?:을|를|만)?\\s*(?:좀|한\\s?번)?\\s*(?:해|하자|할래|할게|하기|돌려|때려|ㄱㄱ?)?(?:\\s*${KO_POLITE})*$`)
/** "무선 마우스로 다시 검색해줘", "무선 청소기로 다시 쳐": the new words. */
const KO_ANEW = new RegExp(`^(.+?)(?:으로|로)\\s*(?:다시|새로)\\s*(?:검색|서치|찾아|쳐)\\s*(?:해)?(?:\\s*${KO_POLITE})*$`)
/** Written into the box: "고양이 목욕시키는 거 쳐봐". */
const KO_TYPED = new RegExp(`^(?!.*(?:기타|피아노|드럼|공|박수|장난|사고|벨|종|카드|메시지|답장))(.{2,}?)(?:이?라고)?\\s+쳐(?:\\s*${KO_POLITE})*$`)
const KO_BOX = new RegExp(`^(?:검색|서치)(?:창|란|칸|바|어)?에(?:다가?)?\\s+(.+?)\\s*(?:쳐|입력해?|써|적어|타이핑해?|넣어)(?:\\s*${KO_POLITE})*$`)
const KO_LOOSE = new RegExp(`^(.+?)${KO_AGAIN}\\s*찾아(?:\\s*${KO_POLITE})*$`)
const EN_ASKED = "(?:(?:can|could|would)\\s+you\\s+|please\\s+|just\\s+|now\\s+|then\\s+|ok(?:ay)?,?\\s+|hey,?\\s+|let'?s\\s+|go\\s+ahead\\s+and\\s+|i\\s+(?:want|need)\\s+(?:you\\s+)?to\\s+|(?:do|run)\\s+a\\s+)*"
const EN = new RegExp(`^${EN_ASKED}(?:search(?:\\s+up)?(?:\\s+(?:here|again))?(?:\\s+for)?|look\\s+up)\\s+(.+?)$`, 'i')
const EN_BOX = new RegExp(`^${EN_ASKED}(?:type|enter|put|write)\\s+(.+?)\\s+(?:in|into|in\\s+to)\\s+the\\s+search(?:\\s+(?:box|bar|field))?$`, 'i')
const EN_LOOSE = new RegExp(`^${EN_ASKED}(?:find(?:\\s+me)?|look\\s+for)\\s+(.+?)$`, 'i')
/** "Show me some cat videos": more than one, so what there is of them. */
const EN_SHOWN = new RegExp(`^${EN_ASKED}show\\s+me\\s+(?:(?:some|a\\s+few|more|all)\\s+)?((?!the\\s|my\\s|your\\s|these\\s|those\\s).+?\\s(?:videos|clips|vlogs)(?:\\s+\\S.*?)?)$`, 'i')
const JA_POLITE = '(?:くれ(?:る|ない|ます)?|ください|下さい|もらえる|ほしい|みて|みよう|ちょうだい|お願い(?:します)?|よろしく|ね|よ|か|\\?|？)'
const JA = new RegExp(`^(.+?)(?:を|って|という言葉を|と|で)?\\s*(?:もう一度|もう一回|ちょっと)?\\s*(?:検索|サーチ)(?:し直し)?(?:して|する|かけて|お願い)?${JA_POLITE}*$`)
const JA_BOX = new RegExp(`^検索(?:欄|窓|ボックス|バー)に\\s*(.+?)(?:を|って|と)?\\s*(?:入れて|打って|打ち込んで|入力して|書いて)${JA_POLITE}*$`)
const JA_LOOSE = new RegExp(`^(.+?)(?:を|で)?\\s*(?:探(?:し直)?して|調べて)${JA_POLITE}*$`)
const ZH_ASKED = '(?:请|請|帮我|幫我|给我|給我|麻烦|再|重新|就|来|先)*'
const ZH_END = '(?:吧|啊|呗|看看|试试|(?:这)?[两三四几]个字|这个词|一下)*'
const ZH = new RegExp(`^${ZH_ASKED}(?:搜索|搜尋|搜一下|搜一搜|搜搜看|搜搜|搜)\\s*(?:一下)?[，,\\s]*(.+?)${ZH_END}$`)
const ZH_BOX = new RegExp(`^${ZH_ASKED}在?(?:搜索|搜尋)(?:框|栏|欄)(?:里|裡|中|上)?(?:输入|輸入|打上|打|写上|写)\\s*(.+?)${ZH_END}$`)
const ZH_LOOSE = new RegExp(`^${ZH_ASKED}(?:找一下|找一找|找找|找个|找|查一下|查查|查)\\s*(.+?)${ZH_END}$`)
const HI_END = '(?:\\s*(?:करो|करें|कर|दो|दीजिए|कीजिए|करना|करिए|ना|ज़रा|प्लीज़|के))*'
const HI = new RegExp(`^(?:ज़रा\\s+(?!(?:हटके|सा|ज़रा)\\s))?(.+?)(?:\\s+(?:को|के\\s+लिए|के\\s+बारे\\s+में))?\\s+(?:सर्च|खोज|खोजो|खोजें)${HI_END}$`)
const HI_BOX = /^(?:सर्च|खोज)\s*(?:बॉक्स|बार)?\s*में\s+(.+?)\s*(?:लिखो|लिख\s+दो|टाइप\s+करो|डालो|डाल\s+दो)$/
const HI_LOOSE = /^(?:ज़रा\s+)?(.+?)\s+(?:ढूंढो|ढूँढो|ढूंढ|ढूँढ|ढूंढें|ढूँढें)(?:\s*(?:दो|के|कर))*$/

/** The selection or something on the screen, which the words alone do not tell: "이거 검색해줘", "search google for that company". */
const DEICTIC_QUERY = /^(?:(?:the\s+)?(?:this|that|it|these|those|selection|selected(?:\s+text)?)|이거|이것|저거|그거|이\s*단어|선택한\s*(?:거|것|글자)?|これ|それ|この単語|这个|那个|選択した.*)$/i
/** Something only the screen or what was said before can tell: "구글에서 이 제품 검색해줘", "search google for that company". */
const ON_SCREEN_QUERY = /^(?:이|그|저)\s+\S|여기|화면(?:에|의)|방금|아까|보이는|선택한|복사한|^(?:this|that|these|those)\s|\bon\s+(?:the\s+|my\s+)?screen\b|\b(?:selected|copied)\b|^(?:この|その|あの)|^(?:这个|那个|這個|那個)/i
/** Parts of the browser itself: "크롬에서 유튜브 탭 찾아줘" is no search of the web. */
const OF_THE_BROWSER = /(?:탭|창|버튼|링크|북마크|즐겨찾기|방문\s*기록|다운로드|설정|메뉴|확장\s*프로그램)$|\b(?:tab|window|button|link|bookmarks?|history|downloads?|settings?|menu|extensions?)$/i
/** Inside a site or on the page, which is said of a place: for the model, or a find on the page. */
const IN_PLACE_QUERY = /에서|で|\b(?:on|in)\s+(?:this|the)\s+(?:page|site|tab)\b|이\s*페이지|このページ|这个页面|本页/i

/** More was asked than the search: "네이버 열고 날씨 검색해줘" is no search for "네이버 열고 날씨" (2026-12-23). */
const CHAINED = 
  /(?:열|켜|키|찾|누르|클릭하|선택하|검색하|들어가|접속하|이동하|띄우)고\s|(?:열어|켜|눌러|찾아|들어가|골라|검색해|클릭해|선택해|접속해|이동해|띄워)서\s|\b(?:and|then)\s+(?:then\s+)?(?:open|play|click|press|tap|read|write|add|show|tell|copy|pick|choose|select|download|watch|scroll|sort|filter|put|save|send|summari[sz]e|compare|buy|order|book|reply|note|translate)\b|(?:然后|然後)/i
export const isChained = (query: string): boolean => CHAINED.test(`${query} `)

/** Words that say nothing by themselves of what to look for. */
export const manyThings = (query: string): boolean => goesOn(query)
export const vague = (query: string): boolean => DEICTIC_QUERY.test(query) || IN_PLACE_QUERY.test(query) || ON_SCREEN_QUERY.test(query) || isChained(query)
/** Part of a browser, not of the web: "유튜브 탭", "뒤로 버튼". */
export const ofTheBrowser = (query: string): boolean => OF_THE_BROWSER.test(query)

/** A page or a thing of one's own on the site, which its search does not know: "환불 규정 찾아줘", "find my orders". */
const OF_THE_SITE =
  /주문|배송|배달|환불|반품|교환|문의|고객\s?센터|규정|정책|약관|내역|쿠폰|로그인|회원|알림|댓글|장바구니|구독|파일|사진첩|^(?:내|제)\s|\b(?:my|orders?|refunds?|returns?|polic(?:y|ies)|shipping|delivery|account|sign\s?in|log\s?in|cart|basket|notifications?|comments?|files?|where|how\s+much|the\s+(?:one|button|link|page))\b|注文|返品|返金|配送|問い合わせ|アカウント|私の|订单|退款|退货|客服|我的|ऑर्डर|रिफंड|मेरा|मेरी|मेरे/i

/** One of those on the page, not a thing with a name: "제일 싼 거 찾아줘", "find the cheapest one". */
const ONE_OF_THEM =
  /^(?:제일|가장|젤|더|덜|다른|아무|비슷한|똑같은|같은)\s.*(?:거|것|걸)$|^\S+\s?(?:거|것|걸)$|^(?:the\s+)?(?:cheapest|best|first|last|next|other|another|same|similar)\b.*\b(?:one|thing)s?$|^(?:the\s+)?ones?$|^(?:一番|もっと|他の|同じ).*(?:の|やつ|もの)$|^(?:最|更|其他|别的).*的$|^(?:सबसे|दूसरा|दूसरी)\s.*(?:वाला|वाली|वाले)$/i

/** What a search box takes for words: "5만원 이하", "under two hundred bucks". */
const WITH_LIMITS =
  /(?:이하|이상|미만|이내|안쪽|밑으로|아래로|보다)(?:\s|$|[로의인])|\b(?:under|over|below|less\s+than|more\s+than|at\s+least|cheaper\s+than|between)\s+(?:\$|₩|£|€)?\s*(?:\d|a\b|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|a\s+hundred)|以下|以上|以内|未満|以內|不超过|से\s+(?:कम|ज़्यादा)/i
/** "search google for …", "search for lofi on Spotify": a place is named, and it is not here. */
function namesPlace(words: string): boolean {
  const known = (name: string | undefined): boolean => Boolean(name) && (knownTarget(name!.trim()) !== undefined || /^(?:the\s+)?(?:web|internet|chrome|safari|edge|firefox|arc|google\s+chrome)$/i.test(name!.trim()))
  return known(/^(?:on\s+|in\s+)?(\S+(?:\s\S+)?)\s+for\s+/i.exec(words)?.[1]) || known(/\s(?:on|in|at|using|with|from)\s+(\S+(?:\s\S+)?)$/i.exec(words)?.[1])
}
/** More than the thing to look for: "세워두고 김치찌개", "蓝牙耳机价格从低到高第三个". */
const goesOn = (words: string): boolean =>
  joined(words) || (/^[\x20-\x7e]+$/.test(words) && cutsOf(words).length > 0) || /\b(?:stick|put|turn|set|make|play|open|leave|throw)\s+(?:it|that|them|one)\b|\s随便|(?:छोड़ो|रोको|करो|बदलो)\s/i.test(words) || putRight(words) || /从低到高|从高到低|第[一二两三四五六七八九十\d]+[个個条]|\s(?:और|फिर)\s.*(?:ो|ओ)$/.test(words)
/** Told by what it is like, not by its name: "이거랑 비슷한 건데 더 싼 거", "내일 도착하는 거". */
const DESCRIBED = /^(?:이거|이것|저거|그거)(?:랑|하고|보다|처럼)|비슷한\s?(?:거|건|걸)|[는은한른싼큰]\s(?:거|것|걸|건데)$/

/** What was named, without how it was led up to: "어 그 고양이 목욕시키는 영상" → "고양이 목욕시키는 영상". */
function bare(said: string): string {
  return bareName(said.replace(/(?:にするわ|にする|にして|でいいや|でいいわ)$/, ''))
    .replace(/^['"“”‘’「」『』《》]+|['"“”‘’「」『』《》]+$/g, '')
    .replace(/\s*(?:이?라고|이?라는\s*(?:거|것|말|단어))$/, '')
    .replace(/(?<=[가-힣a-z0-9])(?:을|를)$/i, '')
    .replace(/(?<=로)\s*(?:다시|새로)$/, '')
    .replace(/(?<=[가-힣a-z0-9])(?:으로|(?<![가-힣])로)$/i, '')
    .replace(/^(?:for|up)\s+/i, '')
    .replace(/^(?:me\s+)?(?:some|any|an?)\s+/i, '')
    .replace(/\s*(?:걸로|거로|것으로)$/, '')
    .replace(/\s*아무\s?거나$/, '')
    .trim()
}

export interface Searched {
  words: string
  /** Said with "찾아", "find": it may as well be a thing on the page or a page of the site. */
  loosely: boolean
}

/** What is to be looked up when a request is that and nothing else, and names no place to look; undefined otherwise. */
export function searchedFor(text: string): Searched | undefined {
  const known = lookedFor(withoutJoint(text))
  // What stands beside the words is theirs to settle, in `bare`: "search for This Time".
  const plain = known ? undefined : withoutHungOn(text, /[가-힣ぁ-ヿऀ-ॿ]/.test(text) ? 'behind' : 'before')
  return plain === undefined ? known : lookedFor(withoutJoint(plain))
}

function lookedFor(text: string): Searched | undefined {
  const said = text.trim().normalize('NFC').replace(/[.!?。！？…]+$/g, '')
  if (said.length < 2 || said.length > 140 || /[\r\n]/.test(said)) return undefined
  const rules: ReadonlyArray<readonly [RegExp, boolean]> = /[가-힣]/.test(said)
    ? [[KO_BOX, false], [KO_ANEW, false], [KO, false], [KO_LOOSE, true], [KO_TYPED, true]]
    : /[ぁ-ヿ]/.test(said)
      ? [[JA_BOX, false], [JA, false], [JA_LOOSE, true]]
      : /[ऀ-ॿ]/.test(said)
        ? [[HI_BOX, false], [HI, false], [HI_LOOSE, true]]
        : /[一-鿿]/.test(said)
          ? [[ZH_BOX, false], [ZH, false], [ZH_LOOSE, true]]
          : [[EN_BOX, false], [EN, false], [EN_LOOSE, true], [EN_SHOWN, true]]
  // "겨울 이불 찾아봐 퀸 사이즈로": the rest of the name, after the verb.
  const added = /^(.+?)\s*(찾아|검색\s?해)\s?(?:봐|줘|줄래|보자|주세요)\s+(\S+(?:\s\S+)?)로$/.exec(said)
  if (added && !/(?:걸|거|것|순|탭|창)(?:으)?$|^(?:바|따|새|그대|제대|서|별|홀)$/.test(added[3]!) && !knownTarget(added[3]!.replace(/으$/, ''))) return lookedFor(`${added[1]} ${added[3]!.replace(/으$/, '')} ${added[2]}줘`)
  for (const [rule, loosely] of rules) {
    const words = bare(rule.exec(said)?.[1] ?? '')
    if (words.length < 1 || words.length > 100) continue
    // "검색 기록 지워줘", "이전 검색": about searching, not a search. "크롬으로 검색해줘" names only where.
    if (vague(words) || /^(?:검색|search|検索|搜索)(?:\s|$)/i.test(words) || /^(?:구글|네이버|크롬|사파리|google|chrome|safari|naver|the\s+web|the\s+internet|웹|인터넷)$/i.test(words)) return undefined
    if (ONE_OF_THEM.test(words) || WITH_LIMITS.test(words) || namesPlace(words) || goesOn(words) || DESCRIBED.test(words)) return undefined
    if (loosely && (OF_THE_BROWSER.test(words) || OF_THE_SITE.test(words))) return undefined
    return { words, loosely }
  }
  return undefined
}

// "find the word inflation on this page", "이 페이지에서 환불 찾아줘".
const ON_PAGE = [
  /^(?:이|지금|현재)?\s*(?:페이지|화면|글|기사|문서|본문|사이트)(?:\s*(?:안|내))?에서\s+(.+?)(?:\s*(?:이?라는|이?라고))?(?:\s*(?:단어|말|글자|부분|나오는\s*(?:데|곳|부분)))?(?:을|를)?\s*(?:좀\s*)?(?:찾아|검색)(?:해)?(?:\s*(?:좀|봐|줘요?|주세요|줄래요?))*$/,
  /^(?:please\s+|can\s+you\s+|could\s+you\s+)?(?:find|search\s+for|look\s+for|highlight)\s+(?:the\s+(?:word|words|phrase|term|text)\s+)?(.+?)\s+(?:on|in)\s+(?:this|the)\s+(?:page|article|document|site|text)$/i,
  /^(?:please\s+|can\s+you\s+|could\s+you\s+)?search\s+(?:this|the)\s+(?:page|article|document|text)\s+for\s+(?:the\s+(?:word|phrase)\s+)?(.+)$/i,
  /^この(?:ページ|記事|画面|文書)(?:の中)?(?:で|から)\s*(.+?)(?:という(?:言葉|単語))?(?:を|って|と)?\s*(?:探して|検索して|見つけて)(?:くれる|ください|ほしい)?$/,
  /^(?:在)?(?:这个|這個|本|这)(?:页面|頁面|页|文章|网页)(?:里|上|中)?(?:搜索|搜一下|搜|找一下|查找|找)\s*(.+?)(?:这个词|这两个字)?$/,
  /^इस\s+(?:पेज|पन्ने|लेख)\s+(?:पर|में)\s+(.+?)\s*(?:शब्द\s*)?(?:ढूंढो|ढूँढो|खोजो|सर्च\s+करो)$/
]

/** Words to go to on the page in front. */
function wordsOnPage(text: string): string | undefined {
  for (const rule of ON_PAGE) {
    const words = bare(rule.exec(text.trim().replace(/[.!?。！？]+$/g, ''))?.[1] ?? '')
    // "find the button on this page" is a control, and "where the refund rules are" is read, not matched.
    if (words && words.length <= 40 && !OF_THE_BROWSER.test(words) && !DEICTIC_QUERY.test(words) && words.split(/\s+/).length <= 3) return words
  }
  return undefined
}

/** How an app is asked to search, and whether its list waits for Return. */
const APP_SEARCH: ReadonlyArray<readonly [RegExp, readonly string[], boolean]> = [
  [/^(?:finder|파인더|访达|photos|사진|写真|照片|contacts|연락처|calendar|캘린더|カレンダー|日历|reminders|미리 알림|system settings|시스템 설정|システム設定|系统设置|messages|메시지|books|도서)$/i, ['cmd', 'f'], false],
  [/^(?:music|음악|ミュージック|音乐|app store|podcasts?|팟캐스트|tv|maps|지도|マップ|地图)$/i, ['cmd', 'f'], true],
  [/^(?:notes|메모|メモ|备忘录|mail|메일|メール|邮件)$/i, ['cmd', 'alt', 'f'], false],
  [/^(?:slack|슬랙)$/i, ['cmd', 'g'], true],
  [/^(?:discord|디스코드|notion|노션|spotify|스포티파이|linear|telegram)$/i, ['cmd', 'k'], false],
  [/^(?:code|visual studio code|cursor|windsurf|vscodium|antigravity|obsidian|zed)$/i, ['cmd', 'shift', 'f'], true]
]
const PLAYS_MUSIC = /^(?:music|음악|ミュージック|音乐|spotify|스포티파이|podcasts?|팟캐스트|app store|tv)$/i
const EDITOR = /^(?:code|visual studio code|cursor|windsurf|vscodium|antigravity|zed|xcode|textedit|텍스트 편집기|preview|미리보기|pages)$/i
/** "이 파일에서 fetch 찾아줘", "search the whole project for TODO". */
const IN_FILE = /^(?:이|지금|현재)?\s*(?:파일|문서|코드|여기)(?:\s*안)?에서\s*|\s+in\s+(?:this|the)\s+(?:file|document)$|^この(?:ファイル|文書)(?:の中)?で\s*|^在?(?:这个|这)(?:文件|文档)(?:里|中)?\s*|^इस\s+फ़?ाइल\s+में\s+/i
const IN_ALL = /^(?:이|전체|모든|온)?\s*(?:프로젝트|파일|폴더|코드)(?:\s*(?:전체|전부|안))?에서\s*|^(?:search\s+)(?:the\s+)?(?:whole|entire|all\s+(?:the\s+)?)?\s*(?:project|files?|codebase|repo(?:sitory)?)\s+for\s+|\s+in\s+(?:the\s+)?(?:whole\s+|entire\s+)?(?:project|codebase|all\s+files)$|^プロジェクト(?:全体)?で\s*|^在?(?:整个|全部)?(?:项目|工程)(?:里|中)?\s*|^पूरे\s+प्रोजेक्ट\s+में\s+/i

/** Said of the app in front: "여기서 회의록 검색해줘", "search for the budget in here", "슬랙에서 …". Without it, in Notes or Mail, the web may be meant. */
const IN_HERE = /^(?:여기(?:서|에서)?|이\s?앱에서)\s+|\s+(?:in|on)\s+here$|^(?:ここ|このアプリ)で\s*|^在?(?:这里|這裡|这儿)\s*|^यहाँ\s+/i

const typed = (words: string, submit: boolean, label?: string): Action => ({ type: 'type', text: words, ...(label ? { label } : {}), clear: true, ...(submit ? { submit: true } : {}) })
const made = (what: string, actions: Action[], opens = false): LocalCommand => ({ actions, description: `${what} (own search)`, everyday: 'search', ...(opens ? { opens: true } : {}) })

/** A site known by its name at the end of the window's title: "검색결과 - YouTube", "NAVER". */
export function siteInTitle(title: string | null | undefined): string | undefined {
  const parts = (title ?? '').split(/\s+[-–—|:·]\s+/).map((part) => part.trim().toLowerCase())
  return SITE_NAMES.find(({ names }) => names.some((name) => parts.includes(name.toLowerCase())))?.names[0]
}
const VIDEO = /(?:^|[\s–—-])YouTube(?:\s|$)/i
const SELLS = /^(?:장바구니|카트|(?:shopping\s+)?(?:cart|basket|bag)|カート|买い物かご|買い物かご|购物车|購物車|कार्ट)(?:\s*[(（]?\s*\d+\s*[)）]?(?:\s*items?)?)?$/i

/** Looking something up where it is said, or null when that is not what is asked or nobody can tell where. */
export function searchHere(text: string, context: SearchContext | undefined): LocalCommand | null {
  const app = context?.frontApp?.trim()
  if (!context || !app) return null
  const mac = (context.platform ?? process.platform) === 'darwin'
  const mod = mac ? 'cmd' : 'ctrl'
  const keys = (...all: string[]): Action => ({ type: 'key', keys: all.map((key) => (key === 'cmd' ? mod : key)) })
  const inFocus = context.field && FIELD.test(context.field.role) && SEARCH_NAME.test(context.field.label) ? context.field : undefined
  if (context.isBrowser) {
    const word = wordsOnPage(text)
    if (word) return made(`Find “${word}” on the page`, [keys('cmd', 'f'), { type: 'type', text: word }])
    const asked = searchedFor(text)
    if (!asked) return null
    const field = searchField(context.elements)
    if (asked.loosely && !VIDEO.test(context.title ?? '') && !context.elements?.some((one) => SELLS.test(one.label.trim()))) return null
    if (field) return made(`Search here for “${asked.words}”`, [typed(asked.words, true, field.label)])
    const site = siteInTitle(context.title)
    const url = site ? searchUrl(site, asked.words) : undefined
    if (url) return made(`Search ${site} for “${asked.words}”`, [{ type: 'open-app', app: url, browser: app }])
    const button = searchButton(context.elements)
    if (button && inFocus) return made(`Search here for “${asked.words}”`, [typed(asked.words, true)])
    return button ? made('Open the search', [{ type: 'click', x: button.x, y: button.y, label: button.label }], true) : null
  }
  const file = EDITOR.test(app) && IN_FILE.test(text)
  const all = !file && IN_ALL.test(text)
  const named = [app, ...spokenNames(app)].map((name) => new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(?:에서|で|里|में)\\s*|\\s+(?:in|on)\\s+${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')).find((name) => name.test(text))
  const here = named ?? (IN_HERE.test(text) ? IN_HERE : undefined)
  const asked = searchedFor(file ? text.replace(IN_FILE, '') : all ? text.replace(IN_ALL, (found) => (/^search/i.test(found) ? 'search ' : '')) : here ? text.replace(here, '') : text)
  if (!asked) return null
  if (file) return made(`Find “${asked.words}” in the file`, [keys('cmd', 'f'), { type: 'type', text: asked.words, clear: true }])
  const way = APP_SEARCH.find(([name]) => name.test(app))
  if (!way || !mac || !(PLAYS_MUSIC.test(app) || all || (here && !asked.loosely) || context.here)) return null
  const field = (context.elements ?? []).filter((one) => /^(?:ax)?search ?field$/i.test(one.role ?? ''))
  if (field.length === 1 && field[0]!.label) return made(`Search ${app} for “${asked.words}”`, [typed(asked.words, way[2], field[0]!.label)])
  // The box is there once the cursor stands in it: written into only then.
  if (inFocus) return made(`Search ${app} for “${asked.words}”`, [typed(asked.words, way[2])])
  return made('Open the search', [keys(...way[1])], true)
}
