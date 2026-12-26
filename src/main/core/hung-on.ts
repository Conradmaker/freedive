// "유튜브 열어 줘 빨리", "go ahead and open YouTube for me", "快点把声音调小一点": how soon, how kindly and whether one may ask
// changes nothing about what is asked. Of 75 everyday requests said that way the rules knew 31; the others took a brain, 1.3 s
// and more each (TASK-97). Only for a request no rule knows as it was said: in "play Apocalypse Now" the last word is the film's.

const KO_SOON = '(?:빨리|얼른|어서|당장|지금(?:\\s?(?:바로|당장|빨리|얼른))?)'
const EN_SOON = "(?:right\\s+(?:now|away)|real\\s+quick(?:ly)?|quickly|quick|asap|now|already)"
const EN_ASKS = "(?:for\\s+me|please|thanks(?:\\s+a\\s+lot)?|thank\\s+you(?:\\s+very\\s+much)?|(?:would|will|could|can)\\s+you|if\\s+you\\s+(?:can|could|would|don'?t\\s+mind)|when\\s+you\\s+can|ok(?:ay)?|alright)"
const JA_SOON = '(?:今すぐ(?:に)?|すぐに|急いで|早く|はやく)'
const ZH_SOON = '(?:快一?点儿?|赶紧|赶快|马上|立刻|立即|现在|快)'
const HI_SOON = '(?:जल्दी(?:\\s+से)?|फटाफट|अभी|तुरंत|फ़ौरन|फौरन)'
const HI_KIND = '(?:प्लीज़|प्लीज|कृपया|ज़रा|जरा)'

/**
 * "그리고 재즈 검색해 줘", said behind a pause: it goes on from what was asked before, and "그리고" was looked up with it. Not
 * "그리고 아무도 없었다 검색해 줘", which is the name of a book.
 */
const JOINT =
  /^(?:아\s)?(?:(?:그리고|그러고)(?:\s?나서)?|그런\s?다음(?:에)?|그\s?다음(?:에|엔)|그\s?담(?:에|엔)|그\s?뒤에|하고)[\s,]+(?!\S.*다\s\S+(?:\s\S{1,3})?$)|^(?:and\s+then|and\s+also|and|then|also|after\s+that)[\s,]+(?=\S)|^(?:それから|そして|次に|その(?:次|後|あと)(?:に|で)?|あと(?:は|、))[、\s]*|^(?:然后|然後|接着|接著|之后|之後|还有|還有)[，,\s]*|^(?:और\s+फिर|उसके\s+बाद|इसके\s+बाद)[\s,]+/i
export const withoutJoint = (said: string): string => said.trim().replace(JOINT, '')

