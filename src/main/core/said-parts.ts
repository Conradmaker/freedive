// "고양이 영상 검색해서 첫 번째 거 틀고 전체 화면으로 해줘": where such a request can be cut. The first part comes as a request
// of its own ("고양이 영상 검색해"), the rest in the person's words. Whether a cut is right is for the caller to see: the
// first part has to be something that is known how to do.

import { withoutHungOn } from './hung-on'
import { withoutTold } from './told-behind'

export interface Cut {
  head: string
  rest: string
}

/** How a verb that goes on ("누르고", "누른 다음") ends when it is all that is said. */
const KO_VERBS: Record<string, string> = {
  하: '해', 누르: '눌러', 열: '열어', 켜: '켜', 키: '켜', 끄: '꺼', 닫: '닫아', 내리: '내려', 올리: '올려', 줄이: '줄여', 키우: '키워', 높이: '높여', 낮추: '낮춰',
  멈추: '멈춰', 세우: '세워', 넘기: '넘겨', 넘어가: '넘어가', 돌리: '돌려', 틀: '틀어', 가: '가', 들어가: '들어가', 돌아가: '돌아가', 찾: '찾아', 고르: '골라', 바꾸: '바꿔', 띄우: '띄워',
  만들: '만들어', 적: '적어', 쓰: '써', 지우: '지워', 넣: '넣어', 담: '담아', 보내: '보내', 붙이: '붙여', 치: '쳐', 옮기: '옮겨', 접: '접어', 펼치: '펼쳐', 감: '감아', 자르: '잘라',
  늘리: '늘려', 치우: '치워', 풀: '풀어', 걸: '걸어', 맞추: '맞춰', 뽑: '뽑아', 남기: '남겨', 되돌리: '되돌려', 숨기: '숨겨', 두: '둬', 놓: '놔', 버리: '버려', 주: '줘', 건너뛰: '건너뛰어',
  스킵하: '스킵해', 잡: '잡아', 묶: '묶어', 채우: '채워', 보이: '보여', 확대하: '확대해', 떼: '떼', 빼: '빼'
}
/** "누른 다음에", "연 뒤에": the same verbs with what follows them in time. */
const KO_DONE: Record<string, string> = {
  한: '해', 누른: '눌러', 연: '열어', 켠: '켜', 킨: '켜', 끈: '꺼', 닫은: '닫아', 내린: '내려', 올린: '올려', 줄인: '줄여', 키운: '키워', 높인: '높여', 낮춘: '낮춰', 멈춘: '멈춰', 세운: '세워',
  넘긴: '넘겨', 돌린: '돌려', 튼: '틀어', 간: '가', 찾은: '찾아', 고른: '골라', 바꾼: '바꿔', 띄운: '띄워', 만든: '만들어', 적은: '적어', 쓴: '써', 지운: '지워', 넣은: '넣어', 담은: '담아', 보낸: '보내'
}
const longestFirst = (words: Record<string, string>): string => Object.keys(words).sort((a, b) => b.length - a.length).join('|')
const KO_GO = new RegExp(`(${longestFirst(KO_VERBS)})(?:시)?고(?:\\s?나서|서|요)?(?=[\\s,])`, 'g')
/** "눌러주시고요", "눌러주고", "해가지고", "복사해다가", "올라갔다가", and in the south "눌러가". */
const KO_SAID = [...new Set(Object.values(KO_VERBS))].sort((a, b) => b.length - a.length)
const KO_MORE = new RegExp(`(${KO_SAID.join('|')})\\s?(?:주시고요?|주고요?|놓고요?|두고요?|버리고요?|가지고(?:요|는)?|다가|다(?!\\s?(?:보|가\\s)))(?=[\\s,])`, 'g')
const KO_BACK = /(들어|넘어|돌아|내려|올라|나|위로|아래로|맨\s?위로|맨\s?아래로)\s?갔다가?(?=[\s,])/g
const KO_SOUTH = /(눌러|바꿔|골라|검색해|복사해|틀어|꺼)가(?=\s)/g
const KO_THEN = new RegExp(`(${longestFirst(KO_DONE)})\\s?(?:다음|뒤|후|담)(?:에|에는)?(?=[\\s,])`, 'g')
/** "검색해서", "눌러서", "들어가서"; never "유튜브에서", "보면서". */
const KO_SO = /(?<=[해러려라워춰겨켜꺼쳐아어여써둬놔내가와뛰])서(?=[\s,])/g
/** "크기 큰 거부터 보여줘 그리고 …", "소리 줄여줘 그다음에 …". */
const KO_AND = /(?<=[가-힣])[\s,.]+(?:그리고(?:\s*나서)?|그러고\s*(?:나서|나면)?|그런\s*(?:다음|뒤)에?|그\s?(?:다음|담)에?(?:는)?|이어서)[\s,]+/g
/** Two requests in one breath: "소리 줄여줘 화면도 키워줘", "정렬해줘, 두 번째 거 열어줘". */
const KO_ASKED = /(?<=(?:줘요?|주세요|주라|줄래요?|해라|봐라?|봐줘))[\s,.]+/g
const KO_COMMA = /,\s*/g
/** Something to do, up to where the next part begins: "퀸 사이즈로" after "찾아봐" only adds to it. */
const KO_DEED =
  /(?:줘|주세요|주라|줄래|하자|해라?|[해줘봐려]요|봐|보자|놔|둬|[가-힣](?:어|아|여|려|러|워|춰|겨|켜|꺼|쳐|워라|봐라)(?:라|요)?|[가-힣]고|[가-힣]서|[은는한간]\s?(?:다음|뒤|후)에?)(?=[\s,.!]|$)|번째|첫|마지막|맨\s?(?:위|앞|아래|밑)|전체\s?화면|\d\s?페이지|[순탭]으?로|부터/
