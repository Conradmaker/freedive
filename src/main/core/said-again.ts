import type { Everyday } from './everyday-asks'
import { everydayAsks, everydayPlain } from './everyday-said'
import { knownTarget } from './known-names'
import { calledSo, namedThing } from './named-thing'
import { cutsOf, withoutRemarks } from './said-parts'
import { isTalk, numberOf } from './short-said'

// "아니 세 번째", "더", "원래대로", "no, Spotify": said right after something was done, and understood only by it. What was talked
// about is put back into the words, and they are read by the same rules as any other request; to take something back is to do its
// opposite, which is known for most of what is done here without the brain (TASK-94).

type Lang = 'ko' | 'en' | 'ja' | 'zh' | 'hi'
const langOf = (said: string): Lang =>
  /[가-힣]/.test(said) ? 'ko' : /[\u3040-\u30ff]/.test(said) ? 'ja' : /[\u0900-\u097f]/.test(said) ? 'hi' : /[\u4e00-\u9fff]/.test(said) ? 'zh' : 'en'

/** What was done last without the brain, and how things stood before it. */
export interface LastDone {
  at: number
  /** The request, in the person's words. */
  said: string
  /** What it came to; of several things the last. */
  asked?: Everyday
  /** What was looked for in it. */
  query?: string
  /** It opened an app or a site. */
  opened?: boolean
  /** Words were typed by it. */
  wrote?: boolean
  /** A switch that was pressed, by its name on screen. */
  switched?: string
  /** A command of the menu bar that was run. */
  menu?: readonly string[]
  /** It went to another page of the same window. */
  left?: boolean
  /** The app in front, and how loud it was, before. */
  appBefore?: string
  volume?: number
  /** How loud it was before the first of several in a row: "줄여", "더", "더", "원래대로". */
  volumeAtFirst?: number
  /** How fast it played before, when that is known. */
  speedBefore?: number
  /** The list it was picked from, as far as it was counted. */
  counted?: readonly string[]
  /** What else could have been picked there, by name. */
  names?: readonly string[]
  /** How far several in a row went together, where nothing tells how it was before them. */
  inAll?: number
}

/** What such words come to. */
export type FollowUp =
  /** This, like any everyday request. */
  | { asked: Everyday }
  /** The page before, and there what these words ask for. */
  | { back: true; said?: string }
  /** These words in place of what was said. */
  | { said: string }
  /** The other half of a menu command: "메모 고정", "메모 고정 해제". */
  | { undoes: readonly string[] }

const lead = (words: string, spaced = true): RegExp => new RegExp(`^(?:${words})${spaced ? '(?=[\\s,.!?…~]|$)' : ''}[\\s,.!?…~、，。！？]*`, 'i')
/** What was done is not what was meant. */
const NOT_SO: Record<Lang, RegExp> = {
  ko: lead('아니(?:야|요|다|지|고|라)?|아냐|아뇨|노노?|땡|틀렸어|(?:그|이|저)(?:거|게|건|것)\\s?(?:말고|아니(?:고|라|야|라고)?)|말고|잘못\\s?(?:말했|들었|했)(?:어|다|네)|실수(?:야|다)?|미안(?:해)?|취소하고|됐고'),
  en: lead("no+|nope|nah|wrong(?:\\s+one)?|not\\s+(?:that|this|it)(?:\\s+one)?|i\\s+(?:mean|meant|said)|actually|sorry|oops|whoops|scratch\\s+that|my\\s+bad|rather|make\\s+that"),
  ja: lead('いや+|いえ|違うよ?|違います|ちがうよ?|違くて|違った|(?:そう|それ|これ|そっち|あれ)じゃなく?て|じゃなくて|間違えた|間違い|ごめん(?:なさい)?|やっぱり?', false),
  zh: lead('不是(?:这个|那个|啊|的)?|不对|不要(?:这个|那个)|不+(?=[，,\\s])|错了|(?:搞|弄|说)错了|我(?:是)?说的?(?:是)?|抱歉|对不起|算了(?=[，,\\s]+\\S)', false),
  hi: lead('(?:अभी\\s+)?नहीं|नही|ना|गलत|ग़लत|सॉरी|(?:मेरा\\s+)?मतलब|(?:वो|ये|यह|वह)\\s+(?:वाला\\s+)?नहीं')
}
const FILLER: Record<Lang, RegExp> = {
  ko: lead('어+|아+|음+|응+|네(?!\\s*번)|예|그래|흠+|[ㅋㅎ]+|엥|에이|야|저기|근데|그럼|그냥|잠깐(?:만(?:요)?)?|잠시만(?:요)?|오|앗|아이고|에구|헐|자|저|참|이제'),
  en: lead("wait|hold\\s+on|hang\\s+on|um+|uh+|oh|ok(?:ay)?|well|hm+|hey|please|and|so|just|yeah|yep|yup|yes|ugh+|lol|haha|ah|eh|now|let'?s|(?:can|could)\\s+you|i\\s+(?:want|wanna|need)(?:\\s+to)?"),
  ja: lead('あ+|うん+|はい|まあ|よし|えっと|えーと|うーん|ちょっと待って|待って|あの|ねえ|じゃあ|うわ|えー?(?=[、,\\s])', false),
  zh: lead('啊|哦|呃|嗯+|等等|等一下|等下|诶|哎呀?|(?:好的?|对|行|那)(?=[，,\\s])|我(?:还是)?(?:要|想)', false),
  hi: lead('अरे|रुको|रुकिए|अच्छा|ओह|उम्म?|हम्म?|हाँ|हां|ठीक\\s+है|यार')
}
/** Said behind it, and no part of what is meant. */
const BEHIND: Record<Lang, RegExp> = {
  ko: /(?:\s*(?:이?라고(?:요|했잖아|했어)?|이?라니까(?:요)?|말이(?:야|에요)|말한\s?(?:거|건데|거야))|(?:이|가|쪽이|게)\s?(?:더\s?)?(?:나아|낫다|낫네|낫겠다|낫겠어|나을\s?(?:듯|것\s?같아)|좋겠다|좋겠어)(?:요)?)[\s.!?…]*$/,
  en: /[\s,]+(?:(?:is|would\s+be|sounds)\s+better|instead|please|(?:would|will|could|can)\s+you(?:\s+please)?|i\s+(?:mean|meant|said)|rather|then|thanks|for\s+me|not\s+(?:that|this)(?:\s+one)?)[\s.!?…]*$/i,
  ja: /(?:だよ|だって(?:ば)?|ってば|(?:の)?(?:ほう|方)(?:で|に(?:して)?|が(?:いい|良い|よかった))?|(?:で)?お願い(?:します)?|です)[。！!\s]*$/,
  zh: /(?:啊|吧|呢|啦|才对|呀|更好|好一点|好了)[。！!\s]*$/,
  hi: /[\s,]+(?:ना|प्लीज़|यार|जी|(?:बेहतर|ठीक|अच्छा)\s+(?:है|रहेगा))[।!\s]*$/
}
const PLAIN_END = /[\s.!?…~。！？।]+$/u

interface Said {
  lang: Lang
  /** Something like "no" came first. */
  marked: boolean
  rest: string
}

/** The words without what only says that something was wrong. */
function opened(text: string): Said {
  let rest = text.trim().normalize('NFC').replace(/’/g, "'").replace(PLAIN_END, '')
  const lang = langOf(rest)
  let marked = false
  for (let again = true; again && rest; ) {
    const [less, not] = [rest.replace(FILLER[lang], ''), rest.replace(NOT_SO[lang], '')]
    again = not !== rest || less !== rest
    marked ||= not !== rest
    rest = not !== rest ? not : less
  }
  const said = rest.replace(BEHIND[lang], '').replace(PLAIN_END, '')
  return { lang, marked: marked || SAID_SO.test(rest), rest: said || rest }
}
/** "세 번째 말이야", "the third instead": it was something else before. */
const SAID_SO = /\b(?:instead|i (?:mean|meant|said)|not (?:that|this)(?: one)?)$|(?:말이(?:야|에요)|말한\s?(?:거|건데|거야)|라니까(?:요)?|라고\s?했(?:잖아|어)(?:요)?)$|(?:だってば|ってば)$/i
/** Written together, as the Korean, Japanese and Chinese patterns here read it. */
const close = (said: string, lang: Lang): string => (lang === 'en' || lang === 'hi' ? said.toLowerCase().replace(/[,।]+/g, ' ').replace(/\s+/g, ' ').trim() : said.replace(/[\s,、，·]+/g, ''))

