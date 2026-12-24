// "내 구독 목록 확인해봐", "이 후기 읽고 주차 어떤지 알려줘": the answer is what is written there. A look at the screen shows a
// part of it, and "확인했습니다" is no answer (TASK-85).

const TELL =
  /(?:확인|체크)\s*(?:해|좀)|알려\s*(?:줘|주|줄)|말해\s*(?:줘|주)|읽어|읽고|요약|정리해|비교해|뭐(?:가|야|라고|라|지|래)|무슨|어떤지|어때|얼마|몇\s*(?:개|명|시|번|월|일|분|원)|있는지|인지\s|언제|\b(?:tell\s+me|read|summari[sz]e|summary|check|compare|what(?:'s|\s+is|\s+are|\s+does|\s+do)?|which|how\s+(?:much|many|long)|who|when)\b|教えて|確認して|読んで|要約|まとめて|比べて|いくつ|いくら|何が|告诉我|看看|读一下|总结|概括|比较|多少|几个|有哪些|बताओ|बताइए|पढ़|सारांश|कितन|क्या\s+(?:है|हैं|लिखा)/i
/** "확인 버튼 눌러줘", "check the box": something to press. */
const PRESS = /확인\s*(?:버튼|을|를)?\s*(?:눌|클릭)|체크\s*박스|체크\s*(?:해제|표시)|\bcheck\s+(?:the\s+)?(?:box|checkbox|all)\b|\buncheck\b/i

export const asksToTell = (said: string): boolean => TELL.test(said) && !PRESS.test(said)

export const TELL_NOTE =
  'The user wants to know what is there. Write done only once you have read it, and give the answer itself in its summary: the names, numbers and dates that are written there. Of a list, name the first ten or so; say how many there are only when the page itself writes that number, never by your own count. "I checked it" is no answer.'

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
