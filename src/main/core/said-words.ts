/**
 * What a request says besides its verb, and whether a control's own words cover it. A word nobody accounts for
 * ("음소거 해제" on a screen with only "음소거") means another control, or none on this screen.
 */

// Words around a name, in requests and in learned names alike.
const EN_AROUND = new Set(
  'the a an to my me i this that it its please can could would you want for of on off in at and go open show click press tap select choose pick switch turn set change make take get use enable disable page screen button tab menu section setting where is one these those during up some'.split(' ')
)
export const KO_ENDING = /(?:해\s*줘요?|해\s*주세요|해줄래|해봐|줘요?|주세요|줄래|주라|봐|볼래|싶어|싶은데|요)$/
const KO_VERB = /^(?:열어|켜|꺼|눌러|눌|클릭|바꿔|전환|선택|들어가|이동|가|보여|체크|해제|좀|여기|이|그|저|데로|화면|페이지|버튼|메뉴|탭|항목|설정|으로|로|해|하고|하기|되게|있는|내|나|우리|저기|지금|일단|그냥|바로|하나|더|거라|거야|따라|보이게|바뀌게|생기게|나오게|하게|보고|바꾸고|고르고|연결할래|할래|(?:바꾸|고르|보|하|여|켜|끄|누르|들어가|가)는|거|것|곳|데)$/
const KO_PARTICLE = /(?:에서|으로|까지|부터|이랑|하고|을|를|은|는|이|가|에|의|로|도|과|와|랑)$/

export const plain = (text: string): string =>
  text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()

export const stem = (word: string): string => {
  const cut = word.replace(/(?:ing|ed|es|s)$/, '')
  return cut.length > 2 ? cut : word
}

/** The words that say which control, without the verb, its ending and the particles. */
export function contentWords(text: string): string[] {
  const out: string[] = []
  for (const word of plain(text).replace(KO_ENDING, '').split(' ')) {
    if (!word || EN_AROUND.has(word) || KO_VERB.test(word)) continue
    if (/^[a-z0-9]+$/.test(word)) out.push(stem(word))
    else {
      const bare = word.replace(KO_PARTICLE, '')
      const kept = [...bare].length >= 2 ? bare : word
      if (!KO_VERB.test(kept)) out.push(kept)
    }
  }
  return out
}

export const pairsIn = (word: string): string[] => {
  const chars = [...word]
  return chars.length < 2 ? chars : chars.slice(1).map((c, i) => chars[i]! + c)
}

/** A word of the request is somewhere in what this control is called, up to a changed ending ("섞어서", "섞기"). */
export function accounted(word: string, words: readonly string[], run: string): boolean {
  if (/^[a-z0-9]+$/.test(word)) {
    return words.some((w) => w === word || (word.length >= 4 && w.length >= 4 && (w.startsWith(word) || word.startsWith(w))))
  }
  if (run.includes(word)) return true
  const pairs = pairsIn(word)
  return pairs.filter((pair) => run.includes(pair)).length * 2 >= pairs.length
}

// Said one way and named the other: "log me in" is not "log out", "자막 꺼줘" is not the button that shows them.
const OPPOSITES: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/\bin\b|로그인/i, /\bout\b|로그아웃/i],
  [/\bup\b|위로|올려|높/i, /\bdown\b|아래로|내려|낮/i],
  [/\b(?:next|forward)\b|다음|앞으로/i, /\b(?:previous|back|last)\b|이전|뒤로/i],
  [/\b(?:show|unhide)\b|보여|보이게|표시/i, /\bhide\b|숨기|숨겨|가려|안 보이/i],
  [/\b(?:start|play|resume)\b|시작|재생|틀어/i, /\b(?:stop|pause|end)\b|멈춰|정지|중지|끝내/i],
  [/\b(?:add|new|create)\b|추가|새로|만들/i, /\b(?:remove|delete|clear)\b|제거|삭제|지우|지워|빼/i],
  [/\b(?:more|increase|bigger|larger|faster)\b|늘려|크게|키워|빠르/i, /\b(?:less|decrease|smaller|slower)\b|줄여|작게|느리/i],
  [/\b(?:old|oldest)\b|오래된/i, /\b(?:new|newest|latest|recent)\b|최신|최근/i]
]
// Taking something back needs a name that says so too: "remove my star" is not "Star".
const UNDOES = /\b(?:remove|delete|undo|cancel|un(?:star|follow|like|mute|check|pin|subscribe)\w*|stop|clear|empty|without)\b|취소|해제|중지|종료|삭제|지워|지우|비우|비워|없애|빼|그만|말고/i

/** Taking back what the other does, or the opposite of it. */
export function goesAgainst(said: string, name: string): boolean {
  for (const [a, b] of OPPOSITES) {
    const saidA = a.test(said)
    const saidB = b.test(said)
    if (saidA !== saidB && (saidA ? b.test(name) && !a.test(name) : a.test(name) && !b.test(name))) return true
  }
  return UNDOES.test(said) !== UNDOES.test(name)
}
