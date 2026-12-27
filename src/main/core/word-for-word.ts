import type { Action } from '@shared/actions'
import type { LocalCommand, NumberedTarget } from './local-commands'
import { sameApp } from './long-request'
import { placeSaid } from './short-said'

// "안녕하세요라고 써 줘", "type see you at five", "「了解です」と入力して": the very words to be typed, where the cursor is or into a field
// that is named. What has to be thought up first ("답장 써 줘", "write a polite reply") is the brain's, and so is whatever may be
// either (TASK-94).

export interface WordForWord {
  text: string
  /** The field they go into, by the name said for it; where the cursor is when there is none. */
  into?: string
  /** Above or below everything that is written there. */
  place?: 'start' | 'end'
  /** The name of what is chosen or being named, not words in it. */
  name?: boolean
  /** Of a folder that is still to be made. */
  fresh?: boolean
}

const QUOTED = /^\s*["“”'‘’「『《]\s*(.+?)\s*["“”'‘’」』》]\s*$/s
/** "… 쓰고 엔터", "… and hit enter": a key comes after it, so it is not all to be typed. */
const KEY_AFTER = /(?:쓰고|적고|입력하고|치고|넣고|써서|적어서|(?:으로|로|라고)\s?(?:바꾸고|하고|짓고|고치고|변경\s?하고|바꿔서|해서|바꾼\s다음))\s|(?:엔터|리턴|스페이스|백스페이스|탭\s?키|단축키)(?:를|만)?$|\s(?:and|then)\s+(?:then\s+)?(?:hit|press|tap|send|click|save|submit|open|close|go)\b|\s(?:and|then)\s+(?:then\s+)?(?:sort|move|copy|put|delete|duplicate|compress|share|print|select|switch|turn|make|show|drag)\s+(?:it|this|that|them|these|those|the|by|everything|all)\b|(?:然后|再)(?:按|点|发|回车|保存)|(?:エンター|改行)$|\sऔर\s|\sफिर\s/i
/** "새 메모 열고 제목에 …", "新しいメモ作って …": something to be done first, so not all of it is to be typed. */
const SOMETHING_FIRST =
  /(?:^|\s)\S*(?:열고|열어서|켜고|켜서|만들고|만들어서|들어가서|들어가|찾아서|찾고|누르고|눌러서|클릭하고|클릭해서|선택하고|선택해서|골라서|지우고|닫고|복사해서|이동해서|추가하고|추가해서)\s|(?:メモ|ノート|ファイル|フォルダー?|アプリ|ページ|タブ|チャンネル|書類|チャット)[をに]?(?:開いて|開けて|作って|行って|選んで|消して|閉じて|入って)|(?:खोलकर|खोलके|बनाकर|बनाके|जाकर|जाके)\s/
/** "… but don't send it yet": it is not sent by typing it. */
const NOT_SENT = /[\s,]+(?:but|and)\s+(?:do\s?n['’]?t|do\s+not|never)\s+(?:actually\s+)?(?:send|submit|post|press|hit)\b.{0,20}$|^(?:아직\s)?보내지(?:는|는\s좀)?\s?말고\s+/i
/** "… in all caps", "대문자로": how it is to be written takes understanding. */
const HOW_IT_LOOKS =
  /\s(?:all\s+)?(?:in\s+)?(?:all\s+)?(?:caps|capitals|capital\s+letters|upper\s?case|lower\s?case|bold|italics?|quotes|red|blue|english|korean|japanese|chinese|hindi|spanish|french|german)$|\s(?:twice|(?:\w+|\d+)\s+times)$|(?:한|두|세|네|다섯|여섯|열|여러|몇|\d+)\s?번(?:씩|만|정도)?$|[\d一二三四五何]+回$|[\d一两二三四五几]+[遍次]$|\sबार$|^(?:대문자|소문자|영어|한글|한국어|일본어|중국어|굵게|크게|작게)(?:로)?(?:\s|$)|^(?:英語|日本語|大文字|韓国語)で|^(?:用)?(?:英文|英语|中文|大写)|^(?:अंग्रेज़ी|अंग्रेजी|हिंदी|हिन्दी)\sमें\s/i
/** "마침표 찍어 줘", "type a question mark": the sign, not its name. */
const SIGNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(?:마침표|온점|점|(?:a\s+)?(?:period|full\s+stop|dot)|ピリオド|句点|句号|पूर्ण\s?विराम)$/i, '.'],
  [/^(?:쉼표|콤마|(?:a\s+)?comma|コンマ|カンマ|逗号|अल्पविराम|कॉमा)$/i, ','],
  [/^(?:물음표|(?:a\s+)?question\s+mark|はてな(?:マーク)?|クエスチョン(?:マーク)?|问号|प्रश्न\s?चिह्न)$/i, '?'],
  [/^(?:느낌표|(?:an\s+)?exclamation\s+(?:mark|point)|びっくり(?:マーク)?|感叹号|विस्मय\s?चिह्न)$/i, '!'],
  [/^(?:골뱅이|(?:an\s+)?at\s+sign|アットマーク)$/i, '@'],
  [/^(?:샵|해시태그|(?:a\s+)?hash(?:tag)?(?:\s+sign)?|シャープ|井号)$/i, '#'],
  [/^(?:하이픈|대시|(?:a\s+)?(?:hyphen|dash)|ハイフン)$/i, '-'],
  [/^(?:언더바|밑줄\s?문자|(?:an\s+)?underscore|アンダーバー|下划线)$/i, '_'],
  [/^(?:슬래시|(?:a\s+)?slash|スラッシュ|斜杠)$/i, '/'],
  [/^(?:콜론|(?:a\s+)?colon|コロン|冒号)$/i, ':']
]
const ASKED_SIGN: ReadonlyArray<RegExp> = [
  /^(?:(?:여기|끝)(?:에다가?|에)?\s+)?(\S+(?:\s문자)?)(?:을|를)?\s+(?:하나\s?|좀\s?)?(?:찍어|넣어|쳐|입력\s?해|붙여)(?:\s?(?:줘요?|주세요))?$/,
  /^(?:please\s+)?(?:type|add|put|insert)(?:\s+in)?\s+(.{3,20}?)(?:\s+here)?$/i,
  /^(.{1,10}?)(?:を)?(?:打って|入れて|入力して|つけて)(?:ください)?$/,
  /^(?:输入|打|加)(?:一个|个|上)?(.{2,4})$/,
  /^(.{2,16}?)\s(?:लगाओ|लगा\sदो|लिखो|डालो|टाइप\sकरो)$/
]
/** Nouns that end in 이 by themselves: "고양이라고" is "고양이" and "라고", "회의록이라고" is "회의록" and "이라고". */
const ENDS_IN_I = /(?:고양|원숭|호랑|어린|종|놀|높|길|깊|넓|목걸|귀걸|옷걸|손잡|떡볶|제육볶|멍멍|야옹|지팡|올챙|개구쟁|멋쟁|곰팡|달팽|구렁|부엉|맏|먹|풀|구|볶음|돈벌|나들|집들|쓰레받|책받|재떨|미닫|여닫|해돋|턱걸|팽|똑딱|깜박|오뚝|늙은|젊은|갓난)이$/
function withoutTail(words: string): string {
  const bare = words.replace(/\s*라$/, '')
  if (!/이$/.test(bare) || ENDS_IN_I.test(bare)) return bare
  const before = bare.at(-2)
  // "회의록이라고": only after a consonant is 이 part of what follows.
  return before && /[가-힣]/.test(before) && (before.charCodeAt(0) - 0xac00) % 28 !== 0 ? bare.slice(0, -1) : bare
}

const PLACES: ReadonlyArray<readonly [RegExp, 'start' | 'end']> = [
  [/(?:^|\s)(?:(?:메모|문서|노트|글|본문|여기)(?:의)?\s)?(?:맨|제일|가장)\s?(?:위|앞|처음)(?:쪽)?(?:에다가?|에)\s+/, 'start'],
  [/(?:^|\s)(?:(?:메모|문서|노트|글|본문|여기)(?:의)?\s)?(?:맨|제일|가장)\s?(?:아래|밑|끝|뒤|마지막)(?:쪽|줄)?(?:에다가?|에)\s+/, 'end'],
  [/\s+(?:at|to|on)\s+the\s+(?:very\s+)?(?:top|start|beginning)(?:\s+of\s+(?:the|this|my)\s+\w+)?$/i, 'start'],
  [/\s+(?:at|to|on)\s+the\s+(?:very\s+)?(?:bottom|end)(?:\s+of\s+(?:the|this|my)\s+\w+)?$/i, 'end'],
  [/^(?:(?:メモ|ノート|文書|本文)の)?(?:一番|いちばん)(?:上|最初)に[、,\s]*|^(?:先頭|最初)に[、,\s]*/, 'start'],
  [/^(?:(?:メモ|ノート|文書|本文)の)?(?:一番|いちばん)(?:下|最後)に[、,\s]*|^(?:末尾|最後)に[、,\s]*/, 'end'],
  [/^在?(?:(?:笔记|备忘录|文档|正文)的?)?(?:最(?:上面|前面|开头)|开头|顶部)(?:处|这里)?/, 'start'],
  [/^在?(?:(?:笔记|备忘录|文档|正文)的?)?(?:最(?:下面|后面?|末尾)|末尾|结尾|底部)(?:处|这里)?/, 'end'],
  [/^(?:नोट\s(?:के|में)\s)?सबसे\sऊपर\s/, 'start'],
  [/^(?:नोट\s(?:के|में)\s)?(?:सबसे\sनीचे|आखिर\sमें|आख़िर\sमें)\s/, 'end']
]

const KO_END = '(?:\\s?(?:줘요?|주세요|줄래요?|주라|놔\\s?줘?|둬\\s?줘?|봐|주시겠어요|줄\\s?수\\s?있어)|요)?'
const KO_WRITES = `(?:써|적어|입력\\s?해|타이핑\\s?해|쳐|넣어|기입\\s?해|박아|찍어|써\\s?넣어|적어\\s?넣어|입력)`
const KO_HERE = /^(?:여기(?:에다가?|다가?|에)?|이\s?(?:칸|창|자리)에|(?:지금\s)?커서(?:\s?(?:있는\s?데|위치|자리))?에|메모(?:장)?에|노트에|문서에|채팅(?:창)?에|그냥|그럼|좀|일단)\s+/
/** "변수 이름으로 총합이라고 써 줘": what the words are for. */
const KO_FOR = /^(?:\S{1,8}\s)?(?:이름|제목|값|답|답변|키워드|태그|주석|코멘트)(?:으로|로)\s+/
/** "뭐라고 써야 돼", "어떻게 써 줘": nothing to be typed is said. */
const KO_ASKED = /^(?:뭐|무엇|무어|뭘|어떻게|누구|이렇게|그렇게|저렇게|이거|그거|이|그)$/
/** "X 입력해 줘" without 라고: these stand for something else, and what they stand for is not known here. */
const KO_STANDS_FOR = /(?:이름|주소|번호|비밀번호|비번|패스워드|이메일|메일|아이디|계정|날짜|시간|전화|생일|나이|정보|내용|답장|답변|댓글|제목|검색어|카드|코드|암호|인증|서명|링크|거|것|말|문장|단어|글|텍스트|데이터|값|박수|피아노|기타|드럼|장구|사고|번개|소리|전부|모두|다)(?:을|를|은|는|도|만)?$|^(?:내|제|우리|나|이|그|저|오늘|지금|아까|방금|복사)(?:\s|$)/
/** "엔터 두 번 쳐 줘". */
const KO_KEY = /^(?:엔터|리턴|탭|스페이스(?:바)?|백스페이스|이스케이프|이에스시|커맨드|컨트롤|옵션|시프트|단축키|에프\s?\d)(?:\s|$)/
const KO_NOT_A_FIELD = /(?:집|회사|학교|나중|아침|점심|저녁|밤|오후|오전|시|분|날|때|주말|요일|이번|다음|전|후|일|덕분|번)$/

function korean(whole: string): WordForWord | undefined {
  // "이 파일 이름을 회의록으로 바꿔 줘", "새 폴더 이름은 청구서라고 해 줘".
  const named = /^(?:(이|그|새로운|새|선택한)\s?)?(?:(파일|폴더|문서|스크린샷|사진)\s?)?이름(?:을|은|를)?\s+["“'‘]?(.+?)["”'’]?\s?(?:으로|로|이?라고)\s?(?:바꿔|변경\s?해|해|지어|고쳐|수정\s?해|저장\s?해|붙여)(?:\s?(?:줘요?|주세요|줄래요?|놔|봐))?$/.exec(whole)
  if (named) return { text: named[3]!.trim(), name: true, ...(/새/.test(named[1] ?? '') ? { fresh: true } : {}) }
  const where = PLACES.find(([words]) => words.test(whole))
  const said = where ? whole.replace(where[0], ' ').trim() : whole
  const literal = new RegExp(`^(.+?)\\s?(?:이?라고만?|라구|이라구)\\s*(?:좀\\s?|만\\s?)?${KO_WRITES}${KO_END}$`, 's').exec(said)
  const quoted = literal ? null : new RegExp(`^(.*?)["“'‘「](.+?)["”'’」]\\s*(?:을|를|만)?\\s*(?:좀\\s?)?${KO_WRITES}${KO_END}$`, 's').exec(said)
  const typed = literal || quoted ? null : new RegExp(`^(.+?)(?:을|를)?\\s*(?:좀\\s?)?(?:입력\\s?해|타이핑\\s?해|(?<=[\\s을를])쳐|(?<=(?:커서|여기).*\\s)(?:찍어|써|적어))${KO_END}$`).exec(said)
  let words = literal ? `${literal[1]!}${/^\s?이라/.test(said.slice(literal[1]!.length)) && !/^\s/.test(said.slice(literal[1]!.length)) ? '이' : ''}` : (quoted?.[2] ?? typed?.[1])
  if (words === undefined) return undefined
  // "제목에 회의록이라고", "검색창에 고양이": the field first, by its name.
  const before = quoted ? quoted[1]!.trim() : words
  const field = /^(\S{1,12}(?:\s\S{1,8})?)(?:에다가?|에|란에|칸에)(?:\s+|$)(.*)$/s.exec(before.replace(KO_HERE, ''))
  let into: string | undefined
  const titled = quoted ? undefined : /^(제목|본문|내용|이름|주소)(?:은|는|을|를)\s+(.+)$/s.exec(words)
  if (titled) [into, words] = [titled[1]!, titled[2]!]
  else if (field && !KO_NOT_A_FIELD.test(field[1]!)) {
    into = field[1]!.replace(/\s?(?:칸|란|필드)$/, '').trim()
    if (!quoted) words = field[2]!
  } else if (!quoted) words = words.replace(KO_HERE, '')
  else if (before !== '' && !KO_HERE.test(`${before} `)) return undefined
  words = words.replace(KO_FOR, '')
  const text = QUOTED.exec(words)?.[1] ?? (literal ? withoutTail(words.trim()) : words.trim())
  if (!text || KO_ASKED.test(text) || (typed && (KO_STANDS_FOR.test(text) || KO_KEY.test(text)))) return undefined
  // "늦는다고 써 줘" tells what to say, not how; "답장에 …" and "댓글에 …" are sent somewhere.
  if (literal && /(?:다|냐|자)$/.test(text) && !/니다$/.test(text) && !/^\s/.test(said.slice(literal[1]!.length))) return undefined
  if (into && /답장|댓글|메일|카톡|문자/.test(into)) return undefined
  return { text, ...(where ? { place: where[1] } : {}), ...(into && !/^(?:여기|커서)/.test(into) ? { into } : {}) }
}

/** What is made up, not written down: "a reply", "an email to Sam", "code that …", "about cats", "me a poem". */
const EN_MADE_UP =
  /^(?:(?:a|an|the|some|my|our|his|her|their|your|another|more|this|that|these|those|it|me|him|them|us|something|anything|down)\b|(?:about|to|for|in|on|up|back|code|tests?|an?swer|repl(?:y|ies)|emails?|messages?|notes?|letters?|essays?|poems?|stor(?:y|ies)|summar(?:y|ies)|paragraphs?|sentences?|comments?|functions?|scripts?|reviews?|posts?|captions?|descriptions?|instructions|python|javascript|typescript|html|css|sql|bash)\b)/i
const EN_THING = '(?:file|folder|document|note|screenshot|image|photo|one)'
function english(whole: string): WordForWord | undefined {
  const named = new RegExp(`^(?:please\\s+)?(?:(?:re)?name|call|title)\\s+(?:(?:this|that|the)\\s+(new\\s+)?${EN_THING}|it|this|that)\\s+(?:to\\s+|as\\s+)?["“'‘]?(.+?)["”'’]?$`, 'i').exec(whole)
  if (named && placeSaid(named[2]!) === undefined) return { text: named[2]!.trim(), name: true, ...(named[1] ? { fresh: true } : {}) }
  const where = PLACES.find(([words]) => words.test(whole))
  const said = where ? whole.replace(where[0], '').trim() : whole
  const place = where ? { place: where[1] } : {}
  const into = '(?:\\s+(?:in|into|to|under|as)\\s+(?:the\\s+)?(.{2,24}?)(?:\\s+(?:field|box|bar|column))?)?'
  const quoted = new RegExp(`^(?:please\\s+)?(?:just\\s+)?(?:type|write|enter|put|insert|add|jot\\s+down)(?:\\s+(?:in|out|down))?(?:\\s+the\\s+words?)?\\s+["“‘']([^"“”]+?)["”’']${into}$`, 'i').exec(said)
  if (quoted) return { text: quoted[1]!.trim(), ...place, ...(quoted[2] && !/^(?:here|there|it|this)$/i.test(quoted[2]) ? { into: quoted[2].trim() } : {}) }
  const first = /^(?:please\s+)?in\s+the\s+(.{2,24}?)(?:\s+(?:field|box|bar|column))?,?\s+(?:type|write|enter|put)(?:\s+in)?\s+(.+)$/i.exec(said)
  if (first && !EN_MADE_UP.test(first[2]!)) return { text: first[2]!.trim(), into: first[1]!.trim() }
  // "put running late in the message box": what it goes into is called a field.
  const boxed = /^(?:please\s+)?(?:just\s+)?(?:type|write|enter|put)\s+(.+?)\s+in(?:to)?\s+the\s+(.{2,24}?)\s+(?:field|box|bar|column)$/i.exec(said)
  if (boxed) return EN_MADE_UP.test(boxed[1]!) ? undefined : { text: boxed[1]!.trim(), into: boxed[2]!.trim() }
  const words = /^(?:please\s+)?(?:just\s+)?(?:type|write|jot\s+down)(?:\s+(?:in|out))?(?:\s+the\s+words?)?\s+(.+)$/i.exec(said)?.[1]?.trim()
  return words && !EN_MADE_UP.test(words) && !/\b(?:in|into)\s+(?:the|this|that)\b/i.test(words) ? { text: words, ...place } : undefined
}

const FIELD_JA = /^(?:タイトル|件名|名前|検索|宛先|本文|題名|見出し|住所|メモ|メッセージ|チャット|入力|テキスト)$/
/** How it is to be written is the brain's: "丁寧に書いて". */
const JA_HOW = /(?:丁寧|短く|簡単|英語|日本語|うまく|きれい|カジュアル)(?:に|で)?$|(?:こと|よう)を?$/
function japanese(whole: string): WordForWord | undefined {
  const named = /^(?:この|その|(新しい|新規))?(?:ファイル|フォルダー?|書類)?(?:の)?(?:名前|ファイル名|フォルダー?名)(?:を|は)[「『"“]?(.+?)[」』"”]?(?:に|と)(?:変えて|変更して|して|つけて)(?:ください|くれる?|おいて)?$/.exec(whole)
  if (named) return { text: named[2]!.trim(), name: true, ...(named[1] ? { fresh: true } : {}) }
  const where = PLACES.find(([words]) => words.test(whole))
  const said = where ? whole.replace(where[0], '').trim() : whole
  const found = /^(?:(.{1,12}?)(?:欄|らん|ボックス)?(?:に|は)[、,\s]*)?(.+?)[、,\s]*(?:と|って)(?:だけ)?(?:入力|書い|打っ|打ち込ん|タイプ|記入|入れ)(?:して|て|で|といて|ておいて)?(?:ください|くれる?|ほしい|おいて)?$/s.exec(said)
  if (!found) return undefined
  const field = found[1]?.trim()
  const here = field !== undefined && /^(?:ここ|そこ|カーソル(?:位置|のところ)?)$/.test(field)
  // Not a field: "明日に延期と書いて" is all to be written.
  const words = field && !here && !FIELD_JA.test(field) ? said.slice(0, said.lastIndexOf(found[2]!) + found[2]!.length) : found[2]!
  const text = words.replace(/^[「『"“]|[」』"”]$/g, '').trim()
  if (!text || /^(?:何|なん|なに|どう)$/.test(text) || JA_HOW.test(said.slice(0, said.search(/(?:と|って)(?:だけ)?(?:入力|書い|打|タイプ|記入|入れ)/))) || /(?:丁寧|簡潔|カジュアル)に(?:入力|書)/.test(said)) return undefined
  return { text, ...(where ? { place: where[1] } : {}), ...(field && FIELD_JA.test(field) ? { into: field } : {}) }
}

const ZH_MADE_UP = /^(?:一|个|封|篇|份|首|段|点|回复|回信|邮件|代码|作文|总结|摘要|什么|啥|密码|我的|你的|他的|这个|那个|地址|姓名|名字|电话)/
function chinese(whole: string): WordForWord | undefined {
  const named = /^(?:把|将|给)?(?:这个|那个|(新建?的?))?(?:文件夹?|文档|截图|图片)?(?:的)?(?:名字|名称|文件名)?(?:改(?:成|为|名为|名成)|重命名(?:为|成)|命名(?:为|成)|(?:起|取)名(?:叫|为)?|叫做?)\s*[“"「]?(.+?)[”"」]?(?:吧|好了)?$/.exec(whole)
  if (named && /名|叫/.test(whole.slice(0, whole.lastIndexOf(named[2]!)))) return { text: named[2]!.trim(), name: true, ...(named[1] ? { fresh: true } : {}) }
  const where = PLACES.find(([words]) => words.test(whole))
  const said = where ? whole.replace(where[0], '').trim() : whole
  const quoted = /^(?:请|帮我)?(?:在(.{1,10}?)(?:里|中|上|栏|框)?)?(?:输入|打上?|写上?|写下|键入|填上?|填写)[:：]?\s*[“"「『](.+?)[”"」』]$/.exec(said)
  const plain = quoted ?? /^(?:请|帮我)?(?:在(.{1,10}?)(?:里|中|上|栏|框)?)?(?:输入|打上|写上|写下|打字|键入|填上|填写?)[:：]?\s*(.+?)$/.exec(said)
  if (!plain || (!quoted && ZH_MADE_UP.test(plain[2]!))) return undefined
  const field = plain[1]?.trim()
  return { text: plain[2]!.trim(), ...(where ? { place: where[1] } : {}), ...(field && !/^(?:这|那|此|光标)/.test(field) ? { into: field } : {}) }
}

const HI_MADE_UP = /(?:ईमेल|मेल|जवाब|चिट्ठी|मैसेज|संदेश|कविता|कोड|नोट|कहानी|निबंध|पत्र|रिप्लाई|नाम|पता|नंबर|पासवर्ड)$|^(?:एक|कुछ|कोई|मेरा|मेरी|इसका|उसका|कि)\s|(?:^|\s)(?:को|कि)\s/
function hindi(whole: string): WordForWord | undefined {
  const named = /^(?:(इस|उस|नए)\s)?(?:(?:फ़ाइल|फाइल|फ़ोल्डर|फोल्डर)\s(?:का\s)?)?नाम\s(?:बदलकर\s)?["“]?(.+?)["”]?\s(?:रख(?:ो|\sदो)|कर(?:ो|\sदो))$/.exec(whole)
  if (named) return { text: named[2]!.trim(), name: true, ...(named[1] === 'नए' ? { fresh: true } : {}) }
  const where = PLACES.find(([words]) => words.test(whole))
  const said = (where ? whole.replace(where[0], '') : whole).replace(/^(?:यहाँ|यहां|इसमें)\s(?:पर\s)?/, '').trim()
  const place = where ? { place: where[1] } : {}
  const verb = '(?:(?:टाइप|लिखो|लिखें|लिखिए|लिख)(?:\\s?(?:करो|कर दो|करें|दो|दीजिए|देना|दे|डालो|लो|लेना|रखो))?|एंटर\\s?(?:करो|कर दो|करें))'
  const field = '(?:(\\S{2,12}(?:\\s\\S{2,8})?)\\s(?:में|पर)\\s)?'
  const last = new RegExp(`^${field}["“'‘]?(.+?)["”'’]?\\s${verb}$`).exec(said)
  const first = last ? null : new RegExp(`^${field}${verb}\\s["“'‘]?(.+?)["”'’]?$`).exec(said)
  const found = last ?? first
  if (!found || HI_MADE_UP.test(found[2]!) || HI_MADE_UP.test(said.replace(/^(?:नोट|मैसेज)\sमें\s/, '').replace(found[2]!, 'x'))) return undefined
  const into = found[1]?.trim()
  return { text: found[2]!.trim(), ...place, ...(into && !/^(?:यहाँ|यहां|इस|इसमें|कर्सर)/.test(into) ? { into } : {}) }
}

/** The words to be typed as they were said, or undefined when nothing is to be, or not word for word. */
export function wordForWord(text: string): WordForWord | undefined {
  // The full stop is the listener's, not the speaker's.
  const said = text.trim().normalize('NFC').replace(/[.。।]+$/u, '').replace(NOT_SENT, '').trim()
  if (said.length < 3 || said.length > 240 || /[\r\n]/.test(said)) return undefined
  const sign = ASKED_SIGN.map((rule) => rule.exec(said)?.[1]).find(Boolean)
  const mark = sign && SIGNS.find(([name]) => name.test(sign))?.[1]
  if (mark) return { text: mark }
  if (!/["“”「」『』]/.test(said) && SOMETHING_FIRST.test(said)) return undefined
  const found = /[가-힣]/.test(said) ? korean(said) : /[\u3040-\u30ff]/.test(said) ? japanese(said) : /[\u0900-\u097f]/.test(said) ? hindi(said) : /[\u4e00-\u9fff]/.test(said) ? chinese(said) : english(said)
  return found && found.text.length > 0 && found.text.length <= 200 && !KEY_AFTER.test(found.text) && !HOW_IT_LOOKS.test(found.text) ? found : undefined
}

// --- where they go ---

interface WriteContext {
  platform?: string
  frontApp?: string | null
  activeApp?: string | null
  elements?: ReadonlyArray<NumberedTarget & { role?: string }> | null
  typing?: boolean
  field?: { role: string; label: string } | null
  hasApp?: (name: string) => boolean
  here?: boolean
  made?: 'new' | 'title'
}

const FINDER = /^(?:finder|파인더|访达)$/i
const NOTES = /^(?:notes|메모|メモ|备忘录|नोट्स|textedit|텍스트\s?편집기|テキストエディット|文本编辑|pages|microsoft word|bear|obsidian|notion)$/i
/** "메시지 칸에", "in the note": where the cursor is, when it is in a field. */
const RIGHT_HERE = /^(?:(?:메시지|채팅|대화|입력|텍스트|글|메모|노트|문서|본문|커서)\s?(?:창|칸|란|상자|위치)?|(?:the\s+)?(?:message|chat|text|input|note|notes|document|doc|body|cursor|page)(?:\s+(?:box|field|area|bar))?|(?:メッセージ|チャット|入力|テキスト|ノート|メモ|本文|カーソル)(?:欄|ボックス)?|(?:消息|聊天|输入|文本|笔记|备忘录|正文|光标)(?:框|栏|处|这里|位置)?|(?:मैसेज|नोट|चैट|कर्सर)(?:\s(?:बॉक्स|वाली जगह))?)$/i
const TITLE = /^(?:제목|title|タイトル|题名|標題|标题|शीर्षक)$/i
const BODY = /^(?:본문|내용|body|本文|内容|正文)$/i
const FIELDS: ReadonlyArray<RegExp> = [
  /제목|subject|title|タイトル|件名|标题|主题|शीर्षक|विषय/i, /이름|name|名前|氏名|姓名|名称|नाम/i, /받는\s?사람|수신인|recipient|^to:?$|宛先|收件人|प्राप्तकर्ता/i, /본문|내용|body|message|本文|正文|内容/i,
  /주소|address|住所|地址|पता/i, /댓글|comment|コメント|评论|कमेंट/i, /메모|비고|note|メモ|备注|नोट/i, /검색|search|検索|搜索|खोज/i
]
const TEXT_ROLE = /text ?field|text ?area|combo ?box|search ?field/i

/** The one field of this name, however its app calls it. */
function fieldFor(name: string, elements: WriteContext['elements']): NumberedTarget | undefined {
  const [key, kind] = [name.toLowerCase().replace(/\s+/g, ''), FIELDS.find((words) => words.test(name))]
  const all = (elements ?? []).filter((one) => TEXT_ROLE.test(one.role ?? '') && one.label.trim())
  const called = (one: { label: string }): string => one.label.toLowerCase().replace(/\s+/g, '')
  const same = all.filter((one) => called(one) === key)
  const own = same.length > 0 ? same : all.filter((one) => called(one).includes(key))
  const found = own.length > 0 ? own : kind ? all.filter((one) => kind.test(one.label)) : []
  return found.length === 1 ? found[0] : undefined
}

/** "안녕하세요라고 써 줘", "이 파일 이름을 회의록으로 바꿔 줘": typed as it was said, where the cursor is or into the one field of that name. */
export function writeDown(input: string, context: WriteContext, most: number): LocalCommand | null {
  const asked = wordForWord(input)
  if (!asked || asked.text.length > most) return null
  const app = (context.frontApp ?? context.activeApp ?? '').trim()
  const mac = (context.platform ?? process.platform) === 'darwin'
  const keys = (...pressed: string[]): Action => ({ type: 'key', keys: pressed })
  if (asked.name) {
    const named: Action = { type: 'type', text: asked.text }
    if (!mac || !FINDER.test(app)) return null
    if (context.typing) return { actions: [named, keys('enter')], description: `Name it “${asked.text}” (word for word)`, everyday: 'write' }
    // Nothing came up to be named: no file was selected.
    if (context.here) return null
    return asked.fresh
      ? { actions: [keys('cmd', 'shift', 'n')], description: 'New folder, to be named (word for word)', everyday: 'new-folder', opens: true }
      : { actions: [keys('enter')], description: 'Rename what is selected (word for word)', everyday: 'rename', opens: true }
  }
  // "type hello in slack": of the app in front, or of another one.
  const elsewhere = asked.into ? undefined : /^(.+)\s(?:in|into|on|to)\s+([\w .]{3,24})$/i.exec(asked.text)
  if (elsewhere && !sameApp(app, elsewhere[2]!) && context.hasApp?.(elsewhere[2]!)) return null
  const words = elsewhere && sameApp(app, elsewhere[2]!) ? elsewhere[1]! : asked.text
  const text: Action = { type: 'type', text: words }
  const { field } = context
  const { into, place } = asked
  const lines = NOTES.test(app)
  const fits = !into || RIGHT_HERE.test(into) || sameApp(app, into) || (context.made === 'new' && lines && TITLE.test(into)) || (field?.label ? fieldFor(into, [{ ...field, role: 'TextField', x: 0, y: 0 }]) !== undefined : false)
  if (field && fits) {
    if (place && !lines) return null
    const newLine = context.made === 'title' && lines && into !== undefined && BODY.test(into)
    const actions = place === 'end' ? [keys(mac ? 'cmd' : 'ctrl', mac ? 'down' : 'end'), keys('enter'), text] : place === 'start' ? [keys(mac ? 'cmd' : 'ctrl', mac ? 'up' : 'home'), text, keys('enter')] : newLine ? [keys('enter'), text] : [text]
    return { actions, description: `Write “${words}” (word for word)`, everyday: 'write' }
  }
  const box = into && !place ? fieldFor(into, context.elements) : undefined
  return box ? { actions: [{ type: 'click', x: box.x, y: box.y, label: box.label }, text], description: `Write “${words}” into “${box.label}” (word for word)`, confirm: true, everyday: 'write' } : null
}
