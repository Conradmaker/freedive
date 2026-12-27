// "유튜브 열어 줘 빨리", "go ahead and open YouTube for me", "快点把声音调小一点": how soon, how kindly and whether one may ask
// changes nothing about what is asked. Of 75 everyday requests said that way the rules knew 31; the others took a brain, 1.3 s
// and more each (TASK-97). Only for a request no rule knows as it was said: in "play Apocalypse Now" the last word is the film's.

import { knownTarget } from './known-names'

const KO_SOON = '(?:빨리|얼른|어서|당장|지금(?:\\s?(?:바로|당장|빨리|얼른))?)'
const EN_SOON = "(?:right\\s+(?:now|away)|real\\s+quick(?:ly)?|quickly|quick|asap|now|already)"
const EN_ASKS =
  "(?:for\\s+me|please(?:\\s+and\\s+thank\\s+you)?|thanks(?:\\s+(?:a\\s+lot|so\\s+much|a\\s+bunch))?|thank\\s+you(?:\\s+(?:so|very)\\s+much)?|cheers|much\\s+appreciated|(?:would|will|could|can)\\s+you|(?:would|will)\\s+ya|if\\s+you\\s+(?:can|could|would|don'?t\\s+mind)|if\\s+possible|when\\s+you\\s+(?:can|get\\s+a\\s+chance|have\\s+a\\s+(?:sec(?:ond)?|moment|minute))|for\\s+(?:a|one)\\s+(?:sec(?:ond)?|moment|minute|bit|while)|for\\s+now|ok(?:ay)?|alright|(?<!\\b(?:click|tap|press|hit)\\s(?:(?:on\\s)?(?:it|this|that)\\s)?)again|instead|as\\s+well|this\\s+time|i\\s+(?:guess|think)|actually|(?<!\\bthe\\s)first|(?<!\\b(?:back|by|until|since|and)\\s)then|(?<!\\b(?:is|are|way|bit|far|me|it's|that's)\\s)too)"
const JA_SOON = '(?:今すぐ(?:に)?|すぐに|急いで|早く|はやく)'
const ZH_SOON = '(?:快一?点儿?|赶紧|赶快|马上|立刻|立即|现在|快(?![进進退速捷递遞]))'
const HI_SOON = '(?:जल्दी(?:\\s+से)?|फटाफट|अभी|तुरंत|फ़ौरन|फौरन)'
const HI_KIND = '(?:प्लीज़|प्लीज|कृपया|ज़रा|जरा)'

/**
 * "오케이 그럼 이제", "alright, so", "えっと", "那就": said to get going, to think, or about what was just done. Such words beside 108
 * everyday requests, 14,239 ways to say them, kept 7,333 from being known, and a brain was asked for each (TASK-100). A word that may
 * as well be a part of what is asked for ("바로 가기", "네 번째", "마지막으로 본 영상") is one only where it can not be.
 */
const KO_OPENS =
  '(?:음+|어+|아+|에+|흠+|오+(?!\\s?(?:분|초|배|번|단계|페이지|퍼센트|시|칸|줄|점|십|백))|저기요?|있잖아요?|자|근데|그런데|그럼|그러면은?|그러니까|그니까|이제|일단은?|우선은?|먼저|오케이|오키|오케|좋아요?|좋네요?|좋다|굿|나이스|응+|넵|네(?!\\s?(?:번|개|시|배|칸|명|단계|페이지))|예|그래요?|알(?:았|겠)어요?|(?:그건?\\s)?됐고|(?:아\\s)?맞다|(?:아\\s)?참|그냥|야|잠깐만?요?|잠시만요?|(?:그\\s)?뭐(?:냐|더라|랄까)|(?:헤이\\s)?프리다이브(?:야)?|이번(?:에는|엔|에(?!\\s?(?:나온|올라온|산|본|새로)))|이왕이면|되도록|(?:괜찮으|가능하|시간\\s?(?:되|나|있으))(?:시)?면|제발|혹시|미안한데|미안하지만|죄송한데|부탁인데|고마워요?|고맙습니다|감사합니다|바로(?!\\s?(?:가기|옆|밑|위|아래|앞|뒤|전|다음))|한\\s?번(?!\\s?(?:더|만|째))|(?:다시|또|이어서)(?=\\s(?!(?:좀\\s)?(?:틀|재생|들려|보여|보|켜|꺼|해|하|검색|찾|말|읽|시작|감|돌|가|와|한|처음|불러|올려|내려|줄여|키워))\\S+\\s\\S)|(?:다음으로|마지막으로|끝으로)(?!\\s?(?:본|봤|들은|열|쓴|산|간|저장|가|넘|이동|스킵|바꿔))|여기서(?!.*(?:검색|찾아|쳐)))'
