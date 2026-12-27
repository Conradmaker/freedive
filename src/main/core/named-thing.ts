import { bareName } from './bare-name'
import { withoutHungOn, withoutJoint } from './hung-on'

// "김치볶음밥 영상 틀어 줘", "open the fried rice one", "播放那个蛋炒饭的视频": one of the things on the page, by a part of its name. The
// page tells what they are called, and still the brain read the picture for it, 1.3 s and more. Every word that was said has to
// stand in the name of one of them, and of one alone (TASK-99).

export interface NamedThing {
  /** What was said of its name, without what kind of thing it is. */
  words: string[]
  /** The same as it was said, with what kind of thing it is: "고양이 영상". */
  name: string
  /** It is a video, a clip, a song: what a site of videos has. */
  video?: true
  /** To be played: on a site of videos it is looked for there when none in view is called so. */
  plays?: true
  /** "The jazz one": one of those that are there, never one to look for. */
  there?: true
  /** One word and nothing else ("메일 눌러 줘"): the name of a button as much as a word out of a title. */
  lone?: true
  /** To be pressed: they see it. */
  pressed?: true
}

/** "섞어서 틀어 줘", "TV로 틀어 줘", "후렴 부분 틀어 줘": how, where or what part of it, not what. */
const HOW_SAID =
  /(?:서|고|게|히|며|면서|부터|까지|로|에서|한테|만큼)$|^(?:부분|장면|대목|파트|챕터|후렴|인트로)(?:만|을|를)?$|^(?:part|scene|chapter|chorus|intro|outro|loud(?:er|ly)?|quiet(?:er|ly)?|fast(?:er)?|slow(?:er|ly)?|backwards?|full|loop|repeat|shuffled?|speed)$|(?:から|まで|もう一度|大きく|小さく|早く|速く|ゆっくり|部分|シーン|サビ)$|片段|部分|大声|小声|(?:से|तक|तेज़|तेज|धीरे|धीमा|हिस्सा)$/i
/** Nothing to look for on a site of videos: what stands at home, and what is no name yet ("영화 틀어 줘"). */
const NOT_THERE =
  /^(?:보일러|에어컨|히터|선풍기|온풍기|난방|냉방|물|수도|가스|전기장판|티비|tv|텔레비전|공기청정기|가습기|제습기|불|조명|전등|타이머|알람|영화|드라마|예능|예고편|하이라이트|라이브|방송|생방송|kettle|heating|heater|coat|shoes|glasses|lights?|oven|television|mask|timer|alarm|trailer|teaser|highlights|movies?|films?|show|series|episode|audio|電話|鍵|メガネ|眼鏡|水|トイレ|エアコン|アイロン|掃除機|声|時間|タイマー|アラーム|映画|ドラマ|电影|電影|电视|電視|电视剧|水|节目|節目|पंखा|एसी|गाड़ी|हीटर|लाइट|फ़ोन|फोन|अलार्म|ताला|टाइमर|फ़िल्म|फिल्म|मूवी|टीवी)(?:을|를)?$/i

/** What is asked for, and with which verb: the first group is the verb of what is played, the others hold the name. */
type Asks = readonly [RegExp, (found: RegExpExecArray) => { name?: string; plays?: boolean }]

const KO_END = '(?:줘\\s?봐|줘요?|주세요|주라|줄래요?|줄\\s?수\\s?있어|봐요?|보자|놔|라|다오)?'
const JA_END = '(?:ください|くれる|くれない|もらえる|よ|ね)?'
const HI_DO = '(?:ओ|\\s*(?:दो|दीजिए|देना|दे))'