/** The verb says how, not what next: "켜고 있어", "보고 싶어", "검색하고 싶은데". */
const KO_NO_DEED = /^(?:싶|있(?:어|는|나|니|었|습|지|을|던)|나니|나면|보니|보면|봤|났|난\s|계(?:세요|시)|말고|해$|(?:봐|봐봐|봐요|봐라|봐줘요?|줘\s?봐|줘요?|주라|놔|둬|버려)$)/
const KO_ONWARD = /^(?:[\s,.]|(?:그리고|그러고\s*(?:나서)?|그런\s*(?:다음|뒤)에?|그\s?(?:다음|담)에?(?:는)?|이어서|바로|이제|그럼)(?=[\s,]))+/

const JA_TE = /(?<=(?:(?<![しれ\u30a1-\u30f6ー])っ|(?:ググ|サボ|バズ)っ|し|い|き|ん|り|え|け|げ|せ|て|め|べ|れ|ね))[てで](?:から)?(?!(?:何|なに|誰|だれ|どう|どこ|いう|言|書|英語|日本語|意味|入力|打っ|伝え|送っ)|[くい]る|ください|下さい|くれ|もら|ほしい|欲しい|いただ|おい|おく|み[てる]|し[まる]|い[てた]|る|た|も|は|ね|よ|[、,\s]*$)[、,\s]*(?:それから|そのあと|その後|あと|次に)?[、,\s]*/g
const JA_THEN = /[、,\s]*(?:それから|そのあと|その後)[、,\s]*/g

const ZH_THEN = /[，,、\s]*(?:然后|然後|接着|之后|之後|再|并且|並且|顺便|順便|完了)[，,\s]*|[，,。]\s*/g
/** Run together with no word between: "搜红烧肉怎么做点第一个", "搜一下蓝牙耳机价格从低到高第三个点进去". */
const ZH_NEXT = /(?=(?:点开|点击|点进|点|打开|播放|放)第[一二两三四五六七八九十\d]+[个條条]|点(?:最上面|最新)|(?:按|按照)(?:价格|销量|评价|评论|最新|时间)|价格(?:从低到高|从高到低)|第[一二两三四五六七八九十\d]+个(?:点|打开|放|播))/g

/** "搜一下钢琴曲 随便放一首": where a breath is taken, before something to do. */
const ZH_BREATH = /\s+(?=(?:随便|就|再)?(?:放|播|打开|点|选|看|听|把|关|开|回到|去))/g

const HI_THEN = /\s*,?\s+(?:और\s+फिर|और|फिर|उसके\s+बाद|इसके\s+बाद)\s+/g
/** "सर्च करके …", "खोलकर …". */
const HI_GO = /\s*(?<=\s)(?:जाके|जाकर|खोलके|खोलकर|करके|दबाके|दबाकर)(?=\s)/g
const HI_KAR = /\s*(?:(?<=\s)(कर)(?:के)|(?<=\S)(?:कर|\s+के))(?=\s)/g