const KO_DO = '(?:해|하|돌려|되돌려|돌아가|가|바꿔|맞춰|놔|놓아|시켜|줘요|줘|주세요|주라|줄래요|줄래|봐|버려|요|라|자|좀|다시)*'
const TAKE_BACK: Record<Lang, RegExp> = {
  ko: new RegExp(
    `^(?:방금|아까|지금|금방|그거|이거|그|이|저|한|했던|거|것|건|걸|를|을|다|전부|모두|좀|다시|빨리|얼른|화면|소리|볼륨)*(?:취소|되돌려|되돌리|되돌아가|원래(?:상태|모습|화면|크기|소리|볼륨|음량|밝기|자리|위치|속도|배속|페이지)?(?:대로|으로|로)|원상복구|원위치|복구|복원|물러|무르|돌려놔|돌려놓|돌려줘|` +
      `(?:아까|방금|처음|이전|좀전|조금전|전)(?:상태|모습|화면|크기|소리|볼륨|거|것|페이지)?(?:처럼|그대로|대로|으로|로)|없던(?:일|걸)로)${KO_DO}$`
  ),
  en: /^(?:(?:undo|cancel|revert|reverse)(?: (?:it|that|this|the last (?:one|thing)|what you (?:just )?did))?|(?:put|change|turn|set|bring|switch|take|move|get|make|go) (?:(?:it|that|this|everything|the \w+) )?back(?: (?:to )?(?:how|the way|where|what|as|like) (?:it|that|things|we|i) (?:was|were|had been|had it)(?: before)?| to (?:normal|before|the (?:original|last one))| again)|(?:put|change|turn|set|take|switch|bring|get) (?:it|that|this|them|everything) back|(?:go |just )?back to (?:how|the way|where|what) (?:it|we|i) (?:was|were)(?: before)?|(?:like|as|how|the way) it was(?: before)?|back to normal|i (?:didn'?t|don'?t) (?:want|mean) (?:that|it|this))$/,
  ja: /^(?:さっきの|今の|それ|これ|前の|元の|もとの|状態|画面|大きさ|音量|に|を|は|全部)*(?:元に戻|もとに戻|元通り|もとどおり|戻し|取り消|取消|キャンセル|アンドゥ|なしで|なし|なかったことに)(?:して|し|て|に|ください|くれる|くれ|ほしい|おいて|といて|ね|よ)*$/,
  zh: /^(?:刚才的?|那个|这个|把它?|都|全部)*(?:撤销|撤回|取消|恢复(?:原样|原来的样子|原状|刚才的样子)?|还原|(?:改|调|变|换|弄|搞|放|切)回(?:去|来|原来(?:的样子|的)?|刚才(?:的样子|那样|的)?)|回到(?:刚才|原来|之前)(?:的样子|的状态|那样|那里|的页面|的)?|复原|跟(?:刚才|之前)一样)(?:一下|吧|了|啊|掉|刚才的(?:操作)?|那个|这个)*$/,
  hi: /^(?:(?:इसे|उसे|इसको|वो|ये|सब|सब कुछ|फिर से|अभी वाला)\s)*(?:वापस|पहले जैसा|पहले जितना|जैसा था(?: वैसा)?|रद्द|कैंसिल|कैंसल|अनडू|अंडू)(?: (?:ही|से))?(?: (?:करो|कर दो|कर दीजिए|करें|लाओ|ले आओ|रखो|रख दो|बना दो))*$/
}
/** Once more, or it did not work. */
const ONCE_MORE = /^(?:다시|또|한 ?번 더|안 ?(?:됐|됬|되|돼|열|나오|켜|바뀌)|못 ?(?:했|찾)|\bagain\b|(?:try|do) (?:it |that )?again|once more|retry|(?:it |that )?(?:did ?n[o']t|does ?n[o']t|is ?n[o']t) (?:work|open|there|right)|もう(?:一度|一回|いっかい)|できてない|なってない|再(?:来|试|做|次)?|又|没(?:有)?(?:成功|打开|反应)|फिर से|दोबारा|नहीं (?:हुआ|खुला|चला))/i
/** "아니 괜찮아", "no, leave it": behind a "no" only, for alone they are said of anything. */
const LEAVE_IT: Record<Lang, RegExp> = {
  ko: /^(?:그냥)?(?:괜찮아|필요없어|안해도(?:돼|되)|놔둬|놔|냅둬|그냥둬|그만둬|그만)(?:요)?$/,
  en: /^(?:it'?s (?:fine|ok|okay)|that'?s (?:fine|ok|okay)|leave it(?: (?:alone|be))?|skip it|no need|don'?t bother)$/,
  ja: /^(?:もう)?(?:いい|結構|大丈夫|いらない|そのまま)(?:や|です|わ|よ|で)?$/,
  zh: /^(?:没事|不用|不必|不需要)(?:了)?$/,
  hi: /^(?:ठीक है|ज़रूरत नहीं|रहने दो)$/
}
/** What is said of the request before it: `not` wanted after all, to be done `again`, or meant differently (`so`). */
export function aboutIt(text: string): 'not' | 'again' | 'so' | undefined {
  const lang = langOf(text)
  const said = text.trim().replace(PLAIN_END, '').replace(FILLER[lang], '')
  const unwanted = (words: string): boolean => TAKE_BACK[lang].test(close(words, lang)) || NOT_AFTER_ALL[lang].test(close(words, lang))
  const { marked, rest } = opened(text)
  // "취소", "아니 됐어", "no, never mind".
  if (unwanted(said) || (marked && (unwanted(rest) || LEAVE_IT[lang].test(close(rest, lang)))) || ONLY_NO.test(said)) return 'not'
  if (NOT_SO[lang].test(said)) return 'so'
  // "다시 재생해 줘", "또 다른 영상 열어 줘" say what they want themselves.
  return ONCE_MORE.test(said) && NOTHING_MORE.test(close(said.replace(ONCE_MORE, ''), lang)) ? 'again' : undefined
}
const NOTHING_MORE = /^(?:(?:해|하|봐|줘요?|주세요|요|라|자|볼래|려|네|는데|어|한번|시도)*|(?: ?(?:it|that|please|for me|now|to|do|properly))*|[一二两]?[次遍下]|(?:お願い|して|やって|ください)*|(?: ?(?:करो|कर दो|कीजिए|कोशिश))*)$/i
const ONLY_NO = /^(?:아니(?:야|요|다)?|아냐|아뇨|no|nope|nah|いや|違う|不是?|不对|नहीं)$/i
/** Right after something was done: it was not what was meant, is to be taken back, or is to be done once more. */
export function saysAgain(text: string): boolean {
  const lang = langOf(text)
  const said = text.trim().replace(FILLER[lang], '')
  return NOT_SO[lang].test(said) || TAKE_BACK[lang].test(close(said, lang)) || NOT_AFTER_ALL[lang].test(close(said, lang)) || ONCE_MORE.test(said)
}
/** What is said behind the "no". */
export const withoutNo = (text: string): string => opened(text).rest

/** Not only the last step of it. */
const AS_IT_WAS = /원래|처음|원상|원위치|\b(?:was|were|normal|original|before)\b|元|もと|原|पहले|था/i
/** "Never mind", "하지 마": taken back only while it is what was just done. */
const NOT_AFTER_ALL: Record<Lang, RegExp> = {
  ko: /^(?:그거|그건|그)?(?:하지마(?:요|세요)?|안해도(?:돼|되)요?|됐어(?:하지마)?)$/,
  en: /^(?:never ?mind(?: (?:that|it))?|forget (?:it|that)|don'?t(?: do (?:that|it|this))?)$/,
  ja: /^(?:やめて(?:おいて|ください)?|やめとく|やめよう)$/,
  zh: /^(?:算了吧?|别|不用了|不要了)$/,
  hi: /^(?:रहने दो|छोड़ो|मत करो|जाने दो)$/
}
/** The same again, or more of it. */
const MORE: Record<Lang, RegExp> = {
  ko: /^(?:조금|좀|쪼금|쪼끔|쬐끔|살짝|약간|(?:한|두|세)(?:번|칸)|만|많이|훨씬|확|계속|다시)*(?:더|또|계속|한번더|한번만더|더더)(?:만|해|하|줘요|줘|주세요|요|봐|가|부탁해|줄래)*$/,
  en: /^(?:(?:(?:just )?(?:a )?(?:little|bit|tad|touch|lot|whole lot|smidge|tiny bit)(?: bit)? |even |some |way |much |still )*more(?: more)*|(?:(?:do|try) (?:it|that) )?(?:again|once more|(?:just )?one more(?: time)?)|keep going|same again|(?:even |a (?:little|bit) )?further|(?:that'?s )?not enough|keep it going)$/,
  ja: /^(?:もっと|もう(?:少し|ちょっと|一回|一度|一つ|いっかい|いちど)|さらに|あと(?:少し|ちょっと|一回)|まだ|続けて|(?:全然)?足りない)+(?:だけ|お願い|して|ください|くれる?|やって|ね|よ)*$/,
  zh: /^(?:再来(?:一?(?:次|下|点|遍))?|再多?一?(?:点|次|下|遍)|还要(?:多?一?点)?|更多|继续|多一?点|(?:还)?不够|再多)(?:儿|吧|啊|点|些|一下|一次)*$/,
  hi: /^(?:(?:थोड़ा|थोड़ी|ज़रा|एक बार|दो बार|बहुत) )*(?:और|फिर से|दोबारा)(?: (?:ज़्यादा|ज्यादा|थोड़ा|एक बार|करो|कर दो|कीजिए))*$/
}
/** It went too far that way. */
const LESS: Record<Lang, RegExp> = {
  ko: /^(?:좀|조금|이건|이거)?(?:너무(?:많이|멀리|확|과하게)?|과하게|지나치게)(?:갔|했|줄였|키웠|올렸|내렸|올라갔|내려갔|넘겼|커졌|작아졌|빨라졌|느려졌|넘어갔|돌렸|감았)(?:어요?|다|네요?|는데|잖아|나봐)*$|^(?:너무)?(?:과해|심해|지나쳐)(?:요)?$|^(?:조금|좀)덜(?:해줘|해)?$/,
  en: /^(?:(?:that'?s|it'?s|that was|a (?:bit|little)|way|just) )*(?:too (?:much|far)|less|not (?:that|so|quite so) (?:much|far))(?: now)?$/,
  ja: /^(?:ちょっと|少し)?(?:やりすぎ|行き過ぎ|行きすぎ|いきすぎ|上げすぎ|下げすぎ|多すぎ|進みすぎ|戻りすぎ)(?:た|る|だ|ね|よ|かも|です|ちゃった)*$/,
  zh: /^(?:有点|有一点)?(?:太(?:多|过|过头|远)了?|过头了?|过了|多了)(?:点|吧|啊)*$/,
  hi: /^(?:(?:ये|यह|थोड़ा|कुछ) )*(?:बहुत|ज़्यादा|ज्यादा|काफ़ी)(?: (?:ज़्यादा|ज्यादा|दूर|आगे))? (?:हो गया|हो गई|चला गया|कर दिया)$/
}

/** "다시 펴 줘", "open it again": of a thing that one key shows and hides. */
const TOGGLES = new Set<Everyday['ask']>(['sidebar', 'terminal', 'theater', 'lyrics', 'shuffle', 'captions', 'fullscreen', 'mute'])
const TOGGLED: Record<Lang, RegExp> = {
  ko: /^(?:다시|도로|그거|그걸)*(?:펴|펼쳐|열어|닫아|접어|숨겨|보여|켜|꺼|띄워|가려|치워|풀어|해제|해제해)(?:줘요|줘|주세요|봐|놔)*$/,
  // "Turn it down" is the sound, whatever was shown or hidden before it.
  en: /^(?!turn (?:it|that)(?: back)? (?:up|down)\b)(?:(?:open|close|show|hide|bring|turn|put|switch) (?:it|that)(?: (?:back|again|on|off|up|down|out|in))*|(?:back )?(?:on|off)(?: again)?)$/,
  ja: /^(?:もう(?:一度|一回)|また)?(?:開いて|閉じて|出して|消して|つけて|切って|隠して|見せて|表示して|オンにして|オフにして)(?:ください|くれる?)?$/,
  zh: /^(?:再|重新|还是)?(?:打开|关掉?|关上|展开|收起来?|显示|隐藏|开)(?:它|吧|一下|回来)*$/,
  hi: /^(?:फिर से |वापस |इसे )*(?:खोलो|खोल दो|बंद करो|बंद कर दो|दिखाओ|छुपाओ|छिपाओ|चालू करो|चालू कर दो)$/
}
/** "아까 그거 다시 틀어 줘", "play that one again", "그 전 곡으로 돌아가": the one before this. */
const THE_ONE_BEFORE: Record<Lang, RegExp> = {
  ko: /^(?:다시|도로)?(?:아까|방금|좀전|조금전|그전|이전|전|앞|원래)(?:에)?(?:그|꺼|듣던|보던|나오던|하던)?(?:거|것|꺼|걸|노래|곡|영상|음악)?(?:로|으로|를|을)?(?:다시|도로)?(?:돌아가|가|틀어|재생|재생해|들려|보여|들을래|해)(?:줘요|줘|주세요|자|요)*$|^(?:다시|도로)?(?:돌아가|뒤로가|되돌아가)(?:줘요|줘|주세요|자)*$/,
  en: /^(?:(?:go |take me |switch )?back(?: to (?:that|the (?:last|previous|other)) (?:one|song|video|track))?|(?:play |put )?(?:that|the (?:last|previous)) (?:one|song|video|track)(?: (?:back )?(?:on )?again| back on)|(?:play|bring) (?:it|that)(?: one)? back)$/,
  ja: /^(?:さっき|今|前)の(?:曲|動画|やつ|歌)?(?:を|に|へ)?(?:もう(?:一回|一度))?(?:流して|かけて|再生して|戻して|戻って|聴かせて)(?:ください|くれる?)?$|^(?:戻って|戻して)(?:ください|くれる?)?$/,
  zh: /^(?:回到|放|播)?(?:刚才|刚刚|之前|上一?|前一?)(?:的)?(?:那)?(?:首|个|条|曲)?(?:歌|视频|曲子)?(?:再|重新)?(?:放|播|听|看)?(?:一?(?:遍|次|下))?$|^(?:回去|退回去?|倒回去)$/,
  hi: /^(?:वापस |फिर से )*(?:पिछला|पिछले|पहले वाला|वही|अभी वाला)(?: (?:गाना|गाने|वीडियो|वाला))?(?: (?:पर|फिर से|वापस))*(?: (?:जाओ|चलाओ|लगाओ|बजाओ))?$|^वापस (?:जाओ|चलो)$/
}
/** "한 5 정도 줄여 줘" after "볼륨 40으로": so much less than that. */
const BY_SO_MUCH: Record<Lang, RegExp> = {
  ko: /^(?:한|딱)?([\d영일이삼사오육칠팔구십]+)(?:퍼센트|프로|%)?(?:정도|만큼|만|쯤)*(?:더)?(?:(줄여|내려|낮춰|빼)|올려|키워|높여)(?:줘요|줘|주세요|봐)*$/,
  en: /^(?:(?:turn |bring |take |set )?(?:it |that )?(?:(down|lower)|up|higher) (?:by )?([\w-]+)(?: percent| points)?|([\w-]+)(?: percent| points)? (?:(less|lower|down)|more|higher|up))$/,
  ja: /^([\d〇一二三四五六七八九十]+)(?:パーセント|%|％)?(?:くらい|ほど|だけ)?(?:(下げて|減らして)|上げて|増やして)(?:ください|くれる?)?$/,
  zh: /^(?:再)?(?:调|开|减|加)?(?:(低|小|少|减)|高|大|多|加)?(?:个)?([\d一二两三四五六七八九十]+)(?:个?点|%|格)?$/,
  hi: /^([\d]+|पाँच|पांच|दस|पंद्रह|बीस)(?: (?:प्रतिशत|परसेंट))? (?:(कम)|ज़्यादा|ज्यादा|बढ़ा)(?: (?:करो|कर दो|दो))?$/
}
function bySoMuch(words: string, lang: Lang, from: number): Everyday | undefined {
  const found = BY_SO_MUCH[lang].exec(words)
  if (!found) return undefined
  const parts = found.slice(1).filter((part): part is string => part !== undefined)
  const much = parts.map(numberOf).find((number) => number > 0)
  if (!much || much > 60 || (lang === 'zh' && parts.length < 2 && !/^(?:再)?(?:调|开|加)?(?:高|大|多|加)/.test(words))) return undefined
  const less = parts.some((part) => Number.isNaN(numberOf(part)))
  return { ask: 'volume-to', percent: Math.max(0, Math.min(100, from + (less ? -much : much))) }
}

/** Why, said beside it: "실수야", "너무 빨라", "I liked it". */
const WHY: Record<Lang, RegExp> = {
  ko: /^(?:너무|아직|이건|그건|난|나는?|내가)\s?\S+(?:\s\S+){0,3}(?:[어아여해워]서|어|아|워|라|다|네|해|야|거든|는데|잖아|니까)(?:요)?$|^(?:실수|잘못|필요|별로|마음에|맘에)\S*(?:\s\S+){0,3}$/,
  en: /^(?:i|it|it'?s|that|that'?s|this|we|they|he|she|there'?s?)\b(?!\s+(?:mean|meant|said)\b)/i,
  ja: /(?:から|ので|だった|すぎる|すぎた|間違えた|間違い|だし|よね|まだ使う|気に入ってた)$/,
  zh: /^(?:我(?!说)|太|还|有点|搞|弄)|(?:了|错)$/,
  hi: /(?:है|था|थी|हूँ|हूं|हुआ|गया|गलती से)$/
}
/** The parts of it that ask for something, of what is said with commas between. */
function askingParts(rest: string, lang: Lang): string[] {
  const parts = rest.split(/[,，、।]\s*|[.!]\s+/).map((part) => part.trim()).filter(Boolean)
  if (parts.length < 2) return [rest]
  const asking = parts.filter((part) => !WHY[lang].test(part))
  return asking.length > 0 ? asking : [rest]
}
/** "댓글 말고 위로", "not the terminal, the sidebar", "别归档，…": what was asked for, named once more to be put aside. */
const ASIDE: Record<Lang, RegExp> = {
  ko: /^(\S{1,12}(?:\s\S{1,8})?)\s?(?:말고|아니고|아니라|대신에?|하지\s?말고)[\s,]+(?:그냥\s)?(.+)$/,
  en: /^(?:not|don'?t)\s+(?:the\s+|my\s+)?([\w'-]+(?:\s[\w'-]+)?),?\s+(?:but\s+|just\s+)?(.+)$/i,
  ja: /^(.{1,12}?)(?:じゃなくて|じゃなく|ではなくて?|しないで)[、,\s]*(.+)$/,
  zh: /^(?:不是|别|不要|先别|不)(.{1,8}?)[，,\s]+(?:是|要|而是)?(.+)$/,
  hi: /^(\S{1,14}(?:\s\S{1,10})?)\s(?:नहीं|मत करो)[,\s]+(.+)$/
}
/** What was put back where it was: a mail in the inbox. */
const TO_THE_INBOX = /(?:back|다시|도로|戻|回|वापस).*(?:inbox|받은\s?(?:편지|메일)함|수신함|受信|收件箱|इनबॉक्स)|(?:inbox|받은\s?(?:편지|메일)함|수신함|受信|收件箱|इनबॉक्स).*(?:back|다시|도로|돌려|戻|回|वापस)/i

/** What a sentence asks for by the rules that need no model, when it is one thing. */
function knows(said: string): Everyday | undefined {
  const asked = everydayAsks(said) ?? everydayPlain(said)
  return asked?.length === 1 ? asked[0] : undefined
}

/** "너무 커", "still too quiet": how it is now, said because it should be the other way. */
const TOO: Record<Lang, readonly [much: RegExp, little: RegExp]> = {
  ko: [/^(?:아직도?|여전히|이건|이거|좀|조금|지금)?너무(?:커|크|시끄럽|시끄러|높|세|밝|빨|빠르|눈부)[가-힣]{0,4}$/, /^(?:(?:아직도?|여전히|이건|이거|좀|조금|지금)?너무(?:작|조용|낮|약|어두|어둡|느리|느려|안들|안보)[가-힣]{0,4}|(?:아직도?|여전히)?(?:잘)?안(?:들|보)[가-힣]{1,3}|(?:아직도?|여전히)(?:작|조용|어두|어둡|느리|느려)[가-힣]{1,3})$/],
  en: [/^(?:(?:that'?s|it'?s|still|now|way|a bit|a little|just) )*too (?:loud|big|large|huge|high|bright|fast|quick)(?: now)?$/, /^(?:(?:that'?s|it'?s|still|now|way|a bit|a little|just) )*(?:too (?:quiet|soft|small|tiny|low|dim|dark|slow)|(?:can'?t|cannot) (?:hear|see|read)(?: (?:it|anything|a thing))?)(?: now)?$/],
  ja: [/^(?:まだ|ちょっと|少し)?(?:大き|うるさ|明る|速|早|まぶし|眩し)(?:すぎ|い)(?:る|た|です|よ|ね|かも)*$/, /^(?:まだ|ちょっと|少し)?(?:(?:小さ|静か|暗|遅)(?:すぎ|い)(?:る|た|です|よ|ね|かも)*|(?:聞こえ|見え|読め)な(?:い|いよ|いね))$/],
  zh: [/^(?:还是|有点|现在)?太(?:大声?|响|吵|高|亮|快|刺眼)(?:了|啦|吧)*$/, /^(?:还是|有点|现在)?(?:太(?:小声?|轻|低|暗|慢)(?:了|啦|吧)*|(?:听不|看不)(?:见|到|清)(?:了|啊)*)$/],
  hi: [/^(?:(?:अभी भी|ये|यह|थोड़ा) )*(?:बहुत|ज़्यादा|ज्यादा) (?:तेज़|तेज|बड़ा|बड़े|ज़्यादा|ऊँचा)(?: (?:है|हो गया|हैं))?$/, /^(?:(?:अभी भी|ये|यह|थोड़ा) )*(?:बहुत|ज़्यादा|ज्यादा) (?:कम|धीमा|धीमी|छोटा|छोटे|अंधेरा)(?: (?:है|हो गया|हैं))?$|^(?:सुनाई|दिखाई) नहीं (?:दे रहा|देता)(?: है)?$/]
}

type Family = 'sound' | 'light' | 'size' | 'place' | 'speed' | 'time' | 'captions' | 'screen' | 'item' | 'tab' | 'sort' | 'folder' | 'shuffle' | 'lyrics' | 'closed'
const FAMILY: Partial<Record<Everyday['ask'], Family>> = {
  volume: 'sound', 'volume-to': 'sound', mute: 'sound', brightness: 'light', zoom: 'size', 'zoom-reset': 'size', bigger: 'size',
  scroll: 'place', 'to-top': 'place', 'to-bottom': 'place', speed: 'speed', faster: 'speed', slower: 'speed', seek: 'time', 'to-time': 'time', restart: 'time',
  captions: 'captions', fullscreen: 'screen', theater: 'screen', item: 'item', tab: 'tab', 'next-tab': 'tab', 'previous-tab': 'tab', 'last-tab': 'tab',
  sort: 'sort', folder: 'folder', shuffle: 'shuffle', lyrics: 'lyrics', 'close-tab': 'closed', 'reopen-tab': 'closed'
}
/** "너무 밝아" is never about the sound, whatever was done last. "너무 커" may be about either. */
const TOO_ABOUT: ReadonlyArray<readonly [RegExp, Family]> = [
  [/밝|어두|어둡|눈부|\b(?:bright|dim|dark)\b|明る|暗|まぶし|眩し|亮|刺眼|रोशन|अंधेर/, 'light'],
  [/빨|빠르|느리|느려|\b(?:fast|quick|slow)\b|速|早|遅|快|慢/, 'speed'],
  [/시끄|조용|안들|\b(?:loud|quiet|hear)\b|うるさ|静か|聞こえ|响|吵|听不/, 'sound']
]
/** What was talked about, put back around the words that leave it out. */
const PUT_BACK: Record<Family, Record<Lang, readonly string[]>> = {
  sound: {
    ko: ['소리 {}', '소리 {} 해 줘', '볼륨 {}으로 해 줘', '볼륨 {}로 해 줘'],
    en: ['make it {}', 'turn the volume {}', 'turn {} the volume', 'volume {}', 'set the volume to {}', 'turn it {}'],
    ja: ['音{}', '音を{}', '音{}して', '音量を{}にして', '音量{}'],
    zh: ['声音{}', '把声音{}', '音量调到{}', '音量{}'],
    hi: ['आवाज़ {}', 'आवाज़ {} करो', 'वॉल्यूम {} करो', 'वॉल्यूम {} पर करो']
  },
  light: {
    ko: ['밝기 {}', '화면 밝기 {}', '화면 {}', '밝기 {} 해 줘'],
    en: ['make the screen {}', 'turn the brightness {}', 'brightness {}', 'turn {} the brightness'],
    ja: ['画面{}', '明るさ{}', '画面を{}', '画面{}して'],
    zh: ['屏幕{}', '亮度{}', '把屏幕{}', '屏幕调{}'],
    hi: ['स्क्रीन {}', 'ब्राइटनेस {}', 'ब्राइटनेस {} करो']
  },
  size: {
    ko: ['글씨 {}', '글씨 {} 해 줘', '화면 {}'],
    en: ['make the text {}', 'zoom {}', 'make the page {}'],
    ja: ['文字{}', '文字を{}', '文字{}して'],
    zh: ['字{}', '把字{}', '字体{}'],
    hi: ['अक्षर {}', 'फ़ॉन्ट {}', 'फ़ॉन्ट {} करो']
  },
  place: { ko: ['{} 스크롤', '화면 {}', '{} 스크롤해 줘'], en: ['scroll {}', 'go {}'], ja: ['{}スクロール', '{}'], zh: ['往{}滚', '{}滚动', '{}'], hi: ['{} स्क्रॉल करो', '{} जाओ'] },
  speed: {
    ko: ['속도 {}', '{} 재생해 줘', '{}로 재생해 줘', '배속 {}', '{}로 틀어 줘'],
    en: ['play it {}', 'play it at {}', 'make it {}', 'speed {}', '{} speed'],
    ja: ['再生速度{}', '{}で再生して', '速度を{}'],
    zh: ['速度{}', '{}播放', '播放速度{}'],
    hi: ['स्पीड {}', '{} चलाओ', 'स्पीड {} करो']
  },
  time: { ko: ['{} 앞으로', '{} 가 줘', '{}으로 가 줘', '{}로 가 줘'], en: ['skip {}', 'go {}', 'skip forward {}', 'go to {}'], ja: ['{}進めて', '{}飛ばして', '{}'], zh: ['快进{}', '跳到{}', '{}'], hi: ['{} आगे करो', '{}'] },
  captions: { ko: ['자막 {}'], en: ['turn {} the captions', 'turn the captions {}'], ja: ['字幕{}', '字幕を{}'], zh: ['字幕{}', '把字幕{}'], hi: ['सबटाइटल {}', 'सबटाइटल {} करो'] },
  screen: { ko: ['전체 화면 {}'], en: ['{} full screen', 'full screen {}'], ja: ['全画面{}', '全画面を{}'], zh: ['全屏{}', '把全屏{}'], hi: ['फ़ुल स्क्रीन {}'] },
  item: {
    ko: ['{} 거 눌러 줘', '{} 눌러 줘'],
    en: ['open {}', 'open the {}', 'open the {} one', '{}'],
    ja: ['{}を開いて', '{}のを開いて'],
    zh: ['打开{}', '点{}', '点开{}个'],
    hi: ['{} खोलो', '{} वाला खोलो']
  },
  tab: { ko: ['{} 탭으로 가 줘', '{} 탭'], en: ['go to {}', 'go to {} tab', 'go to the {} tab', 'go to tab {}', 'go to tab number {}'], ja: ['{}タブ', '{}のタブに移動して'], zh: ['切到{}标签页', '{}标签页'], hi: ['{} टैब पर जाओ', '{} पर जाओ'] },
  sort: { ko: ['{} 정렬해 줘', '{}으로 정렬해 줘', '{}로 정렬해 줘'], en: ['sort by {}', 'sort {}', 'sort by {} first'], ja: ['{}に並べて', '{}順に並べて'], zh: ['按{}排序', '{}排序'], hi: ['{} के हिसाब से लगाओ', '{} लगाओ'] },
  folder: { ko: ['{} 폴더 열어 줘', '{} 열어 줘'], en: ['open {}', 'open the {} folder', 'open my {} folder'], ja: ['{}フォルダを開いて', '{}を開いて'], zh: ['打开{}文件夹', '打开{}'], hi: ['{} फ़ोल्डर खोलो', '{} खोलो'] },
  shuffle: { ko: ['셔플 {}'], en: ['turn {} shuffle', 'turn shuffle {}'], ja: ['シャッフル{}', 'シャッフルを{}'], zh: ['随机播放{}', '把随机播放{}'], hi: ['शफ़ल {}', 'शफल {} करो'] },
  lyrics: { ko: ['가사 {}'], en: ['turn {} the lyrics', 'turn the lyrics {}'], ja: ['歌詞{}', '歌詞を{}'], zh: ['歌词{}', '把歌词{}'], hi: ['लिरिक्स {}', 'बोल {}'] },
  closed: { ko: ['닫은 탭 {}'], en: ['{} the closed tab'], ja: ['閉じたタブを{}'], zh: ['{}刚关的标签页', '把刚关的标签页{}'], hi: ['बंद टैब {}'] }
}

/** Beside the one that was taken: "그 밑에 거", "the next one", "다른 거". */
const BESIDE: Record<Lang, ReadonlyArray<readonly [RegExp, 1 | -1]>> = {
  ko: [[/^(?:그|바로|한칸)*(?:다음|밑|아래|옆|다른|딴)(?:에|에있는)?(?:거|것|꺼|걸|영상|노래|곡|기사|상품)?(?:로|으로|를|을)?(?:틀어|눌러|열어|해|재생|재생해|보여|줘요|줘|주세요|요)*$/, 1], [/^(?:그|바로|한칸)*(?:이전|위|앞|전)(?:에|에있는)?(?:거|것|꺼|걸|영상|노래|곡|기사|상품)?(?:로|으로|를|을)?(?:틀어|눌러|열어|해|재생|재생해|보여|줘요|줘|주세요|요)*$/, -1]],
  en: [[/^(?:(?:open|play|click|pick|take|try|the) )*(?:(?:next|one|video|other|another|different|lower)(?: (?:one|video|down))?|(?:one|video) (?:below|under(?:neath)?|after|next to)(?: (?:it|that|that one))?|a different one|something else)$/, 1], [/^(?:(?:open|play|click|pick|take|try|the) )*(?:(?:previous|upper)(?: (?:one|video))?|(?:one|video) (?:above|before|over)(?: (?:it|that|that one))?)$/, -1]],
  ja: [[/^(?:その|一個|ひとつ)?(?:次|下|隣|別|他|ほか)(?:の)?(?:やつ|もの|動画|曲|記事)?(?:に|を|で)?(?:して|開いて|再生して|見せて|お願い|ください)*$/, 1], [/^(?:その|一個|ひとつ)?(?:上|前)(?:の)?(?:やつ|もの|動画|曲|記事)?(?:に|を|で)?(?:して|開いて|再生して|見せて|お願い|ください)*$/, -1]],
  zh: [[/^(?:打开|点开?|播放|放|看|换|选)?(?:下一?个|下面(?:的)?(?:那个|一个)?|后面(?:的)?那个|旁边(?:的)?那个|换一?个|别的|另一?个|另外一个)$/, 1], [/^(?:打开|点开?|播放|放|看|换|选)?(?:上一?个|上面(?:的)?(?:那个|一个)?|前面(?:的)?那个)$/, -1]],
  hi: [[/^(?:उसके |इसके )?(?:अगला|अगली|नीचे|बगल|दूसरी तरफ़|कोई और|कोई दूसरा)(?: (?:वाला|वाली|वीडियो|गाना))?(?: (?:खोलो|चलाओ|लगाओ|दिखाओ))?$/, 1], [/^(?:उसके |इसके )?(?:पिछला|पिछली|ऊपर)(?: (?:वाला|वाली|वीडियो|गाना))?(?: (?:खोलो|चलाओ|लगाओ|दिखाओ))?$/, -1]]
}
/** The n-th of a list, said as a request of its own. */
const NTH: Record<Lang, (at: number) => string> = {
  ko: (at) => (at < 0 ? '마지막 거 눌러 줘' : `${at}번째 거 눌러 줘`),
  en: (at) => (at < 0 ? 'open the bottom one' : `open the ${at}${at === 1 ? 'st' : at === 2 ? 'nd' : at === 3 ? 'rd' : 'th'} one`),
  ja: (at) => (at < 0 ? '最後のを開いて' : `${at}番目を開いて`),
  zh: (at) => (at < 0 ? '打开最后一个' : `打开第${at}个`),
  hi: (at) => (at < 0 ? 'आखिरी वाला खोलो' : `${['', 'पहला', 'दूसरा', 'तीसरा', 'चौथा', 'पाँचवाँ'][at] ?? `${at}वाँ`} वाला खोलो`)
}

const LITTLE = /조금|좀|쪼금|쪼끔|쬐끔|살짝|약간|\b(?:little|bit|tad|touch|smidge)\b|ちょっと|少し|一点|थोड़|ज़रा/i
const LOTS = /많이|훨씬|확|더\s?더|\b(?:lot|way|much)\b|全然|ずっと|बहुत/i
const steps = (said: string, usual: number, lots: number): number => (LITTLE.test(said) ? 1 : LOTS.test(said) ? lots : usual)
/** Done as often as it is said. */
const AS_OFTEN = new Set<Everyday['ask']>(['next', 'previous', 'next-page', 'previous-page', 'back', 'next-tab', 'previous-tab', 'next-message', 'next-unread', 'undo', 'redo', 'faster', 'slower', 'duplicate', 'paste', 'new-tab', 'reopen-tab', 'close-tab', 'quick-look', 'parent-folder', 'archive'])
/** What "as large as it was" can be about. */
const SIZED = new Set<Everyday['ask'] | undefined>(['zoom', 'bigger', 'fullscreen', 'theater', 'zoom-reset'])
/** Cmd+Z takes these back in the app they were done in. */
const UNDONE = new Set<Everyday['ask']>(['paste', 'format', 'heading', 'checklist', 'comment-line', 'format-document', 'new-folder', 'rename', 'duplicate', 'archive', 'trash', 'junk', 'redo'])

/** The same once more, or a step on. */
function further({ asked, volume }: LastDone, said: string): Everyday | undefined {
  if (!asked) return undefined
  switch (asked.ask) {
    case 'volume':
    case 'brightness':
    case 'zoom':
      return { ...asked, by: Math.sign(asked.by) * steps(said, Math.min(Math.abs(asked.by), 3), 4) }
    case 'volume-to':
      return volume === undefined || volume === asked.percent ? undefined : { ask: 'volume', by: Math.sign(asked.percent - volume) * steps(said, 2, 4) }
    case 'scroll':
      return { ...asked, amount: LOTS.test(said) ? Math.max(asked.amount, 8) : LITTLE.test(said) ? Math.min(asked.amount, 2) : asked.amount }
    case 'seek':
      return asked
    case 'speed':
      return asked.to === 1 ? undefined : { ask: asked.to > 1 ? 'faster' : 'slower' }
    case 'bigger':
      return { ask: 'zoom', by: steps(said, 2, 4) }
    default:
      return AS_OFTEN.has(asked.ask) ? asked : undefined
  }
}

/** Some of the way back. */
function less({ asked, volume }: LastDone): Everyday | undefined {
  if (!asked) return undefined
  const half = (by: number): number => -Math.sign(by) * Math.max(1, Math.floor(Math.abs(by) / 2))
  switch (asked.ask) {
    case 'volume':
    case 'brightness':
    case 'zoom':
      return { ...asked, by: half(asked.by) }
    case 'volume-to':
      return volume === undefined || volume === asked.percent ? undefined : { ask: 'volume-to', percent: Math.round((volume + asked.percent) / 2) }
    case 'scroll':
      return { ask: 'scroll', direction: asked.direction === 'down' ? 'up' : 'down', amount: Math.max(1, Math.floor(asked.amount / 2)) }
    case 'seek':
      return { ask: 'seek', seconds: -Math.sign(asked.seconds) * Math.max(5, Math.round(Math.abs(asked.seconds) / 10) * 5) }
    case 'speed':
      return asked.to === 1 ? undefined : { ask: asked.to > 1 ? 'slower' : 'faster' }
    case 'faster':
      return { ask: 'slower' }
    case 'slower':
      return { ask: 'faster' }
    default:
      return undefined
  }
}

/** The other way than it is now: half of what was done when that went too far, a usual step else. */
function other({ asked }: LastDone, way: 1 | -1): Everyday | undefined {
  switch (asked?.ask) {
    case 'volume':
    case 'brightness':
    case 'zoom':
      return { ...asked, by: way * (Math.sign(asked.by) === way ? Math.min(Math.abs(asked.by), 3) : Math.max(1, Math.floor(Math.abs(asked.by) / 2))) }
    case 'volume-to':
      return { ask: 'volume', by: way * 2 }
    case 'bigger':
    case 'zoom-reset':
      return { ask: 'zoom', by: way }
    case 'speed':
    case 'faster':
    case 'slower':
      return { ask: way > 0 ? 'faster' : 'slower' }
    default:
      return undefined
  }
}

/** How what was done is taken back; undefined where that is not known. */
export function takenBack({ asked, volume, opened: app, appBefore, wrote, switched, left, menu, speedBefore = 1 }: LastDone): FollowUp | undefined {
  const turned = (one: Everyday): FollowUp => ({ asked: one })
  if (wrote) return turned({ ask: 'undo' })
  switch (asked?.ask) {
    case 'volume':
      return turned(volume !== undefined ? { ask: 'volume-to', percent: volume } : { ask: 'volume', by: -asked.by })
    case 'volume-to':
      return volume !== undefined ? turned({ ask: 'volume-to', percent: volume }) : undefined
    case 'mute':
    case 'captions':
    case 'fullscreen':
    case 'shuffle':
    case 'lyrics':
      return turned({ ...asked, on: !asked.on })
    case 'brightness':
    case 'zoom':
      return turned({ ...asked, by: -asked.by })
    case 'scroll':
      return turned({ ...asked, direction: asked.direction === 'down' ? 'up' : 'down' })
    case 'seek':
      return turned({ ask: 'seek', seconds: -asked.seconds })
    case 'speed':
      return asked.to === speedBefore ? undefined : turned({ ask: 'speed', to: speedBefore })
    case 'undo':
      return turned({ ask: 'redo' })
    case 'theater':
    case 'sidebar':
    case 'terminal':
    case 'mark-unread':
    case 'flag':
      return turned(asked)
    case 'back':
      return { said: 'go forward' }
    case 'pause':
    case 'play':
    case 'next':
    case 'previous':
    case 'faster':
    case 'slower':
    case 'next-tab':
    case 'previous-tab':
    case 'new-tab':
    case 'close-tab': {
      if (left && /^(?:next|previous)$/.test(asked.ask)) return { back: true }
      const other = { pause: 'play', play: 'pause', next: 'previous', previous: 'next', faster: 'slower', slower: 'faster', 'next-tab': 'previous-tab', 'previous-tab': 'next-tab', 'new-tab': 'close-tab', 'close-tab': 'reopen-tab' } as const
      return turned({ ask: other[asked.ask] })
    }
  }
  if (asked && UNDONE.has(asked.ask)) return turned({ ask: 'undo' })
  if (menu) return { undoes: menu }
  if (switched) return { said: `click ${switched}` }
  if (left) return { back: true }
  return app && appBefore ? { said: `open ${appBefore}` } : undefined
}

/** Words that stand for the thing to look for are few, and say nothing by themselves. */
const NO_NAME: Record<Lang, RegExp> = {
  ko: /(?:[다요네지까냐니데군래든야해]|잖아|는걸|뭐|왜|어디|언제|누구|어떻게|이거|그거|저거|진짜|됐어|좋아|괜찮아|맞아|싫어|하지마)$|^(?:이게|그게|저게|이거|그거|왜|뭐|진짜|어디|어떻게|내|네|나|너|제)(?:\s|$)/,
  en: /\b(?:i|you|he|she|it|we|they|this|that|these|those|what|why|how|who|when|where|is|are|was|were|be|do|does|did|don'?t|didn'?t|not|no|way|thanks?|problem|worries|never|ok|okay|fine|good|great|really|seriously|stop|wait|mind|kidding|matter|need|cool|nice|yes|yeah|right|wrong|here|there|like|love|hate|think|know|please|one|ones|thing|something|anything|nothing|because|but|if|can|could|would|will|my|your|me|him|her|them)\b/i,
  ja: /(?:です|ます|よ|ね|か|な|だ|た|て|の|けど|から|ない|これ|それ|あれ|なに|何|いい|うん)$/,
  zh: /(?:了|吗|呢|吧|啊|的|这个|那个|什么|怎么|为什么|好|行|对|是)$|^(?:我|你|他|她|它|这|那|怎么|为什么|什么)/,
  hi: /(?:है|हैं|हो|था|थी|क्या|क्यों|कैसे|कहाँ|नहीं|ठीक|अच्छा|ये|वो|यह|वह|मुझे|मेरा|रहा|रही|गया|करो|दो)$/
}
/**
 * "아니 천천히", "아니 짧은 거", "no, in a new tab", "no, dinner first": how, where, which one or what else, and no name to put in place of
 * the one before. What is left out here goes to the brain, which costs a second; what is wrongly taken for a name is searched for.
 */
const NOT_A_NAME: Record<Lang, RegExp> = {
  ko: new RegExp(
    [
      // Said of a deed, of the room, or to somebody.
      '(?:^|\\s)(?:놔|놔둬|냅둬|둬|둘게|가만|그대로|그냥|필요|있어|없어|끄|꺼|켜|닫아|열어|눌러|멈춰|줄여|키워|내려|올려|기다려|배고파|아파|더워|추워|졸려|시끄러워|고마워|(?:\\S*[먹하가놀쉬보듣찾])자|물|밥|문|불|전화|통화|회의|혼잣말|농담|실수|장난)(?:만|은|는|이|가)?$',
      // How, how much, where and which one.
      '(?:^|\\s)(?:천천히|조용히|빨리|크게|작게|다시|전부|모두|다|둘|하나|둘\\s?다|한|두|세|네|몇|딴|다른|또|더|덜|좀|먼저|나중|이따|지금|처음|끝|마지막|다음|이전|최신|최근|아까|방금|왼쪽|오른쪽|위|아래|옆|옆에|밑|저쪽|이쪽|그쪽|여기|거기|저기|새|탭|창|화면|소리|볼륨|음량|자막|배속|원곡|버전|이|그|저)(?:에|에서|로|으로|만|을|를|은|는|거|꺼|것|걸|쪽)?(?=\\s|$)',
      '(?:에서|에|까지|부터|처럼|보다|대로|라고|라니까|냐고|자고)$|\\s(?:중|좀|쯤)$'
    ].join('|')
  ),
  en: /^(?:in|on|at|to|from|with|without|for|by|as|into|onto|under|over|after|before)\s|\b(?:both|all|each|another|others?|else|first|last|next|previous|too|very|more|less|only|just|again|later|tomorrow|tonight|soon|wrong|button|tab|window|page|screen|audio|sound|volume|captions|carry|keep|leave|forget|stay|hold|go|going|come|start|beginning|end|close|open|turn|short(?:er)?|long(?:er)?|newer|newest|older|oldest|slow(?:er|ly)?|fast(?:er)?|quick(?:er|ly)?|quiet(?:er|ly)?|loud(?:er|ly)?|bigger|smaller|left|top|bottom|version|dinner|lunch|breakfast|dad|mum|mom|honey|time|minute|second)\b/i,
  ja: /^(?:そのまま|ゆっくり|早く|速く|全部|両方|別の?|他の?|先に|後|もう|もっと|新しい|最初|最後|最新|次|前|上|下|左|右|隣|今|全画面|音|音量|字幕|画面)|(?:い|な|る|た)(?:やつ|もの|の)$|が先$|(?:から|まで|に|へ|だけ)$|タブ|ウィンドウ|ご飯|電話|会議|間違/,
  zh: /^(?:在|用|从|從|到|跟|和|给|給|先|再|快|慢|别|別|不|全|都|两|兩|另|其他|下|上|左|右|旁|最|第|新|短|长|長|大|小|以后|以後|等|声音|聲音|音量|字幕|屏幕|画面|全屏)|(?:一点|一點|一些|一下|吃饭|吃飯|电话|電話|开会|開會|再说|再說)$/,
  hi: /^(?:धीरे|जल्दी|तेज़|तेज|सब|सारे|दोनों|दूसरा|दूसरी|पहले|बाद|अगला|पिछला|नया|नई|नए|छोटा|छोटी|बड़ा|बड़ी|लंबा|लंबी|ऊपर|नीचे|आवाज़|वॉल्यूम|स्क्रीन|टैब|अभी|फिर)(?:\s|$)|\s(?:में|पर|से|तक)$|खाना|फ़ोन|फोन|मीटिंग/
}
/** "아니 짧은 거", "자막 있는 걸로": told by what it is like. */
const LIKE_THAT = /[은는한던]\s(?:거|꺼|것|걸)(?:로|를|을|만)?$|(?:^|\s)(?:긴|큰|센|싼|먼|쉬운|매운|가벼운|무거운|새로운)\s(?:거|꺼|것|걸)(?:로|를|을|만)?$/

/** "보사노바로", "ボサノバで": how it is said does not belong to the name. */
const AS_NAME: Record<Lang, RegExp> = { ko: /(?:으로|로|을|를|만|거|것)$/, en: /^(?:the|a|an|to|for|with)\s+/i, ja: /(?:にして|で|に|を)$/, zh: /^(?:找|搜|放|看|听)/, hi: /\s(?:को|पर)$/ }
/** "보사노바로 틀어 줘", "play bossa nova": the name in it. */
const WITH_VERB: Record<Lang, RegExp> = {
  ko: /\s*(?:좀\s*)?(?:틀어|재생\s?해|들려|찾아|검색\s?해|보여|열어|켜)\s?(?:줘요?|주세요|줄래요?|봐|달라고|달라니까)?$/,
  en: /^(?:play|search(?:\s+for)?|find|open(?:\s+up)?|look\s+up|put\s+on|show\s+me)\s+/i,
  ja: /(?:を|で|に)?(?:流して|再生して|検索して|探して|開いて|かけて|出して)(?:ください|くれる?)?$/,
  zh: /^(?:播放|搜(?:索|一下)?|放|找|打开|听|看)/,
  hi: /\s(?:चलाओ|लगाओ|बजाओ|खोजो|ढूंढो|ढूँढो|खोलो|सर्च करो)$/
}
function nameIn({ rest: whole, lang }: Said): string | undefined {
  const rest = whole.replace(WITH_VERB[lang], '')
  const name = rest.replace(AS_NAME[lang], '').replace(/^["'“”‘’「」]+|["'“”‘’「」]+$/gu, '').trim()
  const words = name.split(/\s+/).length
  // A particle behind it tells that it is a name: "바다로".
  const told = name !== rest && lang === 'ko'
  return name.length > 0 && name.length <= 40 && words <= 4 && (told || !NO_NAME[lang].test(name)) && !NOT_A_NAME[lang].test(name) && !NOT_A_NAME[lang].test(rest) && !(lang === 'ko' && LIKE_THAT.test(rest)) && !isTalk(rest) ? name : undefined
}

/** How a name is asked for that opens something. */
const OPEN: Record<Lang, (name: string) => string> = { ko: (name) => `${name} 열어 줘`, en: (name) => `open ${name}`, ja: (name) => `${name}を開いて`, zh: (name) => `打开${name}`, hi: (name) => `${name} खोलो` }

/** The same for what is to be played. */
const PLAY: Record<Lang, (name: string) => string> = { ko: (name) => `${name} 틀어 줘`, en: (name) => `play ${name}`, ja: (name) => `${name}を再生して`, zh: (name) => `播放${name}`, hi: (name) => `${name} चलाओ` }

/** And for what is only pressed. */
const PRESS: Record<Lang, (name: string) => string> = { ko: (name) => `${name} 눌러 줘`, en: (name) => `click ${name}`, ja: (name) => `${name}を押して`, zh: (name) => `点击${name}`, hi: (name) => `${name} दबाओ` }
const PRESS_VERB: Record<Lang, RegExp> = {
  ko: /(?:을|를)?\s*(?:좀\s*)?(?:눌러|클릭\s?해)\s?(?:줘요?|주세요|줄래요?|봐|달라고|달라니까)?$/,
  en: /^(?:click|tap|press|hit)(?:\s+on)?\s+(?:the\s+)?/i,
  ja: /(?:を|で|に)?(?:押して|クリックして)(?:ください|くれる?)?$/,
  zh: /^(?:点击|点开|点一下|点|按一下|按)/,
  hi: /\s(?:दबाओ|दबा दो|(?:पर )?क्लिक करो)$/
}
/** The name of a control without its key and its count: "자막" of "자막(c)", "댓글" of "댓글 128". */
const justSo = (label: string): string => label.toLowerCase().replace(/\s*[(（][^()（）]{1,9}[)）]\s*$/, '').replace(/(\p{L})[\s\d,.]+$/u, '$1').replace(/\s+/g, '')

/** Which way and how much. */
const HOW: Record<Lang, RegExp> = {
  ko: /(?:더|좀|조금|쪼금|쪼끔|쬐끔|살짝|약간|많이|훨씬|확|쭉|계속|다시|도로|한번|두번|세번|이거|그거|이걸|그걸|내려|내리|올려|올리|낮춰|낮추|높여|높이|줄여|줄이|키워|키우|크게|작게|빠르게|빨리|느리게|천천히|밝게|어둡게|앞으로|뒤로|위로|아래로|밑으로|켜|꺼|해|하게|봐라?|보자|줘|주세요|주시겠어요?|줄래요?|줄게요?|줄까|달라고|만|요|라|자|고|도)/g,
  en: /\b(?:up|down|higher|lower|more|less|further|a|an|the|bit|little|lot|tad|touch|smidge|much|way|even|slightly|some|back|again|once|twice|it|that|this|them|turn|make|put|bring|set|get|bump|crank|take|on|off|out|in|forwards?|backwards?|go|please|just|now|still|then|ok(?:ay)?|for|me|can|could|you|would|will)\b/g,
  ja: /もっと|もう(?:少し|ちょっと|一度|一回)?|少し|ちょっと|さらに|また|上げ|下げ|大きく|小さく|速く|早く|遅く|明るく|暗く|戻し|進め|つけ|消し|上|下|前|後ろ|オン|オフ|ください|くれる|お願い|して|に|へ|を|て|の|ね|よ/g,
  zh: /再|更|还|多|少|一?点儿?|一些|一下|大|小|高|低|快|慢|亮|暗|上|下|前|后|往|向|调|开|关|把|它|这个|那个|吧|啊|的|地|到|回|来|去|次|帮我|请/g,
  hi: /(?:और|थोड़ा|थोड़ी|ज़रा|जरा|कम|ज़्यादा|ज्यादा|बहुत|बढ़ाओ|बढ़ा|घटाओ|घटा|ऊपर|नीचे|आगे|पीछे|वापस|फिर|से|तेज़|तेज|धीमा|धीरे|बड़ा|छोटा|इसे|इसको|उसे|करो|करें|कर|दो|दीजिए|कीजिए)/g
}
/** "더 내려", "a bit more": nothing but how. "Scroll down a bit" and "글씨 좀 크게" say what they are about. */
const onlyHow = (said: string, lang: Lang): boolean => !/[\p{L}]/u.test(said.toLowerCase().replace(HOW[lang], ''))

const OF_WHAT_PLAYS = /노래|곡|음악|영상|\b(?:song|track|video|music)\b|曲|歌|動画|视频|गाना|गाने|वीडियो/i

/** "Turn it back up", "make them louder": the words that count, without the thing that stands for something. */
const BARE_EN = /^(?:turn|make|put|bring|set|crank|bump|switch|play|have|keep|move|get)\s+(?:it|that|this|them|those|these)\s+(?:back\s+)?(?=\S)|^back\s+(?=(?:up|down|on|off)\b)/i
/** What words left out, said in full by what was talked about; undefined when the rules do not know it either way. */
function inFull({ rest, lang }: Said, asked: Everyday): Everyday | undefined {
  const family = FAMILY[asked.ask]
  if (!family) return undefined
  const backward = asked.ask === 'seek' && asked.seconds < 0
  // "Ten seconds", "no, thirty": of the same.
  const unit = asked.ask === 'seek' && !Number.isNaN(numberOf(rest)) ? { ko: '초', en: ' seconds', ja: '秒', zh: '秒', hi: ' सेकंड' }[lang] : ''
  const frames = (backward ? { ko: ['{} 뒤로'], en: ['go back {}'], ja: ['{}戻して'], zh: ['后退{}'], hi: ['{} पीछे करो'] }[lang] : PUT_BACK[family][lang]).map((frame) => frame.replace('{}', `{}${unit}`))
  const short = lang === 'en' ? rest.replace(BARE_EN, '').replace(family === 'tab' ? /\s+one$/i : /$^/, '') : rest
  for (const words of new Set([rest, short])) {
    for (const frame of frames) {
      const found = knows(frame.replace('{}', words))
      if (found && FAMILY[found.ask] === family) return found
    }
  }
  return undefined
}
/** "아니 뒤로" after ten seconds forward: ten back from where it was. */
const OTHER_WAY: Record<Lang, readonly [forward: RegExp, backward: RegExp]> = {
  ko: [/^앞으로(?:가줘|가|감아줘|돌려줘)?$/, /^뒤로(?:가줘|가|감아줘|돌려줘)?$/],
  en: [/^(?:go |skip )?forwards?$/, /^(?:go |skip )?(?:back|backwards?)$/],
  ja: [/^(?:先|前)(?:に|へ)(?:進めて)?$|^進めて$/, /^(?:後ろ|うしろ)(?:に|へ)?(?:戻して)?$|^戻して$/],
  zh: [/^(?:往|向)?前(?:进)?$|^快进$/, /^(?:往|向)?后(?:退)?$|^后退$/],
  hi: [/^आगे(?: करो)?$/, /^पीछे(?: करो)?$/]
}

/** How long after it something can be put right by a word or two, and how long it can be taken back. */
const PUT_RIGHT_MS = 60_000
const TAKE_BACK_MS = 120_000
const NOT_AFTER_ALL_MS = 12_000

/** What was said right after something was done, by what that was; undefined when it stands on its own or takes understanding. */
export function followUp(text: string, last: LastDone, now: number): FollowUp | undefined {
  const age = now - last.at
  if (age < 0 || age > TAKE_BACK_MS) return undefined
  const whole = opened(text)
  if (!whole.rest || whole.rest.length > 70) return undefined
  const { lang } = whole
  // "댓글 말고 위로": what was asked for is named, so it is what is not wanted.
  const aside = ASIDE[lang].exec(whole.rest)
  const put = aside && inWords(last.said, aside[1]!, lang) ? opened(aside[2]!) : undefined
  const marked = whole.marked || put !== undefined
  for (const part of askingParts((put ?? whole).rest, lang)) {
    const { rest, marked: again } = opened(part)
    const found = rest ? meant({ lang, marked: marked || again, rest }, last, age) : undefined
    if (found) return found
  }
  if (put && TAKE_BACK[lang].test(close(put.rest, lang))) return takenBack(last)
  const only = askingParts((put ?? whole).rest, lang)
  // "아니 회의록 검색해 줘": a request of its own, and "no" said before it.
  return marked && age <= PUT_RIGHT_MS && only.length === 1 ? { said: only[0]! } : undefined
}

/** A name in the request before: its own words, not one that only begins like it. */
const inWords = (said: string, name: string, lang: Lang): boolean => {
  const bare = name.trim().replace(/(?:하지|은|는|을|를|이|가)$/, '')
  return bare.length > 0 && (lang === 'en' ? new RegExp(`\\b${bare.replace(/[^\w' -]/g, '')}`, 'i').test(said) : said.replace(/\s+/g, '').includes(bare.replace(/\s+/g, '')))
}

/** Before the first of several in a row. */
const asAtFirst = (last: LastDone): LastDone => {
  const { asked, inAll } = last
  return { ...last, volume: last.volumeAtFirst ?? last.volume, speedBefore: undefined, ...(inAll && asked && 'by' in asked && typeof asked.by === 'number' ? { asked: { ...asked, by: inAll } as Everyday } : {}) }
}

function meant(said: Said, last: LastDone, age: number): FollowUp | undefined {
  const { lang } = said
  const words = close(said.rest, lang)
  const back = (): FollowUp | undefined => takenBack(AS_IT_WAS.test(words) ? asAtFirst(last) : last)
  // "다시 원래 크기로" after a song was paused: that is the size of the page.
  const own = knows(said.rest)
  if (TAKE_BACK[lang].test(words)) return own?.ask === 'zoom-reset' && !SIZED.has(last.asked?.ask) ? undefined : back()
  // "좋아요 취소해", "고정 풀어, 원래대로": with the name of what was done.
  const bare = said.rest.split(/\s+/).filter((word) => !(word.length > 1 && inWords(last.said, word, lang))).join(' ')
  if (bare !== said.rest && bare && (TAKE_BACK[lang].test(close(bare, lang)) || (last.menu && TOGGLED[lang].test(close(bare, lang))))) return back()
  // "자막 끄고 원래대로": the first says how.
  const [cut] = cutsOf(said.rest).filter(({ rest }) => TAKE_BACK[lang].test(close(rest, lang)))
  if (cut) {
    const first = knows(cut.head)
    return first ? { asked: first } : back()
  }
  if (last.asked && UNDONE.has(last.asked.ask) && TO_THE_INBOX.test(said.rest)) return back()
  if (age <= NOT_AFTER_ALL_MS && NOT_AFTER_ALL[lang].test(words) && (said.marked || lang !== 'ko')) return takenBack(last)
  if (age > PUT_RIGHT_MS) return undefined
  const { asked } = last
  if (asked) {
    if (MORE[lang].test(words)) return done(further(last, said.rest))
    if (LESS[lang].test(words)) return done(less(last))
    const too = TOO[lang].findIndex((rule) => rule.test(words))
    // "너무 시끄러 좀만 줄여" is the sound, whatever was done before it.
    const about = own ? FAMILY[own.ask] : TOO_ABOUT.find(([rule]) => rule.test(words))?.[1]
    if (too >= 0 && (!about || about === FAMILY[asked.ask])) return done(other(last, too === 0 ? -1 : 1))
    if (too >= 0 && !own) return undefined
    if (asked.ask === 'volume-to') {
      const by = bySoMuch(words, lang, asked.percent)
      if (by) return done(by)
    }
    if (TOGGLES.has(asked.ask) && TOGGLED[lang].test(words)) {
      const full = inFull(said, asked)
      return done(full ?? ('on' in asked ? undefined : asked))
    }
    if (/^(?:next|previous|next-tab|previous-tab)$/.test(asked.ask) && !(/tab/.test(asked.ask) && OF_WHAT_PLAYS.test(said.rest)) && (THE_ONE_BEFORE[lang].test(words) || BESIDE[lang].some(([rule, way]) => rule.test(words) && way === (/^next/.test(asked.ask) ? -1 : 1)))) return takenBack(last)
    if (asked.ask === 'seek' && said.marked) {
      const way = OTHER_WAY[lang].findIndex((rule) => rule.test(words))
      if (way >= 0 && (way === 0) !== asked.seconds > 0) return done({ ask: 'seek', seconds: -2 * asked.seconds })
    }
    // "아니 세 번째", "no, the one below": of the list it was taken from.
    if (asked.ask === 'item' && said.marked) {
      const beside = asked.at > 0 ? BESIDE[lang].find(([rule]) => rule.test(words))?.[1] : undefined
      // Of a list, "the last one" is no song played before.
      const at = beside ? asked.at + beside : /^(?:the )?(?:(?:very )?last|bottom)(?: one)?$/.test(words) ? -1 : (own?.ask === 'item' ? own : ofFamily(inFull(said, asked), 'item'))?.at
      if (at !== undefined && at !== 0 && at !== asked.at) return last.left ? { back: true, said: NTH[lang](at) } : { asked: { ...asked, at } }
      if (at === asked.at) return undefined
    }
    // "Go back a bit" after a scroll goes up the page again; after a pause it goes back in what plays.
    if (own?.ask === 'seek' && own.seconds < 0 && !/\d/.test(said.rest) && onlyHow(said.rest, lang) && (asked.ask === 'scroll' || (asked.ask === 'seek' && asked.seconds > 0))) return done(less(last))
    // "더 크게", "아니 30": what has a meaning of its own keeps it unless it says that it goes on from there. What is only on or
    // off takes no "a bit": "Full screen", "Turn it down a bit".
    const goesOn = !own || (!TOGGLES.has(asked.ask) && onlyHow(said.rest, lang) && (said.marked || /더|좀|조금|다시|\b(?:more|bit|little|back|again|even)\b|もっと|もう|再|更|और|थोड़/i.test(said.rest)))
    const full = goesOn && (!own || FAMILY[own.ask] !== FAMILY[asked.ask]) ? inFull(said, asked) : undefined
    if (full) {
      // Ten seconds were gone forward already: "no, thirty" is twenty more.
      if (said.marked && full.ask === 'seek' && asked.ask === 'seek' && Math.sign(full.seconds) === Math.sign(asked.seconds)) return done({ ask: 'seek', seconds: full.seconds - asked.seconds })
      return done(full)
    }
  }
  // "아 그거 회의록 2로": of what was just named or looked for.
  const it = lang === 'ko' ? /^(?:그거|그건|이거|이건)\s+(.+(?:으로|로))$/.exec(said.rest)?.[1] : undefined
  if (it && last.query) return meant({ lang, marked: true, rest: it }, { ...last, asked: undefined }, age)
  if (!said.marked) return undefined
  if (own) return { asked: own }
  const name = nameIn(said)
  if (last.names) {
    // "공유 눌러 줘", "아니 설정": another control of that page, by all of its name.
    const pressed = said.rest.replace(PRESS_VERB[lang], '').trim()
    if (last.names.some((one) => justSo(one) === justSo(pressed))) return { ...(last.left ? { back: true } : {}), said: PRESS[lang](pressed) }
    const asks = namedThing(last.said)?.plays ? PLAY[lang] : OPEN[lang]
    const instead = asks(said.rest.replace(WITH_VERB[lang], ''))
    const words = namedThing(instead)?.words
    // "김치볶음밥 틀어 줘", "아니 고양이 영상": another one of those that stood there.
    if (words && !NOT_A_NAME[lang].test(said.rest) && last.names.some((one) => calledSo(words, one))) return last.left ? { back: true, said: instead } : { said: instead }
    // None of them: "아니 재즈".
    if (name && last.query) return knownTarget(name) ? undefined : { said: asks(name) }
  }
  // "아니 보사노바로": the same request with this in it.
  if (name && name !== last.query && last.query && last.said.includes(last.query) && !knownTarget(name)) {
    // "아니 유튜브에서 재즈 틀어 줘" is all of it again.
    const around = last.said.replace(last.query, ' ').split(/\s+/)
    if (!name.split(/\s+/).some((word) => word.length > 1 && around.includes(word))) return { said: last.said.replace(last.query, name) }
  }
  return name && last.opened ? { said: OPEN[lang](name) } : undefined
}
const done = (asked: Everyday | undefined): FollowUp | undefined => (asked ? { asked } : undefined)
const ofFamily = <T extends Everyday['ask']>(asked: Everyday | undefined, ask: T): Extract<Everyday, { ask: T }> | undefined => (asked?.ask === ask ? (asked as Extract<Everyday, { ask: T }>) : undefined)

// --- put right in the same breath ---

/** "볼륨 올려 아니 내려", "open the second, no wait, the third". A bare "no" is one only behind a comma: "no woman no cry" is a song. */
const PUT_RIGHT_BY: Record<Lang, RegExp> = {
  ko: /[\s,.]+(?:(?:아|어|음|앗)[\s,.]+)*(?:아니다|아니지|아니야|아냐|아니|잠깐만?|취소하고|아\s?맞다|실수)(?:[\s,.]+(?:아니다|아니지|아니야|아냐|아니|잠깐만?|그거\s?말고|그게\s?아니라|말고|그냥))*[\s,.]+/g,
  en: /(?:[\s,.;–—-]+(?:uh|um|oh|ah|er)\b)*[\s,.;–—-]+(?:no\s+wait|wait\s+no|wait|no\s+no|nah|i\s+mean(?:t)?|actually|scratch\s+that|make\s+that|sorry|or\s+rather|rather|oops|my\s+bad)\b(?:[\s,.;–—-]+(?:no|just|actually|wait|i\s+mean)\b)*[\s,.;–—-]+|[,.;–—-]+\s*(?:(?:uh|um|oh|ah)[\s,]+)?no\b[\s,.;–—-]+/gi,
  ja: /[、,。\s]*(?:(?:あ+|えっと)[、,っー\s]*)?(?:いや(?:いや)?|じゃなくて|ではなくて?|違う|ちがう|違った|やっぱり?|間違えた|ごめん)[、,。\s]*/g,
  zh: /[，,。\s]+(?:哦|啊|呃)?(?:不对不对|不对|不是不是|不是|不不|错了|搞错了|说错了|等等|算了|我是说)[，,。\s]+/g,
  hi: /[,।\s]+(?:(?:अरे|ओह)[,\s]+)?(?:नहीं[,\s]+नहीं|नहीं(?=[,।]|\s(?!है|हो|कर))|मतलब(?:\s+नहीं)?|सॉरी|रुको)[,।\s]+(?:बस\s)?/g
}
/** Only a breath: enough where one number, place or way follows the other ("볼륨 이십으로 아 삼십으로"). */
const BREATH: Record<Lang, RegExp> = {
  ko: /[\s,.]+(?:아|어|음)[\s,.]+/g, en: /[\s,.]+(?:uh|um|er|oh|no)[\s,.]+/gi, ja: /[、,。\s]*(?:あ|えっと)[、,\s]+/g, zh: /[，,。\s]+(?:啊|呃|哦)[，,\s]*/g, hi: /[,।\s]+(?:अरे|ओह)[,\s]+/g
}
const CLOSED = new Set<Family | undefined>(['sound', 'light', 'size', 'place', 'speed', 'time', 'item', 'tab', 'captions', 'screen'])
/** What acts on whatever is chosen: said alone it has lost what it was to be done to. */
const ON_WHAT_IS_CHOSEN = new Set<Everyday['ask']>(['format', 'heading', 'checklist', 'copy', 'paste', 'trash', 'duplicate', 'archive', 'rename', 'comment-line', 'like'])

/** What was meant, when what was said first was not done yet. */
function insteadOf(said: Said, asked: Everyday): Everyday | undefined {
  const own = knows(said.rest)
  if (asked.ask === 'item') {
    const beside = asked.at > 0 ? BESIDE[said.lang].find(([rule]) => rule.test(close(said.rest, said.lang)))?.[1] : undefined
    const at = beside ? asked.at + beside : (own?.ask === 'item' ? own : ofFamily(inFull(said, asked), 'item'))?.at
    if (at) return { ...asked, at }
  }
  if (own && FAMILY[own.ask] === FAMILY[asked.ask]) return own
  if (asked.ask === 'seek') {
    const way = OTHER_WAY[said.lang].findIndex((rule) => rule.test(close(said.rest, said.lang)))
    if (way >= 0) return { ask: 'seek', seconds: (way === 0 ? 1 : -1) * Math.abs(asked.seconds) }
  }
  return inFull(said, asked) ?? own
}

/** Behind these a name begins: "유튜브에서 …", "play …", "搜索…". */
const UP_TO: Record<Lang, RegExp> = {
  ko: /^(?:.*(?:에서|에다가?|에|를|을|으로|로|하고|[가-힣]고|서|랑|에게|한테)\s+)?/s,
  en: /^(?:.*\b(?:play|open|search(?:\s+for)?|find|look\s+up|go|to|in|on|at|for|from|with|and|the|a|an|my)\s+)?/is,
  ja: /^(?:.*(?:[でにをはへ、]|から|まで))?/s,
  zh: /^(?:.*(?:播放|打开|点开|搜索|搜一下|搜|找|放|看|听|点|切到|去|到))?/s,
  hi: /^(?:.*\s(?:में|पर|को|से|और)\s)?/s
}
const ORDINAL = /(?:첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d{1,2})\s?번\s?째|\b(?:the\s+)?(?:first|second|third|fourth|fifth|sixth|last|\d{1,2}(?:st|nd|rd|th))\b|[\d一二三四五六七八九十]+(?:番目|つ目)|第\s?[\d一二两三四五六七八九十]+\s?[个個]|(?:पहल|दूसर|तीसर|चौथ)[ाेी]/i

/** What was said up to where it was put right, with what is meant in place of its end: the most of it kept first. */
function cutBacks(first: string, meant: string, lang: Lang): string[] {
  const joint = lang === 'ja' || lang === 'zh' ? '' : ' '
  const made: string[] = []
  const upTo = (at: number): void => void made.push(`${first.slice(0, at).trimEnd()}${joint}${meant}`.trim())
  const [old, now] = [ORDINAL.exec(first), ORDINAL.exec(meant)]
  if (old && now && now.index < 6) upTo(old.index)
  // "to the desktop, nah, to the Pictures folder", "유튜브에서 …": from the same word on.
  const begins = lang === 'en' ? /^\S+/.exec(meant)?.[0] : lang === 'ko' || lang === 'hi' ? /^\S{2,}/.exec(meant)?.[0] : undefined
  const again = begins ? ` ${first} `.toLowerCase().lastIndexOf(` ${begins.toLowerCase()} `) : -1
  if (again >= 0) upTo(again)
  const kept = UP_TO[lang].exec(first)?.[0] ?? ''
  // "搜索猫，不对，搜索狗": the verb is said again.
  const verb = joint ? '' : (/(?:播放|打开|点开|搜索|搜一下|搜|找|放|看|听|点)$/.exec(kept)?.[0] ?? '')
  if (kept && kept.length < first.length) upTo(verb && meant.startsWith(verb) ? kept.length - verb.length : kept.length)
  return made
}

/**
 * Said, and put right before the sentence was over: what is meant, when the rules know it. `way` tells whether they do, and
 * what is looked for in it. The brain gets everything else as it was said.
 */
export function repaired(text: string, way: (said: string) => string | boolean): FollowUp | undefined {
  const said = withoutRemarks(text).replace(PLAIN_END, '')
  const lang = langOf(said)
  const strong = [...said.matchAll(PUT_RIGHT_BY[lang])].at(-1)
  const found = strong ?? [...said.matchAll(BREATH[lang])].at(-1)
  if (!found || found.index < 2) return undefined
  const first = said.slice(0, found.index).replace(/^.*[,，、.]\s*(?=.*\S{2})/s, (head) => (PUT_RIGHT_BY[lang].test(head) ? '' : head)).trim()
  PUT_RIGHT_BY[lang].lastIndex = 0
  const { rest } = opened(said.slice(found.index + found[0].length))
  // "사랑이 아니 라고 말하지 마": a name with a "no" in it.
  if (!first || !rest || /^이?(?:라고|라는|란|라도|면)(?:\s|$)/.test(rest)) return undefined
  const asked = knows(first)
  if (asked) {
    const instead = insteadOf({ lang, marked: true, rest }, asked)
    if (instead && (strong || (CLOSED.has(FAMILY[asked.ask]) && FAMILY[instead.ask] === FAMILY[asked.ask]))) return { asked: instead }
  }
  if (!strong) return undefined
  const query = way(first)
  const alone = knows(rest)
  // "… 아니 첫 번째 거 틀어 줘" is no other thing to look for, though there is no list yet.
  const name = typeof query === 'string' && first.includes(query) && !alone && !way(rest) ? nameIn({ lang, marked: true, rest }) : undefined
  for (const words of [...(name ? [first.replace(query as string, name)] : []), ...cutBacks(first, rest, lang), ...(alone && !asked && ON_WHAT_IS_CHOSEN.has(alone.ask) && alone.ask !== 'like' ? [] : [rest])]) if (way(words)) return { said: words }
  return undefined
}