/** What is done here, by the word that asks for it. */
const EN_DO =
  "(?:open|play|go|turn|scroll|search|show|close|pause|resume|mute|unmute|skip|sort|zoom|switch|refresh|reload|find|look|click|press|tap|hit|select|choose|pick|start|stop|make|put|take|bring|pull|launch|watch|listen|read|type|write|copy|paste|save|add|create|move|jump|dim|brighten|raise|lower|crank|set|change|enter|exit|leave|minimi[sz]e|maximi[sz]e|hide|quit|bookmark|undo|redo|rewind|fast|give|get|check|filter|share|print|rename)\\b\\s+(?=\\S)"
const EN_OPENS =
  "(?:um+|uh+m*|er+m*|ugh+|oops|bruh|bra(?=,)|bro|dude|man(?=[\\s,]+(?:can|could|please|just|turn|go|skip|pause|mute|close|open|scroll)\\b)|gosh|jeez|damn|nah|hmm+|mm+|ah+|oh+|ok(?:ay)?|okey|kay|alright|all\\s+right|so|well|now|then|hey|hi|hello|yo|yeah|yep|yup|yes|please|kindly|just|simply|maybe|perhaps|actually|basically|also|and|sorry|anyways?|by\\s+the\\s+way|for\\s+now|(?:one|another)\\s+(?:more|last)\\s+thing|if\\s+(?:you\\s+(?:can|could|would|don'?t\\s+mind)|(?:it'?s\\s+)?possible)|when\\s+you\\s+(?:can|get\\s+a\\s+chance)|(?:hold|hang)\\s+on(?:\\s+a\\s+sec(?:ond)?)?|wait(?:\\s+a\\s+sec(?:ond)?)?|freedive|you\\s+know\\s+what|let'?s\\s+see|thanks(?:\\s+a\\s+lot|\\s+so\\s+much)?|thank\\s+you(?:\\s+(?:so|very)\\s+much)?|quickly|real\\s+quick|quick|good\\s+(?:morning|afternoon|evening)|(?:good|great|nice)\\s+(?:job|work|stuff|one))"
