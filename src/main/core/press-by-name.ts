import type { ScreenElement } from './element-table'
import { isTalk, joinsDeeds } from './short-said'

// "어 필터 버튼 좀 눌러줘", "쇼핑으로 가자", "サウンドのとこ開いて", "点一下蓝牙": the name in a request to press or open one thing,
// however it is wrapped, and the one listed control that is called so. The label has to be that name, whole: a near miss is
// for the word pick or the brain (TASK-92).

interface Press {
  /** What it may be called, the longest first: "뉴스 탭" as it is, then "뉴스". */
  names: string[]
  /** The kind of control said along ("버튼", "tab"), as roles. */
  kind?: RegExp
  /** The same request without what is around it, for the rules that match words: "필터 버튼 눌러줘". */
  plain: string
}

const LEAD = /^(?:(?:음+|어+|아+|오|야|저기요?|자|그럼|근데|이제|그리고|일단|우선|먼저|참|잠깐|잠깐만|えっと|えーと|あの|じゃあ|ねえ|あ|とりあえず|嗯+|呃+|那个|那|诶|欸|好|好的|um+|uh+|hmm+|ok(?:ay)?|hey|so|now|well|and|alright|please|just)(?:[\s,.、，。…!]+))+/i
const TAIL = /(?:[\s,.、，]+(?:이제|지금|빨리|얼른|당장|어서|좀|한번|please|now|for\s+me|thanks|thank\s+you|real\s+quick|quickly))+$/i

