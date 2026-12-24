// "내 구독 목록 확인해봐", "이 후기 읽고 주차 어떤지 알려줘": the answer is what is written there. A look at the screen shows a
// part of it, and "확인했습니다" is no answer (TASK-85).

const TELL =
  /(?:확인|체크)\s*(?:해|좀)|알려\s*(?:줘|주|줄)|말해\s*(?:줘|주)|읽어|읽고|요약|정리해|비교해|뭐(?:가|야|라고|라|지|래)|무슨|어떤지|어때|얼마|몇\s*(?:개|명|시|번|월|일|분|원)|있는지|인지\s|언제|\b(?:tell\s+me|read|summari[sz]e|summary|check|compare|how\s+(?:much|many|long))\b|教えて|確認して|読んで|要約|まとめて|比べて|いくつ|いくら|何が|告诉我|看看|读一下|总结|概括|比较|多少|几个|有哪些|बताओ|बताइए|पढ़|सारांश|कितन|क्या\s+(?:है|हैं|लिखा)/i
/** "확인 버튼 눌러줘", "check the box": something to press. */
const PRESS = /확인\s*(?:버튼|을|를)?\s*(?:눌|클릭)|체크\s*박스|체크\s*(?:해제|표시)|\bcheck\s+(?:the\s+)?(?:box|checkbox|all)\b|\buncheck\b/i

/** An English question. "When the order is right, press Done" and "the tab which is open" ask nothing, and told to answer, the brain worked differently. */
const QUESTION = /(?:^|[.!?,;:]\s+|\band\s+)(?:so\s+)?(?:what|which|who|when)(?:'s|\b)[^.!?]*\?|^(?:what|who|which)(?:'s|\b)|^when\s+(?:is|are|was|were|do|does|did|will|can)\b|\b(?:see|find\s+out|look\s+up|know|say|show\s+me)\s+(?:what|which|who|when)\b/i
/** "바탕화면 정리해줘", "민수한테 늦는다고 알려줘", "check out": a deed, not an answer. */
const DEED = /(?:폴더|바탕\s*화면|파일|탭|창|메일함|받은\s*편지함|책상)(?:들|을|를|부터|좀|\s)*(?:\S+\s)?정리|\S(?:에게|한테|께)\s.{0,40}(?:알려|말해|전해)|\bcheck(?:ing)?\s*(?:out|in)\b/i

export const asksToTell = (said: string): boolean => (TELL.test(said) || HOW_MANY.test(said) || QUESTION.test(said.trim())) && !PRESS.test(said) && !DEED.test(said)

export const TELL_NOTE =
  'The user wants to know what is there. Write done only once you have read it, and give the answer itself in its summary: the names, numbers and dates that are written there. Of a list, name the first ten or so; say how many there are only when the page itself writes that number, never by your own count. "I checked it" is no answer.'

/** "How many orders are over 30,000 won?": the number written before the names was wrong (step-5: "4 orders: …" and three of them). */
const HOW_MANY = /몇\s*(?:개|건|명|곳|권|장|편|통|가지|군데)|\bhow\s+many\b|いくつ|何(?:個|件|人|冊|本)|(?:几|多少)(?:个|件|条|单|人|本)|कितने|कितनी/i
export const asksHowMany = (said: string): boolean => HOW_MANY.test(said)
export const COUNT_NOTE =
  'They ask how many. If the page writes that number, say it. Else go through the list row by row and write the names of those that fit first, then the number, counted off those names: "A, B and C: 3 in all". Never the number before the names.'

/** How much of a page goes with one step. */
export const PAGE_TEXT_MAX = 7000

/** A page's text as it is told to the brain: blank lines gone, the same line in a row once, cut at a line. */
export function pageWords(text: string): { text: string; cut: boolean } | undefined {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .filter((line, index, all) => line && line !== all[index - 1])
  const whole = lines.join('\n')
  if (whole.length < 40) return undefined
  if (whole.length <= PAGE_TEXT_MAX) return { text: whole, cut: false }
  const end = whole.lastIndexOf('\n', PAGE_TEXT_MAX)
  return { text: whole.slice(0, end > PAGE_TEXT_MAX / 2 ? end : PAGE_TEXT_MAX), cut: true }
}