const KO_ASKS: readonly Asks[] = [
  [new RegExp(`^(.+?)\\s*(?:(틀어|재생\\s?(?:해|시켜)?|들려)|눌러|열어|클릭\\s?해?|들어가|골라|선택\\s?해?|보여)\\s?${KO_END}$`), ([, name, plays]) => ({ name, plays: plays !== undefined })],
  [/^(.+?)\s*(?:(?:듣고|보고|읽고|열어\s?보고)\s?싶(?:어|은데|다|네)요?|들을래|볼래|볼게|들을게|읽을래|보자|듣자|읽어\s?보자)$/, ([, name]) => ({ name })]
]
const EN_ASKS: readonly Asks[] = [
  [
    /^(?:(play|put\s+on|listen\s+to)|open(?:\s+up)?|watch|see|read|click(?:\s+on)?|tap(?:\s+on)?|press|hit|select|choose|pick|go\s+(?:in)?to|show(?:\s+me)?|pull\s+up|bring\s+up)\s+(?:me\s+)?(.+)$/i,
    ([, plays, name]) => ({ name, plays: plays !== undefined })
  ]
]
const JA_ASKS: readonly Asks[] = [
  [new RegExp(`^(.+?)(?:を|に)?(?:(再生して|再生|流して|かけて)|見せて|開いて|押して|クリックして|選んで|選択して)${JA_END}$`), ([, name, plays]) => ({ name, plays: plays !== undefined })],
  [/^(.+?)(?:が|を)?(?:見たい|観たい|聴きたい|聞きたい|読みたい)(?:です|な)?$/, ([, name]) => ({ name })]
]
const ZH_ASKS: readonly Asks[] = [
  [/^(?:我想|我要|想)?(?:(播放|放(?![大小慢快下到在弃棄开開进進回入置过過心松鬆])|听听?(?![起说見见到上])|聽聽?(?![起說見到上]))|点开|點開|点击|點擊|打开|打開|看看?|选|選|读|讀|进|進)(?:一下|一首|一个|一個|[点點个個首])?(.+?)(?:吧|看看|出来)?$/, ([, plays, name]) => ({ name, plays: plays !== undefined })],
  [/^[把将將](.+?)(?:(播放|放(?!大|小))|点开|點開|打开|打開)(?:一下|出来)?$/, ([, name, plays]) => ({ name, plays: plays !== undefined })]
]
const HI_ASKS: readonly Asks[] = [
  [new RegExp(`^(.+?)\\s+(?:(चला${HI_DO}|बजा${HI_DO}|लगा${HI_DO}|सुना${HI_DO})|(?:खोल|दिखा|दबा|चुन|पढ़)${HI_DO})$`), ([, name, plays]) => ({ name, plays: plays !== undefined })]
]

/** What kind of thing it is, what only points at it, and what stands between the words of a name. */
const BESIDE: ReadonlyArray<readonly [script: RegExp, words: RegExp]> = [
  [
    /[가-힣]/,
    /^(?:(?:저|거|여)기(?:에)?(?:서)?|그|저|이|좀|한\s?번|한번|하나|하나만|바로|그냥|관련|관련된|대한|관한|나오는|나온|있는|말하는|하는|라는|이라는|이라고|라고|써|적힌|된|유튜브|영상|동영상|비디오|뮤비|뮤직|뮤직비디오|노래|음악|곡|기사|글|게시글|게시물|포스트|웹툰|책|파일|폴더|문서|메모|사진|상품|제품|물건|거|꺼|것|걸|링크|항목|편|쪽|데|들어간|들어\s?있는)(?:을|를|은|는|이|가|에|으로|로|도|만|의|부터)?$/
  ],
  [
    /^[\p{Script=Latin}\d]/u,
    /^(?:the|a|an|that|this|those|some|any|bit|me|please|for|to|of|on|in|at|by|with|from|about|and|called|named|titled|which|that's|says|saying|where|is|was|video|videos|clip|clips|movie|song|songs|track|tracks|music|tune|article|articles|story|stories|post|posts|link|links|product|products|item|items|result|results|page|file|folder|document|photo|picture|image|entry|listing|one|ones|thing)$/i
  ],
  [/[ऀ-ॿ]/, /^(?:का|की|के|को|में|पर|से|और|वाला|वाली|वाले|वो|वह|यह|ये|उस|इस|एक|कोई|मुझे|ज़रा|जरा|वीडियो|गाना|गाने|गीत|म्यूज़िक|म्यूजिक|संगीत|लेख|आर्टिकल|ख़बर|खबर|लिंक|सामान|चीज़|चीज|प्रोडक्ट)$/]
]
/** The same where no spaces stand between the words. */
const JA_BESIDE = /動画|ビデオ|音楽|曲|ニュース|(?:っていう|って|という)(?=の|やつ|$)|やつ|記事|商品|リンク|ページ|(?:あの|その|この)|の(?:方|ほう)|[のとがをでにはへ、・「」『』\s]|(?<=[ぁ-ん])な(?=\S)/g
const ZH_BESIDE = /(?:那|这|這)(?:个|個|条|條|首|篇|部|段)?|视频|影片|視頻|歌曲|歌|音乐|音樂|文章|新闻|新聞|商品|链接|連結|关于|關於|[的和跟与與在、，\s]|(?<=^|[的那这])[个個条條首篇]/g

/** "그 재즈 하는 거", "the jazz one": it is there. */
const THERE = /(?:거|꺼|것|걸)(?:를|을|로|으로)?$|\bones?$|(?:やつ|の)$|(?:那|这|這)(?:个|個|条|條|首|篇|部|段)?$|的$|वाल[ाीे]$/i

/** What a site of videos has, by the word for it. */
const VIDEO = /영상|동영상|비디오|뮤비|뮤직|브이로그|먹방|직캠|\b(?:videos?|clips?|vlogs?|music\s+videos?)\b|動画|ビデオ|视频|視頻|影片|वीडियो/i
/** What stands around a name and is no part of it: "some jazz", "재즈 좀", "그 재즈를"; but "The Man", "This Time". */
const AROUND_A_NAME = /^(?:(?:the|that|this|a\s+bit\s+of|a\s+few|an?|some|any|me|of)\s+|(?:그|저|이|좀|(?:여|거|저)기(?:에)?서)\s+)+|(?:\s*(?:을|를|좀|하나만?|한\s?번|한번|に|を)|\s)+$/g

/** What says nothing of what kind of thing it is. */
const ONLY_AROUND = /^(?:(?:the|a|an|my)\s+|(?:그|저|이|좀)\s+)|(?:을|를|으로|로|에|좀|\s)+$/gi

/** Which one it is to be, not what it is called; and what is theirs. */
const WHICH =
  /(?:^|\s)(?:첫|두|세|네|다섯|\d+)\s?번째|(?:^|\s)(?:첫|다음|이전|마지막|최신|최근|인기|추천|아무|아무거나|다른|같은|맨|위|아래|밑|옆|왼쪽|오른쪽|아까|방금|제일|가장|볼륨|음량|새|새로운|새로|이거|그거|저거|이것|그것|저것|다시|처음|내|내가|나의|제|제가|우리|댓글|자막|소리|화면|광고|재생\s?목록|구독|설정|메뉴|검색|탭|창|페이지|버튼)(?:에|의|을|를|은|는|이|가|로|으로|부터|꺼|거)?(?:\s|$)|말고|빼고|없는|아닌|\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)|next|previous|last|latest|newest|another|other|others|same|random|top|bottom|left|right|new|my|mine|our|your|it|them|again|not|without|except|else|something|anything|everything|here|there|comments?|captions?|subtitles?|sound|volume|screen|ads?|playlists?|subscriptions?|settings|menu|search|tabs?|windows?|buttons?)\b|番目|番の|最初|最後|最新|次の|前の|他の|ほかの|別の|一番|これ|それ|あれ|おすすめ|もう一度|もう一回|私の|僕の|俺の|コメント|字幕|画面|設定|タブ|ボタン|ページ目|第[一二三四五六七八九十\d]+|下一|上一|最后|最後|最近|随便|其他|另一|别的|別的|推荐|推薦|评论|評論|屏幕|设置|標籤|标签|按钮|按鈕|我的|我们|再来|पहल[ाीे]|दूसर[ाीे]|तीसर[ाीे]|चौथ[ाीे]|पाँचव|अगल[ाीे]|पिछल[ाीे]|आख़?िरी|आखिरी|नय[ाीे]|मेर[ाीे]|दोबारा|फिर|कमेंट|सबटाइटल|आवाज़|स्क्रीन|टैब|बटन|सेटिंग/i

