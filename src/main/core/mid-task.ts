import type { Action } from '@shared/actions'
import { contentWords } from './said-words'

// What people say while Freedive works. Every sentence used to stop the work and start it over as a new request: "good",
// "turn it down a bit" and "how far are you?" as much as "no, the white one" (TASK-85).

const whole = (...parts: string[]): RegExp => new RegExp(`^(?:(?:${parts.join('|')})[\\s,.!~…。、！，]*)+$`, 'iu')

/** "Good, go on": heard, and nothing to change. Whole sentences made of nothing else. */
const GO_ON = [
  whole('응+', '어+', '네+', '넵', '예', '그래(?:요)?', '그렇지', '맞아(?:요)?', '좋아(?:요)?', '좋네(?:요)?', '좋다', '오케이', '오키', '알겠어(?:요)?', '알았어(?:요)?', '잘\\s*하(?:네|고\\s*있어)(?:요)?', '잘했어(?:요)?', '고마워(?:요)?', '감사(?:해요|합니다)', '(?:이제\\s*)?계속\\s*(?:해|하세요|진행해|가)?\\s*(?:줘요?|주세요)?', '그대로\\s*(?:해|진행해|계속해)?\\s*(?:줘요?|주세요)?', '(?:좀\\s*)?(?:더\\s*)?(?:빨리|얼른|어서)\\s*(?:해|좀)?\\s*(?:줘요?|주세요)?', '부탁해(?:요)?', '그렇게\\s*해\\s*(?:줘요?|주세요)?'),
  whole('ok(?:ay)?', 'yes', 'yeah', 'yep', 'yup', 'sure', 'right', 'good', 'great', 'nice', 'perfect', 'cool', 'fine', 'alright', 'all right', 'got it', "that's (?:it|right|good|fine|great)", 'looks good', 'sounds good', 'good job', 'thanks', 'thank you', 'please', '(?:please )?(?:continue|carry on|go on|keep going|go ahead)', 'hurry(?: up)?', 'mhm+', 'uh[- ]?huh'),
  whole('うん', 'はい', 'ええ', 'そう(?:そう|です)?', 'いい(?:ね|よ|です)?', 'オーケー', 'オッケー', 'わかった', '了解', '続けて(?:ください)?', 'その調子(?:で)?', 'ありがとう', '早く', '急いで', 'お願い(?:します)?'),
  whole('好(?:的|了|啊|吧)?', '嗯+', '对(?:的)?', '是(?:的)?', '可以', '行', '没错', '很好', '不错', '谢谢', '继续(?:吧)?', '快点', '就这样'),
  whole('हाँ', 'हां', 'जी', 'ठीक(?: है)?', 'अच्छा', 'बढ़िया', 'सही(?: है)?', 'जारी रखो', 'करते रहो', 'धन्यवाद', 'शुक्रिया', 'जल्दी(?: करो)?')
]
export const saysGoOn = (said: string): boolean => said.length <= 40 && GO_ON.some((pattern) => pattern.test(said.trim()))