const KO_KIND = '버튼|링크|탭|메뉴|아이콘|항목|배너|카테고리|채널'
const KO_PLACE = '쪽|데|란|칸|부분|페이지|화면|창|코너|섹션'
const KO_SOFT = '(?:(?:좀|쫌|한번|한\\s번|다시|바로|빨리|얼른|그냥|살짝|잠깐)\\s*)*'
const KO_END = '(?:\\s*(?:해|하|줘요|줘|주세요|주라|줄래요|줄래|주실래요|주시겠어요|줄\\s?수\\s?있어|봐줘|봐요|봐|보자|볼래|볼까|자|라|요|죠|좀|될까|ㄱㄱ|고고|부탁해))*'
const KOREAN = new RegExp(`^(.+?)\\s*${KO_SOFT}(눌러|누르|눌르|클릭|선택|들어가|들가|드가|이동|넘어가|열어|열|띄워|가)${KO_END}$`)
const JAPANESE = /^(.+?)\s*(?:(?:ちょっと|一回|もう一回)\s*)*(押し(?:て)?|クリック(?:し(?:て)?)?|タップ(?:し(?:て)?)?|開い(?:て)?|選ん(?:で)?|選択(?:し(?:て)?)?|行っ(?:て)?|入っ(?:て)?)(?:みて|ください|下さい|くれる|くれない|もらえる|ほしい|ね|よ|お願い)*$/
const CHINESE = /^(?:请|請|帮我|幫我|给我|給我|麻烦|麻煩|再|先)*(点一下|点一點|點一下|点下|点开|點開|点击|點擊|点|點|打开|打開|进入|進入|进|進|去|到|选择|選擇|选|選|切换到|切換到|切到)(?:一下)?(?:那个|那個|这个|這個)?\s*(.+?)(?:一下|吧|啊|呀|呗|嘛|啦|了|好吗|行吗|可以吗|谢谢)*$/
const HINDI = /^(.+?)\s*(?:पर|को|में)?\s*(क्लिक|दबाओ|दबा|खोलो|खोल|जाओ|चलो|चुनो|टैप)(?:\s*(?:करो|कर|दो|दे|दीजिए|कीजिए|ना|प्लीज़|यार|भाई))*$/
const ENGLISH = /^(?:(?:can|could|would|will)\s+you\s+(?:please\s+)?|let'?s\s+|go\s+ahead\s+and\s+|i\s+(?:want|need)\s+(?:you\s+)?to\s+)*(click|tap|press|hit|push|open|open\s+up|go\s+(?:in)?to|go\s+over\s+to|head\s+to|jump\s+to|select|choose|pick|take\s+me\s+to|bring\s+up)(?:\s+on)?\s+(?:the\s+)?(.+?)$/i

const KINDS: ReadonlyArray<readonly [RegExp, RegExp]> = [
  [/\s*(?:버튼|ボタン|按钮|按鈕|बटन|button)$/i, /button/i],
  [/\s*(?:링크|リンク|链接|連結|लिंक|link)$/i, /link/i],
  [/\s*(?:탭|タブ|标签|標籤|टैब|tab)$/i, /tab|radio|link|button/i],
  [/\s*(?:메뉴|メニュー|菜单|選單|मेनू|menu)$/i, /menu|button|link/i],
  [/\s*(?:아이콘|항목|배너|카테고리|채널|アイコン|項目|チャンネル|图标|選項|选项|频道|頻道|आइकन|चैनल|icon|item|category|channel)$/i, /./]
]
const AROUND = [
  /\s*(?:으로|로|에다가|에다|에|을|를)$/,
  /(?:を|に|へ|は|が)$/,
  /\s+(?:पर|को|में)$/,
  new RegExp(`\\s*(?:${KO_PLACE})$`),
  /\s*(?:거|것|꺼|걸)$/,
  /(?<=[가-힣]{2})함$/,
  /の?(?:ところ|とこ|ほう|方|ページ|画面|やつ)$/,
  /(?:那边|那邊|那里|那個|那个|页面|頁面|的)$/,
  /\s+(?:वाला|वाली|वाले)$/,
  /\s+(?:page|section|part|one|area|screen|pane|panel)$/i,
  /\s+(?:좀|쫌|한번|한\s번|다시|바로)$/
]
const WHERE = /^(?:(?:화면|여기|위|아래|밑|옆|오른쪽|왼쪽|상단|하단|맨\s?위|맨\s?아래)\s*(?:에서|에\s?있는|에|의|쪽)?\s+|(?:이|저|그)\s+|上の|下の|右の|左の|その|この|(?:上面|下面|右边|左边)的?|(?:the|my|your|that|this)\s+)+/i
/** Going somewhere is said among people too ("카페 가자"): with "으로", a place word or "줘" it is said to a screen. */
const GOES = /^가$/
const TO_A_SCREEN = new RegExp(`(?:으로|로|(?:${KO_PLACE}|${KO_KIND})(?:에|을|를)?)\\s*(?:(?:좀|한번|바로|빨리|그냥)\\s*)*가|가\\s?(?:줘|주)`)

/** The request to press or open one named thing, or undefined. */
export function pressRequest(text: string): Press | undefined {
  const said = text.trim().normalize('NFC').replace(/[.!?~。！？…]+$/g, '').replace(LEAD, '').replace(TAIL, '').trim()
  if (!said || said.length > 40) return undefined
  const hangul = /[가-힣]/.test(said)
  const found = hangul ? KOREAN.exec(said) : /[\u3040-\u30ff]/.test(said) ? JAPANESE.exec(said) : /[\u0900-\u097f]/.test(said) ? HINDI.exec(said) : /[\u4e00-\u9fff]/.test(said) ? CHINESE.exec(said) : ENGLISH.exec(said)
  // "뉴스 탭", "공유 버튼": the kind of control is said, so it is one, and pressing is all that can be meant.
  if (!found) {
    const kind = KINDS.find(([word]) => word.test(said))
    const name = kind ? said.replace(kind[0], '').trim() : ''
    return name && name.split(/\s+/).length <= 3 && !/^(?:새|이|그|다음|이전|new|this|that|the|next|previous|新しい|次の|前の|新|下一个|上一个|नया|अगला)/i.test(name) ? { names: [said, name], kind: kind![1], plain: said } : undefined
  }
  const [verb, whole] = /[\u4e00-\u9fff]/.test(found[1]!) && CHINESE.exec(said) === null ? [found[2]!, found[1]!] : found[2] && (hangul || !(CHINESE.test(said) || ENGLISH.test(said))) ? [found[2], found[1]!] : [found[1]!, found[2]!]
  if (hangul && GOES.test(verb) && !TO_A_SCREEN.test(said)) return undefined
  const names: string[] = []
  let kind: RegExp | undefined
  const add = (name: string): void => {
    if (name && name.split(/\s+/).length <= 4 && !names.includes(name)) names.push(name)
  }
  let name = whole.trim()
  add(name)
  for (let round = 0; round < 6; round += 1) {
    const role = KINDS.find(([word]) => word.test(name) && name.replace(word, '').trim())
    const around = AROUND.find((word) => word.test(name) && name.replace(word, '').trim())
    if (role) kind ??= role[1]
    const next = role ? name.replace(role[0], '') : around ? name.replace(around, '') : name.replace(WHERE, '')
    if (next === name) break
    name = next.trim()
    add(name)
  }
  if (names.length === 0) return undefined
  const plain = hangul ? `${name}${kind ? ` ${/버튼|링크|탭|메뉴/.exec(whole)?.[0] ?? ''}`.trimEnd() : ''} ${/눌|누|클릭|선택/.test(verb) ? '눌러줘' : '열어줘'}` : said
  return { names, kind, plain }
}

const letters = (text: string): string => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
/** "좋아요(k)", "Search (⌘K)", "검색 키보드 단축키 /": how the key is told is no part of the name. */
const named = (label: string): string => letters(label.replace(/\s*[(（[][^)）\]]{1,12}[)）\]]\s*$/, '').replace(/\s*(?:키보드 단축키|keyboard shortcut|キーボード ショートカット|键盘快捷键).*$/i, '')) || letters(label)