const EN_THEN = /\s*,?\s+(?:and\s+then|and\s+also|and|then|after\s+that|plus)\s+|\s*[,;.]\s+(?:and\s+|then\s+|now\s+)?/gi
/** Run together: "pause this open a new tab", "mute it scroll down". */
const EN_NEXT = /(?<=^(?:(?:please|just|now|ok(?:ay)?|hey)\s+)*(?:pause|stop|mute|unmute|close|skip|save|like|bookmark|copy|play|resume|unpause|minimi[sz]e)(?:\s+(?:this|it|that|the\s+\w+|this\s+\w+))?)\s+(?=(?:open|play|turn|go|scroll|skip|mute|close|pull|switch|crank|bump|start|make|show|take|search|google|look\s+up|full\s?screen)\s+\S)/gi
/** After "and" there has to be something to do: "salt and pepper" is one thing to look for. */
const EN_DEED =
  /^(?:(?:just|please|also|now|then|can\s+you|maybe)\s+)*(?:open|play|click|press|hit|tap|grab|pull|drop|jot|keep|read|write|add|find|show|tell|copy|pick|choose|select|download|watch|go|scroll|sort|filter|put|save|send|summari[sz]e|compare|check|buy|order|book|get|log|sign|turn|make|create|start|stop|pause|resume|reply|give|see|look|type|enter|fill|search|note|list|translate|close|quit|exit|skip|mute|unmute|crank|bump|lower|raise|set|switch|move|bring|take|leave|jump|zoom|print|paste|rename|delete|remove|share|bookmark|reload|refresh|undo|redo|hide|minimi[sz]e|maximi[sz]e|expand|collapse|run|mark|pin|star|like|subscribe|shuffle|repeat|stick|throw|get|drop|kill|shut|back|full\s?screen|louder|quieter|the\s+(?:first|second|third|fourth|fifth|last|next|top)\b)/i

/**
 * How things are, said around what is asked: "전화 왔어", "눈이 침침하다", "I'll read it on the train". Nothing to do for it, and no
 * word of a request in it.
 */