/** "고마워", "great, thanks", once it is done: nothing is asked for. Not "응" or "yes", which answer something, nor "좋아요", a button. */
const PLEASED = [
  whole('(?:오+|와+|우와)', '(?:아주|정말|진짜|너무|완전)', '좋아', '좋네(?:요)?', '좋다', '오케이', '오키', '굿', '나이스', '완벽(?:해|하네|하다)?(?:요)?', '최고(?:야|다|네|예요)?', '대박', '알겠어(?:요)?', '알았어(?:요)?', '잘\\s*(?:했어|하네|했네|됐다|됐네|됐어)(?:요)?', '수고(?:했어|하셨어)(?:요)?', '(?:고마워|감사해)(?:요)?', '(?:감사합|고맙습)니다', '땡큐', '됐네(?:요)?', '(?:헤이\\s*)?프리다이브(?:야)?'),
  whole('oh', 'ok(?:ay)?', 'good', 'great', 'nice', 'perfect', 'cool', 'awesome', 'excellent', 'amazing', 'wonderful', 'lovely', 'sweet', 'alright', 'all right', 'got it', "that's (?:good|great|perfect|nice)", 'looks good', 'sounds good', '(?:good|great|nice) (?:job|work|one)', 'well done', '(?:thanks|thank you|thx)(?: (?:so|very) much| a lot| a bunch)?', '(?:hey )?freedive'),
  whole('(?:どうも)?ありがとう(?:ございます|ね)?', 'どうも', 'いいね', 'いい感じ', 'オーケー', 'オッケー', 'よし', '了解(?:です)?', 'わかった', '完璧', '最高', 'すごい', '助か(?:った|る)', 'お疲れ(?:様|さま)(?:です|でした)?', 'ナイス', 'フリーダイブ'),
  whole('好(?:的|了|啊|吧|嘞)', '很好', '不错', '太(?:好|棒)了', '真棒', '完美', '(?:谢谢|謝謝)[你您啦了]?', '多谢', '知道了', '辛苦了'),
  whole('ठीक है', 'अच्छा', 'बढ़िया', 'बहुत', 'शाबाश', 'ओके', 'धन्यवाद', 'शुक्रिया', 'थैंक ?यू')
]
const ASKED_BACK = /[?？]|(?:까요|나요|래요|세요)[.\s]*$|(?:ですか|ますか|でしょうか)|[吗嗎]|क्या/
/** `last`: what Freedive said last. When that was a question, "좋아" is the answer to it. */
export const onlyPleased = (said: string, last: string): boolean => said.length <= 40 && !ASKED_BACK.test(last) && PLEASED.some((pattern) => pattern.test(said.trim().normalize('NFC')))

/** "How far are you?": answered from what is known, while the work goes on. */
const HOW_FAR = [
  /^(?:(?:지금|이제|아직|혹시)\s*)*(?:(?:어디\s*까지|얼마나|어느\s*정도)\s*(?:했|됐|됬|왔|갔|진행|하고|끝)\S*(?:\s*(?:됐|했|있)\S*)?|(?:뭐|무엇을?|뭘)\s*(?:하고\s*있|하는\s*중|해)\S*|(?:다|아직)\s*(?:됐|했|끝났|멀었|안\s*[됐끝]|이야|하는\s*중)\S*|(?:얼마나|뭐가?|몇\s*개나?|많이|아직)\s*(?:더\s*)?(?:남았|남은\s*거|걸려|걸릴)\S*|진행\s*상황\S*(?:\s*(?:알려|어때|말해)\s*\S*)?)[\s?？!.~]*$/,
  /^(?:so,?\s+)?(?:how\s+(?:far(?:\s+along)?\s+are\s+you|far\s+did\s+you\s+get|is\s+it\s+going|(?:much|many)\s+(?:is\s+left|are\s+left|left|longer|more|to\s+go)|long\s+(?:left|to\s+go|will\s+(?:it|this)\s+take))|how's\s+it\s+going|what\s+are\s+you\s+doing(?:\s+now)?|are\s+(?:you|we)\s+(?:done|finished)(?:\s+yet)?|is\s+it\s+(?:done|finished)(?:\s+yet)?|what's\s+left|(?:any\s+)?progress)[\s?.!]*$/i,
  /^(?:今\s*)?(?:どこまで(?:できた|進んだ|やった|いった)|何(?:を)?して(?:る|いる)|もう(?:できた|終わった)|まだ(?:かかる|終わらない)?|進み具合は?|あと(?:どの?くらい|どれくらい|いくつ|何分)(?:かかる|残ってる)?)(?:の|んですか|ですか|か)?[\s?？。]*$/,
  /^(?:现在|現在)?(?:做到哪(?:里|儿|了)*了?|进度(?:怎么样|如何)|在做什么|在干什么|(?:做|弄)?(?:完|好)了(?:吗|没有?)|还(?:要|剩|有)(?:多久|多少|几个))[\s?？。]*$/,
  /^(?:अभी\s+)?(?:कहाँ\s+तक\s+(?:हुआ|पहुँचे)|कितना\s+(?:हुआ|बाकी\s+है)|क्या\s+कर\s+रहे\s+हो|हो\s+गया(?:\s+क्या)?)[\s?？।]*$/
]
export const asksHowFar = (said: string): boolean => said.length <= 60 && HOW_FAR.some((pattern) => pattern.test(said.trim()))