/** "Great, …", "next, …": before something to do, or a pause; "nice song" and "next video" are something else. */
const EN_PRAISE = "(?:great|good|cool|perfect|nice|awesome|excellent|wonderful|lovely|sweet|fine|sure|right(?!\\s+click)|next(?:\\s+up)?|first(?:ly|\\s+of\\s+all)?|finally|lastly|try\\s+(?:to|and)|like)"
/** Before a pause, or a word that is written in other letters: not in "うんちく", "まずい", "はいる". */
const JA_APART = '(?=[、。,\\s…！!]|[一-鿿ァ-ヶA-Za-z\\d]|この(?:ウィンドウ|タブ|ページ|動画|画面|曲))'
const JA_OPENS = `(?:さっきの(?:とこ(?:ろ)?|場面|シーン)(?:まで|に|へ)?(?=[\\d一二三五十]+\\s*(?:秒|分))|え[ーえ]*っ?と[ーぉ]?|んー+|んと|あの[ーぅう]+|あの(?=[、。,\\s…]|音|字幕|全画面|画面を|下に|上に|止め|戻|次の|最初の|この|新しい(?:タブ|ウィンドウ)|一番[上下]|コメント|更新|再読み|ミュート|[安高]い順|\\d)|(?:う[ーう]*ん|はい|よし|まず(?:は)?|あと(?:は)?|じゃ|ねえ?|ねぇ|ほら|さあ|さて|まあ|ええ|えー|あっ?|おっ?|今(?=[、。,\\s]))${JA_APART}|それじゃあ?|それでは|じゃあ|では|そしたら|そうしたら|それなら|だったら|とりあえず|ひとまず|一旦|いったん|ちょっと(?!前|後|先|待|だけ|ずつ|大き|小さ|明る|暗|上|下|速|遅|早|戻|進)|次[には](?!く)|今度[はも]|最後に|ついでに|それから|そして|やっぱり?|なんか|すみません(?:が|けど)?|すいません|申し訳ないけど|悪いけど|ごめんね?|オッケー|オーケー|OK|いいね|いいよ|よーし|ありがとう(?:ございます)?|あ、?そうだ|そうだ|できれば|できたら|よかったら|よければ|可能なら|フリーダイブ|早速|さっそく|もう一[回度](?!再生|流|かけ|見|聞|言|検索|やっ))`
/** How a request begins in Chinese: what stands before it is no part of it. */
const ZH_BEGINS = '(?=[，,。、\\s]|把|将|將|打开|打開|关|關|播放|放(?=[第首一点點個个])|暂停|暫停|继续|停|快进|快退|返回|回到|全屏|静音|靜音|取消|往|向|搜|刷新|切|按|点[开击第]|點[開擊第]|选|声音|聲音|音量|字幕|屏幕|亮度|第|下一|上一|截|复制|粘贴|保存|撤销|滚动|翻|换|显示|隐藏|放大|缩小|\\d|帮|幫|请|請|麻烦|再|先|就|现在|直接|那|然后|看看|看一下|[A-Za-z])'
const ZH_OPENS = `(?:(?:嗯+|呃+|额+|啊+|哦+|噢|喔|诶|欸|哎|喂|嘿|好(?:的|吧|了|嘞|啦|呀)?|行(?:吧|了)?|对了?|可以了?|不错|谢谢[你您啦了]?|謝謝|那(?:么|就|个|個)?|然后|接着|接下来|首先|最后|这次|这回|顺便|直接|要不然?|话说|其实|没事|OK|ok|再(?!.*[遍次])|先|就)${ZH_BEGINS})`
const HI_OPENS =
  '(?:अच्छा|ठीक\\s+है|ओके|अब|तो|बस|सुनो|फिर(?!\\s+से\\s+(?:चला|बजा|लगा|दिखा|शुरू|सुना))(?:\\s+से)?|और|अरे|ओह|ओहो|हम्म*|उम्म*|यार|हाँ|हां|जी|भाई|चलो|देखो|वैसे|एक\\s+बार(?!\\s+(?:फिर|और))|एक\\s+काम\\s+करो|अगर\\s+हो\\s+सके|शुक्रिया|धन्यवाद|थैंक\\s?यू|बढ़िया|इस\\s+बार|आख़?िर\\s+में|पहले(?!\\s+(?:वाल|से|जैसा))|फ्रीडाइव)'

/**
 * "그리고 재즈 검색해 줘", said behind a pause: it goes on from what was asked before, and "그리고" was looked up with it. Not
 * "그리고 아무도 없었다 검색해 줘", which is the name of a book.
 */
const JOINT =
  /^(?:아\s)?(?:(?:그리고|그러고)(?:\s?나서)?|그런\s?다음(?:에)?|그\s?다음(?:에|엔)|그\s?담(?:에|엔)|그\s?뒤에|하고)[\s,]+(?!\S.*다\s\S+(?:\s\S{1,3})?$)|^(?:and\s+then|and\s+also|and|then|also|after\s+that)[\s,]+(?=\S)|^(?:それから|そして|次に|その(?:次|後|あと)(?:に|で)?|あと(?:は|、))[、\s]*(?![^をと]*[るたくう]を(?:検索|再生|流し|かけ|探し|調べ))|^(?:然后|然後|接着|接著|之后|之後|还有|還有)[，,\s]*|^(?:और\s+फिर|उसके\s+बाद|इसके\s+बाद)[\s,]+/i
export const withoutJoint = (said: string): string => said.trim().replace(JOINT, '')