const HANGUL_END = /(?:이라는|이라고|라는|라고|에서|으로|한테|까지|부터|이랑|하고|랑|과|와|을|를|은|는|이|가|의|에|로|도|만)$/

const scriptOf = (text: string): 'ko' | 'ja' | 'hi' | 'zh' | 'en' => (/[가-힣]/.test(text) ? 'ko' : /[ぁ-ヿ]/.test(text) ? 'ja' : /[ऀ-ॿ]/.test(text) ? 'hi' : /[一-鿿]/.test(text) ? 'zh' : 'en')
const ASKS = { ko: KO_ASKS, en: EN_ASKS, ja: JA_ASKS, zh: ZH_ASKS, hi: HI_ASKS }
const plainly = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/़/g, '')

/** The words of a name that tell it from others. */
function wordsOf(name: string, lang: keyof typeof ASKS): string[] {
  const said = name.normalize('NFC').trim()
  const parts = lang === 'ja' ? said.split(JA_BESIDE) : lang === 'zh' ? said.split(ZH_BESIDE) : said.split(/[\s,./()'’"“”‘:;!?~-]+/)
  return parts.filter((part): part is string => /[\p{L}\p{N}]/u.test(part ?? '') && !/^[ぁ-ん]$/.test(part!) && !BESIDE.some(([script, beside]) => script.test(part!) && beside.test(part!)))
}

/** The thing that is asked for by a part of its name; undefined when it is told in another way, or something else is asked. */
export const namedThing = (text: string): NamedThing | undefined => namedThings(text)[0]

/** The same, as it was said and then without the small words around it: "play Apocalypse Now", "play the cat video now". */
export function namedThings(text: string): NamedThing[] {
  const whole = withoutJoint(text).normalize('NFC').replace(/[.!?。！？…\s]+$/u, '')
  if (whole.length < 3 || whole.length > 90) return []
  const lang = scriptOf(whole)
  // Beside the verb they are no part of a name; what stands beside the name may be: "play Wait for Me", "이제 나만 믿어요 틀어 줘".
  const plain = withoutHungOn(whole, lang === 'en' || lang === 'zh' ? 'before' : 'behind')
  const all = [whole, plain].flatMap((said) => (said === undefined ? [] : [asNamed(said, lang), asNamed(said, lang, true)])).filter((one) => one !== undefined)
  return all.filter((one, at) => all.findIndex(({ words }) => words.join(' ') === one.words.join(' ')) === at)
}

function asNamed(said: string, lang: keyof typeof ASKS, loosely = false): NamedThing | undefined {
  for (const [asks, read] of ASKS[lang]) {
    const found = asks.exec(said)
    if (!found) continue
    const { name: told = '', plays } = read(found)
    const name = loosely ? bareName(told, true) : told
    if (WHICH.test(name)) return undefined
    const words = wordsOf(name, lang)
    // "그 영상", "a video": nothing of its name. One letter, or "ab", tells nothing either.
    // 猫, 犬: a word with one sign, where the rest tells that it is one.
    const short = /^[一-鿿]$/.test(words[0] ?? '') && (VIDEO.test(name) || THERE.test(name.trim()))
    if (words.length === 0 || words.length > 8 || (!short && !words.some((word) => [...word.replace(/[^\p{L}\p{N}]/gu, '')].length >= (/^[\p{Script=Latin}\d]+$/u.test(word) ? 3 : 2)))) return undefined
    const lone = words.length === 1 && name.replace(ONLY_AROUND, '').trim() === words[0]
    return { words, name: bareName(name.replace(AROUND_A_NAME, '')), ...(VIDEO.test(name) ? { video: true as const } : {}), ...(plays ? { plays: true as const } : {}), ...(THERE.test(name.trim()) ? { there: true as const } : {}), ...(lone ? { lone: true as const } : {}), ...(PRESSED.test(said) ? { pressed: true as const } : {}) }
  }
  return undefined
}

/** "bathing" and "bathe", "cats" and "cat". */
const stem = (word: string): string => {
  const short = word.replace(/(?:ing|ed|es|s|e)$/, '')
  return (short.length >= 3 ? short : word).replace(/([^aeiou])\1$/, '$1')
}

/** Every word that was said stands in this name. */
export function calledSo(words: readonly string[], label: string): boolean {
  const name = plainly(label)
  const run = name.replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
  const latin = new Set((name.match(/[\p{Script=Latin}\p{N}]+/gu) ?? []).map(stem))
  return (
    words.length > 0 &&
    words.every((one) => {
      const word = plainly(one)
      if (/^[\p{Script=Latin}\p{N}]+$/u.test(word)) return latin.has(stem(word))
      const letters = word.replace(/[^\p{L}\p{M}\p{N}]+/gu, '')
      if (run.includes(letters)) return true
      const bare = /[가-힣]$/.test(letters) ? letters.replace(HANGUL_END, '') : /[ऀ-ॿ]$/.test(letters) ? letters.replace(/[ा-ौं]+$/, '') : letters
      return bare !== letters && [...bare].length >= 2 && run.includes(bare)
    })
  )
}

/** Whether it is something to look for where videos are, with none in view that is called so. */
export const canBeLookedFor = ({ words, plays, there }: Partial<NamedThing> = {}): boolean => words !== undefined && plays === true && !there && !words.some((word) => HOW_SAID.test(word)) && !(words.length === 1 && NOT_THERE.test(words[0]!))

/** "고양이 영상 보여 줘", "show me some cat videos": what there is of it, none of them in particular. */
export const canBeShown = ({ words, video, plays, there, pressed }: Partial<NamedThing> = {}): boolean => words !== undefined && video === true && !plays && !there && !pressed && !words.some((word) => HOW_SAID.test(word))

/** "고양이 영상 눌러 줘": what is to be pressed stands there, whatever it is called. */
const PRESSED = /(?:눌러|클릭|골라|선택|들어가)[^가-힣]*(?:\s?[가-힣]+)?$|^(?:click|tap|press|hit|select|choose|pick)\b|(?:押して|クリックして|選んで|選択して)|^(?:点开|點開|点击|點擊|选|選|进|進)|(?:दबा|चुन)\S*(?:\s+\S+)?$/i

/** How much of a label the words are: of "메일" all, of "인증 메일 재발송" a third. */
export const sharedBy = (words: readonly string[], label: string): number => words.join('').replace(/[^\p{L}\p{N}]/gu, '').length / Math.max(1, label.replace(/[^\p{L}\p{N}]/gu, '').length)
