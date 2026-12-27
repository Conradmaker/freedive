import { CUE_MAX, CUES_MAX, FACT_MAX, MAX_FACTS, PURPOSES, type MemoryFact, type Purpose } from '@shared/facts'
import { maskSecrets } from './event-log'
import { knownTarget, searchUrl, SITE_NAMES } from './known-names'
import { requestLanguage, sanitizePromptValue } from './prompt'

/**
 * What people say of themselves while they ask for things: what they pay for, where they do what, their age, what they cannot eat.
 * Understanding it takes a model and a second or two, so nothing in a request waits for it: the words are put aside, looked at in a
 * quiet moment by a call of its own (`memory-keeper.ts`), and written down together with the words of the requests it will matter
 * for. Finding it again is then a look for those words, with no model.
 *
 * Only what the person said is ever read here, never a screen or a page: nothing on a website can put a memory there.
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Is there anything in it? No model, some microseconds. "크롬 열어줘" never gets further.

const OF_THEMSELVES =
  /(?:^|[\s,.!?])(?:나|난|나는|나도|내가|나한테|나한텐|저|저는|전|저도|제가|저희|우리)(?=[\s,])|(?:^|[\s,.])(?:내|제|우리)\s*(?:이름|나이|생일|직업|회사|집|동네|아이|애|딸|아들|아내|남편|여자친구|남자친구|엄마|아빠|강아지|고양이|맥|폰|차)|\b(?:i|i'm|i’m|i've|i’ve|we|we're|my\s+(?:name|age|birthday|job|wife|husband|partner|kids?|son|daughter|dog|cat|home|company|favou?rite))\b|私|僕|俺|わたし|うち(?:は|の)|我(?!们看看)|मैं|मेर[ाीे]|मुझे|हम/i
const LASTS =
  /항상|보통|주로|평소|늘\s|맨날|자주|매번|원래|웬만하면|되도록|가급적|앞으로|좋아하|좋아해|싫어|선호|즐겨|편해|못\s*먹|안\s*먹|알레르기|알러지|채식|비건|구독|가입(?:했|해|돼|되어)|해지|멤버십|회원|(?:쓰고|사용하고|이용하고|다니고|살고)\s*있|안\s*(?:써|쓰|봐|봄)|\d+\s*(?:살|세)(?![가-힣]*대)|(?:스물|서른|마흔|쉰|예순|일흔)\s*(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)?\s*살|년생|\b(?:always|usually|normally|mostly|never|prefer|favou?rite|like|love|hate|can'?t\s+(?:eat|stand)|allergic|allergy|vegan|vegetarian|subscribe[ds]?|subscription|cancell?ed|member(?:ship)?|years?\s+old|instead\s+of|from\s+now\s+on)\b|いつも|普段|たいてい|好き|嫌い|苦手|アレルギー|登録して|契約して|解約|歳|才です|住んで|会員|平时|平常|通常|一般都|总是|经常|喜欢|讨厌|不吃|过敏|订阅|会员|退订|岁|习惯|हमेशा|आमतौर|पसंद|नापसंद|एलर्जी|सब्सक्रिप्शन|साल\s+(?:का|की)/i
/** "나 왼손잡이인데 마우스 바꿔줘": something of them, and then what they want. */
const THEN_ASKS = /(?:는데|은데|인데|한데|거든|이라서?|라서|니까|이고|있어서|없어서)[\s,]|\b(?:so|by\s+the\s+way|btw|because|since)\b|(?:ので|だから|けど|んだけど)|(?:所以|因为)|इसलिए|क्योंकि/i
const USES = /(?:써|쓴다|써요|씁니다|봐|봐요|봅니다|해|해요|들어|들어요|시켜|시켜요|있어|있어요|이야|이에요|예요|입니다|살아|다녀)\s*[.!~]*\s*$|\b(?:use|have|pay|watch|work|live|am|'m|was\s+born)\b|使って|見て|です|働いて|用|是|有|住|在用|हूँ|है/i
/** Words for somebody else, or for a page: "저는 서른 살입니다라고 써줘". */
const DICTATED = /(?:라고|다고|이라고|라는\s*(?:글|말|문장|메시지|내용))\s*(?:좀\s*)?(?:써|적어|입력|보내|답|말해|전해|쳐|타이핑|검색|올려|남겨)|\b(?:type|write|reply|send|text|post|search(?:\s+for)?|say)\b[^.]{0,30}["“'‘:]|と(?:書いて|入力|送って|返信)|(?:写|输入|发送|回复|回)[^。]{0,10}["“：:]|받아\s*(?:적어|써)\s*(?:줘|주|봐|$)|^\s*(?:받아\s*(?:적어|써)|take\s+(?:this|a)\s+(?:down|note)|dictat)|\b(?:reply|write|tell|say|text)\b[^.]{0,30}\b(?:say|that)\s+(?:i\b|i'm)/i
const NEVER_KEPT = /비밀번호|비번|암호|패스워드|주민\s*(?:등록)?\s*번호|여권\s*번호|계좌|카드\s*번호|인증\s*번호|\b(?:password|passcode|passport|pin\s+(?:code|number)|social\s+security|card\s+number|account\s+number|api\s*key|secret|otp)\b|パスワード|暗証番号|口座|カード番号|密码|密碼|身份证|卡号|账号|पासवर्ड|खाता\s+संख्या/i

/** A question that asks what they usually do or have: its answer lasts. */
const ASKS_OF_THEM = /구독|나이|연세|몇\s*살|사이즈|치수|기종|어떤\s*(?:폰|휴대폰|기기|차|모델)|알레르기|못\s*드시|사세요|사시|\bhow\s+old\b|\bwh(?:at|ich)\s+(?:size|phone|car|laptop|device|model)\b|\bwhere\s+do\s+you\b|おいくつ|何歳|サイズ|机种|机型|尺码|多大|이용(?:하|중)|쓰시|쓰고|쓰나|사용하|선호|평소|주로|좋아하|가입|\byou\s+(?:use|have|usually|subscribe|prefer|like|pay)|\byour\s+(?:usual|preferred|favou?rite)|お使い|ご利用|普段|好き|你(?:平时|用|使用|订阅|喜欢|常)|आप\s.*(?:इस्तेमाल|पसंद)/i

/** "회사에선 윈도우 노트북 써": nobody says 나, and it is theirs all the same. */
const HABIT = /(?:에서는?|에선|엔|에는|때는|땐|거는|건)\s.*(?:써|써요|쓴다|씁니다|쓰거든|타|타요|입어|신어|마셔|먹어|시켜)\s*[.!~]*\s*$|(?:^|[\s,])mine(?:'s|’s|\s+is)\s/i
/** Whether a sentence may tell something of the person that lasts. Lets too much through rather than too little: a model looks at it next. */
export function mayTell(said: string, asked?: string): boolean {
  const text = said.trim()
  if (text.length < (asked ? 1 : 2) || text.length > 400 || NEVER_KEPT.test(text) || DICTATED.test(text) || maskSecrets(text) !== text) return false
  if (asked && ASKS_OF_THEM.test(asked) && text.length <= 80) return true
  if (HABIT.test(text) || /배우는\s*중|배우고\s*있|공부\s*(?:하고|중)|다니고\s*있|다니는\s*중|때려치/.test(text)) return true
  if (LASTS.test(text)) return OF_THEMSELVES.test(text) || !/[?？]\s*$/.test(text)
  return OF_THEMSELVES.test(text) && (USES.test(text) || THEN_ASKS.test(text) || !REQUESTS.test(text)) && !/[?？]\s*$/.test(text)
}

// ---------------------------------------------------------------------------------------------------------------------------------
// What needs no model at all: a service they name with "구독해", their age. Kept at once, so the very next request has it.

/** Words of the requests each kind of thing matters for. */
const PURPOSE_CUES: Record<Purpose, readonly string[]> = {
  watch: ['영화', '드라마', '애니', '예능', '시리즈', '틀어', '볼래', '보고싶', 'watch', 'movie', 'series', '見たい'],
  maps: ['지도', '맛집', '근처', '가는길', '가는법', '길찾', '위치', '카페', 'map', 'near', 'directions', '地図'],
  shop: ['주문', '장바구니', '최저가', '구매', '쇼핑', '사줘', '배송', 'buy', 'order', 'cart', 'shop', '買'],
  music: ['노래', '음악', '앨범', '플레이리스트', 'song', 'music', 'playlist', '曲'],
  search: ['검색', '찾아', '알아봐', 'search', 'look up', '検索', '搜索'],
  news: ['뉴스', '기사', 'news', 'headline', 'ニュース', '新闻'],
  chat: ['메시지', '카톡', '톡', '답장', '연락', 'message', 'chat', 'dm', '消息'],
  mail: ['메일', '이메일', 'mail', 'inbox', 'メール', '邮件'],
  calendar: ['일정', '약속', '캘린더', '회의', 'calendar', 'schedule', 'meeting', '予定', '日程'],
  notes: ['메모', '노트', '적어', 'note', 'memo', 'メモ', '笔记'],
  translate: ['번역', 'translate', '翻訳', '翻译'],
  food: ['배달', '시켜', '치킨', '피자', '야식', 'delivery', 'takeout', '外卖'],
  browser: ['브라우저', '사이트', '인터넷', 'browser', 'website']
}
const WATCH_SITES = new Set(['netflix', 'tving', 'wavve', 'watcha', 'laftel', 'disneyplus', 'coupangplay', 'primevideo', 'appletv'])
const PAYS = /구독|결제|가입(?:했|해|돼|되어)|멤버십|회원|\b(?:subscribe[ds]?|subscription|pay(?:ing)?\s+for|member)\b|登録して|契約して|加入して|订阅|会员|सब्सक्रिप्शन/i
const NO_MORE = /해지|끊었|끊음|안\s*(?:써|쓰|봐|봄)|탈퇴|그만\s*(?:봐|써)|\b(?:cancell?ed|no\s+longer|don'?t\s+(?:have|use|pay)|stopped)\b|解約|やめ|使っていない|退订|不(?:用|订|看)了|बंद\s+कर/i
const REQUESTS = /(?:줘|주세요|주라|줄래|할래|하자|볼까|볼래|해봐|해라|켜|꺼|열어|찾아)\s*[.!~]*$|[?？]\s*$|\b(?:please|can\s+you|could\s+you)\b|(?:て|で)(?:ください|くれ)|请|帮我/i

const plain = (text: string): string => text.toLowerCase().replace(/[\s"“”'‘’「」.,!?。，！？、~]+/g, '')
const letters = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Every name with how it is looked for, the longest first. */
const NAMED = SITE_NAMES.map(({ names }) => ({
  first: names[0]!,
  names: [...names].sort((a, b) => b.length - a.length).map((name) => ({ name: plain(name), word: /^[a-z0-9+]+$/.test(name) ? new RegExp(`(?:^|[^a-z])${name.replace(/\+/g, '\\+')}(?![a-z])`, 'i') : undefined }))
}))
/** The known sites and services a sentence names, by their first names. */
export function placesIn(text: string): string[] {
  const said = plain(text)
  const found = NAMED.flatMap(({ first, names }) => {
    const one = names.find(({ name, word }) => (word ? word.test(text) || (name.length > 5 && said.includes(name)) : said.includes(name)))
    return one ? [{ first, name: one.name }] : []
  })
  // "네이버 지도" is the map, not Naver as well.
  return found.filter((one) => !found.some((other) => other !== one && other.name !== one.name && other.name.includes(one.name) && said.split(other.name).join('').indexOf(one.name) < 0)).map((one) => one.first)
}

/** "넷플릭스는 해지했고 티빙 봐": each part by itself. */
const partsOf = (text: string): string[] => text.split(/(?<=[가-힣]고|지만|는데|어서|아서)\s+(?!있|싶|나서|보니)|(?<=[어아요다음])\s+(?=이제|근데|그리고|대신|지금은)|[,.;、，。!]|\b(?:but|and|so)\b/i).map((part) => part.trim()).filter(Boolean)

const stamp = (now: number): string => `${new Date(now).getFullYear()}-${String(new Date(now).getMonth() + 1).padStart(2, '0')}`
const idOf = (now: number, at: number): string => `f${now.toString(36)}${at.toString(36)}`

/** What a sentence tells beyond doubt: services they pay for, services they left, their age. */
export function toldOutright(said: string, now: number): { facts: MemoryFact[]; left: string[] } {
  const facts: MemoryFact[] = []
  const left: string[] = []
  if (!mayTell(said) || /[?？]\s*$/.test(said.trim())) return { facts, left }
  let gone = false
  for (const part of partsOf(said).reverse()) {
    // Korean says it last: "넷플릭스랑 티빙은 해지했어".
    const services = placesIn(part).filter((one) => WATCH_SITES.has(one))
    if (services.length === 0) continue
    gone = NO_MORE.test(part)
    if (gone) left.push(...(REQUESTS.test(said.trim()) ? [] : services))
    else if (PAYS.test(part) && !REQUESTS.test(part) && (OF_THEMSELVES.test(said) || part === said.trim().replace(/[.!~]+$/, ''))) {
      for (const where of services) facts.push({ id: idOf(now, facts.length), text: sanitizePromptValue(part, FACT_MAX), cues: [...PURPOSE_CUES.watch], does: { what: 'watch', where }, from: 'said', at: now })
    }
  }
  const age = /(?:^|\s)(?:나|난|나는|저는|전|제\s*나이는|내\s*나이는)\s*(?:올해\s*)?(?:만\s*)?(\d{1,2}|스무|(?:열|스물|서른|마흔|쉰|예순|일흔|여든)\s*(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)?)\s*(?:살|세)(?:이야|이에요|입니다|야|예요)?[.!~]*$|^(?:i'm|i’m|i\s+am)\s+(\d{1,2})(?:\s+years?\s+old)?[.!]*$|^(?:私は|僕は|俺は)?\s*(\d{1,2})\s*歳(?:です|だ)?[。!]*$|^我(?:今年)?\s*(\d{1,2})\s*岁[了。!]*$/i.exec(said.trim())
  const years = age?.slice(1).find(Boolean)
  if (years) facts.push({ id: idOf(now, 30), text: sanitizePromptValue(`${said.trim().replace(/[.!~。]+$/, '')} (${stamp(now)})`, FACT_MAX), cues: ['나이', '추천', '선물', '생일', '가입', '연령', 'age', 'birthday', 'recommend', '年齢', '年龄'], from: 'said', at: now })
  return { facts, left }
}

const NOTED: Record<string, string> = { Korean: '기억해 둘게요.', Japanese: '覚えておきます。', Chinese: '我记住了。', Hindi: 'याद रखूँगा।', English: 'Noted. I’ll remember that.' }
/** "나 넷플릭스 구독하고 있어" and nothing else: what to say to it, with no model. Undefined when something is asked for as well. */
export function onlyTells(said: string, language: string | undefined, now: number): string | undefined {
  const { facts, left } = toldOutright(said, now)
  if (facts.length + left.length === 0 || said.trim().length > 60) return undefined
  const parts = partsOf(said)
  return parts.every((part) => PAYS.test(part) || NO_MORE.test(part) || facts.some((fact) => fact.text.includes(part))) ? (NOTED[language ?? 'English'] ?? NOTED['English']) : undefined
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The question to the model, asked when nobody waits.

/** So many sentences are looked at in one go. */
export const MOST_HEARD = 12

export interface Heard {
  said: string
  /** What Freedive had asked, when this was the answer to it. */
  asked?: string
  at: number
}

const SYSTEM = `You keep the memory of an assistant that works a computer for one person by voice. You get what this person said lately, sentence by sentence, and what is remembered of them. Go through the sentences one by one and find what the person states about themselves that will still help with other requests in some months:
- what they subscribe to, are a member of, have an account with, or gave up
- the app, site or service they do a kind of thing with
- lasting tastes, allergies and what they do not eat, how they want things done or answered
- name, age, job, the town they live in, who is who around them, the devices they have
A sentence often holds both a request and such a statement ("I have a bad knee, find me a flat trail", "왼손잡이인데 마우스 설정 바꿔줘"): the statement lasts, the request does not.
What does not last: what they want done now, what they look for, watch or buy this once, moods, hunger, plans for a day, errands, questions, guesses, words they had written or sent for others. Never keep passwords, numbers of cards, accounts, documents or phones, street addresses, illness (an allergy to food is fine), religion or politics.
Reply with one JSON object and nothing else, with an entry for every sentence, two when it tells two things:
{"items":[{"n":1,"tells":"","lasts":false},{"n":2,"tells":"...","lasts":true,"op":"add","text":"...","for":["..."],"does":{"what":"watch","where":"netflix"}}],"actions":[]}
- tells: the words of the sentence that say something about the person, copied. "" when it is only a request.
- lasts: whether that will still be true and of use in some months.
- Only when it lasts: op, text, for, does.
- op: "add" for something new; "change" with "id" when it takes the place of a remembered one; "drop" with "id" when what they said ends a remembered one. What they gave up is never added. "멜론 끊고 이제 벅스로 들어" with Melon remembered is two entries: "drop" for Melon, "add" for Bugs.
- text: one short line about them in the language given in brackets before that sentence, without "the user". What changes with time gets the month in brackets ("41살 (2026-12)").
- for: 8 to 12 single words. Think of six different things they may ask for later where this helps, in other words than now, and take the words of those: things, places, brands, what is done there. For somebody who drinks no coffee after noon: ["커피","카페","라떼","스타벅스","음료","주문","배달","coffee","drink","order"]. In their language, two or three in English. For a service to watch films on: ["영화","드라마","애니","틀어","볼래","movie","series","watch"]. [] when it is about every request: how they want to be answered or spoken to, what to call them.
- does: only when they named the app or site they do this kind of thing with. what is one of ${PURPOSES.join(', ')}. where is its name in Latin letters.
- What is remembered already is not added again.`

/** The question about what was heard, with what is known so far. */
export function factsPrompt(heard: readonly Heard[], known: readonly MemoryFact[], now: number): { system: string; user: string } {
  const lines = heard.map(({ said, asked }, at) => `${at + 1}. [${requestLanguage(said) ?? 'as said'}] ${asked ? `(asked "${sanitizePromptValue(asked, 160)}") ` : ''}"${sanitizePromptValue(said, 400)}"`)
  const have = known.slice(-MAX_FACTS).map((fact) => `${fact.id}: ${sanitizePromptValue(fact.text, FACT_MAX)}`)
  return { system: SYSTEM, user: `Month: ${stamp(now)}\nRemembered:\n${have.length > 0 ? have.join('\n') : '(nothing)'}\nThe person said:\n${lines.join('\n')}` }
}

export interface Change {
  op: 'add' | 'change' | 'drop'
  id?: string
  said: string
  fact?: Pick<MemoryFact, 'text' | 'cues' | 'does'>
}

/** How much of `part` stands in `whole`, by pairs of letters. */
function covered(part: string, whole: string): number {
  const [a, b] = [letters(part), letters(whole)]
  if (a.length < 2) return b.includes(a) ? 1 : 0
  if (b.includes(a)) return 1
  let hits = 0
  for (let at = 0; at + 2 <= a.length; at += 1) if (b.includes(a.slice(at, at + 2))) hits += 1
  return hits / (a.length - 1)
}

const ONES: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
const TIMES: Record<string, number> = { 십: 10, 백: 100, 천: 1000, 十: 10, 百: 100, 千: 1000 }
const COUNTED: ReadonlyArray<[RegExp, number]> = [[/열/, 10], [/스물|스무/, 20], [/서른/, 30], [/마흔/, 40], [/쉰/, 50], [/예순/, 60], [/일흔/, 70], [/여든/, 80], [/\btwenty/i, 20], [/\bthirty/i, 30], [/\bforty/i, 40], [/\bfifty/i, 50], [/\bsixty/i, 60], [/\bseventy/i, 70]]
const COUNTED_ONES: ReadonlyArray<[RegExp, number]> = [[/하나|한\s*(?:살|명|마리|개)|\bone\b/i, 1], [/두\s*(?:살|명|마리|개)|둘|\btwo\b/i, 2], [/세\s*(?:살|명|마리|개)|셋|\bthree\b/i, 3], [/네\s*(?:살|명|마리|개)|넷|\bfour\b/i, 4], [/다섯|\bfive\b/i, 5], [/여섯|\bsix\b/i, 6], [/일곱|\bseven\b/i, 7], [/여덟|\beight\b/i, 8], [/아홉|\bnine\b/i, 9]]
/** The numbers a sentence says in words: "이백팔십" is 280, "서른두 살" 32. */
export function numbersSaid(text: string): Set<string> {
  const out = new Set<string>()
  for (const [run] of text.matchAll(/[일이삼사오육칠팔구십백천一二两三四五六七八九十百千]+/g)) {
    let [sum, one] = [0, 0]
    for (const sign of run) {
      if (sign in ONES) one = ONES[sign]!
      else { sum += (one || 1) * TIMES[sign]!; one = 0 }
    }
    // "이백팔십이야": the last 이 may be no number at all.
    out.add(String(sum + one)).add(String(sum))
  }
  const tens = COUNTED.filter(([word]) => word.test(text)).map(([, value]) => value)
  const ones = COUNTED_ONES.filter(([word]) => word.test(text)).map(([, value]) => value)
  for (const value of [...tens, ...ones, ...tens.flatMap((ten) => ones.map((one) => ten + one))]) out.add(String(value))
  return out
}

const ABOUT_ANOTHER = /^\s*(?:他|她|彼女?(?:は|が)|he\b|she\b|they\b|그는|그녀|그\s*사람|그분|상대방?|वह\s)/i
/** "이백칠십이요" is 270 and the end of a sentence, though 272 can be read out of it. */
const endsInTens = (text: string, words: string): string =>
  /[십백천]이(?=야|요|고|며|거든|니까|에요|예요|라|지|네|구|인데|었|다)/.test(words) ? text.replace(/\d*2(?!\d)/g, (number) => (words.includes(number) || !numbersSaid(words).has(String(Number(number) - 2)) ? number : String(Number(number) - 2))) : text

/** The answer, held against what was really said: only that may be kept. */
export function changesIn(reply: string, heard: readonly Heard[], known: readonly MemoryFact[], now: number): Change[] {
  const from = reply.indexOf('{')
  let items: unknown
  try {
    items = (JSON.parse(reply.slice(from, reply.lastIndexOf('}') + 1)) as { items?: unknown }).items
  } catch {
    return []
  }
  if (!Array.isArray(items)) return []
  const out: Change[] = []
  for (const item of items.slice(0, 2 * MOST_HEARD) as Array<Record<string, unknown> | null>) {
    if (!item || typeof item !== 'object' || item['lasts'] !== true) continue
    const said = typeof item['tells'] === 'string' ? item['tells'] : ''
    const words = heard.map((one) => one.said).find((one) => covered(said, one) >= 0.7)
    if (!words || !letters(said)) continue
    const id = typeof item['id'] === 'string' && known.some((fact) => fact.id === item['id']) ? item['id'] : undefined
    if (item['op'] === 'drop') {
      if (id) out.push({ op: 'drop', id, said })
      continue
    }
    let text = typeof item['text'] === 'string' ? sanitizePromptValue(item['text'], FACT_MAX + 40) : ''
    // "넷플릭스를 해지하고 티빙만 본다": what is over is taken out, not written down; the rest stays, in their words.
    if (NO_MORE.test(text) && placesIn(words).length > 0) text = partsOf(words).filter((part) => !NO_MORE.test(part) && placesIn(part).length > 0).join(', ')
    if (text.length < 2 || text.length > FACT_MAX || ABOUT_ANOTHER.test(text) || NEVER_KEPT.test(text) || maskSecrets(text) !== text || /https?:|www\.|@/.test(text)) continue
    // A number nobody said is made up; the month is ours, and "서른둘" may be written 32.
    const month = stamp(now)
    text = text.split(month).map((piece) => endsInTens(piece, words)).join(month)
    const told = `${words} ${month}`
    const spelled = numbersSaid(words)
    if ((text.replace(month, '').match(/\d+/g) ?? []).some((number) => number.length > 4 || (!told.includes(number) && !spelled.has(number)))) continue
    const cues = [...new Set((Array.isArray(item['for']) ? item['for'] : []).filter((cue): cue is string => typeof cue === 'string').map((cue) => cue.trim().toLowerCase()).filter((cue) => cue.length > 0 && cue.length <= CUE_MAX))].slice(0, CUES_MAX)
    const does = doesIn(item['does'], words)
    out.push({ op: id && item['op'] === 'change' ? 'change' : 'add', ...(id && item['op'] === 'change' ? { id } : {}), said, fact: { text, cues: does ? [...new Set([...cues, ...PURPOSE_CUES[does.what]])].slice(0, CUES_MAX) : cues, ...(does ? { does } : {}) } })
  }
  return out
}

/** "netflix", "네이버 지도", "KakaoTalk": only one that Freedive knows and the person named. */
function doesIn(value: unknown, words: string): MemoryFact['does'] {
  const { what, where } = (value ?? {}) as { what?: unknown; where?: unknown }
  if (typeof what !== 'string' || typeof where !== 'string' || !(PURPOSES as readonly string[]).includes(what)) return undefined
  const [named] = placesIn(where)
  // "naver" for 네이버 지도.
  const said = placesIn(words)
  const own = said.find((one) => one === named) ?? (named ? said.find((one) => one.startsWith(named)) : undefined)
  if (named) return own ? { what: what as Purpose, where: own } : undefined
  const app = knownTarget(where)
  return app && !/^https?:/.test(app) && NO_MORE.test(words) === false ? { what: what as Purpose, where: app } : undefined
}

/** One place each for these: the newer word counts. People have several services to watch or shop with. */
const ONE_PLACE = new Set<Purpose>(['maps', 'search', 'browser', 'mail', 'calendar', 'notes', 'translate'])

const sameThing = (a: Pick<MemoryFact, 'text' | 'does'>, b: Pick<MemoryFact, 'text' | 'does'>): boolean =>
  letters(a.text) === letters(b.text) || (a.does !== undefined && b.does !== undefined && a.does.what === b.does.what && a.does.where === b.does.where)

/** A place they named for a kind of thing when they were asked. */
export const placeFact = (what: Purpose, where: string, text: string, now: number): MemoryFact => ({ id: `p-${what}-${where}`.slice(0, 24), text: sanitizePromptValue(text, FACT_MAX), cues: PURPOSE_CUES[what].slice(0, CUES_MAX), does: { what, where }, from: 'said', at: now })

/** The memory with one fact more: it takes the place of the same one, and the oldest goes when it is full, habits first. */
export function withFact(facts: readonly MemoryFact[], fact: MemoryFact): MemoryFact[] {
  const others = facts.filter((one) => one.id !== fact.id && !sameThing(one, fact) && !(fact.does && one.does?.what === fact.does.what && ONE_PLACE.has(fact.does.what)))
  const next = [...others, fact]
  while (next.length > MAX_FACTS) {
    const habit = next.findIndex((one) => one.from === 'habit')
    next.splice(habit >= 0 ? habit : 0, 1)
  }
  return next
}

/** The memory without what they gave up ("넷플릭스 해지했어"). */
export const withoutPlaces = (facts: readonly MemoryFact[], left: readonly string[]): MemoryFact[] => (facts as MemoryFact[]).filter((fact) => !fact.does || !left.includes(fact.does.where))

/** `raw`: facts kept from these very sentences before the model was asked; its wording takes their place. */
export function applyChanges(facts: readonly MemoryFact[], changes: readonly Change[], raw: ReadonlyMap<string, string>, now: number): MemoryFact[] {
  let next = [...facts]
  changes.forEach(({ op, id, said, fact }, at) => {
    if (op === 'drop') next = next.filter((one) => one.id !== id)
    if (!fact) return
    const before = next.find((one) => one.id === id) ?? next.find((one) => { const words = raw.get(one.id); return words !== undefined && covered(said, words) >= 0.7 && (one.does === undefined || fact.does === undefined || one.does.where === fact.does.where) })
    const kept = { id: before?.id ?? idOf(now, at), from: 'said' as const, at: now, ...fact, ...(!fact.does && before?.does && op !== 'change' ? { does: before.does } : {}) }
    next = before ? withFact(next.filter((one) => one !== before), kept) : withFact(next, kept)
  })
  return next
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Finding it again: a look for its words in the request, no model.

const MOST_LINES = 6
const ALL_LINES = 16
const ALL_LETTERS = 700
const MOST_LETTERS = 600

const has = (request: string, squeezed: string, cue: string): boolean => {
  // "사" or "in" stands in half of all sentences.
  if (/^[\x20-\x7e]+$/.test(cue)) return cue.length > 1 && new RegExp(`(?:^|[^a-z])${cue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es|ing|ed)?(?![a-z])`, 'i').test(request)
  const word = plain(cue)
  return word.length > 1 || /[\u4e00-\u9fff]/.test(word) ? squeezed.includes(word) : false
}

/** The facts this request is about, the closest first; those for every request go along. */
export function recall(facts: readonly MemoryFact[], request: string, front = ''): MemoryFact[] {
  if (facts.length === 0) return []
  const squeezed = plain(request)
  const always = facts.filter((fact) => fact.cues.length === 0).slice(-3)
  const meant = facts
    .map((fact, at) => ({ fact, at, hits: fact.cues.filter((cue) => has(request, squeezed, cue)).length + (fact.does && front && plain(front).includes(plain(fact.does.where)) ? 1 : 0) }))
    .filter(({ fact, hits }) => hits > 0 && !always.includes(fact))
    .sort((a, b) => b.hits - a.hits || b.at - a.at)
    .map(({ fact }) => fact)
  const out: MemoryFact[] = []
  let length = 0
  for (const fact of [...meant.slice(0, MOST_LINES - Math.min(always.length, 2)), ...always]) {
    if (out.length >= MOST_LINES || length + fact.text.length > MOST_LETTERS) break
    out.push(fact)
    length += fact.text.length
  }
  return out
}

/** What the prompt says of a fact: where they do it comes with the page that looks something up there. */
export function factLine(fact: MemoryFact): string {
  const search = fact.does ? searchUrl(fact.does.where, 'WORDS') : undefined
  return search ? `${fact.text} (open-app "${search}" looks something up there)` : fact.text
}
export const siteOf = (fact: MemoryFact): string | undefined => SITE_NAMES.find((site) => site.names[0] === fact.does?.where)?.url

const AVOIDS = /알레르기|알러지|못\s*먹|안\s*먹|싫어|싫다|기피|\b(?:allerg\w*|can(?:'t|not)\s+eat|doesn't\s+eat|don't\s+eat|avoids?|hates?|dislikes?)\b|アレルギー|食べ(?:られ)?ない|苦手|过敏|不(?:能)?吃|讨厌|एलर्जी/i
/** What they cannot have, in single words: "새우 알레르기가 있다" is 새우. A cheaper dish with it is no better one. */
export const avoided = (facts: readonly MemoryFact[]): string[] =>
  facts.filter((fact) => AVOIDS.test(fact.text)).flatMap((fact) => fact.text.replace(AVOIDS, ' ').split(/[^\p{L}\p{N}]+/u).map((word) => word.replace(/(?:은|는|이|가|을|를|도)$/, '')).filter((word) => word.length > 1 && !/^(?:있|없|그|the|and|has|have|to|is|음식)/i.test(word)))

/** Everything else that is remembered, newest first, as far as it takes no room: a few lines cost nothing, and no list of words knows every way to ask. */
export function alsoKnown(facts: readonly MemoryFact[], found: readonly MemoryFact[]): MemoryFact[] {
  const out: MemoryFact[] = []
  let length = found.reduce((sum, fact) => sum + fact.text.length, 0)
  for (const fact of [...facts].reverse()) {
    if (found.includes(fact)) continue
    length += fact.text.length
    if (length > ALL_LETTERS || out.length + found.length >= ALL_LINES) break
    out.push(fact)
  }
  return out
}

/** Facts that go by what was asked for: "forget that I use Netflix". */
export function forgetFacts(facts: readonly MemoryFact[], query: string): { next: MemoryFact[]; removed: number } {
  const needle = plain(query)
  const [place] = placesIn(query)
  const next = facts.filter((fact) => !(needle.length > 1 && plain(fact.text).includes(needle)) && !(place && fact.does?.where === place))
  return { next, removed: facts.length - next.length }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// What they do again and again, read off the requests that went well.

const PURPOSE_OF: ReadonlyArray<readonly [Purpose, RegExp]> = [
  ['maps', /맛집|카페|가는\s*(?:길|법)|길\s*찾|지도|근처|위치|\b(?:near|directions?|restaurants?|map)\b|地図|近く|地图|附近/i],
  ['music', /노래|음악|앨범|플레이리스트|\b(?:songs?|music|playlist)\b|曲|音楽|歌/i],
  ['watch', /영화|드라마|애니|예능|시리즈|\b(?:movies?|series|episodes?|show)\b|映画|ドラマ|アニメ|电影|电视剧/i],
  ['news', /뉴스|기사|\bnews\b|ニュース|新闻/i],
  ['translate', /번역|\btranslate\b|翻訳|翻译/i],
  ['shop', /주문|장바구니|최저가|구매|가격|사\s*(?:줘|고)|\b(?:buy|order|cart|cheapest|price)\b|買|注文|购买|下单/i],
  ['search', /검색|찾아|\bsearch\b|検索|搜索/i]
]
const HABIT_TIMES = 3
const HABIT_SHARE = 0.75
const HABIT_DAYS = 45

const LABELS: Record<string, Partial<Record<Purpose, string>>> = {
  ko: { maps: '지도와 장소', music: '음악', watch: '영화·드라마', news: '뉴스', translate: '번역', shop: '쇼핑', search: '검색' },
  en: { maps: 'Maps and places', music: 'Music', watch: 'Films and series', news: 'News', translate: 'Translation', shop: 'Shopping', search: 'Searching' }
}
const called = (where: string, korean: boolean): string => {
  const names = SITE_NAMES.find((site) => site.names[0] === where)?.names ?? [where]
  return (korean ? names.find((name) => /[가-힣]/.test(name)) : undefined) ?? where
}

/** Which place of theirs a request goes to, and for what: "쿠팡에서 생수 주문해줘" → shop at coupang. */
export function placeUsed(request: string): MemoryFact['does'] {
  const places = placesIn(request)
  if (places.length !== 1) return undefined
  const where = places[0]!
  const names = SITE_NAMES.find((site) => site.names[0] === where)!.names
  // The place itself says "지도" or "뉴스" as well: what is left of the sentence, then the name.
  const rest = names.reduce((left, name) => left.replace(new RegExp([...name].map((letter) => letter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'gi'), ' '), request)
  const what = PURPOSE_OF.find(([, words]) => words.test(rest))?.[0]
  return what ? { what, where } : undefined
}

export const habitKey = (does: NonNullable<MemoryFact['does']>): string => `${does.what}:${does.where}`
/**
 * After the person changed the list in Settings: a line they rewrote says where by itself now, and a habit they took out is not to
 * come back from the same old requests.
 */
export function afterEdit(before: readonly MemoryFact[], next: readonly MemoryFact[], dropped: readonly string[]): { facts: MemoryFact[]; dropped: string[] } {
  const facts = next.map((fact) => {
    const old = before.find((one) => one.id === fact.id)
    if (!old || old.text === fact.text) return fact
    const { does, ...rest } = fact
    const places = placesIn(fact.text)
    const where = does && (places.includes(does.where) || (places.length === 0 && plain(fact.text).includes(plain(does.where))) ? does.where : places[0])
    // Their own words from here on.
    return { ...rest, from: 'said' as const, ...(does && where ? { does: { what: does.what, where } } : {}) }
  })
  const kept = new Set(facts.flatMap((fact) => (fact.does ? [habitKey(fact.does)] : [])))
  const gone = before.flatMap((fact) => (fact.from === 'habit' && fact.does && !facts.some((one) => one.id === fact.id) ? [habitKey(fact.does)] : []))
  return { facts, dropped: [...new Set([...dropped, ...gone])].filter((key) => !kept.has(key)).slice(-40) }
}

/** Habits in the requests of the last weeks: the same place for the same thing, at least three times and nearly always. */
export function habitsIn(requests: ReadonlyArray<{ text: string; at: number }>, now: number): MemoryFact[] {
  const seen = new Map<Purpose, Map<string, number>>()
  let korean = 0
  for (const { text, at } of requests) {
    if (now - at > HABIT_DAYS * 86_400_000) continue
    korean += /[가-힣]/.test(text) ? 1 : -1
    const used = placeUsed(text)
    if (!used) continue
    const places = seen.get(used.what) ?? new Map<string, number>()
    places.set(used.where, (places.get(used.where) ?? 0) + 1)
    seen.set(used.what, places)
  }
  return [...seen].flatMap(([what, places]) => {
    const all = [...places.values()].reduce((sum, count) => sum + count, 0)
    const [where, times] = [...places].sort((a, b) => b[1] - a[1])[0]!
    if (times < HABIT_TIMES || times / all < HABIT_SHARE) return []
    const ko = korean > 0
    const label = LABELS[ko ? 'ko' : 'en']![what] ?? what
    return [{ id: `h-${what}`, text: ko ? `${label}: 주로 ${called(where, true)}에서` : `${label}: mostly on ${called(where, false)}`, cues: PURPOSE_CUES[what].slice(0, CUES_MAX), does: { what, where }, from: 'habit' as const, at: now }]
  })
}

/** The memory with the habits seen now. What they said themselves counts more, and a habit that was forgotten stays so. */
export function withHabits(facts: readonly MemoryFact[], habits: readonly MemoryFact[], dropped: ReadonlySet<string> = new Set()): MemoryFact[] {
  let next = [...facts]
  for (const habit of habits) {
    if (dropped.has(habitKey(habit.does!)) || next.some((one) => one.from === 'said' && one.does?.what === habit.does!.what)) continue
    const before = next.find((one) => one.id === habit.id)
    if (before?.does?.where === habit.does!.where) continue
    next = withFact(next.filter((one) => one !== before), habit)
  }
  return next.length === facts.length && next.every((one, at) => one === facts[at]) ? (facts as MemoryFact[]) : next
}
