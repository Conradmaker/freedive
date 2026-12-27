import { aBit, kindOf, type Everyday, type Folder, type Pane, type SortBy } from './everyday-asks'

// "손에 밀가루 묻어서 그러는데 이거 잠깐만 세워줘": no rule knows such a sentence. The model that comes with the Mac says in a few
// words what the computer should do ("Stop video"), in 0.2 s and without leaving the Mac. It understands every way of speaking,
// but it always finds something to do, also when somebody only talks. So two signs have to agree: what it says, and a word of the
// person's own that names the same thing ("세워"). How much, which one and which way always come from the person's own words
// (TASK-92; of 160 sentences that only sound like a command the model alone acted on 19).

/** Which way, in the person's own words. "안 들려", "글씨가 작아" ask for more. */
const UP = /올려|올리|키워|키우|키아|키와|높여|높이|높혀|크게|커지|위로|위쪽|밝게|환하게|환히|빨리|빠르게|안\s?들|작[아은네다]|안\s?보[이여]|어두(?:워|운|컴)|上げ|上に|大き[くめな]|明る|速く|早く|聞こえな|見えな|読めな|读不|调高|調高|调大|調大|加大|提高|大一?[点點些声聲]|大声|再大|亮一?[点點些]|快一?[点點些]|往上|听不|聽不|看不|बढ़ा|ऊपर|तेज़|तेज|ज़ोर|बड़ा|सुनाई नहीं|\b(?:up|louder|raise|increase|higher|bigger|larger|brighter|faster|crank|boost|enlarge|tiny|can'?t (?:hear|read|see))\b/i
const DOWN = /내려|내리|낮춰|낮추|줄여|줄이|작게|아래|밑으로|밑에|어둡게|느리게|천천|조용|시끄|귀\s?(?:아|따)|눈\s?(?:부|아)|커서|크다|빨라|빠르다|빠른|下げ|下に|小さ[くめ]|暗く|遅く|ゆっくり|静か|うるさ|まぶし|眩し|小声|调低|調低|调小|調小|降低|小一?[点點些声聲]|再小|暗一?[点點些]|慢一?[点點些]|往下|下滑|吵|刺眼|कम|नीचे|धीरे|धीमी|धीमा|छोटा|शोर|\b(?:down|quieter|lower|decrease|reduce|smaller|darker|dimmer|slower|softer|loud|dim|further|blinding)\b/i
const LITTLE = /좀만|쫌만|조금|쪼금|쪼끔|쪼매|쬐끔|살짝|약간|한\s?칸|한\s?단계|\b(?:a\s+(?:little|bit|tad|touch|notch)|slightly|somewhat)\b|ちょっと|ちょい|少し|一点|一點|一些|थोड़/i
const LOTS = /많이|훨씬|엄청|이빠이|더\s?더|확\s|확$|쭉|쫙|한참|왕창|팍|\b(?:way|a\s+lot|much|all\s+the\s+way|loads)\b|もっと|ずっと|ぐっと|たくさん|很多|多一点|大幅|बहुत|काफ़ी/i
const amount = (said: string, little: number, usual: number, lots: number): number => (LITTLE.test(said) ? little : LOTS.test(said) ? lots : usual)

/** "The screen's too dim": the word for one way, said because the other is wanted. */
const TOO_LITTLE = /\btoo (?:dim|dark|quiet|low|small|tiny|slow|soft|faint)\b|\b(?:can'?t|hard to|cannot) (?:hear|see|read|make out)\b/i
const TOO_MUCH = /\btoo (?:bright|loud|high|big|large|huge|fast)\b/i
/** 1, -1, or 0 when the person says neither ("와 저 소리 봐라"). When both ways stand there, the model's words settle it. */
function wayOf(said: string, short: string): 1 | -1 | 0 {
  if (TOO_LITTLE.test(said) !== TOO_MUCH.test(said)) return TOO_LITTLE.test(said) ? 1 : -1
  const [up, down] = [UP.test(said), DOWN.test(said)]
  if (up !== down) return up ? 1 : -1
  if (!up) return 0
  const [upSaid, downSaid] = [/\b(?:up|increase|raise|louder|higher|bigger|larger|brighter|faster|zoom in|enlarge|more)\b/.test(short), /\b(?:down|decrease|reduce|lower|quieter|smaller|darker|dim|slower|zoom out|less)\b/.test(short)]
  return upSaid === downSaid ? 0 : upSaid ? 1 : -1
}

const DIGITS: Record<string, number> = {
  영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 스무: 20,
  '〇': 0, 零: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
  एक: 1, दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, छह: 6, सात: 7, आठ: 8, नौ: 9, दस: 10, पंद्रह: 15, बीस: 20, तीस: 30, पचास: 50,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, half: 0.5, couple: 2, few: 3
}
const UNITS: Record<string, number> = { 십: 10, 백: 100, 천: 1000, 十: 10, 百: 100, 千: 1000 }
const NUMBER = '(\\d+(?:\\.\\d+)?|[영공일이삼사오육칠팔구십백천]+(?:\\s?[점쩜]\\s?[영공일이삼사오육칠팔구]+)?|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|스무|[〇零一二两兩三四五六七八九十百千]+|एक|दो|तीन|चार|पाँच|पांच|दस|पंद्रह|बीस|तीस|पचास|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|fifty|sixty|(?:a )?couple(?: of)?|(?:a )?few)'

/** "120", "백이십", "일 점 오", "八十五", "twenty" as a number; NaN when it is none. */
export function numberOf(said: string): number {
  const text = said.trim().toLowerCase().replace(/^a | of$/g, '')
  if (/^\d+(?:\.\d+)?$/.test(text)) return Number(text)
  if (text in DIGITS) return DIGITS[text]!
  const [whole, part] = text.split(/\s?[점쩜]\s?/)
  let [sum, digit] = [0, NaN]
  for (const letter of whole!.replace(/\s/g, '')) {
    if (letter in UNITS) {
      sum += (Number.isNaN(digit) ? 1 : digit) * UNITS[letter]!
      digit = NaN
    } else if (letter in DIGITS && Number.isNaN(digit)) digit = DIGITS[letter]!
    else return NaN
  }
  const value = sum + (Number.isNaN(digit) ? 0 : digit)
  if (part === undefined) return value
  const after = [...part].map((letter) => DIGITS[letter] ?? NaN)
  return after.some(Number.isNaN) ? NaN : Number(`${value}.${after.join('')}`)
}
const numberBefore = (said: string, unit: string): number | undefined => {
  const found = new RegExp(`${NUMBER}\\s?(?:${unit})`, 'i').exec(said)
  const value = found ? numberOf(found[1]!) : NaN
  return Number.isNaN(value) ? undefined : value
}

const NTH = /(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d{1,2})\s?번\s?째|([一二三四五六七八九十]|\d{1,2})\s?(?:番目|つ目|番のやつ)|第\s?([一二三四五六七八九十]|\d{1,2})\s?(?:个|個|条|條|篇|首|部|名)?|\b(\d{1,2})(?:st|nd|rd|th)\b|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b|(पहल[ाेी]|दूसर[ाेी]|तीसर[ाेी]|चौथ[ाेी]|पाँचव[ाेी]|पांचव[ाेी])|(맨\s?위|제일\s?위|맨\s?처음|젤\s?위|一番上|いちばん上|最上面|सबसे ऊपर|\btop\b)|(마지막|맨\s?(?:밑|아래|끝)|제일\s?(?:밑|아래|끝)|最後|一番下|いちばん下|最下面|最后|最後|आख़िरी|आखिरी|सबसे नीचे|\b(?:last|bottom)\b)/gi
const NAMED: Record<string, number> = { 첫: 1, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 }
/** The one place in a list that is named, -1 for the last; undefined for none, or several. */
export function placeSaid(said: string): number | undefined {
  const places = new Set<number>()
  for (const [, ko, ja, zh, en, word, hi, top, end] of said.matchAll(NTH)) {
    if (top) places.add(1)
    else if (end) places.add(-1)
    else if (hi) places.add(hi.startsWith('पहल') ? 1 : hi.startsWith('दूसर') ? 2 : hi.startsWith('तीसर') ? 3 : hi.startsWith('चौथ') ? 4 : 5)
    else places.add(NAMED[(ko ?? word ?? '').toLowerCase()] ?? numberOf(ko ?? ja ?? zh ?? en ?? word ?? ''))
  }
  const [only] = places
  return places.size === 1 && !Number.isNaN(only) ? only : undefined
}
const EN_PLACES = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|top|bottom|\\d{1,2}(?:st|nd|rd|th)'
const placeOf = (word: string): number => (word === 'last' || word === 'bottom' ? -1 : word === 'top' ? 1 : (NAMED[word] ?? Number.parseInt(word, 10)))
/** "그 밑에 거", "the one below": beside something else, so the place named is not the one meant. */
const BESIDE = /그\s?(?:밑|아래|다음|옆|위)|바로\s?(?:밑|아래|옆|위|다음)|その(?:下|次|隣|上)|(?:下面|旁边|旁邊)那|उसके (?:नीचे|बाद|ऊपर)|\b(?:below|under(?:neath)?|next to|right after|above|before|except|already|besides)\b/i
const NEW_TAB = /새\s?(?:탭|창)|新しい(?:タブ|ウィンドウ)|新(?:的)?(?:标签|標籤|分頁|分页|窗口|視窗)|(?:नए|नया|नई) (?:टैब|विंडो)|\bnew\s+(?:tab|window)/i

const OFF = /꺼|끄|끊|없애|없이|치워|지워|가려|빼|닫|그만|풀어|풀자|해제|消し|消す|消え|オフ|切っ|隠し|外し|关|關|去掉|取消|隐藏|隱藏|हटा|बंद|ऑफ|\b(?:off|hide|remove|rid|without|lose|kill|disable|stop|close|out of|exit|leave|shrink|smaller)\b/i
const ON = /켜|키고|띄|나오|보이|보여|틀|달아|넣|깔|눌러|つけ|出し|表示|オン|見せ|入れ|打开|打開|开|開|显示|顯示|चालू|दिखा|लगा|ऑन|\b(?:on|show|enable|add|put|pop|bring|get|want|need|see)\b/i
/** On or off from the person's own words; undefined when they say both or neither and the model does not settle it. */
const switched = (said: string, short: string): boolean | undefined => {
  const [on, off] = [ON.test(said), OFF.test(said)]
  if (on !== off) return on
  const [onSaid, offSaid] = [/\b(?:on|show|display|enable|activate|open|start|use)\b/.test(short), /\b(?:off|hide|remove|disable|exit|close|stop|minimi[sz]e)\b/.test(short)]
  return onSaid === offSaid ? undefined : onSaid
}

const ORDERS: ReadonlyArray<readonly [SortBy, RegExp, RegExp]> = [
  ['price-low', /싼|싸게|싸구려|저렴|낮은\s?(?:가격|순)|가격\s?낮|최저가|安い|安く|低い順|便宜|价格(?:从)?低|價格(?:從)?低|最低|低价|सस्त|कम (?:कीमत|दाम)|\b(?:cheap(?:er|est)?|low(?:est)?|affordable|budget)\b/i, /cheap|low|price|afford|least/],
  ['price-high', /비싼|비싸|높은\s?(?:가격|순)|가격\s?높|고가|最高価|高い|贵|貴|价格(?:从)?高|最高价|महंग|महँग|\b(?:expensive|pric(?:iest|ey)|high(?:est)?)\b/i, /expensive|high|price|desc/],
  ['reviews', /후기|리뷰|상품평|レビュー|口コミ|クチコミ|评价(?:最|数|多)|評價(?:最|數|多)|评论|रिव्यू|\breview(?:s|ed)?\b/i, /review/],
  ['sales', /많이\s?(?:사|팔|산|나가)|판매|잘\s?(?:팔|나가)|売れ|销量|銷量|卖得|賣得|热卖|熱賣|畅销|暢銷|बिक|\b(?:sell(?:ing|ers?)?|sold|sales|bought)\b/i, /s(?:ell|old|ales)|popular|bought/],
  ['rating', /별점|평점|평가|만족도|評価|星|评分|評分|好评|好評|रेटिंग|स्टार|\b(?:rat(?:ed|ings?)|stars?)\b/i, /rat|star/],
  ['popular', /인기|人気|人气|人氣|热门|熱門|लोकप्रिय|पॉपुलर|\bpopular/i, /popular/],
  ['newest', /최신|새로\s?(?:나온|들어온|올라온|등록)|신상|신제품|최근|날짜|新しい|新着|最新|新品|新到|最近|नए|नया|नई|ताज़|\b(?:new(?:est)?|latest|recent|date)\b/i, /new|latest|recent|date/]
]
const IN_ORDER = /부터|순(?:으로|서|대로|\s|$)|정렬|먼저|줄\s?(?:세|좀|서)|위로|위에|앞에|順|並べ|ソート|から|上に|先に|排|从.*到|從.*到|優先|优先|先|पहले|क्रम|सॉर्ट|ऊपर|\b(?:sort|order|first|arrange|rank|by|top)\b/i

const PANES: ReadonlyArray<readonly [Pane, RegExp, RegExp]> = [
  ['bluetooth', /블루투스|ブルートゥース|蓝牙|藍牙|ब्लूटूथ|\bbluetooth/i, /bluetooth/],
  ['wifi', /와이\s?파이|wi-?\s?fi|ワイファイ|无线|無線|वाई-?\s?फ़?ा?ई/i, /wi-?\s?fi|wireless/],
  ['notifications', /알림|通知|नोटिफ़?ि?केशन|सूचना|\bnotifications?/i, /notification/],
  ['keyboard', /키보드|자판|キーボード|键盘|鍵盤|कीबोर्ड|\bkeyboard/i, /keyboard/],
  ['wallpaper', /배경\s?(?:화면|사진)|바탕\s?화면|壁紙|壁纸|桌布|वॉलपेपर|\b(?:wallpaper|background)/i, /wallpaper|background|system settings/],
  ['battery', /배터리|バッテリー|电池|電池|बैटरी|\bbattery/i, /battery/],
  ['accessibility', /손쉬운\s?사용|접근성|アクセシビリティ|辅助功能|輔助|एक्सेसिबिलिटी|\baccessibility/i, /accessib/],
  ['trackpad', /트랙\s?패드|トラックパッド|触控板|觸控板|ट्रैकपैड|\btrackpad/i, /track ?pad/],
  ['mouse', /마우스|マウス|鼠标|滑鼠|माउस|\bmouse/i, /mouse/],
  ['focus', /집중\s?모드|방해\s?금지|集中モード|おやすみモード|专注|勿扰|फ़ोकस|\b(?:focus|do not disturb)/i, /focus|disturb/],
  ['privacy', /개인\s?정보|보안|プライバシー|セキュリティ|隐私|隱私|安全|प्राइवेसी|\b(?:privacy|security)/i, /privacy|security/],
  ['network', /네트워크|ネットワーク|网络|網路|नेटवर्क|\bnetwork/i, /network/],
  ['sound', /소리|사운드|サウンド|音|声音|聲音|साउंड|आवाज़|\bsound/i, /sound|audio/],
  ['display', /디스플레이|화면\s?(?:설정|밝기)|모니터|해상도|ディスプレイ|显示器|顯示器|डिस्प्ले|\bdisplay/i, /display|screen/],
  ['general', /일반|一般|通用|सामान्य|जनरल|\bgeneral/i, /general/]
]
const TO_PANE = /설정|들어가|열어|열래|가\s?(?:줘|자|봐|보)|가줘|보여|눌러|띄워|찾아|메뉴|화면\s?좀|開い|開け|見せ|行っ|出し|設定|打开|打開|进|進|去|看|设置|設定|खोल|दिखा|जाओ|सेटिंग|\b(?:open|go|show|take|settings?|pane|find|see|bring|pull|where)\b/i

interface Said {
  /** The person's own words, in small letters. */
  said: string
  /** What the model says should be done. */
  short: string
}
interface Sign {
  short: RegExp
  own: RegExp
  /** Words of the person's that mean something else here. */
  but?: RegExp
  make: (words: Said) => Everyday | undefined
}
const is = (everyday: Everyday) => (): Everyday => everyday
/** "다음에 하자", "next week", "下一站": a time or a place, not the next song. */
const ELSEWHEN = /다음에\s?(?:하|보|봐|해|가|만|먹|또)|(?:다음|저번|지난|이전)\s?(?:주|달|번|역|날|학기|정류장|해|생)|次の(?:日|週|月|駅|回)|(?:下|上)(?:一?[个個]?)(?:站|周|週|月|次|班|礼拜)|요일|曜日|星期|周[一二三四五六日]|\b(?:next|last)\s+(?:time|week|month|year|door|to|day|stop|station|night|one'?s|\w+day)\b|(?:अगल|पिछल)[ाेी]\s+(?:हफ़्त|हफ्त|महीन|बार|साल|दिन|स्टेशन)/i

const SIGNS: readonly Sign[] = [
  // The model hears "mute" in "음악 잠깐 꺼 봐": it is the music that goes off, not its sound.
  { short: /\b(?:mute|silence|pause|stop|turn (?:it |the \w+ )?off|turn off)\b/, own: /(?:노래|음악|곡|영상|동영상|유튜브|라디오)\s?(?:좀|을|를|은|는|도|다|이제|잠깐만?|잠시만?|만)*\s?(?:꺼|끄|멈|세워|중지)|(?:音楽|曲|歌|動画)(?:を|は)?(?:ちょっと|一旦|一回)?(?:止め|消し|切っ)|(?:音乐|音樂|歌|视频|影片)(?:先|给我|給我|暂时)?(?:关|關|停)|(?:गाना|गाने|म्यूज़िक|वीडियो) (?:को )?(?:बंद|रोक)|\b(?:music|song|video|tunes?) off\b|\bturn off (?:the|this|that) (?:music|song|video)\b/i, but: /소리|볼륨|음소거|자막|音量|声音|आवाज़|\b(?:sound|volume|mute|captions?|subtitles?)\b/i, make: is({ ask: 'pause' }) },
  { short: /\b(?:play|start|restart|repeat|replay|begin)\b/, own: /처음부터|첨부터|最初から|頭から|从头|從頭|शुरू से|\bfrom the (?:top|start|beginning)\b/i, but: /읽|말|설명|부르|書|写|\b(?:read|say|explain|write)\b/i, make: is({ ask: 'restart' }) },
  { short: /\bbookmark|\bfavou?rites?\b|\bsave (?:this |the )?page\b/, own: /즐겨\s?찾기|북마크|ブックマーク|お気に入り|书签|書籤|收藏|बुकमार्क|\bbookmark|\bfavou?rites?\b/i, but: /열|보여|목록|들어가|빼|지워|어디|開|見せ|一覧|打开|看看|खोल|दिखा|हटा|\b(?:open|show|list|remove|where|bar)\b/i, make: is({ ask: 'bookmark' }) },
  { short: /\bprint\b/, own: /인쇄|프린트|출력(?!\s?(?:장치|단자))|印刷|プリント|打印|列印|प्रिंट|\bprint\b/i, but: /\bthe print(?:'s| is|ing)?\b|\bprint's\b|\bfine print\b|미리|설정|상태|プレビュー|预览|\b(?:preview|printer|settings?|screen)\b/i, make: is({ ask: 'print' }) },
  { short: /\bcopy\b.*\b(?:link|url|address)\b/, own: /링크|주소|url|유알엘|リンク|アドレス|链接|連結|网址|網址|लिंक|यूआरएल|\b(?:link|url|address)\b/i, but: CONTENT(), make: is({ ask: 'copy-link' }) },
  { short: /\b(?:trash|delete|remove|bin|throw|discard)\b/, own: /휴지통|삭제|(?<![가-힣])(?:갖다\s?)?버려|ゴミ箱|削除|捨て|删|刪|废纸篓|垃圾桶|扔|丢|हटा|डिलीट|ट्रैश|\b(?:trash|delete|bin|throw (?:it|this|that) (?:away|out)|get rid of)\b/i, but: /비워|비우|열어|들어가|줄|글자|단어|문장|쓴|적은|전부|모두|다\s|싹|같은|비슷|오래|文字|行|段|全部|全て|所有|空に|清空|सब|सारे|खाली|\b(?:all|every|line|word|sentence|text|paragraph|empty|open|old|duplicates?|these|those)\b/i, make: is({ ask: 'trash' }) },
  { short: /\b(?:compress|zip|archive)\b/, own: /압축(?!\s?(?:풀|해제))|圧縮|压缩|壓縮|打包|कंप्रेस|ज़िप|\b(?:zip|compress)\b/i, but: /풀어|해제|解凍|展開|解压|解壓|\b(?:un(?:zip|compress)|extract)\b/i, make: is({ ask: 'compress' }) },
  // Pages and tabs, before what plays: "close the tab" is not "stop".
  { short: /\btabs?\b/, own: /탭(?!\s?댄스)|タブ(?!レット)|标签|標籤|分页|分頁|टैब|\btabs?\b/i, make: tabs },
  { short: /\b(?:ads?|adverts?|advertisements?|commercials?)\b/, own: /광고|広告|コマーシャル|广告|廣告|विज्ञापन|\b(?:ads?|adverts?|advertisements?|commercials?)\b/i, but: /왜|뭐|무슨|차단|どうして|なに|为什么|क्यों|\b(?:why|what|block(?:er)?)\b/i, make: ({ said }) => (/넘[겨기어]|스킵|건너|꺼|닫|치워|없애|패스|飛ば|とばし|スキップ|消し|閉じ|跳|关|關|हटा|स्किप|बंद|\b(?:skip|close|rid|kill|past|pass|over|off|away)\b/i.test(said) ? { ask: 'skip-ad' } : undefined) },
  { short: /\b(?:sub-?titles?|captions?|subs)\b/, own: /자막|캡션|(?:글씨|글자|글)로?\s?나오|字幕|キャプション|テロップ|打开字母|开字母|सबटाइटल|कैप्शन|\b(?:sub-?titles?|captions?|subs|cc)\b/i, but: /언어|번역|크기|language|size|言語|翻訳|语言|भाषा/i, make: ({ said, short }) => { const on = switched(said, short); return on === undefined ? undefined : { ask: 'captions', on } } },
  { short: /full.?screen|maximi[sz]e|fill the|enlarge (?:the )?(?:video|screen)|minimi[sz]e(?: the)? (?:video|screen)|(?:smaller|shrink)/, own: /전체\s?화면|풀\s?스크린|풀\s?화면|꽉|(?:화면|영상)\s?(?:을|좀|이)?\s?(?:크게|가득)|全画面|フルスクリーン|画面いっぱい|大画面|全屏|全螢幕|滿屏|满屏|铺满|फ[ुू]ल\s?स्क्रीन|पूरी\s?स्क्रीन|\b(?:full\s?-?screen|whole screen|entire screen|fill)\b/i, make: ({ said, short }) => ({ ask: 'fullscreen', on: !(/나가|나와|원래|줄여|작게|풀어|풀자|해제|꺼|끄|그만|戻|やめ|解除|終|小さ|退出|缩小|縮小|取消|关|關|छोट|हट|बाहर|बंद|निकल|\b(?:exit|leave|out|off|shrink|smaller|back|enough|plenty|done)\b/i.test(said) || /exit|minimi|smaller|shrink|leave/.test(short)) }) },
  { short: /\blike\b|\blove\b|\bheart\b|\bfavou?rite\b|thumbs? up/, own: /하트\s?(?:좀|하나|한\s?번|를|버튼|도)*\s?(?:눌|찍|박|누르|날려)|ハート(?:を|も|ボタン|押|つけ)|(?:点|點)(?:个|個|一个)?(?:爱心|红心|愛心)|दिल (?:वाला|दबा)|\b(?:heart|love) (?:this|it|that)\b|좋아요\s?(?:좀|하나|한\s?번|를|버튼|도)*\s?(?:눌|찍|박|누르|날려)|엄지|따봉|いいね(?:を|も|ボタン|して|押|しと)|高評価|グッドボタン|点(?:个|個|一个|一下)?赞|點(?:個|一下)?讚|लाइक|\b(?:hit|give|press|drop|smash|leave|click|tap)\b.*\b(?:like|thumbs?)\b|\bthumbs up\b|\blike (?:this|the) (?:video|song)\b/i, make: is({ ask: 'like' }) },
  { short: /\b(?:shuffle|random(?:ly)?|mix)\b|change the order/, own: /섞|셔플|뒤죽박죽|무작위|랜덤|아무\s?순서|シャッフル|ランダム|混ぜ|随机|隨機|打乱|打亂|乱序|शफ़?ल|मिक्स|\b(?:shuffle|mix|random(?:ly)?)\b/i, make: ({ said }) => ({ ask: 'shuffle', on: !/꺼|끄|그만|해제|순서대로|やめ|オフ|解除|关|關|取消|बंद|\b(?:off|stop)\b/i.test(said) }) },
  { short: /\b(?:repeat|loop|over and over|again|all day|continuously)\b(?! (?:speed|rate|delay))/, own: /반복|(?:이|요)\s?(?:노래|곡|것|거)만|계속\s?(?:이|들|틀|나오)|무한|リピート|繰り返|ループ|循环|循環|单曲|單曲|重复|重複|反复|रिपीट|बार[- ]?बार|लूप|\b(?:repeat|loop|over and over|on a loop)\b/i, make: ({ said }) => ({ ask: 'repeat', what: /꺼|끄|그만|해제|やめ|オフ|解除|关|關|取消|बंद|\b(?:off|stop)\b/i.test(said) ? 'off' : /전체|전부|모두|다\s|플레이리스트|앨범|全曲|全部|全体|列表|सभी|सारे|पूरी|\b(?:all|playlist|album|everything)\b/i.test(said) ? 'all' : 'one' }) },
  { short: /\b(?:lyrics|words)\b/, own: /가사|歌詞|歌词|लिरिक्स|बोल|\blyrics\b|\bwords (?:to|of)\b/i, but: /뜻|의미|무슨|번역|意味|什么意思|मतलब|\bmean/i, make: ({ said }) => ({ ask: 'lyrics', on: !/꺼|끄|닫|치워|없애|가려|消|隠|閉|关|關|隐|बंद|हटा|\b(?:hide|close|off|away)\b/i.test(said) }) },
  // Sound and light.
  { short: /\b(?:un)?mute\b|\bsilence\b|\b(?:kill|cut) the (?:sound|audio|volume)\b|(?:sound|volume|audio) (?:back )?(?:off|on)\b|turn (?:off|on) (?:the )?(?:sound|volume|audio)|enable (?:the )?(?:sound|audio)/, own: /음\s?소거|뮤트|무음|(?:소리|볼륨)\s?(?:좀|를|은|도|다|아예|다시|이제|을)*\s?(?:꺼|끄|없|죽|켜|나오게|나게)|ミュート|消音|音\s?(?:を|は|も|だけ)?\s?(?:消|切|出|つけ|戻)|无声|無聲|静音|靜音|(?:关|關|开|開)(?:掉|了|一下|闭|閉|启|啟)?(?:声|聲)|(?:声音|聲音)(?:给我|給我|都|先)?(?:关|關|开|開|打开|打開)|म्यूट|आवाज़?\s?(?:बंद|चालू|ऑन)|\b(?:un)?mute(?! point)\b|\bsilence (?:it|this|that)\b|\b(?:sound|volume|audio) (?:back )?(?:off|on)\b|\b(?:turn|switch|shut|kill|cut) (?:off )?the (?:sound|volume|audio)\b/i, but: /채널|알림|チャンネル|通知|频道|頻道|चैनल|\bon mute\b|\b(?:muted|channel|notifications?|thread)\b/i, make: ({ said, short }) => ({ ask: 'mute', on: !(/해제|풀어|다시|켜|나오게|나게|解除|出して|出し|つけ|戻|取消|打开|打開|开(?:声|聲)|開(?:声|聲)|(?:声音|聲音)(?:开|開)|अनम्यूट|चालू|ऑन|\bunmute\b|\b(?:back )?on\b/i.test(said) || /unmute/.test(short)) }) },
  { short: /\b(?:volume|sound|audio|loud(?:er)?|quiet(?:er)?|softer|voice)\b|turn (?:it|this|that|the (?:music|song|video|tv)) (?:up|down)|turn (?:up|down)|(?:music|song) (?:up|down)/, own: /소리|볼륨|음량|사운드|시끄|안\s?들[려리]|조용|音(?!楽|声入力)|ボリューム|うるさ|聞こえ|静か|声音|聲音|音量|吵|听不|聽不|小声|小聲|大声|大聲|आवाज़|आवाज|वॉल्यूम|सुनाई|शोर|\b(?:volume|sound|loud(?:er)?|quiet(?:er)?|noisy|can'?t hear|crank|(?:turn|bring|take|bump|knock) (?:it|this|that|the music|the song) (?:\w+ ){0,2}(?:up|down))\b/i, but: /설정|알림|設定|通知|设置|通知|सेटिंग|\b(?:settings?|notifications?)\b/i, make: volume },
  { short: /\b(?:bright(?:er|ness|en)?|dim(?:mer)?|dark(?:er|en)?)\b/, own: /밝|어두|어둡|환하|환히|눈\s?부|눈\s?아|明る|暗|眩し|まぶし|亮|刺眼|ब्राइटनेस|रोशनी|चमक|\b(?:bright(?:er|ness)?|dark(?:er)?|dim(?:mer)?|glare|blinding)\b/i, but: /키보드|다크\s?모드|방|불\s|キーボード|ダークモード|電気|部屋|键盘|鍵盤|深色|灯|燈|कीबोर्ड|कमर|\b(?:keyboard|dark mode|lights?|room)\b/i, make: ({ said, short }) => { const way = /눈\s?(?:부|아)|まぶし|眩し|刺眼|blinding|glare/i.test(said) ? -1 : wayOf(said, short); return way ? { ask: 'brightness', by: way * amount(said, 1, 2, 5) } : undefined } },
  // Playing.
  { short: /\b(?:rewind|(?:fast.?)?forward|back(?:wards?)?|ahead|skip|jump|go)\b.*\b(?:seconds?|minutes?)\b|\brewind\b|fast.?forward/, own: /초|분|되감|앞으로|뒤로|巻き戻|戻し|進め|早送り|秒|快进|快進|快退|倒回|倒退|后退|後退|往回|सेकंड|मिनट|पीछे|आगे|\b(?:rewind|forward|back|skip|seconds?|secs?|minutes?)\b/i, make: seek },
  { short: /\bspeed|\bfaster\b|\bslower\b|slow (?:it |this |the video )?down|\d(?:\.\d+)? ?x\b/, own: /배속|속도|빨리\s?(?:돌|감|재생|틀|좀)|빠르|빨라|느리|느려|천천|倍速|速|遅|ゆっくり|快[一点點些]|慢[一点點些]|太快|太慢|स्पीड|तेज़|धीरे|धीमा|\b(?:speed|faster|slow(?:er|ly)?|too (?:fast|slow)|\d(?:\.\d+)?\s?x|times)\b/i, make: speed },
  { short: /\b(?:restart|beginning|start (?:it |this |the \w+ )?over|from the (?:start|top)|replay)\b|play .*\bagain\b/, own: /처음부터|첨부터|처음으로|맨\s?앞|最初から|頭から|はじめから|始めから|最初に戻|从头|從頭|重新(?:放|播|开始|開始)|开头|開頭|再放一|शुरू से|शुरुआत|\b(?:beginning|start over|from the (?:start|top)|restart|replay|all over again)\b/i, make: is({ ask: 'restart' }) },
  { short: /\b(?:previous|last|earlier)\b.*\b(?:song|track|video|music|one|episode)\b|\bprevious\b(?! (?:page|screen|tab|note|state))/, own: /이전|전\s?(?:곡|노래|영상|거)|아까|방금|직전|지나간|앞\s?(?:곡|노래|거)|前の|さっき|ひとつ前|一つ前|上一|刚才|剛才|刚刚|剛剛|之前|前一首|पिछल|पहले वाला|\b(?:previous|last|before|earlier|back)\b/i, but: ELSEWHEN, make: is({ ask: 'previous' }) },
  { short: /\b(?:skip|next|another|different|pass)\b(?! (?:page|tab|to\b|week|line|email|e-mail|message|note|chapter|step|product|item|channel|unread|thread))/, own: /다음|넘겨|넘기|넘어\s?가|스킵|건너|딴\s?(?:거|걸|노래|곡|영상)|다른\s?(?:거|걸|노래|곡|영상)|노래\s?바꿔|패스|次|スキップ|飛ばし|とばし|別の|他の|変え|下一?[首个個曲集条條部支]|切歌|切一|换(?:一|首|个|歌)|換(?:一|首|個|歌)|跳过|跳過|अगल|स्किप|दूसर[ाेी]|बदल|आगे|\b(?:next|skip|another|different|pass|change)\b/i, but: ELSEWHEN, make: is({ ask: 'next' }) },
  // What a page or a list shows.
  { short: /\bcomments?\b/, own: /댓글|덧글|리플|코멘트|コメント|评论|評論|留言|कमेंट|कॉमेंट|टिप्पणी|\bcomments?(?: section)?\b/i, but: /달아|달까|써|쓰|적어|남겨|지워|주석|書|写|寫|删|刪|लिख|डाल|\b(?:write|leave|post|add|delete|out|reply)\b/i, make: is({ ask: 'comments' }) },
  { short: /\b(?:open|show|view|go|see|check|contents?|what|display|look)\b.*\b(?:cart|basket|bag|trolley)\b/, own: /장바\s?[구군]|카트|담(?:은|아\s?[둔놓]|아둔)|カート|かご|购物车|購物車|कार्ट|बास्केट|\b(?:cart|basket|bag|trolley)\b/i, but: /담아\s?(?:줘|주|봐|버)|넣어|추가|빼|비워|入れ|追加|加入|加到|放进|放進|清空|डाल|\b(?:add|put|stick|throw|remove|empty|in my)\b/i, make: is({ ask: 'cart' }) },
  { short: /\b(?:sort|order|arrange|cheap(?:est|er)?|low(?:est)?|high(?:est)?|expensive|new(?:est)?|latest|recent|sell(?:ing|ers?)|sold|popular|review(?:s|ed)|rat(?:ed|ings?)|sales|priced?)\b/, own: IN_ORDER, but: /얼마|왜|찾아|검색|いくら|探し|多少钱|搜|कितन|\b(?:how much|why|search|find|than|under|below)\b/i, make: sort },
  { short: new RegExp(`\\b(?:${EN_PLACES})\\b`), own: new RegExp(NTH.source, 'i'), but: /검색|찾아|検索|探し|搜|खोज|ढूँढ|\b(?:search|find|look (?:up|for))\b/i, make: item },
  { short: /\bnext page|page forward|turn the page|next chapter/, own: /다음\s?(?:장|쪽|페이지|목록)|뒷\s?(?:장|페이지)|넘겨|次の?(?:ページ|頁)|めくっ|下一?[页頁]|翻[页頁]|后一页|अगल[ाे] पेज|\bnext page\b|\bturn the page\b/i, make: is({ ask: 'next-page' }) },
  { short: /\bcreate|\bfresh\b|\bnew\b|\bblank\b|\bempty\b|\bcompose\b|\bdraft\b|\bmake\b|\badd\b/, own: /새|빈\s|하나\s?(?:더|새|만들|파|추가)|만들|파자|파\s?줘|작성|쓰|쓸|써야|新|空の|作っ|作成|書|建|写|寫|नया|नई|नए|खाली|बना|लिख|\b(?:new|blank|fresh|empty|another|make|create|start|write|gimme|compose|draft)\b/i, make: fresh },
  { short: /\b(?:refresh|reload)\b/, own: /새로\s?고침|새로\s?(?:불러|열|로딩)|다시\s?(?:불러|로딩|로드)|리로드|리프레시|更新|リロード|再読み込み|読み込み直|刷新|重新(?:加载|載入|整理|载入)|重载|रिफ़?्रेश|रीलोड|\b(?:refresh|reload)\b|\bload (?:it|this|the page) again\b/i, but: /업데이트|アップデート|update|앱|어플|アプリ|应用|應用|\b(?:app|extensions?|server|gun)\b/i, make: is({ ask: 'reload' }) },
  { short: /\b(?:zoom|enlarge|magnify|bigger|larger|smaller)\b|(?:increase|decrease|reduce|make|change)\b.*\b(?:font|text|letters|print|page)|(?:font|text) size/, own: /글씨|글자|폰트|화면\s?(?:을|좀)?\s?(?:크게|키워|확대)|크게|확대|축소|키워|字|拡大|縮小|大きく|小さく|見えな|読めな|放大|缩小|縮小|看不|अक्षर|ज़ूम|जूम|टेक्स्ट|लिखावट|बड़ा कर|छोटा कर|\b(?:text|font|print|letters|words|zoom|bigger|smaller|larger|enlarge|blow)\b/i, but: /볼륨|소리|창\s|사진|파일|音|声|聲|आवाज़|\b(?:volume|window|image|picture|bold)\b/i, make: ({ said, short }) => { const way = wayOf(said, short) || (/\bblow\b/.test(said) ? 1 : 0); if (!way) return undefined
    // "크게 띄워줘" names no text: over a video it is the whole screen.
    return way > 0 && !/글씨|글자|폰트|안\s?보|字|見え|読め|看不|अक्षर|टेक्स्ट|पढ़|\b(?:text|font|print|letters|words|zoom|read|see)\b/i.test(said) ? { ask: 'bigger' } : { ask: 'zoom', by: way * amount(said, 1, 2, 4) } } },
  { short: /\bundo|\brestore|\brevert|put .*\bback\b|bring .*\bback\b|\bcancel\b/, own: /되돌|되살|취소|무르|복구|원래대로|원상|돌려\s?[놔놓]|방금\s?(?:거|건|꺼|지운|한|쓴|친)|잘못|실수|取り消|取消|元に戻|戻して|撤销|撤銷|撤回|恢复|恢復|复原|還原|还原|वापस|अनडू|पहले जैस|\b(?:undo|revert|restore|(?:put|bring|take|get) (?:it|that|this) back|(?:as|how|like) it was)\b/i, but: /주문|예약|결제|구독|알람|일정|約|注文|订单|訂單|订阅|ऑर्डर|\b(?:order|booking|subscription|meeting|alarm)\b/i, make: is({ ask: 'undo' }) },
  { short: /\bgo back\b|^back\b|\b(?:previous|last|earlier) (?:page|screen|site)|\breturn to\b/, own: /뒤로|돌아\s?가|되돌아|이전\s?(?:화면|페이지|으로)|(?:아까|방금|전)\s?(?:그\s?)?(?:화면|페이지|거기|데|곳)|잘못\s?(?:눌|들어)|戻|前の(?:ページ|画面)|返回|回去|回到|后退|後退|退回|上一[页頁]|वापस|पीछे|पिछल[ाे] पेज|\b(?:(?:go|get|take me|head|bring me|jump) back|back (?:to the (?:last|previous|other)|a page|one page|please|up a page)|previous page|last page)\b/i, but: /부분|대목|얘기|초\s?(?:뒤|전)|댓글|ところ|話|部分|段|हिस्स|\b(?:part|bit where|section|when|seconds?|paragraph)\b|\bback to (?!(?:the |my )?(?:last|previous|other|one before)\b|where\b)/i, make: ({ said }) => (/뒤로|退|पीछे|\bback\b/i.test(said) ? aBit(said, -1) : undefined) ?? { ask: 'back' } },
  { short: /\bscroll\b|\b(?:go|move|page|get|keep going)\b.*\b(?:down|up|lower|higher|top|bottom|end)\b|\bto the (?:very )?(?:top|bottom|end)\b/, own: /내려|내리|내릴|올려|올리|밑|아래|위로|위쪽|맨\s?위|스크롤|쭉|꼭대기|끝까지|下|上|スクロール|続き|往下|往上|滑|拉|滚|滾|翻|底|顶|頂|नीचे|ऊपर|स्क्रॉल|\b(?:scroll|down|up|further|keep going|lower|bottom|top|end)\b/i, but: /소리|볼륨|창\s|밝기|커피|音|声|聲|आवाज़|ब्राइटनेस|\b(?:volume|window|brightness|hurry|shut|sit|come|calm|wake|get up)\b/i, make: scroll },
  // Files, notes, mail, code and chat.
  { short: /\brename\b|change .*\bname\b/, own: /이름|파일명|名前|リネーム|改.{0,3}名|重命名|नाम|रीनेम|\b(?:rename|name)\b/i, but: /이름[을은]?\s?\S+(?:으로|로)\s|名前を?.+に(?:変|し)|(?:成|为|為|叫)\S|नाम\s\S+\s(?:कर|रख)|\bto\s+["'\w]|뭐|何|什么|क्या|\bwhat/i, make: is({ ask: 'rename' }) },
  { short: /\bduplicate\b|\bcop(?:y|ies)\b/, own: /복제|똑같은|사본|복사본|複製|コピーを?作|复制一[份个]|複製一|副本|डुप्लीकेट|कॉपी बना|\b(?:duplicate|(?:a|another) copy (?:of )?(?:this|it|that)?|same (?:one|thing|file))\b/i, make: is({ ask: 'duplicate' }) },
  { short: /\bpreview|quick ?look|\bpeek\b/, own: /미리\s?보|훑어|살짝\s?(?:봐|보|미리|만)|クイックルック|プレビュー|ちらっと|预览|預覽|快速查看|प्रीव्यू|झलक|\b(?:preview|quick look|peek)\b/i, but: /미리\s?보기\s?(?:로|에서|앱)|プレビュー(?:で|アプリ)|用预览|\b(?:in|with|to|using) preview\b/i, make: is({ ask: 'quick-look' }) },
  { short: /\b(?:list|icons?|columns?|gallery)\b/, own: /목록|리스트|아이콘|계층|컬럼|リスト|アイコン|カラム|列表|图标|圖示|分栏|लिस्ट|सूची|आइकन|कॉलम|\b(?:list|icons?|columns?)\b/i, but: /재생\s?목록|플레이\s?리스트|채널|プレイリスト|播放列表|चैनल|\b(?:playlist|channel|to-?do|shopping)\b/i, make: view },
  { short: /\b(?:downloads?|documents?|desktop|applications|home folder|recents?)\b/, own: /다운로드|내려\s?받은|문서|도큐먼트|바탕\s?화면|데스크탑|데스크톱|응용\s?프로그램|최근\s?항목|ダウンロード|書類|デスクトップ|アプリケーション|下载|下載|文稿|桌面|应用程序|डाउनलोड|डॉक्यूमेंट|डेस्कटॉप|\b(?:downloads?|documents?|desktop|applications|recents)\b/i, but: /받아|저장|옮겨|배경|새\s|만들|ダウンロードして|移|存|壁|डाउनलोड कर|\b(?:move|save|put|new|wallpaper|download (?:this|it|the|that))\b/i, make: folder },
  { short: /\breply(?:ing)? (?:to )?(?:all|everyone|everybody)|\bto all\b/, own: /(?:전체|모두|다|전부)\s?(?:에게|한테)?\s?(?:답|회신)|全員に?(?:返|へ)|(?:回复|回覆)(?:全部|所有|大家)|全部(?:回复|回覆)|सब(?:को|ही)? .*(?:जवाब|रिप्लाई)|\b(?:reply|respond) (?:to )?(?:all|everyone|everybody)\b/i, but: CONTENT(), make: is({ ask: 'reply-all' }) },
  { short: /\b(?:repl(?:y|ies)|respond|response|answer|compose)\b(?! (?:thread|chain))/, own: /답장|답변|회신|답신|返信|返事|回复|回覆|回信|答复|जवाब|रिप्लाई|\b(?:reply|respond|write back)\b/i, but: CONTENT(), make: is({ ask: 'reply' }) },
  { short: /(?<!\b(?:go|skip|jump|move|fast) )\bforward\b/, own: /전달|포워딩|포워드|転送|转发|轉發|फ़?ॉ?रवर्ड|\bforward\b/i, but: CONTENT(), make: is({ ask: 'forward' }) },
  { short: /\b(?:un)?read\b/, own: /안\s?읽은?\s?(?:걸로|거로|것으로|음|상태|표시)|읽지\s?않|읽음\s?(?:표시\s?)?취소|未読に|標示?未讀|标(?:记|为|成)?.{0,2}未读|(?:设|設)(?:为|為|成)未|अनरीड|बिना\s?पढ़ा|\bunread\b/i, but: /보여|몇|있|뭐|見せ|何件|几|幾|कितन|(?:곳|데|쪽)\s?(?:으로|로)|\b(?:show|how many|any|which|next|jump|go|skip|take|open|find|see|check)\b/i, make: is({ ask: 'mark-unread' }) },
  { short: /\b(?:un)?read\b|\bnew(?:est)? messages?\b/, own: /안\s?읽은|안읽은|미확인|未読|未读|未讀|अनरीड|नहीं पढ़|\bunreads?\b/i, make: is({ ask: 'unreads' }) },
  { short: /\b(?:direct|private|personal) messages?\b|\bdms?\b/, own: /디엠|dm|개인\s?(?:메시지|톡)|따로\s?온|ダイレクト|個別|私信|डीएम|\b(?:dms?|direct messages?)\b/i, but: CONTENT(), make: is({ ask: 'direct-messages' }) },
  { short: /\b(?:spam|junk)\b/, own: /스팸|정크|迷惑|ジャンク|スパム|垃圾|स्पैम|जंक|\b(?:spam|junk)\b/i, but: /왜|열어|보여|보관함|함\s?(?:좀|열|보)|開|見せ|为什么|打开|खोल|दिखा|\b(?:why|open|show|check|folder)\b/i, make: is({ ask: 'junk' }) },
  { short: /\b(?:flag|star|important)\b/, own: /깃발|플래그|별표|중요\s?(?:표시|한\s?(?:거|걸)로|체크)|スター|星标|星標|标星|स्टार|フラグ|旗|फ़?्?लैग|झंडा|\bflag\b/i, make: is({ ask: 'flag' }) },
  { short: /\barchive\b/, own: /보관(?!함)|아카이브|アーカイブ|归档|歸檔|存档|आर्काइव|\barchive\b/i, make: is({ ask: 'archive' }) },
  { short: /\bnext (?:e-?mail|mail|message)\b/, own: /다음\s?(?:메일|거|편지|이메일)|次の(?:メール)?|下一[封个個]|अगल[ाेी] (?:मेल|ईमेल)|\bnext\b/i, make: is({ ask: 'next-message' }) },
  { short: /\b(?:bold|italics?|underline)\b/, own: /볼드|굵|두껍|진하|이탤릭|기울|밑줄|太字|太く|ボールド|斜体|イタリック|下線|アンダーライン|加粗|粗体|粗體|斜體|下划线|下劃線|बोल्ड|मोटा|इटैलिक|अंडरलाइन|\b(?:bold|italics?|underline)\b/i, make: format },
  { short: /\bhead(?:ing|er|line)\b|\btitle\b/, own: /제목(?:으로|처럼|스타일)|헤딩|머리말|見出しに|标题样式|(?:成|为|為|设|設)标题|標題樣式|हेडिंग|शीर्षक बना|\b(?:heading|header)\b|\ba title\b/i, but: /제목(?:에|을|은)|(?:标题|標題)(?:写|寫|是)|title (?:it|to|is)/i, make: is({ ask: 'heading' }) },
  { short: /\bcheck ?(?:box(?:es)?|list|marks?)\b|\bto-?do\b/, own: /체크|네모\s?칸|할\s?일\s?목록|チェックリスト|チェックボックス|勾选|勾選|复选|待办清单|核对清单|चेकलिस्ट|चेकबॉक्स|\b(?:checklist|check ?box(?:es)?|tick ?box(?:es)?)\b/i, make: is({ ask: 'checklist' }) },
  { short: /\bsave\b/, own: /저장|세이브|保存|セーブ|上書き|存(?:一下|盘|檔|档|上)|सेव|सहेज|\bsave\b/i, but: /왜|안\s?(?:됐|돼|되)|됐|했|어디|다른\s?이름|ました|した[?？]|了[吗嗎]|哪|क्या|कहाँ|कहां|\b(?:saved|where|why|time|did|as|money)\b/i, make: is({ ask: 'save' }) },
  { short: /\bselect (?:all|everything)|\bcopy (?:all|everything)/, own: /전체\s?선택|(?:전부|모두|다|싹)\s?(?:선택|골라|잡아|복사|긁)|全選択|全部(?:選|コピー|选|選|复制|複製)|全选|全選|सब(?:\s?कुछ)? (?:सेलेक्ट|सिलेक्ट|चुन|कॉपी)|\b(?:select|copy) (?:all|everything|the (?:whole|entire))\b/i, make: ({ said }) => ({ ask: /복사|긁어|コピー|复制|複製|कॉपी|\bcopy\b/i.test(said) ? 'copy-all' : 'select-all' }) },
  { short: /\bterminal\b/, own: /터미널|ターミナル|终端|終端|टर्मिनल|\bterminal\b/i, but: /실행|쳐|입력|돌려|実行|打っ|运行|執行|चला|\b(?:run|type)\b/i, make: is({ ask: 'terminal' }) },
  { short: /\b(?:side ?(?:bar|menu|panel)|file (?:list|tree|explorer)|explorer|left panel)\b/, own: /사이드\s?바|(?:왼쪽|옆)에?\s?(?:에\s?)?(?:있는\s?)?(?:목록|파일|거|창|메뉴|패널)|サイドバー|左の(?:一覧|リスト|パネル)|侧边栏|側邊欄|侧栏|左边(?:的)?(?:文件|列表|栏)|साइडबार|\b(?:side ?bar|file (?:list|tree|explorer)|explorer|left (?:panel|side))\b/i, make: is({ ask: 'sidebar' }) },
  { short: /\bcomment\b/, own: /주석|コメントアウト|注释|註解|कमेंट (?:कर|आउट)|\bcomment (?:out|this|it|that)\b/i, but: /써|달아|설명|書|写|寫|लिख|\b(?:write|explain|add a)\b/i, make: is({ ask: 'comment-line' }) },
  { short: /\bline \d+|\b\d+(?:st|nd|rd|th) line|\bline\b/, own: /줄|라인|行|लाइन|\bline\b/i, but: /복사|지워|써|추가|굵|コピー|消|删|刪|复制|\b(?:copy|delete|add|new|bold|comment)\b/i, make: ({ said }) => { const at = numberBefore(said, '번\\s?째?\\s?(?:줄|라인)|줄|라인|行|लाइन') ?? Number(/\bline (?:number )?(\d+)/i.exec(said)?.[1]); return at >= 1 ? { ask: 'line', at } : undefined } },
  { short: /\b(?:re)?format(?:ting)?\b|\btidy|\bclean up\b/, own: /포맷|포매팅|코드\s?(?:좀\s?)?(?:정리|정렬)|자동\s?정렬|整形|フォーマット|格式化|整理(?:一下)?(?:代码|格式)|फ़?ॉ?र्?मेट|\b(?:format(?:ting)?|tidy|prettify)\b/i, but: /디스크|드라이브|usb|ディスク|硬盘|\b(?:disk|drive|bold)\b/i, make: is({ ask: 'format-document' }) },
  { short: /\bminimi[sz]e\b|\bhide (?:the |this )?(?:window|app)\b/, own: /최소화|창\s?(?:좀\s?)?(?:내려|숨겨|치워)|(?:이거|화면)\s?(?:좀\s?)?(?:내려\s?놔|숨겨)|最小化|しまっ|隠し|收起|隐藏窗口|मिनिमाइज़|छुपा|\b(?:minimi[sz]e|hide (?:this|the) (?:window|app)|out of the way)\b/i, make: is({ ask: 'minimize' }) },
  { short: /\b(?:settings?|preferences|bluetooth|wi-?\s?fi|pane|menu|wallpaper|notifications?|keyboard|sound|display|battery)\b/, own: TO_PANE, but: /켜\s?줘|꺼|끄|켜줘|연결|끊|つけて|消し|オン|オフ|接続|关(?:掉|闭)|關|连接|連接|चालू|बंद|कनेक्ट|\b(?:turn|switch|connect|disconnect|disable|enable|off)\b/i, make: ({ said, short }) => { const found = PANES.filter(([, own, word]) => own.test(said) && (word.test(short) || /system settings/.test(short))); return found.length > 0 ? { ask: 'pane', name: found[0]![0] } : undefined } },
  // Last: the model says "stop" and "play" for many things.
  { short: /\b(?:pause|stop|halt|freeze)\b|\bset .*\baside\b|turn (?:it |this |the (?:music|song|video) )?off(?: the (?:music|song|video))?$|^hold\b/, own: /멈|세워|세우|정지|스톱|스탑|(?:노래|음악|영상|이거|이것|이)\s?(?:좀|잠깐|잠시|만|를|을)*\s?(?:꺼|끄|끊)|^(?:좀\s?)?(?:꺼|끄)|잠깐만?\s?(?:멈|세|스|정|꺼)|止め|とめて|止まっ|ストップ|停止|一時停止|停|暂停|暫停|关掉(?:音乐|视频|歌)|关(?:了|掉)?(?:音乐|视频|歌)|रोक|रुक|(?:गाना|वीडियो|म्यूज़िक|इसे|इसको|ये) बंद|पॉज़|^(?:\w+[\s,]+){0,2}(?:stop|pause)\b|\b(?:stop|pause|freeze|halt) (?:it|this|that|here|there|the (?:video|music|song|movie)|for|a sec|please)\b|\b(?:stop|pause)[.!]?$|\bhold (?:it|on)\b/i, but: /모션|정류장|알람|타이머|아침|バス停|停车|停車|停电|停電|अलार्म|\b(?:(?:his|her|its|their|little|a|bus|full|the) (?:pause|stop)|stop (?:by|over|at|motion|saying|doing|asking|being|it you)|non-?stop|alarm|timer)\b/i, make: is({ ask: 'pause' }) },
  { short: /\b(?:resume|continue|unpause)\b|^(?:start |keep )?play(?:ing)?(?: (?:the )?(?:video|song|music|it|this|again))*$/, own: /이어\s?서?\s?(?:재생|틀|봐|보|들)|계속\s?(?:재생|틀어|봐|보자|해|들)|다시\s?(?:재생|틀어|켜|플레이)|재생\s?(?:해|좀|시켜|$)|再生(?:して|$)|続き(?:を|から)?(?:再生|見|流|かけ)?|继续|繼續|接着(?:放|播|看)|播放$|फिर से चला|चलाते रहो|चालू रखो|\b(?:resume|continue|unpause|carry on|keep playing|play (?:it|this|that)|hit play|press play)\b/i, make: is({ ask: 'play' }) }
]

/** Words to write, send or answer are part of the request: the brain writes them. */
function CONTENT(): RegExp {
  return /라고|이라고|다고|하자고|고\s?(?:답|보내|써|전해)|って(?:返|書|送|伝)|と(?:返|書|送|伝)|说|說|告诉|कि\s|에게|한테\s?\S+\s?(?:라|다)|\b(?:saying|that says|with|tell (?:him|her|them)|to (?:him|her|them|my|[A-Z]\w+))\b/
}

function tabs({ said, short }: Said): Everyday | undefined {
  const place = placeSaid(said)
  if (/새\s?(?:로운\s?)?탭|탭\s?(?:을|좀|하나|한\s?개|또|더|만|새로)*\s?(?:열|띄|만들|추가)|新しい?タブ|新規タブ|タブ(?:を)?(?:もう|一つ|ひとつ|新しく|開い)|新(?:开|建|開|的)?(?:一)?(?:个|個)?(?:标签|標籤|分页|分頁)|(?:नया|नई|नए|एक और) टैब|\b(?:new|another|fresh|blank|empty) tab\b/i.test(said)) {
    // "세 번째 영상은 새 탭으로", "open youtube in a new tab": something is to be opened there.
    return place === undefined && /\b(?:open|new|create|add|make)\b/.test(short) && !/에서|거기|으로|에다|\S로\s|で(?:開|見|検)|里|裡|में|\b(?:in|and|with|to)\b/i.test(said) ? { ask: 'new-tab' } : undefined
  }
  if (/닫은|닫았|닫힌|껐던|꺼진|閉じた|閉じちゃ|刚(?:才)?关|剛關|关掉的|बंद (?:हुआ|किया|हो गया)|\bclosed\b/i.test(said)) return /open|restore|bring|recover/.test(short) ? { ask: 'reopen-tab' } : undefined
  if (/닫|꺼|끄|없애|閉じ|消し|关|關|बंद|\b(?:close|shut|kill|rid|lose)\b/i.test(said)) return /close|exit|shut/.test(short) && !/다른|나머지|전부|모두|다\s|他の|全部|其他|所有|बाकी|सारे|\b(?:other|all|every|rest|these)\b/i.test(said) ? { ask: 'close-tab' } : undefined
  if (place !== undefined) return place === -1 ? { ask: 'last-tab' } : place < 9 ? { ask: 'tab', at: place } : undefined
  if (/옆|다음|오른|次|右|隣|下一|右边|旁边|अगल|दाईं|\b(?:next|right)\b/i.test(said) && /next|right/.test(short)) return { ask: 'next-tab' }
  if (/이전|왼쪽|앞|前|左|上一|पिछल|बाईं|\b(?:previous|left|last)\b/i.test(said) && /previous|left/.test(short)) return { ask: 'previous-tab' }
  return undefined
}

function volume({ said, short }: Said): Everyday | undefined {
  const percent = numberBefore(said, '%|퍼센트|프로|퍼(?=\\s|$)|パーセント|प्रतिशत|परसेंट|percent') ?? (/百分之/.test(said) ? numberOf(/百分之([〇零一二两三四五六七八九十百\d]+)/.exec(said)?.[1] ?? '') : undefined)
  if (percent !== undefined) return percent >= 0 && percent <= 100 && !/(?:만큼|정도)?\s?(?:더|올려|내려|줄여|키워)|\bby\b/i.test(said) ? { ask: 'volume-to', percent } : undefined
  if (/최대|끝까지|맥스|最大|マックス|最高|फुल|पूर[ाीे]|\b(?:max(?:imum)?|full(?: blast| volume)?|as loud as)\b/i.test(said) && !/화면|スクリーン|स्क्रीन|screen/i.test(said)) return wayOf(said, short) < 0 ? undefined : { ask: 'volume-to', percent: 100 }
  const way = wayOf(said, short)
  if (!way) return undefined
  const steps = numberBefore(said, '칸|단계|클릭|段階|段|つ(?=上|下)|格|级|級|notch(?:es)?|steps?|clicks?|levels?|bars?')
  return { ask: 'volume', by: way * (steps !== undefined && steps >= 1 && steps <= 16 ? steps : amount(said, 1, 2, 5)) }
}

function seek({ said, short }: Said): Everyday | undefined {
  const back = /되감|뒤로|전으로|앞(?:에|부분)|못\s?들|놓쳤|뭐라|巻き戻|戻|聞き逃|退|倒|往回|回去|没听|沒聽|पीछे|\b(?:rewind|back(?:wards?)?|missed|didn'?t (?:catch|hear))\b/i.test(said)
  const ahead = /앞으로|건너|넘겨|빨리\s?감|進|飛ば|早送り|快进|快進|往后|往後|跳|आगे|\b(?:forward|ahead|skip)\b/i.test(said)
  const way = back !== ahead ? (back ? -1 : 1) : /rewind|back/.test(short) ? -1 : /forward|ahead|skip/.test(short) ? 1 : 0
  if (!way) return undefined
  const [seconds, minutes] = [numberBefore(said, '초|秒|सेकंड|sec(?:ond)?s?'), numberBefore(said, '분|分|मिनट|min(?:ute)?s?')]
  if (minutes !== undefined && /분\s?(?:대|쯤|부터|지점)|分(?:から|のところ)|から|\b(?:to|at)\b/i.test(said)) return undefined
  const far = (minutes ?? 0) * 60 + (seconds ?? 0)
  return { ask: 'seek', seconds: way * (far === 0 ? 10 : Math.min(600, Math.max(5, far))) }
}

function speed({ said, short }: Said): Everyday | undefined {
  const times = numberBefore(said, '배|倍|x\\b|times|गुना') ?? (/두\s?배|2倍|两倍|兩倍|\bdouble\b|\btwice\b/i.test(said) ? 2 : /한\s?배\s?반|\bone and a half\b|1倍半/i.test(said) ? 1.5 : undefined)
  if (times !== undefined) return times >= 0.25 && times <= 2 ? { ask: 'speed', to: times } : undefined
  if (/원래|정상|보통|기본|普通|元の|通常|正常|原来|原來|सामान्य|नॉर्मल|\b(?:normal|regular)\b/i.test(said)) return { ask: 'speed', to: 1 }
  // "말이 너무 빨라 천천히": why it is asked stands beside it.
  const [fast, slow] = [/빠르게|빨리|속도\s?(?:좀\s?)?(?:올|높)|너무\s?느|느려(?:서|\s?터|요?$)|速く|早く|上げ|遅すぎ|快[一点點些]|加快|太慢|तेज़ कर|तेज कर|बढ़ा|\b(?:faster|speed (?:it |this )?up|too slow)\b/i.test(said), /느리게|천천|속도\s?(?:좀\s?)?(?:줄|낮|내)|너무\s?빨|빨라(?:서|요?$)|ゆっくり|遅く|下げ|落と|速すぎ|慢[一点點些]|放慢|太快|धीरे|धीमा|कम कर|\b(?:slower|slow (?:it |this )?down|too fast)\b/i.test(said)]
  if (fast !== slow) return { ask: fast ? 'faster' : 'slower' }
  return /faster|speed up|increase/.test(short) !== /slower|slow|decrease|reduce/.test(short) && (fast || slow) ? { ask: /faster|speed up|increase/.test(short) ? 'faster' : 'slower' } : undefined
}

function sort({ said, short }: Said): Everyday | undefined {
  const found = ORDERS.filter(([, own, word]) => own.test(said) && word.test(short))
  return found.length === 1 || (found.length > 1 && found[0]![0] === 'price-low') ? { ask: 'sort', by: found[0]![0] } : undefined
}

function item({ said, short }: Said): Everyday | undefined {
  const place = placeSaid(said)
  if (place === undefined || BESIDE.test(said) || NEW_TAB.test(said) || !/\b(?:open|play|click|select|choose|watch|show|press|pick|view|go|put)\b|scroll down to/.test(short)) return undefined
  const named = [...short.matchAll(new RegExp(`\\b(${EN_PLACES})\\b`, 'g'))].map(([, word]) => placeOf(word!))
  // Only the opening of it, not "delete the second one" or "what is the first one".
  if (!named.includes(place) || /지워|삭제|담아|복사|답장|저장|옮겨|消し|削除|入れ|コピー|返信|删|刪|加入|复制|回复|हटा|डाल|कॉपी|\b(?:delete|remove|add|copy|reply|save|move|buy|compare)\b/i.test(said)) return undefined
  // "맨 위로 올려줘", "scroll to the bottom": a place on the page, not one of a list.
  if (/(?:위|밑|아래|끝|처음)(?:으로|로|까지)|スクロール|(?:上|下)(?:まで|へ)|滚|滾|滑|拉到|स्क्रॉल|\b(?:scroll|go) (?:\w+ ){0,3}to the (?:top|bottom)\b|\bpage\b/i.test(said)) return undefined
  if (!/거|것|걸|꺼|영상|노래|곡|기사|글|상품|제품|결과|링크|항목|파일|메일|메시지|やつ|の|動画|曲|記事|個|个|條|条|首|篇|वाल|वीडियो|गाना|\b(?:one|video|song|result|item|link|article|story|file|email|message|product|track)\b/i.test(said) && !/틀|열|눌|보|재생|클릭|골라|開|見|再生|播|看|点|點|चला|खोल|\b(?:open|play|click|watch|pick)\b/i.test(said)) return undefined
  return { ask: 'item', at: place, of: kindOf(said) }
}

function scroll({ said, short }: Said): Everyday | undefined {
  if (/댓글|덧글|コメント|评论|評論|留言|कमेंट|\bcomments?\b/i.test(said)) return { ask: 'comments' }
  if (/맨\s?위|제일\s?위|꼭대기|맨\s?처음|맨\s?앞|一番上|先頭|最初|最(?:上|顶|頂)|顶部|頂部|开头|सबसे ऊपर|\b(?:to the (?:very )?(?:top|start|beginning)|back up top|all the way up)\b/i.test(said)) return /up|top|start|begin/.test(short) ? { ask: 'to-top' } : undefined
  if (/맨\s?(?:밑|아래|끝)|제일\s?(?:밑|아래|끝)|끝까지|끝으로|一番下|最後|末尾|最(?:下|底)|到底|底部|सबसे नीचे|आख़िर|आखिर|\b(?:to the (?:very )?(?:bottom|end)|all the way down)\b/i.test(said)) return /down|bottom|end|last/.test(short) ? { ask: 'to-bottom' } : undefined
  // "Go up one level" is a folder's.
  if (/폴더|단계|フォルダ|階層|文件夹|फ़ोल्डर|\b(?:levels?|folder)\b/i.test(said)) return undefined
  const way = wayOf(said, short) || (/더|계속|もっと|続き|继续|繼續|और|\b(?:more|keep|continue|further)\b/i.test(said) ? -1 : 0)
  // "Scroll down 40 pages": so much is counted by the brain.
  if (/\d/.test(said) || /(?:페이지|쪽|번|ページ|回|页|頁|次|\b(?:pages|times)\b)/i.test(said) && !/한\s?(?:페이지|번|쪽)|一(?:ページ|回|页|頁|次)|\b(?:one|a) (?:page|time)\b|이번|저번|다시\s?한번/i.test(said)) return undefined
  // More of the page is further down; "up" is what "bigger" and "louder" are for the other things.
  return way ? { ask: 'scroll', direction: way > 0 ? 'up' : 'down', amount: amount(said, 2, 3, 12) } : undefined
}

function fresh({ said, short }: Said): Everyday | undefined {
  // A name or words to put in it: more than an empty one.
  if (/라는|라고|이름(?:으로|의)|제목|という|って(?:名|書|いう)|名前|叫|名为|名為|标题|नाम|\b(?:called|named|titled|saying|about|that says)\b/i.test(said)) return undefined
  if (/folder|directory/.test(short) && /폴더|フォルダ|文件夹|文件夾|資料夾|फ़?ो?ल्डर|फोल्डर|\bfolder\b/i.test(said)) return { ask: 'new-folder' }
  if (/window/.test(short) && /창|ウィンドウ|窗口|視窗|विंडो|\bwindow\b/i.test(said)) return { ask: 'new-window' }
  if (/e-?mail|\bmail|message|compose/.test(short) && /메일|메시지|메세지|쪽지|メール|メッセージ|邮件|郵件|消息|मेल|मैसेज|\b(?:e-?mail|mail|message)\b/i.test(said) && !/답|返|回|जवाब|에게|한테|께|さんに|宛|给|給|को\s|\b(?:reply|to)\b/i.test(said)) return { ask: 'new-message' }
  if (/note|memo|document|file/.test(short) && /메모|노트|문서|파일|メモ|ノート|書類|ファイル|笔记|筆記|备忘|備忘|文档|文檔|文件(?!夹|夾)|नोट|डॉक्यूमेंट|\b(?:note|memo|document|doc|file)s?\b/i.test(said) && /새|빈|하나|新|空|もう|新しい|नया|नई|नए|खाली|\b(?:new|blank|fresh|empty|another|start)\b/i.test(said) && !/써|적어|추가해|に(?:書|追加)|写上|寫上|加上|लिख|\b(?:write|add)\b/i.test(said)) return { ask: 'new' }
  return undefined
}

function view({ said, short }: Said): Everyday | undefined {
  const [list, icons, columns] = [/목록|리스트|リスト|列表|लिस्ट|सूची|\blist\b/i.test(said), /아이콘|アイコン|图标|圖示|आइकन|\bicons?\b/i.test(said), /계층|컬럼|カラム|分栏|कॉलम|\bcolumns?\b/i.test(said)]
  if (Number(list) + Number(icons) + Number(columns) !== 1 || !/\b(?:view|show|change|switch|display|sort|see|set)\b/.test(short)) return undefined
  if (!/보기|보여|바꿔|나오|봐|보자|볼|表示|見|変え|切り替|显示|顯示|查看|切换|切換|दिखा|बदल|कर|\b(?:view|show|see|switch|change|make|as (?:a )?)\b/i.test(said)) return undefined
  return list && /list/.test(short) ? { ask: 'list-view' } : icons && /icon/.test(short) ? { ask: 'icon-view' } : columns && /column/.test(short) ? { ask: 'column-view' } : undefined
}

function folder({ said, short }: Said): Everyday | undefined {
  const places: ReadonlyArray<readonly [Folder, RegExp, RegExp]> = [
    ['downloads', /다운로드|내려\s?받은|ダウンロード|下载|下載|डाउनलोड|\bdownloads?\b/i, /download/],
    ['documents', /문서|도큐먼트|書類|文稿|डॉक्यूमेंट|\bdocuments?\b/i, /document/],
    ['desktop', /바탕\s?화면|데스크(?:탑|톱)|デスクトップ|桌面|डेस्कटॉप|\bdesktop\b/i, /desktop/],
    ['applications', /응용\s?프로그램|アプリケーション|应用程序|應用程式|\bapplications\b/i, /application/],
    ['recents', /최근\s?항목|最近の項目|最近使用|\brecents\b/i, /recent/]
  ]
  const found = places.filter(([, own, word]) => own.test(said) && word.test(short))
  const goes = /폴더|가|열어|보여|들어|フォルダ|開|行|見せ|文件夹|資料夾|去|打开|打開|进|進|खोल|जाओ|दिखा|फ़ो?ल्डर|\b(?:folder|go|open|show|take)\b/i.test(said)
  return found.length === 1 && goes ? { ask: 'folder', name: found[0]![0] } : undefined
}

function format({ said, short }: Said): Everyday | undefined {
  const [bold, italic, underline] = [/볼드|굵|두껍|진하|太|ボールド|粗|बोल्ड|मोटा|\bbold\b/i.test(said), /이탤릭|기울|斜|イタリック|इटैलिक|\bitalics?\b/i.test(said), /밑줄|下線|アンダーライン|下划线|下劃線|अंडरलाइन|\bunderline\b/i.test(said)]
  if (Number(bold) + Number(italic) + Number(underline) !== 1) return undefined
  return bold && /bold/.test(short) ? { ask: 'format', as: 'bold' } : italic && /italic/.test(short) ? { ask: 'format', as: 'italic' } : underline && /underline/.test(short) ? { ask: 'format', as: 'underline' } : undefined
}

/** Taken back, or what not to do. A "not" beside a reason ("not in the mood for this one, skip") is none. */
const NOT_THAT = /지\s?마|지\s?말|말고|(?<!지\s?)않(?:아도|게|았으면)|아냐|아니야|(?<=\S[\s,.]*)아니(?:다|지)?(?=[\s,.])|냅\s?둬|그냥\s?[둬놔]|됐어|됐다|안\s?(?:해도|꺼도|눌러도|바꿔도)|じゃな[いく]|ないで|なくて(?:いい|も)|いらない|やっぱ|そのまま|不是|不要|不用|别(?!的|人|处|針)|別(?!的|人|處|の)|算了|先不|नहीं|(?:^|\s)मत(?:\s|$)|रहने दो|(?<!\bi )\bdon'?t\b|\b(?:do not|never|instead|rather than|nevermind|never mind|leave it|scratch that|on second thought|no wait|actually)\b/i
/** Someone else is spoken to, or something is only told, asked or said about it. */
const TALK = /^(?:엄마|아빠|여보|자기야|오빠|언니|누나|형|얘들아|아가|お母さん|ママ|パパ|妈|爸|老婆|老公|मम्मी|पापा|बेटा|(?:mom|mum|dad|honey|babe|guys|darling)\b)|(?<!달)(?:라|다|냐|자)고(?=\s|$|요|들)|(?:었|았|했|졌|갔|왔|렸|났)(?:대|대요|더라|거든|잖아|다며|다던데)|(?:끝나|시작하|시작되|나오|도착하|오|뜨|켜지|꺼지|끊기)면\s|때마다|って(?:言|いう)|たら(?:教|言)|的时候|的時候|(?:完|了)之后再|听说|聽說|जब\s|अगर\s|\b(?:do you want|did you|are you|have you|should (?:i|we)|do i|does (?:it|this|that)|(?:he|she|they|we|my \w+) (?:was|were|had|spent|said|did|went|told|keeps?|always)|every (?:single )?time|when(?:ever)? (?:i|we|the|it|he|she|they|you)|as soon as|once (?:the|it|i)|until|back in the day|i mean|i said|(?:no|yeah|hey|ok|well) (?:mum|mom|dad|honey|babe))\b/i
/** A question about the thing rather than a wish. */
const ASKS = /어디\s?(?:갔|간|뒀|둔|로\s?갔|있었|더라|지\s?$)|(?:있었|이었|였)는데\s*$|없어졌|사라졌|(?:뭐|뭔|왜|언제|누가|누구|얼마|몇|어떻게|무슨).*(?:야|지|까|나|니|어|죠|가|냐|데|래|요)\s*\??$|(?:何|なぜ|どうして|いつ|誰|いくら|どうやって)|(?:什么|什麼|为什么|為什麼|怎么|怎麼|多少|几点|幾點|谁|誰).*(?:[吗嗎呢啊呀]|[?？])?$|(?:क्या|क्यों|कब|कौन|कितन|कैसे)|^(?:what|why|who|when|how|which|is|was|were|did|does|do|has|have|am)\b/i
/** "창문 좀 열어줄래", "shut the door": things of the room, not of the screen. */
const ROOM = /(?:창문|방문|현관문|문|커튼|선풍기|에어컨|보일러|가스(?:불)?|불|냉장고|밥솥|수도|티비|tv)\s?(?:좀|을|를|도|다)?\s?(?:닫|열|꺼|끄|켜|틀|잠|내려|올려|줄여)|(?:窓|ドア|カーテン|エアコン|電気|暖房|冷蔵庫|テレビ)(?:を|は|も)?(?:閉|開|消|つけ|下げ|上げ)|(?:关|關|开|開|打开|关上|關上)(?:一下)?(?:窗|门|門|灯|燈|空调|空調|煤气|冰箱|电视|電視)|(?:窗户|窗戶|门|門|灯|燈|空调|空調|煤气|电视)(?:给|給)?(?:关|關|开|開)|(?:दरवाज़ा|दरवाजा|खिड़की|पंखा|लाइट|बत्ती|गैस|एसी|टीवी|लड़ाई)\s?(?:को\s?)?(?:बंद|खोल|चालू|चला)|बंद करो (?:ये|यह) (?:लड़ाई|शोर|बकवास)|开(?:车|車|慢|快)|開車|運転|운전|\b(?:drive|driving)\b|\b(?:open|close|shut|turn (?:on|off)) the (?:door|window|curtains?|blinds|kettle|oven|stove|fridge|lights?|heater|heating|ac|fan|tap|tv|garage)\b/i

/** How something is or feels: "시끄러워서 …", "작고 …" tell why. Any other verb joined on is a request of its own. */
const FEELS = /(?:아파|고파|추워|더워|무서워|시끄러워|어두워|밝아|작아|적어|커|커져|높아|낮아|보여|들려|귀찮아|심심해|졸려|피곤해|바빠|급해|묻어|지루해|재미없어|느려|빨라|부셔|침침해|흐려|답답해|헷갈려|몰라|있어|없어|같아|많아|길어|짧아|비싸|싸|좋아|싫어|이상해|자|울어|깨|와|나|해야\s?해|봐야\s?해)서$|(?:시끄럽|어둡|밝|작|크|느리|빠르|있|없|좋|싫|길|짧|많|비싸|지루하|재미없|아프|봤|들었|했|됐|왔|갔|같|싶|(?<![줄높붙보낮])이|니|안\s?보이|안\s?들리)고$/
/** Nouns that end as a verb joined on does: "광고 넘겨줘", "순서 섞어줘". */
const NO_JOINT = /^(?:그래서|따라서|거기서|여기서|저기서|어디서|혼자서|벌써서|광고|최고|참고|재고|중고|신고|창고|냉장고|보고)[은는이가을를도]?$|에서$|께서$|보고$|말고$/
/** 가서, 해서, 줄여서: a verb. 순서, 문서, 부서: a noun. */
const joinedOn = (word: string): boolean => {
  if (/[가-힣]고(?:서|\s?나서)?$/.test(word)) return true
  const at = /[가-힣]서$/.test(word) ? word.charCodeAt(word.length - 2) - 0xac00 : -1
  return at >= 0 && at % 28 === 0 && [0, 1, 2, 4, 6, 9, 10, 14].includes(Math.floor((at % 588) / 28))
}
const JA_THEN = /(?:開い|閉じ|止め|押し|検索し|下げ|上げ|大きくし|小さくし|選ん|コピーし|保存し|消し|つけ|出し|並べ|入れ|書い|送っ|行っ|戻っ|切っ|変え|飛ばし)(?:て|で)(?:から)?[、,\s]*(?!(?:くれ|ほしい|もらえ|もらっ|ください|おい|おく|おけ|み[てる]|ね|よ|くだ|いい|から|$))(\S.{2,})$/
/** Two requests in one breath: "내려가서 첫 번째 거 눌러줘", "pause this and pull up slack". */
export function joinsDeeds(said: string): boolean {
  if (/[가-힣]/.test(said)) {
    if (/그리고|그\s?다음에|그담에|한\s?(?:다음|뒤|후)에?\s|[ㄱ-ㅎ가-힣](?:은|운|른|린|춘|킨|낸|인|튼|연|끈|켠|단)\s?(?:다음|뒤)에?\s/.test(said)) return true
    const words = said.split(/[\s,]+/)
    return words.some((word, at) => words.slice(at + 1).join('').length > 2 && joinedOn(word) && !NO_JOINT.test(word) && !FEELS.test(`${words[at - 1] ?? ''} ${word}`))
  }
  // "止めて電話かかってきた": what comes after is only why.
  if (/[\u3040-\u30ff]/.test(said)) return /(?:て|で|ください|下さい|くれ(?:る|ない)?|もらえる|たい|よう|ろ|れ|せ|え)[。！？!?]*$/.test(JA_THEN.exec(said)?.[1] ?? '')
  // "थोड़ा और": a little more.
  if (/[\u0900-\u097f]/.test(said)) return /(?<!थोड़[ाीे]|ज़रा)\s(?:और|फिर|उसके बाद)\s+\S+\s+\S/.test(said)
  // "再放一次": once more.
  if (/[\u4e00-\u9fff]/.test(said)) return /然后|然後|接着|并且|並且|顺便|順便|\S{2,}[，,]?\s?再(?!\S{0,2}一?(?:次|遍|下|点|點))\s?(?:把|打|点|點|搜|放|开|開|关|關|调|調|给|給|發|发|写|寫|按|选|選)/.test(said)
  return /\b(?:and|then|but)\s+\S+\s+\S/i.test(said)
}

/** "あとで返信しとかなきゃ", "이따 답장해야지": meant for later, by the one who says it. */
const NOT_NOW = /나중에|이따가?(?:\s|$)|있다가|あとで|後で|待会儿|待會|等会儿|等下|晚点|बाद में|\b(?:later|tomorrow|tonight)\b|(?:[아어해가와]야)\s?(?:지|겠다|겠네|겠어|겠는데|하는데|되는데|돼|됨)\s*$|(?:なきゃ|なくちゃ|ないと|なければ)(?:ね|な|なあ)?$/i
/** "깜짝 놀랐잖아", "어제 그 노래 껐대": told, by a verb of the past and its ending. */
const told = (said: string): boolean =>
  [...said.matchAll(/([가-힣])(?:대|대요|더라|더라고|더라고요|거든|거든요|잖아|잖아요|다며|다던데|다니까|다고)(?=$|[\s,.])/g)].some(([, syllable]) => (syllable!.charCodeAt(0) - 0xac00) % 28 === 20)
/** "왜 자막이 안 나와": a question, unless a request comes after it ("왜 이렇게 커 좀 줄여줘"). */
const asksWhy = (said: string): boolean => /(?:^|\s)(?:왜|언제|누가|얼마)(?:\s|$)/.test(said) && !/(?:줘|줘요|주세요|주라|줄래요?|봐|봐요|보자|하자|해라)$/.test(said)
/** Said to somebody else, about something, taken back, or a question: no request to do something now. */
export function isTalk(said: string): boolean {
  // "그거 내가 볼게": what somebody will do themselves.
  const promises = [...said.matchAll(/([가-힣])게(?:요)?$/g)].some(([, syllable]) => (syllable!.charCodeAt(0) - 0xac00) % 28 === 8)
  // "이따 봐야 되니까 깃발 꽂아놔": later is only why.
  return promises || NOT_NOW.test(said.replace(/^.*(?:니까|으니|려고|거라|거라서)\s/, '')) || told(said) || asksWhy(said.replace(/\?+$/, '')) || NOT_THAT.test(said) || TALK.test(said) || ASKS.test(said) || ROOM.test(said)
}

/**
 * Every word such a command is made of. Any other names something of its own ("archive the email from John", "pause my
 * subscription"), which is for the brain.
 */
const VOCABULARY = new Set(
  (
    'a an the to of on in into at by for from with as and then now again back up down off out over more less little bit lot much slightly slowly quickly very one ones it its this that these them all both only just please can could would you your me my i let here there so is be too ' +
    'go open show hide turn switch set make put get bring take move change adjust increase decrease raise lower reduce create add new fresh blank empty start restart stop pause play playing resume continue keep skip jump rewind fast forward ahead backward backwards scroll scrolling zoom enlarge shrink resize maximize maximise minimize minimise mute unmute silence kill cut enable disable activate deactivate display view watch enter exit leave close reopen restore refresh reload undo redo revert cancel sort sorted order arrange select choose pick click press tap hit give copy paste duplicate rename compress zip print save bookmark bookmarks like unlike favorite favourite favorites favourites love heart thumbs shuffle random repeat loop mark flag star archive reply respond compose draft write send delete remove trash bin discard throw away read format reformat formatting tidy clean comment uncomment bold italic italics underline toggle preview quick look peek see check find end finish return swap bump crank run ' +
    'video videos movie clip song songs track music audio sound volume brightness dim dimmer dark darker bright brighter brighten loud louder quiet quieter softer screen window windows app tab tabs page pages site web website browser text font size letters words word big bigger large larger small smaller tiny subtitles subtitle captions caption cc comments section lyrics playlist queue ad ads advertisement commercial second seconds sec secs minute minutes min mins time times speed rate faster slower normal original regular default half double twice x percent maximum max minimum full fullscreen theater theatre mode beginning top bottom left right side ' +
    'first third fourth fifth sixth seventh eighth ninth tenth last next previous current other newest latest recent recently oldest closed cheapest cheap lowest highest expensive low high price prices priced best selling sellers seller sold most rated rating ratings reviews reviewed review popular popularity sales date name number item items product products result results list icons icon grid columns column gallery ' +
    'file files folder folders document documents download downloads desktop applications recents home note notes heading header title checklist checkbox checkboxes box boxes to-do todo line lines code terminal sidebar bar menu panel explorer left-hand email emails mail message messages inbox spam junk unread important direct private dm dms everyone recipients settings setting system preferences bluetooth wi wi-fi wifi fi notifications notification keyboard mouse trackpad battery wallpaper background focus privacy security network general accessibility output cart basket bag link url address clipboard ' +
    'selected location option options contents parent cursor aside adjacent star stars ago channel chat replies thread template top-selling best-selling yeah yep oops gimme uh um oh hey ok okay nah would kindly real thanks thank thing things stuff wanna gonna lemme two three four five six seven eight nine ten fifteen twenty thirty forty fifty sixty couple few notch notches step steps level all-in'
  ).split(' ')
)
const ofItsOwn = (short: string): boolean => (short.replace(/\bshopping (?=cart|basket|bag)|\bcommand palette\b|'s\b|\b\d{1,2}(?:st|nd|rd|th)\b/g, '').match(/[a-z][a-z-]*/g) ?? []).some((word) => !VOCABULARY.has(word))

/** "Read this out loud", "소리 내서 읽어 줘": nothing to do with how loud it is. */
const READS_OUT = /\b(?:read|say)\b.*\b(?:aloud|out(?:\s+loud)?|to\s+me)\b|읽어|読み上げ|読んで|朗读|朗讀|读出来|念(?:一下|出来|给)|पढ़(?:कर|\s?के|ो)/i

/** What a request asks for when the model's short command and the person's own words name the same; undefined otherwise. */
export function bothSay(command: string, original: string): Everyday[] | undefined {
  const said = original.trim().normalize('NFC').toLowerCase().replace(/’/g, "'").replace(/[.!~。！…]+$/g, '')
  const short = command.trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').replace(/[.!]+$/, '')
  if (!short || short.length > 90 || /^(?:nothing|none|no command|n\/a|ignore|wait|unknown)\b/.test(short) || /["“”]/.test(short)) return undefined
  if (ofItsOwn(short) || isTalk(said) || READS_OUT.test(said)) return undefined
  const parts = short.split(/,? and then |,? then | and |, (?=(?:turn|open|play|show|sort|go|set|close|make)\b)/).map((part) => part.trim()).filter(Boolean)
  if (parts.length > 3) return undefined
  const asked: Everyday[] = []
  for (const part of parts) {
    const found = one({ said, short: part })
    if (!found) return undefined
    if (!asked.some((each) => each.ask === found.ask)) asked.push(found)
  }
  return asked.length > 1 || !joinsDeeds(said) ? asked : undefined
}

/** What the screen shows, for the model on this Mac: "stop" is about a video here and about a song there. */
export function sceneSaid(context: { frontApp?: string | null; title?: string | null; isBrowser?: boolean }): string {
  const app = context.frontApp?.trim() ?? ''
  if (context.isBrowser) return !/youtube/i.test(context.title ?? '') ? 'a web page' : /(?:results|검색|検索|搜索|खोज)|^(?:\(\d+\)\s*)?youtube/i.test(context.title ?? '') ? 'a list of YouTube videos' : 'a YouTube video is playing'
  const known: ReadonlyArray<readonly [RegExp, string]> = [
    [/^(?:finder|파인더|访达)$/i, 'files in a Finder window'],
    [/^(?:notes|메모|メモ|备忘录)$/i, 'a note they are writing'],
    [/^(?:music|음악|ミュージック|音乐|spotify|스포티파이|melon|멜론|genie|벅스|bugs|flo|vibe|tidal)$/i, 'a music app is playing a song'],
    [/^slack$/i, 'a chat channel in Slack'],
    [/^(?:code|visual studio code|cursor|windsurf|vscodium|antigravity|xcode)$/i, 'code in an editor'],
    [/^(?:mail|메일|メール|邮件|outlook|microsoft outlook)$/i, 'an email in the Mail app'],
    [/^(?:system settings|system preferences|시스템 설정|システム設定|系统设置|सिस्टम सेटिंग्स)$/i, 'the System Settings app']
  ]
  return known.find(([name]) => name.test(app))?.[1] ?? (app ? `the app ${app}` : 'the desktop')
}

function one(words: Said): Everyday | undefined {
  for (const { short, own, but, make } of SIGNS) {
    if (!short.test(words.short) || !own.test(words.said) || but?.test(words.said)) continue
    const asked = make(words)
    if (asked) return asked
  }
  return undefined
}