const quoted = (text: string): string => `“${text.replace(/\s+/g, ' ').trim().replace(/[.。।]+$/, '').slice(0, 120)}”`

/** What was said to be under way and what is left, both in the brain's own words. */
export function howFar(language: string | undefined, now: { steps: number; last?: string; left?: string }): string {
  const last = now.last?.trim() ? quoted(now.last) : undefined
  const left = now.left?.trim() ? quoted(now.left) : undefined
  switch (language) {
    case 'Korean':
      return [now.steps === 0 ? '방금 시작했어요.' : `${now.steps}단계까지 했어요.`, last && `방금: ${last}.`, left && `남은 일: ${left}.`].filter(Boolean).join(' ')
    case 'Japanese':
      return [now.steps === 0 ? '始めたところです。' : `${now.steps}ステップ終わりました。`, last && `直前の作業は${last}です。`, left && `残りは${left}です。`].filter(Boolean).join('')
    case 'Chinese':
      return [now.steps === 0 ? '刚刚开始。' : `已完成 ${now.steps} 步。`, last && `刚做的是${last}。`, left && `还剩${left}。`].filter(Boolean).join('')
    case 'Hindi':
      return [now.steps === 0 ? 'अभी शुरू किया है।' : `${now.steps} चरण पूरे हुए।`, last && `अभी किया: ${last}।`, left && `बाकी: ${left}।`].filter(Boolean).join(' ')
    default:
      return [now.steps === 0 ? 'I have just started.' : `${now.steps} ${now.steps === 1 ? 'step' : 'steps'} done.`, last && `Last: ${last}.`, left && `Still to do: ${left}.`].filter(Boolean).join(' ')
  }
}

/** Starts as a change of what is under way does: "아니 …", "그리고 …", "wait, …", "not the …". */
const CHANGES =
  /^(?:(?:아|어|음|참)[\s,]+)*(?:아니(?:야|요|다)?|아냐|잠깐(?:만)?|그리고|그럼|대신|근데|참)(?=[\s,.!]|$)|(?:말고|대신에?)(?=\s|$)|(?:으?로|걸로)\s*(?:바꿔|해|할게|부탁)|^(?:(?:oh|and|um|uh),?\s+)*(?:no|nope|wait|actually|instead|also|sorry|and|not)\b|\binstead\b|^(?:あ[、\s]*)?(?:いや|違う|待って|それと|あと|やっぱり)|じゃなくて|ではなく|^(?:啊[，\s]*)?(?:不(?:是|对|要)|等等|还有|另外)|而是|^(?:नहीं|रुको|और|बल्कि)(?=\s|,|$)/iu

/** Said about the work under way, and no talk of the room: it stops the wrong step at once. */
export function aboutTheWork(said: string, goal: string): boolean {
  if (CHANGES.test(said.trim())) return true
  const asked = new Set(contentWords(goal).filter((word) => word.length > 1))
  return contentWords(said).some((word) => asked.has(word))
}

const BESIDE_KEY = /volume|mute|brightness|play|pause|track|media/i
const ZOOM = /^(?:cmd|ctrl)\+(?:shift\+)?[=+\-0]$/i

/** Done beside the work, which goes on afterwards: a scroll, the volume, a word back. Opening something else is no such thing. */
export const besideTheWork = (actions: readonly Action[]): boolean =>
  actions.length > 0 && actions.every((action) => action.type === 'scroll' || action.type === 'say' || (action.type === 'key' && (action.keys.some((key) => BESIDE_KEY.test(key)) || ZOOM.test(action.keys.join('+')))))