/** "그 소리 줄여 줘": looked for a word. "그 영상 틀어 줘", "그 노래" point at one. */
const KO_SEARCHED =
  /^(?:그|저)[\s,.…]+(?=(?:소리|볼륨|음량|음소거|자막|전체\s?화면|화면\s?(?:밝기|좀|더|키|크|작|줄)|밝기|(?:이|저)?\s?(?:창|탭)|새\s?(?:탭|창)|맨|아래|위로|밑으로|뒤로|앞으로|다음|이전|첫|두|세|네|마지막|\d+\S*|배속|속도|댓글|새로\s?고침|낮은|높은|가격|멈춰|정지|저기요?)(?:\s|$|[을를은는이가도로에으]))/
const KO_VERB = '(?:열어|켜|꺼|틀어|닫아|내려|올려|줄여|키워|낮춰|높여|눌러|보여|찾아|띄워|넘겨|넘어가|돌아가|바꿔|멈춰|가|[가-힣]{0,4}해)'
/** "틀어 줘 첫 번째 거", "열어 줘 유튜브": the verb first, and then what. Not two requests, "꺼 줘 소리 줄여 줘". */
const KO_TURNED = new RegExp(`^((?:좀\\s)?${KO_VERB}\\s?(?:줘요?|주세요|줄래요?|봐))[\\s,.…]+(\\S.{0,30})$`)
const KO_ANOTHER = /(?<!(?:^|\s)(?:화면|문서|라면|냉면|광고|창고|재고|바다|순서|이력서|보고서|계약서|견적서|설명서))(?:줘요?|주세요|줄래요?|봐요?|해요?|하자|[가-힣]어라?|라고?|[가-힣]다|네요?|지요?|까요?|[가-힣]고|[가-힣]서|[가-힣]면|데요?|거든요?|거야)$/
const JA_TURNED = /^((?:開い|つけ|消し|止め|流し|再生し|閉じ|見せ|下げ|上げ|検索し|調べ|探し|戻っ|進め|更新し|スクロールし|表示し|小さくし|大きくし)て(?:くれる?|ください|ね|よ)?)[、,。\s]+(.{1,20}?)を?$/
const turned = (said: string): string =>
  said
    .replace(KO_TURNED, (whole, verb: string, what: string) => (KO_ANOTHER.test(what) ? whole : `${what} ${verb}`))
    // "자막 켜 줘 다시", never "틀어 줘 다시" without its own meaning.
    .replace(/^(.*\S\s?(?:줘요?|주세요|줄래요?|봐))\s+(다시|또)$/, '$2 $1')
    .replace(JA_TURNED, (whole, verb: string, what: string) => (/[てで]$/.test(what) ? whole : `${what}${verb}`))

const KO_FRONT = `(?:${KO_OPENS}|${KO_SOON})[\\s,.…!~]+`
const EN_FRONT = `(?:${EN_OPENS}[\\s,.!…]+|${EN_PRAISE}(?:[,.!…]+\\s*|\\s+(?=(?:${EN_DO}|now|so|then|and|let'?s|can|could|please|just|okay|ok)\\b)))`