/** Vowels that sound alike written alike, for a word the ear took for another: "매일" for 메일. */
function heard(text: string): string {
  const SAME: Record<number, number> = { 1: 5, 3: 7, 10: 15, 11: 15 }
  return [...text].map((one) => {
    const at = one.charCodeAt(0) - 0xac00
    if (at < 0 || at >= 11172) return one
    const [head, vowel, tail] = [Math.floor(at / 588), Math.floor((at % 588) / 28), at % 28]
    return String.fromCharCode(0xac00 + head * 588 + (SAME[vowel] ?? vowel) * 28 + tail)
  }).join('')
}

const DEAD = /static\s*text|^text$|^image$|^group$|^heading$/i

/** The one listed control that is called what the request says, or undefined. */
export function pressByName<T extends Pick<ScreenElement, 'label'> & { role?: string; disabled?: boolean }>(request: Press, elements: readonly T[] | null | undefined): T | undefined {
  const all = (elements ?? []).filter((one) => !DEAD.test(one.role ?? ''))
  const only = (fits: (one: T) => boolean): T | undefined | null => {
    const found = all.filter(fits)
    if (found.length === 0) return undefined
    const ofKind = request.kind && found.length > 1 ? found.filter((one) => request.kind!.test(one.role ?? '')) : found
    return ofKind.length === 1 && !ofKind[0]!.disabled ? ofKind[0] : null
  }
  for (const name of request.names) {
    const key = letters(name)
    const one = key ? only((each) => named(each.label) === key || letters(each.label) === key) : undefined
    if (one !== undefined) return one ?? undefined
  }
  const last = letters(request.names.at(-1)!)
  if (request.kind && [...last].length >= 2) {
    // "필터 버튼": the one button with that word in its name, "검색 필터".
    const one = only((each) => request.kind!.test(each.role ?? '') && each.label.length <= 24 && each.label.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(last))
    if (one !== undefined) return one ?? undefined
  }
  if (/^[가-힣]{2,}$/.test(last)) return only((each) => heard(named(each.label)) === heard(last)) ?? undefined
  return undefined
}

/** What the model on this Mac calls opening something, and what people call it. */
const OPENS = /^(?:please )?(?:open|go (?:in)?to|click|press|tap|hit|show|select|enter|visit|view|find|check|choose|access|launch|look at|read|display|navigate to|expand)\b/
const TO_OPEN = /눌러|누르|클릭|들어가|들가|드가|열어|열래|열자|띄워|펼쳐|보여|볼래|볼란|보자|보러|봐|가\s?(?:줘|자|봐|보)|찍어|골라|선택|押し|開い|クリック|選ん|見せ|見たい|見よ|行っ|入っ|タップ|点|點|打开|打開|进|進|去|看|选|選|खोल|दबा|क्लिक|दिखा|जाओ|चलो|देख|\b(?:open|click|press|hit|tap|go|take me|show|see|check|pull up|bring up|look at|get me|select|pick)\b/i
/** These do more than open something: the brain looks first. */
const DOES_MORE = /삭제|지우|휴지통|전송|보내|결제|구매|주문|신청|탈퇴|로그아웃|구독|담기|저장|削除|送信|購入|注文|支払|ログアウト|删除|刪除|发送|發送|付款|购买|購買|下单|退出|हटा|भेज|खरीद|भुगतान|\b(?:delete|remove|trash|send|submit|pay|buy|purchase|order|checkout|subscribe|unsubscribe|log ?out|sign ?out|save|add)\b/i
const PARTICLE = '(?:을|를|이|가|은|는|으로|로|에서|에|도|만|이나|나|의|란|칸|쪽|탭|버튼|메뉴|링크|페이지|부터|하는|하기|이랑|랑|요)'