const REMARK_AFTER: ReadonlyArray<RegExp> = [
  /[\s,.!]+((?:i(?:'ll|\s+will|'m|\s+am|\s+was|\s+can'?t|\s+cannot|\s+couldn'?t|\s+didn'?t|\s+love|\s+like|\s+hate|\s+got|\s+have\s+to|\s+need\s+to|\s+missed|'ve)|it(?:'?s|\s+is)\s+(?:too|so|really|way|kinda|getting|for)|that'?s\s+(?:too|so|really|way|better|enough)|my\s+(?:eyes?|ears?|phone|battery|head|boss|kid|kids|baby|wife|husband|mom|dad)|the\s+(?:baby|kids?|phone|doorbell)|someone'?s?|somebody'?s?|there'?s\s+someone)\b(?!.*\b(?:open|play|click|press|find|search|scroll|sort|turn|show\s+me|go\s+to)\b).*)$/i,
  /[、,\s]+((?:今|もう|ちょっと|目が|耳が|電話|子供が|赤ちゃんが|うるさ|まぶし|眠).*(?:から|ので|んだ|んだよね|てる|した|きた|いた|い|な[ぁあ]?|ね|よ))$/,
  // Run together: "10秒戻して聞き逃した".
  /(?<=[てで])[、,\s]*((?:今の?|さっきの?|ちょっと)?(?:聞き逃し|見逃し|聞こえな|見えな|聞き取れな|わからな|分からな).{1,8})$/,
  /[，,。\s]+((?:我|太|有点|看不|听不|孩子|宝宝|电话|有人|眼睛|马上).*(?:了|啊|呢|吵|清|疼|睡觉|来了|困))$/,
  /[,।\s]+((?:मुझे|मेरी|मेरा|बच्चा|बच्चे|फ़ोन|फोन|कोई|आँखें|आंखें|बहुत).*(?:है|हैं|रहा|रही|गया|आया|हूँ|हूं))$/
]
const REMARK_BEFORE: ReadonlyArray<RegExp> = [
  /^((?:forget|never\s?mind|leave|scrap|enough\s+of)\s+(?:this|that|these|those|it|them)(?:\s+one)?)\s*,?\s+(?:and\s+)?(?=\S)/i,
  /^((?:i(?:'m|\s+am|\s+can'?t|\s+cannot|\s+couldn'?t|\s+didn'?t|\s+missed|\s+have\s+to|\s+got|'ve\s+got)|it(?:'?s|\s+is)\s+(?:too|so|really|way|kinda|getting)|this\s+is\s+(?:too|so|really|way|boring|loud|quiet)|that'?s\s+(?:too|so|really|way)|my\s+(?:eyes?|ears?|phone|battery|head|boss|baby)|the\s+(?:baby|kids?|phone|doorbell)|someone'?s?|somebody'?s?)\b[^,.;]*?)(?:\s*[,.;]\s*(?:so\s+)?|\s+so\s+|\s+(?=(?:can|could)\s+you\b|please\b))(?=\S)/i,
  /^((?:ugh|of|oh|god|man|wow|jeez)?[\s,]*(?:this|that|the|my)\s+(?:\w+\s+)?(?:is|'s)\s+(?:so|too|really|way|kinda|getting|just)\s+[\w']+)[\s,]+(?:so\s+|just\s+|please\s+)+(?=\S)/i,
  /^([^、。,]{2,24}?(?:から|ので|んだけど|んで|した|きた|てる))[、。,\s]+(?=\S)/,
  // "这个不太行直接下一个吧": what is wrong with this one, and then what is wanted.
  /^((?:这|那|這)(?:个|個|首|段|部|集|视频|歌)?(?:视频|歌|曲子|片子)?(?:不太行|不行|不好[听看]|不喜欢|不喜歡|没意思|太?无聊|太?难听|听腻|看过|听过|不想[听看]|太[^，,。\s]{1,3}了)了?)[，,。\s]*(?=\S{2})/,
  /^((?:我|太|有点|看不|听不|孩子|宝宝|电话|有人|眼睛)[^，,。]{1,14}?(?:了|啊|吵|清|疼|睡觉|困)?)[，,。\s]+(?=\S)/,
  /^((?:मुझे|मेरी|मेरा|बच्चा|बच्चे|फ़ोन|फोन|कोई|आँखें|आंखें|बहुत)[^,।]{1,40}?\s(?:है|हैं|रहा|रही|गया|आया|हूँ|हूं))[,।]\s*(?=\S)/
]
/** How a word ends that asks for something, and one that only tells: "낮춰", "보여주세요" and "아프다", "왔어", "자게". */
const KO_ASKS = new RegExp(`(?:줘|줘요|주세요|주라|주시고요?|줄래|줄래요|봐|봐라|봐요|보자|하자|놔|둬|해라|하고|${[...new Set(Object.values(KO_VERBS))].filter((verb) => verb.length > 1).join('|')})(?:요|라)?$|^(?:켜|꺼|써|쳐|가)(?:줘|봐|라)?$`)
const KO_TELLS =
  /(?:[았었했왔갔났됐렸졌겠였](?:어요?|다|네요?|거든요?|는데요?|잖아요?|으니까)|아프(?:다|네)|아파(?:서|요)?|침침(?:해서?|하다|하네|한데)|(?:운|잔|온|간|한|된|보인|들린|힘들|졸리|바쁘|어둡|밝|덥|춥|크|작|없|있|같|좋|싫|재미없|지루하)다|텐데|거야|별론데|[가-힣]네요?|[가-힣]거든요?|[가-힣]잖아요?|니까요?|(?:보여|들려)서|시끄러(?:워서?|운데)|어두(?:워서?|운데)|눈부(?:셔서?|신데)|졸려서?|바빠서?|[가-힣]ㄹ게|(?:읽|볼|할|칠|넣을|읽을|먹을|쓸|갈|들을|고를|정할)게(?:요)?|(?:하|보|자|치우|듣|읽|먹|가)게|별로야|별로다|지겨워|지겹다|심심해|배고파|그런데요?|그러는데요?|그래서?요?|그렇거든요?)$/
/** "그거 열어줘" is about what was just told: then it is no remark. */
const KO_POINTS = /^(?:그거|그걸|그건|그것|거기|그때|그\s|이거|이걸|이건)/
function koreanRemarks(said: string): string {
  const words = said.split(/\s+/)
  const bare = (word: string): string => word.replace(/[,.!?]+$/, '')
  for (let at = Math.min(6, words.length - 1); at > 0; at -= 1) {
    const head = words.slice(0, at).map(bare)
    if (KO_TELLS.test(head.at(-1)!) && !head.some((word) => KO_ASKS.test(word)) && KO_ASKS.test(bare(words.at(-1)!)) && !KO_POINTS.test(words.slice(at).join(' '))) return words.slice(at).join(' ')
  }
  return said
}
/** "잠깐, …", "等等，…": no pause is asked for when something else comes after it. */
const WAIT = /^(?:(?:(?:아|어|oh|ah|no)[\s,.]+)?(?:잠깐(?:만)?(?:요)?|잠시만(?:요)?|wait(?:\s+(?:a\s+)?(?:sec(?:ond)?|minute|moment))?|hold\s+on(?:\s+a\s+sec(?:ond)?)?|hang\s+on|रुको|रुकिए)[\s,.!…]+|(?:ちょっと)?待って[、,。\s]*|(?:等等|等一下|等下)[，,。\s]*)+(?=\S)/i
/** What is asked, without what was only said beside it; the same words when there is nothing of the kind. */
export function withoutRemarks(text: string): string {
  const whole = text.trim().normalize('NFC').replace(/[.!。！…\s]+$/u, '')
  const waited = whole.replace(WAIT, '') || whole
  const said = withoutTold(waited) ?? waited
  if (/[가-힣]/.test(said)) return koreanRemarks(said)
  for (const rule of REMARK_AFTER) {
    const found = rule.exec(said)
    if (found && found.index > 1) return said.slice(0, found.index).trim()
  }
  for (const rule of REMARK_BEFORE) {
    const found = rule.exec(said)
    if (found && said.length - found[0].length > 2) return said.slice(found[0].length).trim()
  }
  return said
}

/** What was said behind what is asked: whoever does the rest is told that too. "…열고 리뷰 요약해 줘 시간이 없어서 그래". */
export function toldBehind(said: string, asked: string): string {
  const whole = said.trim().normalize('NFC')
  const at = whole.lastIndexOf(asked)
  return at < 0 ? '' : whole.slice(at + asked.length)
}

/** Only told, with nothing asked for in it: "시끄러워서 (소리 줄여 줘)", "太吵了，(…)". */
export function isRemark(words: string): boolean {
  const asked = /[가-힣]/.test(words) ? '해 줘' : 'xyz'
  return withoutRemarks(`${words.trim()} ${asked}`) === asked
}

/** Taken back or put right in the same breath: "두 번째 아니 세 번째", "키워, 아 아니다 됐어", "no wait". */
const PUT_RIGHT =
  /(?:^|[\s,.])(?:아니|아니다|아니야|아냐|아니지|취소|됐어|됐다|됐고|아\s?맞다|말고|잘못(?!\s?(?:눌렀|누른|클릭|열었|들어[갔왔]|지웠|건드)))(?=[\s,.]|$)|\b(?:no\s+wait|wait\s+no|no(?!\s+(?:sound|audio|one|time|way|idea|rush|hurry)\b)|nope|actually|never\s?mind|nevermind|scratch\s+that|i\s+mean|forget\s+it|not\s+(?:that|the|this))\b|(?<![ない])いや|もういい|違う|ちがう|じゃなくて|キャンセル|やっぱりいい|やめ|不对|不對|不是|算了|不用|错了|我是说|(?:^|\s)(?:(?:नहीं|नही)(?!(?:\s\S+){0,4}\s(?:है|हैं|था|थी|थे|रहा|रही|रहे|पाया|पाई|गया|गई|सकता|सकती|दिया|आता|आती|लगता)(?=\s|$))|रहने|मतलब)(?=\s|$)/i
/** "아 맞다 소리 줄여 줘", "actually, turn it down": said first, there is nothing in that breath that it puts right. */
export const withoutSecondThought = (text: string): string => text.trim().replace(/^(?:(?:아\s?)?맞다|actually)[\s,.!…]+(?=\S)|(?<=\S)[\s,]+actually[.!]*$/i, '')
export const putRight = (text: string): boolean => PUT_RIGHT.test(withoutSecondThought(text))

/** Asks for something, or asks something: no reason, though a sentence that tells one may end just so. */
const WISHES =
  /싶|(?:게|거야|거예요|[나까]요?|[대래]|란다|[겠할]다|거|걸로|까지|만)$|たい(?:です|な|なあ|よ)?$|くんない|もらって|もらえ|て(?:くれ|くだ)|怎么|什么|几|多少|谁|哪|吗|किस|कौन|क्या|कितन|कब|कहाँ|\b(?:can|could|would|will)\s+(?:you|we|i)\b|\bwan(?:t|na)\b/i
/**
 * "10秒進めて" … "ちょっと長いから": the words of the last request, and what came right behind them after a breath. Nothing more is asked
 * where the two in one sentence are a request and its reason.
 */
export function onlyWhy(before: string, text: string): boolean {
  const over = (words: string): string => words.trim().normalize('NFC').replace(/[\s,.!。、，！…]+$/u, '')
  // Without what was told behind that one: else a request that follows it goes with it.
  const asked = over(withoutTold(before) ?? before)
  const said = text.trim().normalize('NFC')
  if (WISHES.test(over(said)) || putRight(over(said))) return false
  const both = withoutTold(`${asked}${/[ぁ-ヿ]/.test(asked) ? '、' : /[가-힣ऀ-ॿ]/.test(asked) || !/[一-鿿]/.test(asked) ? ' ' : '，'}${said}`)
  return both !== undefined && said.length > 1 && over(both) === asked.replace(/’/g, "'")
}

/** "즐겨찾기 해놔", "지워버려": the second verb adds nothing to do. */
const KO_AUX = /(?<=[해러려라워춰겨켜꺼쳐아어여써])\s?(?:놔|둬|버려|봐)$/

/**
 * "첫 번째 영상 전체 화면으로 틀어 줘", "play the first one full screen": how it is to be seen, said inside. That is the second thing to
 * do: it can only be done to what plays already.
 */
const SHOWN_HOW: ReadonlyArray<readonly [RegExp, (found: RegExpExecArray) => Cut]> = [
  [
    /^(.+?)\s*(?:을|를)?\s+(전체\s?화면|풀\s?스크린|영화관\s?모드|극장\s?모드|[\d.]+\s?배속)(?:으로|로)\s*((?:틀어|재생해?|플레이해?|열어|켜|보여)\s?(?:줘요?|주세요|줄래요?|봐|놔|라)?)$/,
    ([, what, how, verb]) => ({ head: `${what} ${verb}`, rest: `${how}${how!.endsWith('드') ? '로' : '으로'} 해 줘` })
  ],
  [
    /^((?:play|open|watch|start|put\s+on)\s+.+?)\s+(?:in\s+|on\s+|at\s+|with\s+)?(full\s?-?screen|theat(?:er|re)\s+mode|[\d.]+\s?x(?:\s+speed)?|(?:double|half)\s+speed)(?:\s+mode)?$/i,
    ([, what, how]) => ({ head: what!, rest: how! })
  ],
  [/^(.+?)を?(全画面(?:表示)?|フルスクリーン|シアターモード|[\d.]+倍速)で((?:再生|表示)(?:して)?|流して|開いて|見せて|つけて)$/, ([, what, how, verb]) => ({ head: `${what}を${verb}`, rest: `${how}にして` })],
  [/^(全屏|剧院模式|影院模式|[\d.]+倍速)(播放|打开|看|放)(.+)$/, ([, how, verb, what]) => ({ head: `${verb}${what}`, rest: how! })],
  [/^(?:把)?(.+?)(全屏|[\d.]+倍速)(播放|打开|放)$/, ([, what, how, verb]) => ({ head: `${verb}${what}`, rest: how! })],
  [/^(.+?)\s+(फुल\s?स्क्रीन|[\d.]+x?\s+स्पीड)\s+(?:में|पर)\s+((?:चला|लगा|खोल|दिखा)\S*(?:\s+दो)?)$/, ([, what, how, verb]) => ({ head: `${what} ${verb}`, rest: /स्पीड/.test(how!) ? how! : `${how} करो` })]
]

/** "全屏播放第一个视频": said first, and still the second thing to do. */
const SHOWN_FIRST = /^(?:全屏|剧院模式|影院模式|[\d.]+倍速)(?:播放|打开|看|放)/

/** Every place a request can be cut at, the longest first part first. */
export function cutsOf(text: string): Cut[] {
  const said = text.trim().normalize('NFC').replace(/[.!。！]+$/u, '')
  if (said.length < 4 || said.length > 200) return []
  const cuts = new Map<string, Cut>()
  const cut = (head: string, rest: string, deed?: RegExp, none?: RegExp): void => {
    const [first, next] = [head.trim().replace(/(?:[,，、\s]|然后|然後|接着|再)+$/, ''), rest.trim().replace(/^(?:そのまま|それで|んで|で)[、\s]*(?=\S{2})/, '')]
    // "광고 말고", "不要广告": how the part before it is meant.
    if (/^(?:不要|别|別|不是|除了|以外|not\b|don'?t\b|without\b|मत\s)/i.test(next)) return
    if (first.length < 1 || next.length < 1 || (deed && !deed.test(next)) || none?.test(next)) return
    if (!cuts.has(`${first}|${next}`)) cuts.set(`${first}|${next}`, { head: first, rest: next })
  }
  if (/[가-힣]/.test(said)) {
    const go = (at: number, length: number, end: string, deed?: RegExp): void => cut((said.slice(0, at) + end).replace(KO_AUX, ''), said.slice(at + length).replace(KO_ONWARD, ''), deed, KO_NO_DEED)
    for (const found of said.matchAll(KO_GO)) go(found.index, found[0].length, KO_VERBS[found[1]!]!)
    for (const found of said.matchAll(KO_THEN)) go(found.index, found[0].length, KO_DONE[found[1]!]!)
    for (const found of said.matchAll(KO_MORE)) go(found.index, found[0].length, found[1]!)
    for (const found of said.matchAll(KO_BACK)) go(found.index, found[0].length, `${found[1]!} 가`.replace(/(?<=들어|넘어|돌아|내려|올라|나) 가$/, '가'))
    for (const found of said.matchAll(KO_SOUTH)) go(found.index, found[0].length, found[1]!)
    for (const found of said.matchAll(KO_SO)) go(found.index, found[0].length, '')
    for (const found of said.matchAll(KO_AND)) go(found.index, found[0].length, '')
    for (const joint of [KO_ASKED, KO_COMMA]) {
      for (const found of said.matchAll(joint)) {
        const next = said.slice(found.index + found[0].length)
        const until = Math.min(...[KO_AND, KO_ASKED, KO_COMMA].map((other) => [...next.matchAll(other)][0]?.index ?? next.length))
        if (KO_DEED.test(next.slice(0, until))) go(found.index, found[0].length, '')
      }
    }
  } else if (/[ぁ-ヿ]/.test(said)) {
    for (const found of said.matchAll(JA_TE)) cut(said.slice(0, found.index) + found[0][0], said.slice(found.index + found[0].length))
    for (const found of said.matchAll(JA_THEN)) cut(said.slice(0, found.index), said.slice(found.index + found[0].length))
  } else if (/[ऀ-ॿ]/.test(said)) {
    for (const found of said.matchAll(HI_THEN)) cut(said.slice(0, found.index), said.slice(found.index + found[0].length))
    for (const found of said.matchAll(HI_GO)) cut(`${said.slice(0, found.index)} ${/जा/.test(found[0]) ? 'जाओ' : /खोल/.test(found[0]) ? 'खोलो' : /दबा/.test(found[0]) ? 'दबाओ' : 'करो'}`, said.slice(found.index + found[0].length))
    for (const found of said.matchAll(HI_KAR)) cut(`${said.slice(0, found.index)}${found[1] ? ' करो' : 'ो'}`, said.slice(found.index + found[0].length))
  } else if (/[一-鿿]/.test(said) && !SHOWN_FIRST.test(said)) {
    for (const joint of [ZH_THEN, ZH_NEXT, ZH_BREATH]) for (const found of said.matchAll(joint)) cut(said.slice(0, found.index), said.slice(found.index + found[0].length))
  } else if (!SHOWN_FIRST.test(said)) for (const joint of [EN_THEN, EN_NEXT]) for (const found of said.matchAll(joint)) cut(said.slice(0, found.index), said.slice(found.index + found[0].length), EN_DEED)
  if (cuts.size === 0) {
    for (const [rule, inTwo] of SHOWN_HOW) {
      const found = rule.exec(said)
      if (!found) continue
      const { head, rest } = inTwo(found)
      cut(head, rest)
      break
    }
  }
  return [...cuts.values()].sort((a, b) => b.head.length - a.head.length)
}

/** What a request comes to when it is cut wherever it can be, each as a request of its own. */
export function piecesOf(text: string, most = 4): string[] {
  const pieces: string[] = []
  let rest = text
  while (pieces.length < most - 1) {
    const first = cutsOf(rest).at(-1)
    if (!first) break
    pieces.push(first.head)
    rest = first.rest
  }
  return [...pieces, rest]
}

/** Two things in a row in it: "세워두고 김치찌개", never "사고 싶은 신발". */
export const joined = (words: string): boolean => /[가-힣]/.test(words) && [...words.matchAll(KO_GO)].some((found) => !KO_NO_DEED.test(words.slice(found.index + found[0].length).trim()) && words.slice(0, found.index).trim() !== '')

/** "… 찾아서 틀어줘", "find … and play it": of what was found, the first. */
const PLAYS =
  /^(?:(?:그거|그것|그걸|이거|하나|한\s?곡|아무\s?거나|좀|바로)\s*)*(?:틀어|재생\s?해|재생|들려)\s?(?:줘요?|주세요|줄래요?|봐요?|놔|라|주라)?$|^(?:just\s+)?(?:play|start|put\s+on|watch)\s+(?:it|that|them|one|any\s+(?:one|of\s+them))$|^(?:流して|再生して|かけて)(?:ください|くれる)?$|^(?:随便)?(?:播放|放)(?:一下|一首|一个|吧)*$|^(?:चला|लगा|प्ले\s+कर)\s?(?:ओ|ो|दो|देना)$/i
export const playsThat = (text: string): boolean => [text, withoutHungOn(text) ?? ''].some((one) => PLAYS.test(one.trim()))
/** "… 검색해서 보여줘": it is on show once it was found. */
export const showsThat = (text: string): boolean =>
  /^(?:(?:그거|결과|좀|한\s?번)\s*)*(?:보여\s?(?:줘요?|줄래요?|주세요|주라)|띄워\s?(?:줘|주세요)|보자|봐봐)$|^(?:show|give)\s+me(?:\s+(?:it|them|that|what\s+you\s+(?:find|get)|the\s+results?))?$|^見せて(?:ください|くれる)?$|^(?:给我看看?|看看|让我看看)$|^दिखा\s?(?:ओ|दो|देना)$/i.test(text.trim())
/** Which one it is to be was said too, so the first will not do: "20분짜리 …", "조회수 제일 많은 …". */
const CHOOSES =
  /최신|최근|제일|가장|젤|[긴짧]|짜리|조회|인기|랜덤|오늘|어제|이번|올해|작년|채널|라이브|생방|말고|없는|아닌|이하|이상|정도|\d+\s*분|\b(?:latest|newest|recent|most|longest|shortest|best|random|minutes?|hours?|today|yesterday|this\s+(?:week|month|year)|channel|live|under|over|without|not)\b|最|一番|長い|短い|分くらい|今日|人気|チャンネル|生放送|以内|以上|今天|昨天|热门|直播|分钟|सबसे|नया|नई|ताज़ा|लंबा|छोटा|मिनट|आज|लाइव/i
export const firstWillDo = (words: string): boolean => words.length > 1 && words.length <= 40 && !CHOOSES.test(words)
const LETTERS = [/\p{Script=Hangul}/u, /\p{Script=Latin}/u, /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u, /\p{Script=Devanagari}/u]
/** "4분 33초" stands behind every name on YouTube. */
const RUNS = /\d+\s*(?:시간|분|초|時間|分|秒|小时|घंटे|घंटा|मिनट|सेकंड|hours?|minutes?|seconds?)/g
/** What stands in the title of anything. */
const ANY_TITLE =
  /^(?:the|and|with|feat|from|for|you|official|music|musik|video|audio|lyrics?|live|remaster(?:ed)?|version|ver|full|album|songs?|playlist|mix|best|greatest|hits|hours?|top|new|cover|mv|hd|4k|sub|eng|kor|season|episode|part|trailer|movie|shorts?|\d+)$/
/** What most of the titles found for it have in common, in other letters than were said: "콜드플레이" is "Coldplay" there. */
export function calledThere(words: string, titles: readonly string[]): string[] {
  const said = LETTERS.filter((letters) => letters.test(words.normalize('NFKC')))
  const times = new Map<string, number>()
  for (const title of titles) {
    const all = title.replace(RUNS, '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
    for (const word of new Set(all)) if (word.length > 2 && !ANY_TITLE.test(word) && !said.some((letters) => letters.test(word))) times.set(word, (times.get(word) ?? 0) + 1)
  }
  return [...times].filter(([, count]) => count >= 3 && count >= titles.length / 3).map(([word]) => word)
}
/** What is played has to be about it, at least by one word: of those said, or of what it is called there. */
export function isAbout(words: string, title: string, called: readonly string[] = []): boolean {
  const name = title.normalize('NFKC')
  return sharesWord(words.normalize('NFKC'), name) || called.some((word) => name.toLowerCase().includes(word))
}
export function sharesWord(words: string, label: string): boolean {
  const inside = label.toLowerCase().replace(/\s+/g, '')
  return words.toLowerCase().split(/[\s,./()'"-]+/).some((word) => (/^[a-z0-9]+$/.test(word) ? word.length > 2 && inside.includes(word) : [...word].some((_, at) => at + 2 <= word.length && inside.includes(word.slice(at, at + 2)))))
}