/** Before the request, behind it, and right before its verb. */
const HUNG_ON: ReadonlyArray<readonly [RegExp, string]> = (
  [
    [JOINT, ''],
    [new RegExp(`^(?:${KO_FRONT})+(?=\\S)`), ''],
    [KO_SEARCHED, ''],
    [new RegExp(`[\\s,.…]+(?:${KO_SOON}|바로|제발|좀|고마워요?|고맙습니다|감사합니다|감사해요?|땡큐|부탁(?:해요?|드려요|드립니다|이야)?|알았지|알겠지|응|어|야|그냥|이제|일단은?|한\\s?번|그럼|먼저|빨랑|진짜|오케이|이번에?[는엔]|아무튼)[.!~?？]*$`), ''],
    [new RegExp(`(?<=\\S)\\s+(?:${KO_SOON}|바로|한\\s?번만?|그냥|이제|일단|그|음+|어+|좀|다시(?!\\s(?:틀|재생|보여|들려|검색|찾)))\\s+(?=(?:열|켜|꺼|실행|띄|들어가|보여|눌러|닫|틀|검색|찾|내려|올려|줄여|키워|낮춰|높여|멈|정지|정렬|넘겨|바꿔|가\\s|해)\\S*(?:\\s\\S{1,4}){0,2}$)`), ' '],
    [/\s*(?:달라(?:고요?|구요?|니까요?|는데요?)|주면\s?(?:좋겠\S*|안\s?(?:돼|될까|되나|되겠니)요?|고맙겠\S*|돼요?)|줬으면\s?(?:좋겠\S*|해요?|하는데요?)|주시면\s?(?:좋겠\S*|감사하겠\S*|고맙겠\S*|돼요?)|주렴|주겠나|주라고요?)\s*[?？.!]*$/, ' 줘'],

    [new RegExp(`^(?:${EN_FRONT})+(?=\\S)`, 'i'), ''],
    [/^do\s+me\s+a\s+favou?r[\s,]+(?:and\s+)?/i, ''],
    [/^(?:go\s+ahead\s+and|let'?s|let\s+(?:us|me)|(?:i'?d|i\s+would)\s+(?:like|love)\s+(?:you\s+)?to|i\s+(?:want|need)\s+(?:you\s+)?to|i\s+wanna|help\s+me(?:\s+to)?)\s+/i, ''],
    [/^(?:do\s+you\s+think\s+(?:you|we)\s+(?:can|could)|(?:would|are)\s+you\s+(?:be\s+)?able\s+to|(?:would\s+it\s+be|is\s+it)\s+possible\s+(?:for\s+you\s+)?to|(?:i\s+was\s+wondering|i\s+wonder)\s+if\s+you\s+(?:can|could)|any\s+chance\s+you\s+(?:can|could)|(?:it\s+would\s+be|it'?d\s+be)\s+(?:great|nice|good)\s+if\s+you\s+(?:could|would)|would\s+you\s+kindly)\s+/i, ''],
    [/^(?:would|do)\s+you\s+mind\s+(?=\w+ing\b)/i, 'ing:'],
    [/^(?:can|could|would|will)\s+(?:you|we|i)\s+/i, ''],
    [/[\s,]+(?:um+|uh+m*|er+m*|hmm+)(?=[\s,])/gi, ''],
    [new RegExp(`[\\s,]+(?:${EN_SOON}|${EN_ASKS})[.!?]*$`, 'i'), ''],
    [/(?<=\b(?:it|that|this|one|down|up|off|on|back|in|out|page|screen|tab|window|video|captions|subtitles|top|bottom|comments|volume|seconds|minutes|low|high|\dx?))\s+(?:yeah|man|dude|bro|bruh|buddy|mate|pal)[.!?]*$|(?<=^(?:open|close|launch)\s+\S+)\s+(?:yeah|dude|bro|buddy|mate|pal)[.!?]*$|[\s]*,\s*(?:yeah|yes|man|dude|bro|buddy|mate|pal|right|huh|eh)[.!?]*$/i, ''],

    [new RegExp(`^(?:(?:${JA_OPENS}|${JA_SOON}|お願い(?:だから)?)[、,。\\s…！!]*)+(?=\\S)`), ''],
    [new RegExp(`[、,。\\s]*(?:${JA_SOON}|お願い(?:します|だから)?|頼む(?:よ|わ)?|よろしく(?:ね)?|ありがとう?(?:ございます)?|(?<=[てで][、,\\s]*)もう一[回度])[。.!！]*$`), ''],
    [new RegExp(`(?<=[をはにで\\s、])(?:${JA_SOON}|ちょっと|とりあえず|一旦|いったん)[、\\s]*(?=\\S)`), ''],
    [/(?<=[てで])(?:くんない|くれ(?:る|ない|ます|ません)?|もらえ(?:る|ない|ます|ません)|もらって(?:も)?(?:いい|よろしい)(?:です)?|いただけ(?:る|ない|ます|ません)|ほしい(?:です|んだけど|んですけど|な)?|ちょうだい)(?:か(?:な)?|かしら)?[?？。]*$/, ''],
    [/(?<=[てで])(?:(?:おいて|みて)?(?:ね[えぇー]?|よ[おぉー]?|な[あぁー]?)*|[、,\s]*(?:今|とりあえず|一旦|いったん|先に|ちょっと|まず))[。.!！]*$/, ''],

    [new RegExp(`^(?:(?:${ZH_OPENS}|${ZH_SOON}|能不能|能否|能(?=[帮幫给給])|可不可以|可以|麻烦(?:你|您)?|劳驾|请|你|帮(?:我|忙)|给我)[，,。、\\s]*)+(?=\\S{2})`), ''],
    [new RegExp(`[，,。\\s]*(?:${ZH_SOON}|谢谢(?:你|您|啦|了)?|多谢|辛苦了|好吗|好不好|好么|行吗|行不行|可以吗|可以么|拜托(?:了)?|麻烦(?:你|您)?了?|就[行好]了?|赶紧的|慢慢来|别着急|不着急|不急|谢啦|谢了|感谢|吧|呗|啊|嘛|哈|呀|哦|啦|哎|唉|呃|嗯|诶|先)[?？。!！]*$`), ''],
    [/^(?:你)?(?:能|可以|可不可以|能不能)(?=\S{3,}吗[?？]*$)(.+)吗[?？]*$/, '$1'],
    [/(?<=^(?:打开|打開|关掉|關掉|关闭|暂停|播放))一下(?=\S)|(?<=\S{2})一下$/, ''],

    [new RegExp(`^(?:(?:${HI_OPENS}|${HI_SOON}|${HI_KIND}|क्या\\s+(?:तुम|आप))[\\s,।]+)+(?=\\S)`), ''],
    [new RegExp(`[\\s,]+(?:${HI_SOON}|${HI_KIND}|शुक्रिया|धन्यवाद|थैंक\\s?यू|यार|भाई|भई|बस|हाँ|हां|ना|जी|तो|अब|एक\\s+बार|फिर\\s+से|दोबारा|ठीक\\s+है|पहले|ओके|अच्छा)[.!?।]*$`), ''],
    [/कर\s+सकते\s+(?:हो|हैं)(?:\s+क्या)?[?।.]*$/, 'करो'],
    [/(\S*[^\sा-ौ])\s+सकते\s+(?:हो|हैं)(?:\s+क्या)?[?।.]*$/, '$1ो'],
    [/(?<=\S)ना(?:\s+है)?[।.]*$/, 'ो']
  ] as const
).map(([hung, instead]) => [new RegExp(hung.source.normalize('NFC'), hung.flags), instead] as const)

/** "turning" in "would you mind turning it down": the verbs of short requests that lose a letter with their "-ing". */
const LOSES_E = /^(?:clos|mut|unmut|paus|mak|sav|mov|tak|chang|resum|delet|minimiz|maximiz|bookmark)$/
const plainVerb = (word: string): string => {
  const stem = word.replace(/ing$/i, '')
  if (/^bookmark$/i.test(stem)) return stem
  if (LOSES_E.test(stem.toLowerCase())) return `${stem}e`
  return /([bcdfgkmnprt])\1$/i.test(stem) ? stem.slice(0, -1) : stem
}

/** The request without what is only hung onto it; undefined when nothing is, or nothing else is left. `side`: only before it, or only behind. */
export function withoutHungOn(said: string, side?: 'before' | 'behind'): string | undefined {
  const whole = said.trim().normalize('NFC').replace(/’/g, "'")
  let words = whole
  for (let round = 0; round < 5; round += 1) {
    const before = words
    for (const [hung, instead] of HUNG_ON) {
      if (side && hung.source.startsWith('^') !== (side === 'before')) continue
      const next = words.replace(hung, instead).trim()
      if ((next.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2) words = next.replace(/^ing:(\w+)/, (_, verb: string) => plainVerb(verb))
    }
    // "그 유튜브 열어 줘": a name was looked for, and here it is.
    words = turned(side === 'behind' ? words : words.replace(/^(?:그|저)[\s,.…]+(?=(\S+))/, (found: string, name: string) => (knownTarget(name) ? '' : found)))
    if (words === before) break
  }
  return words === whole ? undefined : words
}
