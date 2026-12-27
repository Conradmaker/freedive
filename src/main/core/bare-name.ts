// What is to be looked for or played, without what one says to get to it: "우선 재즈", "um, jazz if you can", "えっとジャズ".
// A word too many finds it all the same, a word missing finds something else: "Apocalypse Now", "굿 파트너", "そして父になる" and
// "Please Please Please" begin or end with such words as well. So one goes only where it can hardly be a part of the name (TASK-100).

/** Only a sound, a call or an excuse. */
const KO_NEVER =
  '(?:음+|어+(?!\\s?퓨\\s)|아+(?!\\s?(?:옛날|모르))|에|흠+|저기요?|있잖아요?|(?:그\\s)?뭐(?:냐|더라|랄까)|(?:헤이\\s)?프리다이브|(?:아\\s)?맞다|미안한데|죄송한데|괜찮으면|가능하면|시간\\s?[나되]면|이왕이면|혹시|(?:그건?\\s)?됐고|오\\s?좋다|아\\s?참|응|넵|네네)'
/** These begin names as well, "오케이 광자매", "네 멋대로 해라": only before a pause, or another word of that kind. */
const KO_APART = '(?:오케이|오키|굿|네|좋아요|참|또|야)'
/** Before what is told by nouns alone: "그냥 재즈", not "그냥 사랑하는 사이". */
const KO_MAYBE = '(?:그럼|그러면은?|일단은?|우선은?|근데|그런데|이번(?:에는|엔)|다음으로|마지막으로|얼른|바로|한\\s?번|이제|그냥|먼저|제발|이어서|다시|자|좋아|좋네요?|그래|알(?:았|겠)어요?|고마워요?|잠깐만?요?)'
const KO_FRONT = new RegExp(
  `^(?:${KO_NEVER}[\\s,.…!~]+(?:그\\s+(?!(?:노래|곡|영상|동영상|사람|가수|배우|영화|드라마|책|단어|제품|회사|식당|거|것|때|날|남자|여자|겨울|해)(?:\\s|$|[은는이가을를])))?|${KO_APART}(?:\\s*[,.…!~]+\\s*|\\s+(?=(?:${KO_NEVER}|${KO_APART}|${KO_MAYBE})\\s))|${KO_MAYBE}[\\s,.…]+)`
)
/** A name that is a sentence, or a part of one: "다시 사랑한다 말할까", "이제 나만 믿어요", "바로 너", "다시 여기 바닷가". */
const KO_GOES_ON =
  /^(?:(?:나|너|저|내|네|제|우리|그대|당신|누구|여기|거기|엄마|아빠|오빠|언니|그만|와서|한\s?번만?|더|시작|봄|처음|이|그)(?:\s|$|[는은를을가도만의])|\S*(?:는|던|한|된|난|운|진|본|온|준|할|될|갈|볼|올|줄|린|긴|킨|(?:좋|많|작|같|높|낮|깊|늦|젊|맑|밝|짧|넓|남|죽|잊|찾|먹|입|읽|받)은|떠나자|가자)\s)|(?:요|죠|까|네|니다|[았었했겠는한]다|[하보가]자|[어아여하]라|[가-힣]해|좋아|싫어|싶어|없어|있어|알아서|이야|아니야|보야|거야|몰라|[가-힣]\s?마|올게|갈게)$/