/** Where a list goes on: said of days and episodes as well ("다음 날 오는 걸로만"). By itself, such a name is asked for in other words. */
const GOES_ON = /^(?:다음|이전|뒤로|앞으로|더\s?보기|next|previous|prev|back|more|次へ?|前へ?|戻る|下一[页頁个個]?|上一[页頁个個]?|返回|更多|अगला|पिछला)$/i
/** What may stand right before the name of a control. Any other word belongs to the name: "다음 카페" is a site, not "카페". */
const BEFORE_IT = /(?:^|[\s,.]|서|고|게|데|면|는|은|던|한|에|로|이|가|을|를|도|만|의|야|아|어|네|요|다|죠|지|니|까|까지|부터|저기|여기|거기|그|저|좀|일단|먼저|이제|그냥|빨리|다시|어디|있는|버튼|탭|메뉴)$/
const BEFORE_IT_EN = /(?:^|[,.!?]|\b(?:the|a|an|my|your|our|this|that|on|to|into|in|at|of|for|open|click|press|hit|tap|show|see|check|and|then|just|me|up|please|with|visit|find|from|go))$/i

function saysLabel(said: string, label: string, anywhere = false): boolean {
  const name = label.replace(/\s*[(（[][^)）\]]{1,12}[)）\]]\s*$/, '').trim().toLowerCase()
  const least = /[a-z]/.test(name) ? 3 : 2
  if ([...letters(name)].length < least || name.length > 24) return false
  const exact = name.split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*')
  if (GOES_ON.test(name) && !anywhere) return false
  if (/[가-힣]/.test(name)) return [...said.matchAll(new RegExp(`(?:^|[^가-힣a-z0-9])${exact}(?:${PARTICLE}{0,2})(?=$|[^가-힣a-z0-9])`, 'gi'))].some((found) => anywhere || BEFORE_IT.test(said.slice(0, found.index).trim()))
  if (/[\u3040-\u30ff\u4e00-\u9fff]/.test(name)) return said.includes(name)
  return [...said.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${exact}(?![\\p{L}\\p{N}])`, 'giu'))].some((found) => anywhere || !/[a-z]/.test(name) || BEFORE_IT_EN.test(said.slice(0, found.index).trim()))
}

/**
 * "길 좀 찾아보게 지도 들어가 줘" with a link "지도" listed: the one control whose whole name is a word of the sentence, when the
 * model on this Mac says as well that something is to be opened.
 */
export function pressByWord<T extends Pick<ScreenElement, 'label'> & { role?: string; disabled?: boolean }>(text: string, short: string, elements: readonly T[] | null | undefined): T | undefined {
  const said = text.trim().normalize('NFC').toLowerCase()
  if (!OPENS.test(short.trim().toLowerCase()) || !TO_OPEN.test(said) || isTalk(said) || joinsDeeds(said)) return undefined
  const found = (elements ?? []).filter((one) => !DEAD.test(one.role ?? '') && !/field|combo\s*box|search/i.test(one.role ?? '') && saysLabel(said, one.label, true))
  const longest = Math.max(0, ...found.map((one) => letters(one.label).length))
  // "지도" and "지도 검색" both said: the longer one is meant.
  const best = found.filter((one) => letters(one.label).length === longest)
  const others = found.filter((one) => !best.includes(one) && !letters(best[0]?.label ?? '').includes(letters(one.label)))
  return best.length === 1 && others.length === 0 && saysLabel(said, best[0]!.label) && !best[0]!.disabled && !DOES_MORE.test(best[0]!.label) ? best[0] : undefined
}