/** Before the request, behind it, and right before its verb. */
const HUNG_ON: ReadonlyArray<readonly [RegExp, string]> = [
  [JOINT, ''],
  [new RegExp(`^(?:${KO_SOON}|제발|혹시|미안한데|미안하지만|죄송한데|부탁인데|있잖아|고마워요?|고맙습니다)[\\s,.…]+`), ''],
  [new RegExp(`[\\s,.…]+(?:${KO_SOON}|바로|제발|좀|고마워요?|고맙습니다|감사합니다|감사해요?|땡큐|부탁해요?|부탁드려요|부탁드립니다|부탁이야|알았지|알겠지|응)[.!~?？]*$`), ''],
  [new RegExp(`(?<=\\S)\\s+(?:${KO_SOON}|바로|한\\s?번만)\\s+(?=(?:열|켜|꺼|실행|띄|들어가|보여|눌러|닫|틀|검색|찾|내려|올려|줄여|키워|낮춰|높여|멈|정지|넘겨|바꿔|해)\\S*(?:\\s\\S{1,4}){0,2}$)`), ' '],
  [/\s*(?:달라(?:고요?|구요?|니까요?|는데요?)|주면\s?(?:좋겠\S*|안\s?(?:돼|될까|되나|되겠니)요?|고맙겠\S*|돼요?)|줬으면\s?(?:좋겠\S*|해요?|하는데요?)|주시면\s?(?:좋겠\S*|감사하겠\S*|고맙겠\S*|돼요?)|주렴|주겠나|주라고요?)\s*[?？.!]*$/, ' 줘'],

  [/^(?:hey|hi|please|kindly|sorry|thanks|thank\s+you|just|quickly|quick)[\s,.!]+/i, ''],
  [/^(?:go\s+ahead\s+and|do\s+me\s+a\s+favou?r\s+and|let'?s|let\s+(?:us|me)|(?:i'?d|i\s+would)\s+(?:like|love)\s+(?:you\s+)?to|i\s+(?:want|need)\s+(?:you\s+)?to|i\s+wanna|help\s+me(?:\s+to)?)\s+/i, ''],
  [/^(?:would|do)\s+you\s+mind\s+(?=\w+ing\b)/i, 'ing:'],
  [/^(?:can|could|would|will)\s+(?:you|we|i)\s+/i, ''],
  [new RegExp(`[\\s,]+(?:${EN_SOON}|${EN_ASKS})[.!?]*$`, 'i'), ''],

  [new RegExp(`^(?:${JA_SOON}|悪いけど|ごめん|すみません(?:が)?|お願い(?:だから)?)[、,\\s]*`), ''],
  [new RegExp(`[、,。\\s]*(?:${JA_SOON}|お願い(?:します|だから)?|頼む(?:よ|わ)?|よろしく(?:ね)?|ありがとう?(?:ございます)?)[。.!！]*$`), ''],
  [new RegExp(`(?<=[をはにで\\s、])${JA_SOON}[、\\s]*(?=\\S)`), ''],
  [/(?<=[てで])(?:くれ(?:る|ない|ます|ません)|もらえ(?:る|ない|ます|ません)|いただけ(?:る|ない|ます|ません)|ほしい(?:です|んだけど|な)?|ちょうだい)(?:か(?:な)?|かしら)?[?？。]*$/, ''],

  [new RegExp(`^(?:${ZH_SOON}|能不能|能否|可不可以|可以|麻烦(?:你|您)?|劳驾|请|你|帮(?:我|忙)|给我)+[，,\\s]*(?=\\S{2})`), ''],
  [new RegExp(`[，,。\\s]*(?:${ZH_SOON}|谢谢(?:你|您|啦|了)?|多谢|好吗|好不好|行吗|行不行|可以吗|拜托(?:了)?|麻烦(?:你|您)?了?|吧|呗)[?？。!！]*$`), ''],
  [/(?<=^(?:打开|打開|关掉|關掉|关闭|暂停|播放))一下(?=\S)/, ''],

  [new RegExp(`^(?:${HI_SOON}|${HI_KIND}|क्या\\s+(?:तुम|आप)|सुनो|यार|भाई)[\\s,]+`), ''],
  [new RegExp(`[\\s,]+(?:${HI_SOON}|${HI_KIND}|शुक्रिया|धन्यवाद|यार|भाई|ना)[.!?।]*$`), ''],
  [/कर\s+सकते\s+(?:हो|हैं)(?:\s+क्या)?[?।.]*$/, 'करो'],
  [/(\S*[^\sा-ौ])\s+सकते\s+(?:हो|हैं)(?:\s+क्या)?[?।.]*$/, '$1ो'],
  [/(?<=\S)ना(?:\s+है)?[।.]*$/, 'ो']
]

/** "turning" in "would you mind turning it down": the verbs of short requests that lose a letter with their "-ing". */
const LOSES_E = /^(?:clos|mut|unmut|paus|mak|sav|mov|tak|chang|resum|delet|minimiz|maximiz|bookmark)$/
const plainVerb = (word: string): string => {
  const stem = word.replace(/ing$/i, '')
  if (/^bookmark$/i.test(stem)) return stem
  if (LOSES_E.test(stem.toLowerCase())) return `${stem}e`
  return /([bcdfgkmnprt])\1$/i.test(stem) ? stem.slice(0, -1) : stem
}

/** The request without what is only hung onto it; undefined when nothing is, or nothing else is left. */
export function withoutHungOn(said: string): string | undefined {
  const whole = said.trim().replace(/’/g, "'")
  let words = whole
  for (let round = 0; round < 5; round += 1) {
    const before = words
    for (const [hung, instead] of HUNG_ON) {
      const next = words.replace(hung, instead).trim()
      if ((next.match(/[\p{L}\p{N}]/gu) ?? []).length >= 2) words = next.replace(/^ing:(\w+)/, (_, verb: string) => plainVerb(verb))
    }
    if (words === before) break
  }
  return words === whole ? undefined : words
}