const EN_HESITATES = /(?:^|[\s,]+)(?:um+|uh+m*|er+m*|hmm+)(?=[\s,])[\s,]*/g
/** Written small: "Right Now", "Wait for Me" are how a name is written. Not behind a word it belongs to: "see you again", "not okay". */
const EN_KIND = /(?<!\b(?:please|say|saying|and|or|the|a|my|your|of|to|(?<!\bfor\s)me))[\s,]+(?:please(?:\s+and\s+thank\s+you)?|thanks(?:\s+(?:a\s+lot|so\s+much))?|thank\s+you(?:\s+(?:so|very)\s+much)?)[.!?]*$/
const EN_WHEN =
  /(?<!\b(?:me|you|we|us|it|i|he|she|they|him|her|them|never|once|do|go|not|is|are|am|was|were|be|been|and|or|the|a|my|your|this|that|all|over|back|say|until|till|better|even|just|only|so|but|in|on|at|to|of|for|with|goodbye|good|feel|wait|pray|cry|dance|sing|die|live|made|meant|love|speak|write|play|come|fight|care|kill|fall|stay|look|best|perfect|what|gonna|it's|that's|i'm|maybe|enough|by|since|if|now|one|more))[\s,]+(?:for\s+me|right\s+(?:now|away)|real\s+quick|quickly|if\s+you\s+(?:can|could)|if\s+possible|when\s+you\s+(?:can|get\s+a\s+chance)|for\s+(?:a|one)\s+(?:sec(?:ond)?|moment|minute|bit)|for\s+now|ok(?:ay)?|(?:will|would|can|could)\s+you|as\s+well|instead|again|alright|then|this\s+time|already|(?:(?:in|on)\s+)?here|[iI]\s+(?:guess|think))[.!?]*$/
const EN_NOW = /(?<!\b(?:me|you|we|us|it|i|never|not|is|are|am|was|and|right|better|until|till|even|just|only|but|here|by|from|tv))[\s,]+now[.!?]*$/
/** "how to hold my breath for a minute", "where to eat right now": how long and when are part of the question. */
const EN_ASKS = /^(?:how|what|whats|what's|why|when|where|who|which|is|are|can|do|does|did|will|should|things|ways|places|jobs)\b/i

const JA_NEVER = /^(?:え[ーえ]*っ?と[ーぉ]?|んー+|んと|あの[ーぅう]+|う[ーう]+ん)[、,\s…]*|^(?:(?:あの|なんか|ねえ|あっ?|オッケー|いいね|ありがとう|フリーダイブ|あ、?そうだ)[、,\s…]+(?=[^ぁ-ん、]*$)|(?:はい|うん|よし|まあ|あ、?そうだ)[、,\s…]*(?=[一-鿿ァ-ヶA-Za-z][^、]*$)(?!.*[ぁ-ん]$))/
const JA_MAYBE = /^(?:それじゃあ?|じゃあ?|それでは|では|次[には]|今度[はも]|まず(?:は)?|とりあえず|やっぱり?|最後に|ついでに|できれば|よかったら|よければ|すみません|悪いけど|ちょっと|もう一[回度]|それから|そしたら|それなら|一旦|いったん|早速|さっそく)[、,\s…]*(?=[^ぁ-ん、,\s…].)(?!.*(?:[ぁ-ん]$|、|[てで][^ぁ-ん]))/
const ZH_FRONT = /^(?:嗯+|呃+|额+)[，,\s…]*(?=\S{2})|^(?:好的?|行|那(?:么|就|个)?|然后|现在)[，,\s]+(?=\S{2})/
const ZH_BEHIND = /(?<=\S{2})(?<![说你有的])(?<!对不起)(?:谢谢|多谢|拜托了?|麻烦了)$|(?<=^[^我你他她它咱们爱说]{2,})(?<!对不起)(?:谢谢[你您]|好吗|可以吗|行吗|就行了?|快点|嘛|呗|哈(?<!哈哈))$|[，,\s]+(?:谢谢[你您]?|好吗|可以吗|行吗|现在|先|就[行好]了?|快点)$/
const HI_FRONT = /^(?:हम्म*|उम्म*|ओके|ठीक\s+है)[\s,।]+|^(?:अच्छा|सुनो|अरे|हाँ|हां|वैसे|प्लीज़|प्लीज|ज़रा)\s*[,।]\s*/

/** `loosely`: also where it is a guess, for one that is looked for among the few in view: "the cat video now". */
export function bareName(name: string, loosely = false): string {
  let words = name.trim().normalize('NFC')
  const go = (found: RegExp, may: (left: string) => boolean = () => true): void => {
    const left = words.replace(new RegExp(found.source.normalize('NFC'), found.flags), (hung, at: number) => (at > 0 && hung.length + at < words.length ? ' ' : '')).trim()
    if (left !== words && /[\p{L}\p{N}].*[\p{L}\p{M}\p{N}]|[一-鿿]/u.test(left) && may(left)) words = left
  }
  for (let round = 0; round < 4; round += 1) {
    const before = words
    if (/[가-힣]/.test(words)) go(KO_FRONT, (left) => !KO_GOES_ON.test(left))
    go(EN_HESITATES)
    go(EN_KIND)
    go(EN_WHEN, (left) => !EN_ASKS.test(left))
    if (loosely) go(EN_NOW, (left) => !EN_ASKS.test(left))
    go(JA_NEVER)
    go(JA_MAYBE)
    go(ZH_FRONT)
    go(ZH_BEHIND)
    go(HI_FRONT)
    if (words === before) break
  }
  return words
}
