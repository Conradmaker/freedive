import { lookupTable } from '@shared/lookup-table'
// Instant-command grammar adapted from Freefall `instant.py` (MIT) — see
// THIRD_PARTY_NOTICES.md.
import { MAX_SCROLL_STEPS, scrollSteps, type Action, type ScrollDirection } from '@shared/actions'
import type { ActionSpeed } from '@shared/events'
import { findBySpatialHint } from './element-table'
import { isBrowserApp } from './browsers'
import { browserToOpen, nameBrowser } from './open-browser'
import { appOfSite, knownTarget, onlyToSee, placeUrl, searchUrl, SITE_NAMES } from './known-names'
import { normalizeKeyName } from './risk'
import type { Everyday } from './everyday-asks'
import { everydayAll, everydayPlain, everydaySaid, type EverydayContext } from './everyday-said'
import { withoutHungOn, withoutJoint } from './hung-on'
import { manyThings, ofTheBrowser, searchField, searchHere, siteInTitle, vague } from './own-search'
import { placeSaid } from './short-said'
import { writeDown } from './word-for-word'
import { pressByName, pressRequest } from './press-by-name'

export interface NumberedTarget {
  label: string
  x: number
  y: number
}

export interface LocalCommand {
  actions: Action[]
  description: string
  /** Set by "show numbers": the targets "click N" refers to next; empty once one is used. */
  numbered?: NumberedTarget[]
  /** Ask before each step even when it looks harmless: speech can mishear a number (Opensky NUM-3). */
  confirm?: boolean
  /** Opened with a window of its own: where the app runs already, a new one is asked for once it is in front. */
  newWindow?: boolean
  /** True when matched via unambiguous full-label wordPick against live AX elements. */
  wordPick?: boolean
  /** Something said all day ("좀만 줄여"), and what it asks for. */
  everyday?: Everyday['ask'] | 'press' | 'search' | 'write'
  /** The same with how much, which one and which way: what is said next may be about it ("더", "아니 세 번째"). */
  asked?: Everyday
  /** Pressed by a part of its name ("김치볶음밥 틀어 줘"): that part, as it was said. */
  called?: string
  /** It only brings up what is needed for it (a search box, a list of orders): the same words are taken up again on what comes. */
  opens?: boolean
  /** The page these very words are about: what is left to do on it is the brain's, as soon as it is there. */
  leads?: boolean
  /** The listed control that gets the keyboard first: a player that hears its keys only then. */
  focus?: string
}

export interface LocalCommandContext {
  /** Clock for the 15 s "again" window; defaults to Date.now(). */
  now?: number
  /** Platform used by zoom shortcuts (cmd on macOS, ctrl elsewhere). */
  platform?: string
  /** Last scroll that actually ran in this session. */
  lastScroll?: { at: number; direction: ScrollDirection; amount: number } | null
  /** Controls on screen now, for "show numbers". */
  elements?: readonly NumberedTarget[] | null
  /** What the last "show numbers" put on screen. */
  numbered?: { at: number; targets: readonly NumberedTarget[] } | null
  /** The app keys go to; browser-only shortcuts go to the model when it is no browser. */
  frontApp?: string | null
  /** The Mac's default browser, for "open the browser". */
  defaultBrowser?: string | null
  /** An app of this name is installed: "클로드 열어줘" is the app then, not claude.ai. */
  hasApp?: (name: string) => boolean
  /** The own name of the installed app that is called this in the person's language: "Contacts" for 연락처. */
  appCalled?: (name: string) => string | undefined
  /** User's current pointer in normalized [0, 1000] space for instant "click here" / "여기 눌러". */
  userPointer?: { x: number; y: number } | null
  /** The app in front where nothing says which one keys go to (Windows, Linux). */
  activeApp?: string | null
  /** For what is said all day: the front window's title, whether the cursor is in a field, the menu bar, and the sound. */
  title?: EverydayContext['title']
  typing?: boolean
  /** The field with the cursor in it. */
  field?: { role: string; label: string } | null
  /** The part before it opened this app. */
  here?: boolean
  /** The part before it opened this site: what is looked for then is not meant for the web. */
  site?: string
  /** The part before it made a new note or document, or has written its title. */
  made?: 'new' | 'title'
  menu?: EverydayContext['menu']
  sound?: EverydayContext['sound']
  leads?: EverydayContext['leads']
  counted?: EverydayContext['counted']
}

// Freefall everyday bench: "reload" with a text editor in front is not ⌘R (in Word it aligns right).
const BROWSER_ONLY = new Set(['new tab', 'reload', 'reopen closed tab', 'address bar', 'last tab'])
const BROWSER = /safari|chrome|chromium|firefox|edge|arc|brave|opera|vivaldi|orion|zen|duckduckgo|whale|browser/i
const notInBrowser = (context?: LocalCommandContext): boolean => Boolean(context?.frontApp && !BROWSER.test(context.frontApp) && !isBrowserApp(context.frontApp))
// ⌘[ and ⌘] go back and forward in browsers, Finder and System Settings; in Mail, Notes or a code editor they
// indent text, so there the model decides (Freefall test_instant_browser_only.py sends all but browsers to it).
const HISTORY_KEYS = new Set(['go back', 'go forward'])
const NAVIGATES = /^(?:finder|system settings|system preferences|시스템 설정|시스템 환경설정|システム設定|システム環境設定|系统设置|系統設定)$/i
/** The same place as what is said all day needs it. */
export const everydayHere = (context: LocalCommandContext): EverydayContext => {
  const frontApp = context.frontApp ?? context.activeApp ?? null
  return { ...context, frontApp, isBrowser: frontApp !== null && (BROWSER.test(frontApp) || isBrowserApp(frontApp)) }
}
const cannotGoBack = (context?: LocalCommandContext): boolean => notInBrowser(context) && !NAVIGATES.test(context!.frontApp!.trim())

/**
 * Opensky `fe03f95`: "what did you just say?" is answered from the conversation, with no screenshot.
 * Here it is simpler still: Freedive says its last reply again, with no model call.
 */
const REPEAT_REPLY = [
  /^(?:sorry,?\s+)?(?:(?:can|could)\s+you\s+|please\s+)?(?:what\s+did\s+you\s+(?:just\s+)?say|say\s+(?:that|it)\s+again|repeat\s+(?:that|it|yourself)(?:\s+again)?|come\s+again)\s*[?.!]*$/i,
  /^(?:방금\s*)?(?:뭐라고\s*(?:했어|했지|했어요|하셨어요)?|다시\s*(?:한\s*번\s*)?말해\s*(?:줘|주세요))\s*[?？.!]*$/,
  /^(?:今\s*)?(?:何て言った|何と言いました|もう一度言って(?:ください)?)\s*[?？。]*$/,
  /^(?:你)?(?:刚才|剛才)?(?:说了?什么|說了?什麼|再说一遍|再說一遍)\s*[?？。]*$/,
  /^(?:तुमने\s+)?(?:क्या\s+कहा|फिर\s+से\s+(?:बोलो|कहो))\s*[?？।]*$/
]

/**
 * Skydive guides or carries out: "where do I turn on dark mode?" gets the switch pointed at,
 * "turn on dark mode" gets it done. "Show me my calendar" means open it, so only where/how count.
 */
const TEACH = [
  /^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:show|teach|tell) me (?:how|where)\b|^where(?:'s|\s+(?:is|are|do|can|would|should))\b|^how (?:do|can|would|should) i\b/i,
  /어디(?:서|에서|에)?\s*(?:있|해|하|켜|찾|바꾸|바꿔)|어떻게\s*(?:해|하|켜|찾|바꾸|바꿔)/,
  /どこ(?:で|に|から)|どうやって|どうすれば/,
  /在哪|哪里|哪裡|怎么|怎麼|如何/,
  /कहाँ|कैसे/
]

/** "Where's the sound output thing, open it", "알림 설정 어디서 바꿔 그것만 열어줘": asked for in the end. */
const DO_IT = /[,.;?!–-]\s*(?:(?:and|just|please|can you|could you)\s+)*(?:open|click|press|go to|take me|turn|switch|play|show up)\b.{0,30}$|(?:바꿔|바꾸|있어|있지|있더라|켜|찾아|하지|해)[요]?[\s,.?]+(?:.{0,12}\s)?(?:열어|눌러|들어가|켜|꺼|틀어)\s*(?:줘요?|주세요|봐|줄래요?|주라)[.!?]*$|(?:かな|っけ|だっけ|ある|の)[、,。?？\s]+\S{0,8}(?:開いて|押して|つけて)(?:ください|くれる)?[。？?]*$|(?:哪|哪里|哪儿|哪裡)[，,。?？\s]+\S{0,6}(?:打开|打開|点开|點開)(?:一下|吧)?[。？?]*$/i

export function asksToBeShown(text: string): boolean {
  const said = text.trim()
  return TEACH.some((pattern) => pattern.test(said)) && !DO_IT.test(said)
}

// After you take over, "keep going" hands the pointer back, as the Hand back button does (Skydive retakes it).
const CONTINUE = /^(?:ok(?:ay)?|alright|all right|now)?[,\s]*(?:(?:please\s+)?(?:continue|carry on|go on|keep going|resume|go ahead|your turn|take it from here|hand(?:ing)? (?:it )?back)|(?:이제\s*)?(?:계속|이어서|다시)\s*(?:해|하세요|해요|진행해)?\s*(?:줘요?|주세요)?|続けて(?:ください)?|再開して(?:ください)?|(?:请|請)?(?:继续|繼續)(?:吧)?|जारी\s+रखो|आगे\s+बढ़ो)[.!。！]*$/i

// Skydive clears its drawings when asked; Freedive only treats these as that while something it drew may still be up.
const CLEAR_MARKS = /^(?:clear|erase|remove|hide)(?:\s+(?:that|it|this|those|them|the\s+screen|the\s+(?:marks?|drawings?|annotations?|circles?|arrows?|numbers)))?[.!]?$|^(?:그거|이거|표시(?:를|한\s*거)?)?\s*(?:지워|없애|치워)\s*(?:줘요?|주세요)?[.!]?$|^(?:それ|これ)?を?\s*(?:消して|消去して)(?:ください)?[。!]?$|^(?:把)?(?:它|这个|這個)?\s*(?:擦掉|清除|删掉|刪掉)[。!]?$|^(?:इसे\s+)?(?:हटाओ|मिटाओ)$/i

/**
 * Dictation mode (a Skydive failure: "put a colon" said while dictating ran as a command):
 * between start and stop, every sentence is typed as said. Each entry is the start and stop
 * phrases and the replies, in one language.
 */
const DICTATION = [
  { start: /^(?:start|begin)\s+dictat(?:ion|ing)$/i, stop: /^(?:stop|end|finish)\s+dictat(?:ion|ing)$/i, on: 'Dictating. Say “stop dictation” when you are done.', off: 'Dictation off.' },
  { start: /^받아\s?쓰기\s*(?:시작|모드)(?:해\s*(?:줘|주세요)?)?$/, stop: /^받아\s?쓰기\s*(?:끝|종료|그만)(?:내?\s*(?:줘|주세요)?)?$/, on: '받아쓰는 중이에요. 끝나면 “받아쓰기 끝”이라고 하세요.', off: '받아쓰기를 껐어요.' },
  { start: /^音声入力を?開始(?:して)?$/, stop: /^音声入力を?(?:終了|停止)(?:して)?$/, on: '音声入力中です。終わったら「音声入力終了」と言ってください。', off: '音声入力を終了しました。' },
  { start: /^开始听写$/, stop: /^(?:停止|结束)听写$/, on: '正在听写。说完后请说“结束听写”。', off: '已结束听写。' }
]
const NEW_LINE = /^(?:new\s+(?:line|paragraph)|줄\s?바꿈|改行|换行|नई\s+लाइन)$/i
// "scratch that", as Mac dictation has: undo takes back the last sentence typed.
const SCRATCH = /^(?:scratch|delete|undo|remove)\s+(?:that|the\s+last\s+sentence)$|^(?:방금\s*(?:거|것|문장|말)\s*(?:을|를)?\s*)?(?:지워|취소(?:해)?)\s*(?:줘|주세요)?$|^(?:今の|さっきの)を?\s*消して(?:ください)?$|^(?:删掉|刪掉|撤销|撤銷)(?:刚才的|剛才的)?$/i

/** "start dictation" / "stop dictation" and the reply, or null. */
export function dictationSwitch(text: string): { on: boolean; reply: string } | null {
  const said = text.trim().replace(/[.!。！]+$/u, '')
  for (const { start, stop, on, off } of DICTATION) {
    if (start.test(said)) return { on: true, reply: on }
    if (stop.test(said)) return { on: false, reply: off }
  }
  return null
}

// Spoken punctuation, as dictation on a Mac does: "comma" is ",", "콜론 넣어 줘" is ":".
const PUNCTUATION: ReadonlyArray<[RegExp, string]> = [
  [/,?\s*\b(?:comma)\b[,.]?/gi, ','],
  [/,?\s*\b(?:period|full stop)\b[,.]?/gi, '.'],
  [/,?\s*\bquestion mark\b[,.?]?/gi, '?'],
  [/,?\s*\bexclamation (?:mark|point)\b[,.!]?/gi, '!'],
  [/,?\s*\bsemicolon\b[,.]?/gi, ';'],
  [/,?\s*\bcolon\b[,.]?/gi, ':'],
  [/\s*쉼표(?:\s*(?:넣어|찍어)\s*(?:줘|주세요)?)?[,.]?/g, ','],
  [/\s*마침표(?:\s*(?:넣어|찍어)\s*(?:줘|주세요)?)?[,.]?/g, '.'],
  [/\s*물음표(?:\s*(?:넣어|찍어)\s*(?:줘|주세요)?)?[,.?]?/g, '?'],
  [/\s*느낌표(?:\s*(?:넣어|찍어)\s*(?:줘|주세요)?)?[,.!]?/g, '!'],
  [/\s*콜론(?:\s*(?:넣어|찍어)\s*(?:줘|주세요)?)?[,.]?/g, ':'],
  // Japanese and Chinese: only the names of the marks, never "てん"/"点", which are everyday words.
  [/[、，]?\s*読点(?:を?(?:入れて|打って)(?:ください)?)?[、。]?/g, '、'],
  [/[、，]?\s*句点(?:を?(?:入れて|打って)(?:ください)?)?[、。]?/g, '。'],
  [/[、，]?\s*(?:疑問符|クエスチョンマーク)(?:を?(?:入れて|打って)(?:ください)?)?[、。？]?/g, '？'],
  [/[、，]?\s*(?:感嘆符|ビックリマーク)(?:を?(?:入れて|打って)(?:ください)?)?[、。！]?/g, '！'],
  [/[，、]?\s*(?:加个|打个)?逗号[，。]?/g, '，'],
  [/[，、]?\s*(?:加个|打个)?句号[，。]?/g, '。'],
  [/[，、]?\s*(?:加个|打个)?问号[，。？]?/g, '？'],
  [/[，、]?\s*(?:加个|打个)?感叹号[，。！]?/g, '！'],
  [/[，、]?\s*(?:加个|打个)?冒号[，。]?/g, '：']
]
// Japanese and Chinese run on without spaces, and a mark joins the sentence before it.
const NO_SPACE_BEFORE = /^[,.?!;:、。，？！：；\u3040-\u30ff\u3400-\u9fff]/u

/** What dictation sends for a sentence: Enter for "new line", otherwise the words with spoken punctuation as symbols. */
export function dictationRequest(text: string, first: boolean): string {
  const said = text.trim().replace(/[.!。！]+$/u, '')
  if (NEW_LINE.test(said)) return 'press enter'
  if (SCRATCH.test(said)) return 'undo'
  const words = PUNCTUATION.reduce((out, [pattern, mark]) => out.replace(pattern, mark), text.trim()).trim()
  return `dictate:${first || NO_SPACE_BEFORE.test(words) ? ' ' : '  '}${words}`
}

/**
 * May speech end at a short pause for this command? Only when it is whole on its own (Opensky
 * fast-voice.md): "click", typing and Return are often followed by more ("type hello… world"), so
 * they wait for the usual end of speech. They still run locally, just not early.
 */
export function endsEarly(command: LocalCommand): boolean {
  // Whole on its own as well, except what is often told what comes next: "복사해… 서 메모에 붙여 넣어".
  if (command.everyday) return !/^(?:copy|copy-all|line|save|new)$/.test(command.everyday)
  return !command.confirm && command.actions.every((action) =>
    action.type === 'scroll' || action.type === 'open-app' || action.type === 'annotate' ||
    (action.type === 'key' && !action.keys.some((key) => /^(?:enter|return)$/i.test(key))))
}

export function asksToClearMarks(text: string): boolean {
  return CLEAR_MARKS.test(text.trim())
}

// "make it red" right after Freedive drew something: the same marks again, in that color (Skydive style changes).
const MARK_COLORS = lookupTable<string>({
  red: '#e5484d', blue: '#4cabff', green: '#30a46c', yellow: '#f5d90a', orange: '#f76b15', purple: '#8e4ec6', white: '#ffffff', black: '#111111'
})
const COLOR_WORDS: Array<[RegExp, string]> = [
  [/^(?:빨간|빨강|赤|红|紅|लाल)/, 'red'],
  [/^(?:파란|파랑|青|蓝|藍|नीला)/, 'blue'],
  [/^(?:초록|녹색|緑|绿|綠|हरा)/, 'green'],
  [/^(?:노란|노랑|黄|पीला)/, 'yellow'],
  [/^(?:주황|オレンジ|橙)/, 'orange'],
  [/^(?:보라|紫)/, 'purple'],
  [/^(?:하얀|흰|白)/, 'white'],
  [/^(?:검은|검정|黒|黑)/, 'black']
]
const MARK_COLOR = new RegExp('^(?:' + [
  String.raw`(?:(?:make|turn|change|color|colour)\s+(?:it|them|that|those|this)\s+(?:to\s+|in\s+)?|in\s+)?(red|blue|green|yellow|orange|purple|white|black)(?:\s+please)?`,
  String.raw`(?:그거|이거|표시(?:를|는)?)?\s*(빨간|빨강|파란|파랑|초록|녹색|노란|노랑|주황|보라|하얀|흰|검은|검정)\s?(?:색)?(?:으로|로)?(?:\s*(?:해|바꿔|칠해)\s*(?:줘요?|주세요)?)?`,
  String.raw`(?:それ|これ)?を?\s*(赤|青|緑|黄色|オレンジ|紫|白|黒)(?:色)?に(?:して|変えて)(?:ください)?`,
  String.raw`(?:把)?(?:它|这个|這個)?\s*(?:改成|换成|換成|变成|變成)?(红|紅|蓝|藍|绿|綠|黄|橙|紫|白|黑)色`,
  String.raw`(?:इसे\s+)?(लाल|नीला|हरा|पीला)\s+(?:करो|कर\s+दो)`
].join('|') + String.raw`)[.!。！]?$`, 'i')

/** "make it red", "빨간색으로", "赤にして": the color of the marks just drawn, or undefined. */
export function markColorRequest(text: string): string | undefined {
  const match = MARK_COLOR.exec(text.trim())
  const word = match?.slice(1).find(Boolean)?.toLowerCase()
  if (!word) return undefined
  const name = MARK_COLORS[word] ? word : COLOR_WORDS.find(([pattern]) => pattern.test(word))?.[1]
  return name ? MARK_COLORS[name] : undefined
}

// "Go faster" / "천천히 해": Skydive's mouse speed setting, said instead of opened. One step each time.
const PACES: ActionSpeed[] = ['deliberate', 'balanced', 'fast']
const PACE = [
  { faster: /^(?:(?:go|move|be)\s+)?(?:faster|quicker)(?:\s+please)?$|^speed\s+up$/i, slower: /^(?:(?:go|move|be)\s+)?slower(?:\s+please)?$|^slow\s+down$/i, up: 'Going faster.', down: 'Going slower.' },
  { faster: /^(?:더\s*)?빨리\s*(?:해|움직여)?\s*(?:줘요?|주세요)?$|^속도\s*(?:올려|높여)\s*(?:줘요?|주세요)?$/, slower: /^(?:더\s*)?천천히\s*(?:해|움직여)?\s*(?:줘요?|주세요)?$|^속도\s*(?:내려|줄여)\s*(?:줘요?|주세요)?$/, up: '더 빠르게 할게요.', down: '더 천천히 할게요.' },
  { faster: /^もっと速く(?:して)?(?:ください)?$|^速くして(?:ください)?$/, slower: /^もっとゆっくり(?:して)?(?:ください)?$|^ゆっくりして(?:ください)?$/, up: 'もっと速くします。', down: 'もっとゆっくりにします。' },
  { faster: /^(?:请)?快一?点(?:儿)?$/, slower: /^(?:请)?慢一?点(?:儿)?$/, up: '我会快一点。', down: '我会慢一点。' },
  { faster: /^(?:और\s+)?तेज़?\s+करो$/, slower: /^(?:और\s+)?धीरे\s+करो$/, up: 'और तेज़ करता हूँ।', down: 'और धीरे करता हूँ।' }
]

/** The pacing after "go faster" or "slow down" from `current`, and what to say; null for anything else. */
export function paceRequest(text: string, current: ActionSpeed): { speed: ActionSpeed; reply: string } | null {
  const said = text.trim().replace(/[.!。！]+$/u, '')
  const index = PACES.indexOf(current)
  for (const { faster, slower, up, down } of PACE) {
    if (faster.test(said)) return { speed: PACES[Math.min(index + 1, 2)]!, reply: up }
    if (slower.test(said)) return { speed: PACES[Math.max(index - 1, 0)]!, reply: down }
  }
  return null
}

// "hide numbers" (Opensky): the numbers from "show numbers" go, whenever they were shown.
const HIDE_NUMBERS = /^(?:hide\s+(?:the\s+)?numbers|번호\s?(?:숨겨|지워|없애)\s?(?:줘|주세요)?|番号を?(?:隠して|消して)(?:ください)?|隐藏编号|隱藏編號|नंबर\s+छिपाओ)$/i

export function asksToHideNumbers(text: string): boolean {
  return HIDE_NUMBERS.test(text.trim().replace(/[.!。！]+$/u, ''))
}

export function asksToContinue(text: string): boolean {
  return CONTINUE.test(text.trim())
}

export function asksToRepeat(text: string): boolean {
  const phrase = text.trim()
  return REPEAT_REPLY.some((pattern) => pattern.test(phrase))
}

const REPEAT_WINDOW_MS = 15_000
// Opensky `controls/numbers.js`: numbers live 20 s, and an expired or unknown
// number is never guessed: it falls through to the model.
const NUMBERS_WINDOW_MS = 20_000
const NUMBERS_MAX = 24
const SHOW_NUMBERS = /^(?:show\s+numbers|number\s+(?:them|the\s+buttons)|번호\s?(?:보여\s?(?:줘|주세요)?|표시(?:해\s?줘)?)|番号を?(?:表示|見せて)|显示编号|顯示編號|नंबर\s+दिखाओ)$/i
// Numbers as said, not only digits: speech often writes "삼번", "三番" or "number three". Korean native
// numbers count only with 번째 ("두 번 클릭" is "click twice").
const PICK_VERB_KO = String.raw`(?:\s?(?:거|것))?(?:을|를)?(?:\s?(?:클릭|눌러\s?(?:줘)?))?`
const PICK_NUMBER = new RegExp('^(?:' + [
  String.raw`(?:click|press|tap|pick)\s+(?:number\s+)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)`,
  String.raw`(\d{1,2})\s?(?:번\s?째?)?` + PICK_VERB_KO,
  String.raw`([일이삼사오육칠팔구십]{1,3})\s?번\s?째?` + PICK_VERB_KO,
  String.raw`(첫|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?번\s?째` + PICK_VERB_KO,
  String.raw`(\d{1,2}|[一二三四五六七八九十]{1,3})\s?番?(?:目)?を?クリック(?:して)?`,
  String.raw`(?:点击|點擊)\s?(?:编号|編號)?\s?(\d{1,2}|[一二两三四五六七八九十]{1,3})\s?号?`
].join('|') + ')$', 'i')
// Opensky "point to the Search button": one control with that name on screen is marked at once, no model.
const POINT_AT = [
  /^(?:point\s+(?:to|at)|where(?:'s|\s+is)|show\s+me)\s+(?:the\s+)?(.+?)(?:\s+(?:button|link|field|tab|menu))?\s*\??$/i,
  /^(.+?)\s*(?:버튼|링크|메뉴)?\s*(?:은|는|이|가)?\s*어디(?:\s*(?:있어|야|에\s*있어|있나요|예요|있어요))?\s*\??$/,
  /^(.+?)(?:ボタン)?\s*は\s*どこ(?:ですか|にある)?[?？]?$/,
  /^(.+?)(?:按钮|按鈕)?\s*在哪(?:里|裡|儿)?[?？]?$/
]

// Opensky "click Reports": the one control with that name is clicked after you confirm, no model.
const CLICK_NAMED = [
  /^(?:click|tap)\s+(?:on\s+)?(?:the\s+)?(.+?)(?:\s+(?:button|link|tab))?$/i,
  /^(.+?)\s*(?:버튼|링크|탭)?\s*(?:을|를)?\s*(?:클릭|눌러)\s*(?:해)?\s*(?:줘요?|주세요)?$/,
  /^(.+?)(?:ボタン)?\s*を\s*(?:クリック|押)して(?:ください)?$/,
  /^(?:点击|點擊|按)\s*(.+?)(?:按钮|按鈕)?$/
]

// "type cats in Search": click the one field with that name, then type.
const TYPE_INTO = [
  /^(?:type|enter|write)\s+["“'‘]?(?<text>.+?)["”'’]?\s+(?:in|into)\s+(?:the\s+)?(?<field>.+?)(?:\s+(?:field|box|bar))?$/i,
  /^(?<field>.+?)\s*(?:칸|창|필드)?\s*에\s*["“'‘]?(?<text>.+?)["”'’]?\s*(?:이?라고\s*)?(?:입력|써)\s*(?:해)?\s*(?:줘요?|주세요)?$/
]

/** The one control called `name` (case ignored); none when no control or several have it. */
const SETTINGS_LABELS = ['Settings', 'Preferences', 'Settings…', 'Preferences…', '설정', '環境設定', '設定', '设置']

function byName(name: string | undefined, elements: readonly NumberedTarget[] | null | undefined): NumberedTarget | undefined {
  const key = name?.trim().toLowerCase()
  const matches = key ? (elements ?? []).filter((el) => el.label.trim().toLowerCase() === key) : []
  return matches.length === 1 ? matches[0] : undefined
}

const nameIn = (patterns: readonly RegExp[], text: string): string | undefined =>
  patterns.map((pattern) => pattern.exec(text)?.[1]).find(Boolean)

// "화면에서 마이크 버튼": where it is said is not part of the name.
const WHERE_PREFIX = /^(?:(?:화면|여기|위|아래|오른쪽|왼쪽|상단|하단)\s*(?:에서|에|의)?\s+|(?:이|저|그)\s+)+/

/**
 * The control a "click X" request names, when no control on screen has that exact label
 * ("마이크 버튼 눌러줘" → "마이크"). Freedive asks the on-device model what an app would call it.
 */
export function clickTargetName(text: string, context?: LocalCommandContext): string | undefined {
  const request = pressRequest(cleanInput(text))
  if (request && pressByName(request, context?.elements)) return undefined
  // "어 마이크 버튼 좀 눌러봐": the name without what is said around it.
  const said = namedControl(request && PRESSES.test(request.plain) ? request.plain : cleanInput(text))
  if (!said || said.length > 40 || /\d/.test(said)) return undefined
  // Several words of a sentence are a request, not a name ("send the email to Mina").
  if (said.split(/\s+/).length > 3) return undefined
  return byName(said, context?.elements) ? undefined : said
}

const PRESSES = /눌러줘$/

function namedControl(text: string): string | undefined {
  return nameIn(CLICK_NAMED, text)?.trim().replace(WHERE_PREFIX, '').trim() || undefined
}

/** The one control "쇼핑으로 가자" or "뉴스 쪽 한번 눌러봐" names. What opens an app or a site by that name goes there. */
function askedByName(text: string, context?: LocalCommandContext): NumberedTarget | undefined {
  const request = pressRequest(text)
  if (!request || (!PRESSES.test(request.plain) && request.names.some((name) => context?.hasApp?.(name) || knownTarget(name)))) return undefined
  return pressByName(request, context?.elements)
}

/** The one control whose label is one of `names` (the first name that fits wins), as a click. */
export function clickByLabels(names: readonly string[], context?: LocalCommandContext): LocalCommand | null {
  for (const name of names) {
    const target = byName(name, context?.elements)
    if (target) {
      return {
        actions: [{ type: 'click', x: target.x, y: target.y, label: target.label }],
        description: `Click “${target.label}” (local command)`,
        confirm: true
      }
    }
  }
  return null
}

const DEFAULT_NOTCHES = 3
/** Steps of about 100 pixels: a little less than a window, so the last line stays in view. */
const PAGE_AMOUNT = 8
const MAX_OPEN_CHARS = 60
const MAX_TYPE_CHARS = 4000

const DIRECTIONS: readonly ScrollDirection[] = ['up', 'down', 'left', 'right']

// Words that make a phrase a task for the model rather than an instant command.
const TASKY = /\b(and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)\b|[,;:!?]/i
const ARTICLE = /^(a|an|the|my|some|this|that|new)\b/i
const OPEN_NAME = /^[\w .'&+~/-]+$/
const POLITE = /^(?:(?:hey|ok(?:ay)?)[,\s]+freedive[,\s]+|freedive[,\s]+|please[,\s]+|(?:can|could|would|will)\s+you\s+)+/i

const SCROLL = /^scroll\s+(up|down|left|right)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/i
const PAGE_WORDS = lookupTable<number>({ a: 1, one: 1, '1': 1, two: 2, three: 3, four: 4, five: 5 })
const PAGE_SCROLL = /^(?:scroll|go|move)\s+(up|down)\s+(?:by\s+)?(?:(half)\s+(?:a\s+|of\s+a\s+)?|(a|one|two|three|four|five|\d{1,2})\s+(?:full\s+|whole\s+|entire\s+)?)(?:page|screen)s?$/i
const PAGE_KEY = /^page\s+(up|down)$/i
const ANOTHER_PAGE = /^(?:another|one\s+more|next)\s+(?:full\s+)?(?:page|screen)$|^another(?:\s+one)?$/i
const TAB = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/i
const ZOOM = /^zoom\s+(in|out)$/i
const ARROW = /^(?:press\s+)?(?:the\s+)?(up|down|left|right)\s+arrow(?:\s+key)?$/i
const TAB_NUMBER = /^(?:(?:go|switch)\s+to\s+)?tab\s+([1-8])$/i
const CLICK = /^(click|double[\s-]?click|right[\s-]?click)(?:\s+at)?\s+(\d{1,4})[,\s]+(\d{1,4})$/i
// Browser-style shortcuts (opensky docs/commands.md): one key, no screenshot.
// `mod` is cmd on macOS and ctrl elsewhere; back/forward differ by platform.
const SHORTCUTS = lookupTable<(mac: boolean) => string[]>({
  'new tab': (mac) => [mac ? 'cmd' : 'ctrl', 't'],
  'close tab': (mac) => [mac ? 'cmd' : 'ctrl', 'w'],
  'minimize window': (mac) => (mac ? ['cmd', 'm'] : ['win', 'down']),
  'hide window': (mac) => (mac ? ['cmd', 'h'] : ['win', 'down']),
  'reset zoom': (mac) => [mac ? 'cmd' : 'ctrl', '0'],
  reload: (mac) => [mac ? 'cmd' : 'ctrl', 'r'],
  'go back': (mac) => (mac ? ['cmd', '['] : ['alt', 'left']),
  'go forward': (mac) => (mac ? ['cmd', ']'] : ['alt', 'right']),
  'scroll to the top': (mac) => (mac ? ['cmd', 'up'] : ['ctrl', 'home']),
  'scroll to the bottom': (mac) => (mac ? ['cmd', 'down'] : ['ctrl', 'end']),
  'find on page': (mac) => [mac ? 'cmd' : 'ctrl', 'f'],
  'select all': (mac) => [mac ? 'cmd' : 'ctrl', 'a'],
  copy: (mac) => [mac ? 'cmd' : 'ctrl', 'c'],
  cut: (mac) => [mac ? 'cmd' : 'ctrl', 'x'],
  save: (mac) => [mac ? 'cmd' : 'ctrl', 's'],
  'full screen': (mac) => (mac ? ['cmd', 'ctrl', 'f'] : ['f11']),
  paste: (mac) => [mac ? 'cmd' : 'ctrl', 'v'],
  undo: (mac) => [mac ? 'cmd' : 'ctrl', 'z'],
  redo: (mac) => (mac ? ['cmd', 'shift', 'z'] : ['ctrl', 'y']),
  'reopen closed tab': (mac) => [mac ? 'cmd' : 'ctrl', 'shift', 't'],
  'address bar': (mac) => [mac ? 'cmd' : 'ctrl', 'l'],
  'last tab': (mac) => [mac ? 'cmd' : 'ctrl', '9'],
  'switch apps': (mac) => (mac ? ['cmd', 'tab'] : ['alt', 'tab']),
  // Text editing: the caret and selection keys every editor shares.
  'start of line': (mac) => (mac ? ['cmd', 'left'] : ['home']),
  'end of line': (mac) => (mac ? ['cmd', 'right'] : ['end']),
  'select previous word': (mac) => [mac ? 'alt' : 'ctrl', 'shift', 'left'],
  'select next word': (mac) => [mac ? 'alt' : 'ctrl', 'shift', 'right'],
  'select to the start of the line': (mac) => (mac ? ['cmd', 'shift', 'left'] : ['shift', 'home']),
  'select to the end of the line': (mac) => (mac ? ['cmd', 'shift', 'right'] : ['shift', 'end']),
  'bold the selection': (mac) => [mac ? 'cmd' : 'ctrl', 'b'],
  'italicize the selection': (mac) => [mac ? 'cmd' : 'ctrl', 'i'],
  'underline the selection': (mac) => [mac ? 'cmd' : 'ctrl', 'u'],
  screenshot: (mac) => (mac ? ['cmd', 'shift', '3'] : ['meta', 'shift', 's'])
})
const SHORTCUT_ALIASES = lookupTable<string>({
  'open a new tab': 'new tab',
  'close the tab': 'close tab',
  'close this tab': 'close tab',
  'open new tab': 'new tab',
  'actual size': 'reset zoom',
  refresh: 'reload',
  'reload the page': 'reload',
  'refresh the page': 'reload',
  back: 'go back',
  // Not bare "forward": it can mean forwarding an email (Freefall test_instant_shortcuts.py).
  'scroll to top': 'scroll to the top',
  'go to the top': 'scroll to the top',
  'back to top': 'scroll to the top',
  'scroll to bottom': 'scroll to the bottom',
  'go to the bottom': 'scroll to the bottom',
  'find in page': 'find on page',
  // Freefall test_instant_shortcuts.py: "Open the find bar" opened an app called "find bar" here.
  find: 'find on page',
  'find on this page': 'find on page',
  'search this page': 'find on page',
  'search on this page': 'find on page',
  'show find': 'find on page',
  'find bar': 'find on page',
  'open the find bar': 'find on page',
  'open find bar': 'find on page',
  'copy that': 'copy',
  'copy the selection': 'copy',
  'paste it': 'paste',
  'paste that': 'paste',
  'undo that': 'undo',
  'redo that': 'redo',
  'reopen the closed tab': 'reopen closed tab',
  'reopen the last closed tab': 'reopen closed tab',
  'go to the address bar': 'address bar',
  'focus the address bar': 'address bar',
  'go to the last tab': 'last tab',
  'switch to the last tab': 'last tab',
  'switch app': 'switch apps',
  'cut that': 'cut',
  'save it': 'save',
  'save the file': 'save',
  fullscreen: 'full screen',
  'go full screen': 'full screen',
  'toggle full screen': 'full screen',
  'go to the start of the line': 'start of line',
  'beginning of line': 'start of line',
  'go to the end of the line': 'end of line',
  'bold that': 'bold the selection',
  'make it bold': 'bold the selection',
  'italicize that': 'italicize the selection',
  'make it italic': 'italicize the selection',
  'underline that': 'underline the selection',
  'take a screenshot': 'screenshot',
  'capture screen': 'screenshot',
  'capture the screen': 'screenshot'
})

// Dictation: "verb: text" types the text exactly, punctuation included, in
// every UI language. The colon is what separates words to type from a task.
const DICTATE = /^(?:dictate|type|받아\s?써(?:\s?줘)?|입력(?:해)?(?:\s?줘)?|入力|输入|लिखो)\s*[:：]([\s\S]+)$/i

const REPEAT = /^(?:(again|once\s+more|one\s+more\s+time|keep\s+going|keep\s+scrolling|scroll\s+more|more)|((?:a\s+)?(?:little|tiny|bit|wee)(?:\s+bit)?\s+more))$/i

const MODIFIERS = new Set([
  'cmd',
  'command',
  'meta',
  'super',
  'win',
  'ctrl',
  'control',
  'alt',
  'option',
  'shift'
])
const NAMED_KEYS = new Set([
  'tab',
  'enter',
  'return',
  'escape',
  'esc',
  'space',
  'backspace',
  'delete',
  'forward-delete',
  'forwarddelete',
  'home',
  'end',
  'pageup',
  'pagedown',
  'page-up',
  'page-down',
  'left',
  'right',
  'up',
  'down',
  'f1',
  'f2',
  'f3',
  'f4',
  'f5',
  'f6',
  'f7',
  'f8',
  'f9',
  'f10',
  'f11',
  'f12'
])
const SYMBOL_KEYS = new Set(['=', '-', '[', ']', '\\', ';', "'", ',', '.', '/', '`'])

function clampAmount(value: number): number {
  return Math.min(MAX_SCROLL_STEPS, Math.max(1, Math.round(value)))
}

// The commonest commands in the other UI languages, as their English form, so
// a spoken "아래로 스크롤해 줘" is as instant as "scroll down". Keys have no spaces;
// a phrase always names the action (never a bare "아래로" that may begin a task).
const LOCALIZED = lookupTable<readonly string[]>({
  'scroll down': ['아래로스크롤', '스크롤다운', '스크롤내려', '下にスクロール', 'スクロールダウン', '向下滚动', '往下滚动', '向下滾動', '往下滾動', 'नीचेस्क्रॉल', '더내려', '더내려가', '아래로내려'],
  'scroll up': ['위로스크롤', '스크롤업', '스크롤올려', '上にスクロール', 'スクロールアップ', '向上滚动', '往上滚动', '向上滾動', '往上滾動', 'ऊपरस्क्रॉल', '더올려', '더올라가', '위로올려'],
  'go back': ['뒤로가기', '뒤로가', '이전페이지', '이전페이지로', '이전페이지로가', '이전화면으로', '이전화면으로가', '뒤로돌아가', '戻る', '戻って', '前のページ', '返回', '后退', '後退', 'पीछेजाओ'],
  'go forward': ['앞으로가기', '앞으로가', '進む', '進んで', '前进', '前進', 'आगेजाओ'],
  'close tab': ['탭닫아', '탭닫기', '이탭닫아', '이탭닫기', '현재탭닫아', 'タブを閉じて', 'このタブを閉じて', '关闭标签页', '關閉分頁'],
  'new tab': ['새탭', '새탭열어', '新しいタブ', '新しいタブを開いて', '新标签页', '新建标签页', '新分頁', 'नयाटैब', 'नयाटैबखोलो'],
  reload: ['새로고침', '再読み込み', 'リロード', '刷新', '重新整理', 'रीलोड'],
  'next tab': ['다음탭', '次のタブ', '下一个标签页', '下一個分頁', 'अगलाटैब'],
  'previous tab': ['이전탭', '前のタブ', '上一个标签页', '上一個分頁', 'पिछलाटैब'],
  'zoom in': ['확대', '拡大', 'ズームイン', '放大', 'ज़ूमइन'],
  'zoom out': ['축소', '縮小', 'ズームアウト', '缩小', 'ज़ूमआउट'],
  'scroll to the top': ['맨위로', '맨위로가', '맨위로스크롤', '맨위로올려', '맨위로올라가', '맨위까지올려', '끝까지올려', '一番上へ', '一番上までスクロール', '回到顶部', '滚动到顶部', '回到頂部', 'सबसेऊपर'],
  'scroll to the bottom': ['맨아래로', '맨아래로가', '맨아래로스크롤', '맨아래로내려', '맨아래로내려가', '맨아래까지내려', '맨밑으로', '맨밑으로내려', '맨밑으로가', '끝까지내려', '一番下へ', '一番下までスクロール', '滚动到底部', '到底部', 'सबसेनीचे'],
  'find on page': ['찾기', '찾기열어', '찾기창', '찾기창열어', '페이지에서찾기', 'ページ内検索', '页面查找', '在页面中查找'],
  'select all': ['전체선택', '모두선택', 'すべて選択', '全部選択', '全选', '全選'],
  copy: ['복사', 'コピー', '复制', '複製', 'कॉपी'],
  paste: ['붙여넣기', '붙여넣어', '貼り付け', 'ペースト', '粘贴', '貼上', 'पेस्ट'],
  undo: ['실행취소', '되돌려', '되돌리기', '元に戻す', '撤销', '復原', 'अनडू'],
  again: ['다시', '한번더', '계속', 'もう一度', 'もっと', '再来', '再一次', '继续', '繼續', 'फिरसे'],
  // Only right after a scroll, the same way (Opensky CMD-5); otherwise it goes to the AI.
  'a little more': ['조금더', '좀더', '조금만더', 'もう少し', 'もうちょっと', '再多一点', '多一点', '再多一點', 'थोड़ाऔर'],
  'scroll down a little': ['조금더내려', '좀더내려', '조금내려', '조금만내려', '조금만더내려', '살짝내려', '스크롤조금내려', '스크롤조금만내려', '스크롤살짝내려', '조금만스크롤', '少し下', '少し下に', '往下一点', '往下一點', 'थोड़ानीचे'],
  'scroll up a little': ['조금더올려', '좀더올려', '조금올려', '조금만올려', '조금만더올려', '살짝올려', '스크롤조금올려', '스크롤조금만올려', '스크롤살짝올려', '少し上', '少し上に', '往上一点', '往上一點', 'थोड़ाऊपर'],
  'reopen closed tab': ['닫은탭열기', '닫은탭다시열기', '닫은탭다시열어', '閉じたタブを開く', '閉じたタブを再度開く', '恢复关闭的标签页', '重新打开关闭的标签页', '重新開啟已關閉的分頁'],
  'address bar': ['주소창', '주소창으로', 'アドレスバー', '地址栏', '網址列'],
  'last tab': ['마지막탭', '最後のタブ', '最后一个标签页', '最後一個分頁', 'आख़िरीटैब'],
  'switch apps': ['앱전환', 'アプリ切り替え', '切换应用', '切換應用程式'],
  cut: ['잘라내기', '잘라내', '切り取り', '剪切'],
  save: ['저장', '저장하기', '保存'],
  'full screen': ['전체화면', '전체화면으로', '全画面', '全屏', '全螢幕'],
  'start of line': ['줄처음으로', '줄맨앞으로', '行頭へ', '行首'],
  'end of line': ['줄끝으로', '줄맨뒤로', '行末へ', '行尾'],
  'bold the selection': ['굵게', '太字に', '加粗'],
  'italicize the selection': ['기울임꼴로', '斜体に', '设为斜体'],
  'underline the selection': ['밑줄', '밑줄그어', '下線を引いて', '加下划线'],
  screenshot: ['스크린샷', '스크린샷찍어', '화면캡처', '화면캡쳐', 'スクリーンショット', 'スクショ', '截屏', '截图', '截圖'],
  'minimize window': ['창최소화', '최소화', 'ウィンドウを最小化', '最小化', '最小化窗口'],
  'hide window': ['창숨기기', '창숨겨', '숨기기', 'ウィンドウを隠す', '隐藏窗口']
})
const LOCALIZED_PHRASE = new Map(Object.entries(LOCALIZED).flatMap(([english, phrases]) => phrases.map((p) => [p, english] as const)))
const LOCALIZED_POLITE = /^(?:请|請|帮我|幫我)|(?:(?:해|하기)?(?:줘요?|주세요|줄래)|해|(?:して)?(?:ください|下さい)|して|する|一下|करो|करें|कीजिए|करिए)$/g
const LOCALIZED_OPEN = /^(.+?)\s*(?:을|를)?\s*(?:열어|실행|띄워|띄어)(?:해)?\s*(?:줘요?|주세요)?$|^(.+?)\s*を\s*(?:開いて|起動して)(?:ください)?$|^(?:请|請)?\s*(?:打开|打開|开启|開啟)\s*(.+)$|^(.+?)\s+(?:खोलो|खोलें|खोलिए|खोल\s?(?:दो|दीजिए|देना))$|^(.+?)\s*(?:으로|로)\s*(?:전환|넘어가)(?:해)?\s*(?:줘요?|주세요)?$|^(.+?)\s*に\s*切り替えて(?:ください)?$|^(?:请|請)?\s*(?:切换到|切換到)\s*(.+)$/

const JA_OPEN_BARE = /^(.+?)\s*(?:開いて|起動して)(?:ください)?$/

// "탭 눌러", "엔터 쳐줘", "Tabキーを押して", "按回车": a key said by name.
const LOCALIZED_PRESS = /^(.+?)\s*(?:키|キー)?\s*(?:를|을|を)?\s*(?:눌러|쳐|押して)(?:\s*(?:줘요?|주세요|ください))?$|^(?:请|請)?\s*(?:按一下|按下|按)\s*(\S+?)\s*(?:键|鍵)?$|^(?:hit|tap|smash)\s+(?:the\s+)?(enter|return|esc(?:ape)?|space(?:\s?bar)?|tab|backspace)(?:\s+key)?$|^(\S+)\s+(?:दबाओ|दबा\s?दो|मारो)$/i
const KEY_WORDS = lookupTable<string>({
  tab: 'tab', 탭: 'tab', タブ: 'tab',
  enter: 'enter', return: 'enter', 엔터: 'enter', エンター: 'enter', 回车: 'enter', 回車: 'enter',
  space: 'space', 스페이스: 'space', 스페이스바: 'space', スペース: 'space', 空格: 'space',
  एंटर: 'enter',
  esc: 'escape', escape: 'escape', 이에스시: 'escape', 이스케이프: 'escape', エスケープ: 'escape',
  backspace: 'backspace', 백스페이스: 'backspace', バックスペース: 'backspace', 退格: 'backspace',
  위화살표: 'up', 위쪽화살표: 'up', 上矢印: 'up', 上箭头: 'up', 上箭頭: 'up',
  아래화살표: 'down', 아래쪽화살표: 'down', 下矢印: 'down', 下箭头: 'down', 下箭頭: 'down',
  왼쪽화살표: 'left', 左矢印: 'left', 左箭头: 'left', 左箭頭: 'left',
  오른쪽화살표: 'right', 右矢印: 'right', 右箭头: 'right', 右箭頭: 'right',
  向上: 'up', 向下: 'down', 向左: 'left', 向右: 'right'
})

// A key name said on its own ("엔터"): only words that mean nothing else (not "탭", also a browser tab).
const KEY_ALONE = new Set(['enter', '엔터', 'エンター', '回车', '回車', 'एंटर', '스페이스바', '백스페이스', '이스케이프'])

// "구글에서 날씨 검색해줘", "search google for weather", "find flights to Tokyo on Chrome",
// "YouTubeで猫を検索して", "在谷歌搜索天气".
const SEARCH = [
  /^(.+?)(?:에서|으로|로)\s*(.+?)\s*(?:을|를)?\s*(?:검색|찾아)(?:해)?\s*(?:봐)?\s*(?:줘요?|주세요|줄래)?$/,
  /^(.+?)\s*(?:을|를)\s*(\S+?)(?:에|에서)\s*(?:검색|찾아)(?:해)?\s*(?:봐)?\s*(?:줘요?|주세요)?$/,
  /^(?:search|look\s+up|find)\s+(?:on\s+|in\s+)?(\S+)\s+for\s+(.+)$/i,
  /^(?:search(?:\s+for)?|look\s+up|find)\s+(.+?)\s+(?:on|in)\s+(.+)$/i,
  /^(.+?)で\s*(.+?)\s*を?\s*検索(?:して)?(?:ください)?$/,
  /^(?:在|用)\s*(.+?)\s*(?:上)?\s*(?:搜索|搜)\s*(.+)$/,
  // The site is opened only to search it: "네이버 열고 날씨 검색해줘", "go to YouTube and search for lofi".
  /^(\S+(?:\s지도)?)\s*(?:을|를|에|로|으로)?\s*(?:열고|열어서|켜고|켜서|들어가서|들어가고|접속해서|가서|이동해서)\s+(.+?)\s*(?:을|를)?\s*(?:검색|찾아)(?:해)?\s*(?:봐)?\s*(?:줘요?|주세요|줄래)?$/,
  /^(?:open|go\s+to|visit|launch)\s+(\S+)\s+(?:and\s+then|and|then)\s+(?:search(?:\s+for)?|look\s+up|look\s+for|find)\s+(.+)$/i
]

// Browser names used as a web search target ("find flights to Tokyo on Chrome", "크롬에서 날씨 찾아줘").
const BROWSER_SEARCH_TARGET =
  /^(?:google\s+chrome|chrome|safari|arc|firefox|microsoft\s+edge|edge|brave(?:\s+browser)?|크롬|사파리|아크|파이어폭스|엣지|브레이브)(?:\s*(?:브라우저|앱))?$/i

// The app that is the browser named in a search ("…on Chrome", "크롬에서 …"), so the page opens there.
const BROWSER_APP = lookupTable<string>({
  chrome: 'Google Chrome', googlechrome: 'Google Chrome', 크롬: 'Google Chrome',
  safari: 'Safari', 사파리: 'Safari', arc: 'Arc', 아크: 'Arc', firefox: 'Firefox', 파이어폭스: 'Firefox',
  edge: 'Microsoft Edge', microsoftedge: 'Microsoft Edge', 엣지: 'Microsoft Edge',
  brave: 'Brave Browser', bravebrowser: 'Brave Browser', 브레이브: 'Brave Browser'
})

function browserApp(site: string): string | undefined {
  return BROWSER_APP[site.toLowerCase().replace(/\s*(?:브라우저|앱)$/, '').replace(/\s+/g, '')]
}

// "search for weather in seoul", "날씨 검색해줘", "天気を検索して", "搜索天气": no site named. Only with a browser in
// front, where it can only mean the web; in Mail or Slack it means the app's own search, so the model decides.
const WEB_SEARCH = [
  /^(?:search(?:\s+the\s+web)?\s+for|look\s+up)\s+(.+)$/i,
  /^(.+?)\s*(?:을|를)?\s*검색(?:해)?\s*(?:봐)?\s*(?:줘요?|주세요|줄래)?$/,
  /^(.+?)\s*を?\s*検索(?:して)?(?:ください)?$/,
  /^(?:请|請)?(?:搜索|搜一下|查一下)\s*(.+)$/
]

function parseWebSearch(text: string, context?: LocalCommandContext): LocalCommand | null {
  if (!context?.frontApp || context.site || (!BROWSER.test(context.frontApp) && !isBrowserApp(context.frontApp))) return null
  for (const pattern of WEB_SEARCH) {
    const query = pattern.exec(text)?.[1]?.trim()
    // "search for this", "이거 검색해줘": the selection, which only the screen shows.
    // "넷플릭스에서 … 검색", "search for prices on this page": a search inside a site or the page, for the model.
    if (!query || query.length > 120 || vague(query) || manyThings(query)) continue
    const url = searchUrl('google', query)
    // In the browser in front, not the default one (they can differ).
    const browser = isBrowserApp(context.frontApp) ? context.frontApp.trim() : undefined
    if (url) return { actions: [{ type: 'open-app', app: url, ...(browser ? { browser } : {}) }], description: 'Search the web (local command)' }
  }
  return null
}

function parseSearch(said: string, context?: LocalCommandContext): LocalCommand | null {
  // "google the exchange rate"; not a product of theirs ("google maps").
  const text = said.replace(/^google\s+(?!(?:chrome|maps?|docs|drive|sheets|slides|calendar|meet|photos|play|translate|search|for|에서)\b)(?=\S)/i, 'search google for ')
  for (const [index, pattern] of SEARCH.entries()) {
    const match = pattern.exec(text)
    if (!match?.[1] || !match[2]) continue
    // Two patterns say the query first ("날씨를 구글에 검색", "find flights to Tokyo on Chrome").
    const [siteRaw, queryRaw] = index === 1 || index === 3 ? [match[2], match[1]] : [match[1], match[2]]
    const site = siteRaw.trim()
    const query = queryRaw.trim()
    if (!query || query.length > 160 || vague(query) || manyThings(query)) continue
    if (BROWSER_SEARCH_TARGET.test(site) && ofTheBrowser(query)) continue
    const inBrowser = BROWSER_SEARCH_TARGET.test(site) ? browserApp(site) : undefined
    const url = searchUrl(site, query) ?? (BROWSER_SEARCH_TARGET.test(site) ? searchUrl('google', query) : undefined)
    // "유튜브에서 고양이 검색해줘" in front of YouTube: its own box, on the page that is open.
    const here = !inBrowser && url && context && siteInTitle(context.title) === siteInTitle(site) ? searchField(context.elements) : undefined
    if (here) return { actions: [{ type: 'type', text: query, label: here.label, clear: true, submit: true }], description: `Search here for “${query}” (own search)`, everyday: 'search' }
    if (url) {
      return {
        actions: [{ type: 'open-app', app: url, ...(inBrowser ? { browser: inBrowser } : {}) }],
        description: `Search ${site} (local command)`
      }
    }
  }
  return null
}

// Compound "open <App> and <rest>" / "<App> 열고 <rest>" (Open-Skydive `launch_first`):
// lets the orchestrator launch a known installed app immediately before planning `<rest>`,
// saving an entire 2–3 s LLM round-trip on multi-step requests like "open Spotify and play lo-fi".
const LAUNCH_FIRST_EN =
  /^(?:(?:please|can\s+you|could\s+you)\s+)?(?:open|launch|start|switch\s+to)\s+(?:the\s+)?([a-z0-9][a-z0-9 .+-]{1,30}?)\s+(?:and\s+then|and|then)\s+(.{2,200})$/i
const LAUNCH_FIRST_KO =
  /^(.{2,24}?)\s*(?:앱|어플)?\s*(?:을|를)?\s*(?:열고|켜고|실행하고|띄우고|열어서|켜서|실행해서|띄워서)\s*(?:나서\s*)?(.{2,200})$/

/**
 * Splits a compound "open <App> and <rest>" request when `<App>` is a single app name
 * and `<rest>` is a follow-up task (not just another app name like "open Safari and Mail").
 */
export function parseLaunchFirst(input: string, context?: LocalCommandContext): { app: string; rest: string } | null {
  const trimmed = nameBrowser(plainWords(input), context)
  if (!trimmed || trimmed.length > 260) return null
  const en = LAUNCH_FIRST_EN.exec(trimmed)
  if (en?.[1] && en[2]) {
    const rawApp = en[1].trim().replace(/\s+app$/i, '').trim()
    const rest = en[2].trim()
    const resolved = knownTarget(rawApp)
    // Skip URLs/folders and skip bare second-app lists ("open Safari and Mail") handled by parseLocalCommand.
    if (resolved && /^https?:\/\//i.test(resolved)) return null
    if (STANDARD_FOLDER_NAME.test(rawApp)) return null
    if (!/\s/.test(rest) && !/^(?:scroll|play|pause|stop|mute|undo|redo|copy|paste|save|reload|refresh)\b/i.test(rest)) {
      return null
    }
    const app = resolved ?? browserApp(rawApp) ?? rawApp
    if (app.length < 2 || app.split(/\s+/).length > 3) return null
    return { app, rest }
  }
  const ko = LAUNCH_FIRST_KO.exec(trimmed)
  if (ko?.[1] && ko[2]) {
    const rawApp = ko[1].trim()
    const rest = ko[2].trim()
    const resolved = knownTarget(rawApp) ?? (isBrowserApp(rawApp) ? rawApp : appHere(rawApp, rawApp, context))
    if (!resolved || /^https?:\/\//i.test(resolved)) return null
    return { app: resolved, rest }
  }
  return null
}

// "크롬 열어줄래?", "새로고침 해 줄 수 있어요?": a request asked as a question, the Korean form of Opensky's
// "Can you open Chrome?". The plain request ran at once while these went to the model.
const KO_ASKED = /\s*(?:줄래요?|줄\s*수\s*(?:있어요?|있나요|있니|있을까요?)|주실\s*(?:래요|수\s*(?:있어요|있나요|있을까요))|주시겠어요|주겠어요?|주겠니|주라|줘라|주셈|주삼|주십시오|주십쇼|주시죠|주세용|줘용)\s*[?？]*$/
/** "유튜브 켜라", "크롬 열어요", "지도 켜 봐라": the same order, in the tone of the one who gives it. */
const KO_TONE = /(열어|켜|띄워|틀어|닫아|꺼|눌러|들어가)(?:\s?봐)?(?:라|요|라고|봐라|봐요)$/
// "크롬 좀 열어줘": "좀" softens the request; "좀 더" (a little more) is a command of its own.
const KO_FILLER = /(?:^|\s)좀\s+(?!더)/g
// "크롬 켜줘": switching an app on opens it, but only one Freedive knows by name. "블루투스 켜줘" or
// "다크 모드 켜줘" switch a setting, and the model does that.
/** Apps that are called by a word of every day. */
const ORDINARY_NAME = /^(?:메모|메일|음악|사진|(?:시스템\s?)?설정|지도|메시지|시계|날씨|달력|캘린더|미리\s?알림|라인|커서|워드|줌|넘버스|페이지스)$/
const KO_SWITCH_ON = /^(.+?)\s*(?:을|를)?\s*켜\s*(?:줘요?|주세요)?$/
const KO_PLAY_ON = /^(?:음악|노래|티비|tv|라디오|팟캐스트)$/i

// "켜줘 봐", "열어 봐 줘", "들어가 봐": trying it is doing it.
const KO_TRY = /(줘|열어|눌러|켜|꺼|닫아|들어가|내려|올려|가)\s*봐\s*(?:줘요?|요|주세요)?$/
// "유튜브로 가줘", "네이버 들어가", "유튜브 가자": only a site known by name; "홈으로 이동" is a tab of the page.
const KO_GO_TO = /^(.+?)\s*(?:으로|로|에)?\s*(?:들어가|접속하?|이동하?|가|보여)(?:해)?\s*(?:줘요?|주세요|자)?$/
// "크롬으로 돌아가 줘", "go back to Slack", "回到Chrome": the app one came from. A site would only be opened once more, in a new tab.
const BACK_TO =
  /^(.+?)\s*(?:으로|로)\s*(?:다시\s*)?(?:돌아가|되돌아가|돌아와)\s*(?:줘요?|주세요|자)?$|^(?:(?:go|get|jump|switch|take\s+me)\s+)?back\s+(?:over\s+)?to\s+(.+)$|^return\s+to\s+(.+)$|^(.+?)\s*[にへ]\s*戻(?:って|る|ろう)(?:ください)?$|^(?:请|請)?\s*(?:返回|回到|切回到?)\s*(.+)$|^(.+?)\s+(?:पर|में)\s+(?:वापस|वापिस)\s+(?:जाओ|चलो|जाइए|आओ)$/i
/** "Go to Slack": an app, by a name that is no word of every day ("go to photos" is a part of what is there). */
const GO_TO_APP = /^(?:go|jump|get)\s+(?:over\s+)?to\s+(\S+(?:\s\S+)?)$/i
/** "Pull up GitHub", "bring Slack up": to be there, whatever it is. */
const BRING_UP = /^(?:pull|bring|fire)\s+up\s+(?:my\s+|the\s+)?(\S+(?:\s\S+)?)$|^(?:pull|bring|fire)\s+(?:my\s+|the\s+)?(\S+(?:\s\S+)?)\s+up$/i
/** "슬랙 보여 줘", "show me Slack": an app, when it is one. */
const SHOW_APP =
  /^(.+?)\s*(?:창|화면)?\s*(?:을|를|좀)?\s*보여\s*(?:줘요?|주세요|봐)?$|^show\s+(?:me\s+)?(?:my\s+|the\s+)?(\S+(?:\s\S+)?)$|^(.+?)\s*を?\s*(?:見せて|出して|表示して)(?:ください)?$|^(?:请|請)?(?:显示|顯示|调出|調出)\s*(.+?)$|^(.+?)\s+(?:को\s+)?दिखाओ$/i
const ORDINARY_EN = /^(?:mail|music|photos?|settings|maps?|messages?|calendar|reminders?|notes?|home|clock|weather|books?|news|stocks?|contacts?|line|word|pages|numbers|keynote|shortcuts|terminal|preview|podcasts?|tv|files?|system\s+\w+)$/i

/** An app that is known by this name or is installed here, and nothing on the screen that is called so. */
function anApp(said: string, context?: LocalCommandContext): string | undefined {
  const name = said.replace(/^(?:the|my)\s+/i, '').replace(/\s*(?:app|앱|어플|アプリ|应用|ऐप)$/i, '').trim()
  if (!name || byName(name, context?.elements)) return undefined
  const known = knownTarget(name)
  return known ? (/^https?:/.test(known) ? undefined : known) : (browserApp(name) ?? context?.appCalled?.(name) ?? (context?.hasApp?.(name) ? name : undefined))
}

// "유튜브 틀어줘", "put on Netflix", "यूट्यूब चलाओ": of a site that is only watched, nothing but the site is asked for. One for music is to play.
const PUT_ON =
  /^(.+?)\s*(?:을|를)?\s*틀어\s*(?:줘요?|주세요|봐)?$|^(?:put\s+on|play|turn\s+on|watch)\s+(\S+(?:\s\S+)?)$|^(?:put|turn)\s+(\S+(?:\s\S+)?)\s+on$|^(.+?)\s*を?\s*(?:つけて|流して|かけて|見せて)(?:ください)?$|^(?:请|請)?\s*(?:播放|放|看)\s*(\S+)$|^(.+?)\s+(?:चलाओ|चला\s?दो|लगाओ|लगा\s?दो)$/i
const WATCHED = /^https:\/\/(?:(?:www\.)?(?:youtube|netflix|tving|wavve|watcha|laftel|disneyplus|coupangplay|primevideo)\.(?:com|net)|tv\.apple\.com)$/
const KO_CLOSE = /^(.+?)\s*(?:앱|어플|창|윈도우)?\s*(?:을|를)?\s*(닫아|닫기|종료|꺼)(?:해)?\s*(?:줘요?|주세요)?$/

function fromLocalized(text: string, context?: LocalCommandContext): string {
  const english = LOCALIZED_PHRASE.get(text.toLowerCase().replace(/\s+/g, '').replace(LOCALIZED_POLITE, ''))
  if (english) return english
  const alone = text.replace(/\s+/g, '').replace(LOCALIZED_POLITE, '')
  if (KEY_ALONE.has(alone)) return `press ${KEY_WORDS[alone] ?? KEY_WORDS[alone.replace(/바$/, '')]}`
  const key = KEY_WORDS[LOCALIZED_PRESS.exec(text)?.slice(1).find(Boolean)?.toLowerCase().replace(/\s+/g, '') ?? '']
  if (key) return `press ${key}`
  const open = LOCALIZED_OPEN.exec(text)?.slice(1).find(Boolean)
  if (open) return `open ${open.trim()}`
  // "YouTube開いて", as it is said; "サウンドのとこ開いて" is something on the screen.
  const bare = JA_OPEN_BARE.exec(text)?.[1]
  if (bare && knownTarget(bare)) return `open ${bare}`
  const place = KO_GO_TO.exec(text)?.[1]?.trim()
  // "엑셀 들어가 줘" as well; "사진 들어가 줘" may be a part of what is there.
  if (place && (knownTarget(place)?.startsWith('https://') || (/들어가|접속|(?:으로|로)\s*가/.test(text) && knownTarget(place) && !ORDINARY_NAME.test(place) && !byName(place, context?.elements)))) return `open ${place}`
  const back = BACK_TO.exec(text)?.slice(1).find(Boolean) ?? [GO_TO_APP.exec(text)?.[1]].find((name) => name && !ORDINARY_EN.test(name))
  const up = BRING_UP.exec(text)?.slice(1).find(Boolean)
  const shown = up ?? SHOW_APP.exec(text)?.slice(1).find(Boolean)?.trim()
  const named = shown && !ORDINARY_EN.test(shown) && !ORDINARY_NAME.test(shown) ? shown : undefined
  // "Show me GitHub" as well; "show me the target" is something on the page.
  const site = up ?? (named && !/\b(?:my|the)\b/i.test(text) ? named : undefined)
  const app = (back && anApp(back, context)) ?? (named && anApp(named, context)) ?? (site && !byName(site, context?.elements) && knownTarget(site) ? site : undefined)
  if (app) return `open ${app}`
  const closing = KO_CLOSE.exec(text)
  if (closing) return `${closing[2]!.startsWith('닫') ? 'close' : 'quit'} ${closing[1]!.trim()}`
  const on = KO_SWITCH_ON.exec(text)?.[1]?.trim()
  const switched = on?.replace(/\s*(?:앱|어플)$/, '')
  // "음악 켜줘" means play some music: opening the Music app would stop short of that.
  if (on && !KO_PLAY_ON.test(on) && (knownTarget(switched!) ?? context?.appCalled?.(switched!))) return `open ${on}`
  const watched = PUT_ON.exec(text)?.slice(1).find(Boolean)?.trim()
  if (watched && WATCHED.test(knownTarget(watched) ?? '')) return `open ${watched}`
  return text
}

/** What one says before saying it: "음 브라우저 열어줘", "okay, scroll down". Never "바로" ("바로 가기 열어줘"). */
const LEAD_IN =
  /^(?:(?:음+|어+|아+|에+|저기요?|자|그럼|그러면|이제|일단|우선|얼른|빨리|그냥|um+|uh+|er+|hmm+|well|so|now|okay|ok|alright|all\s+right|just|えっと|えーと|じゃあ|では|嗯+|呃+)(?:[,.，、…]+\s*|\s+))+(?=\S)/i

/** The request itself, still in its own language: without how one leads into it, asks for it or softens it. */
export function plainWords(input: string): string {
  let text = withoutJoint(input).replace(/’/g, "'").replace(LEAD_IN, '')
  const asked = POLITE.exec(text)?.[0] ?? ''
  text = text.slice(asked.length)
  // "Can you open System Settings?" is a request: its question mark goes with "can you" (Opensky shortcuts.test.js).
  if (/\byou\b/i.test(asked)) text = text.replace(/\s*[?？]+$/, '')
  text = text.replace(/,?\s+please[.!]*$/i, '')
  return text.replace(/[.!。！]+$/g, '').trim().replace(KO_ASKED, '줘').replace(KO_TONE, '$1').replace(KO_TRY, '$1').replace(KO_FILLER, ' ').trim()
}

function cleanInput(input: string): string {
  return fromLocalized(plainWords(input))
}

function quoted(text: string): string | null {
  const s = text.trim()
  if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'" || s[0] === '“')) {
    return s.slice(1, -1)
  }
  if (s.length >= 2 && s[0] === '“' && s[s.length - 1] === '”') return s.slice(1, -1)
  return null
}

const OPEN_RESERVED = new Set(['app', 'application', 'folder', 'browser', 'tab', 'window', 'it', 'this', 'that', 'up', 'a new tab', 'new tab'])

/** An app or folder name to open, or null when the words look like a task. */
const CHINESE_DIGITS = '一二三四五六七八九'

/** "7", or a Chinese numeral up to 二十九 ("點擊編號二", Opensky): the number said. */
const NUMBER_WORDS = [
  ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
  ['첫', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열']
]
const KOREAN_DIGITS = '일이삼사오육칠팔구십'

function pickedNumber(raw: string): number {
  if (/^\d+$/.test(raw)) return Number(raw)
  for (const words of NUMBER_WORDS) {
    const index = words.indexOf(raw.toLowerCase())
    if (index >= 0) return index + 1
  }
  // 삼십이 → 三十二: Korean Sino numbers read like the Chinese ones.
  const said = [...raw].map((c) => (KOREAN_DIGITS.includes(c) ? `${CHINESE_DIGITS}十`[KOREAN_DIGITS.indexOf(c)] : c)).join('')
  const digit = (c: string | undefined): number => (c ? CHINESE_DIGITS.indexOf(c === '两' ? '二' : c) + 1 : 0)
  const [tens, ones] = said.split('十')
  return said.includes('十') ? (tens ? digit(tens) : 1) * 10 + digit(ones) : digit(said)
}

/** An installed app by its name in the person's language. "연락처" on a page is what they mean when it is there to be opened, unless they say "앱". */
function appHere(said: string, name: string, context?: LocalCommandContext): string | undefined {
  return /(?:앱|어플|アプリ|应用|應用|ऐप)$/.test(said.trim()) || !byName(name, context?.elements) ? context?.appCalled?.(name) : undefined
}

function appName(raw: string, context?: LocalCommandContext): string | null {
  // "open up the calculator app" (Opensky commands.md) is Calculator.
  const name = raw
    .replace(/^up\s+/i, '')
    .replace(/^(the|my)\s+/i, '')
    .replace(/\s+(app|application|folder)$/i, '')
    // "유튜브 다시 열어줘", "open YouTube again": again is not part of the name.
    .replace(/\s*(?:다시|좀|again|もう一度|再)$/i, '')
    .replace(/^(?:다시|좀)\s*/, '')
    .replace(/\s*(?:앱|어플)$/, '')
    .trim()
  // A site or app by its everyday name opens at once: "유튜브" is youtube.com, "계산기" is Calculator.
  const known = knownTarget(name) ?? (OPEN_NAME.test(name) ? undefined : appHere(raw, name, context))
  if (known) return known
  // "open ~/Projects", "open ../Documents": a path is no app name, and no driver opens one by name.
  if (name.includes('/')) return null
  const plain =
    name.length <= MAX_OPEN_CHARS &&
    name.split(/\s+/).length <= 4 &&
    OPEN_NAME.test(name) &&
    !ARTICLE.test(name) &&
    !TASKY.test(name) &&
    !/\b(it|this|that|them)\b/i.test(name) &&
    !OPEN_RESERVED.has(name.toLowerCase())
  return name && plain ? name : null
}

function parseChord(text: string): string[] | null {
  let chord = text.trim().replace(/^the\s+/i, '')
  chord = chord.replace(/\s+(key|keys)$/i, '').trim()
  if (!chord) return null
  const words = chord.split(/[\s+]+/).filter(Boolean)
  if (words.length === 0 || words.length > 5) return null
  const keys: string[] = []
  let nonModifiers = 0
  for (const raw of words) {
    const normalized = normalizeKeyName(raw)
    if (!normalized) return null
    if (MODIFIERS.has(normalized)) {
      keys.push(normalized)
      continue
    }
    const known =
      NAMED_KEYS.has(normalized) ||
      SYMBOL_KEYS.has(normalized) ||
      (normalized.length === 1 && /[a-z0-9]/i.test(normalized))
    if (!known) return null
    nonModifiers += 1
    if (nonModifiers > 1) return null
    keys.push(normalized)
  }
  if (nonModifiers !== 1) return null
  return keys
}

function lastScrollWithin(
  context: LocalCommandContext | undefined
): { direction: ScrollDirection; amount: number } | null {
  const last = context?.lastScroll
  if (!last) return null
  const now = context?.now ?? Date.now()
  if (now - last.at < 0 || now - last.at > REPEAT_WINDOW_MS) return null
  if (last.amount <= 0) return null
  return { direction: last.direction, amount: last.amount }
}

/**
 * Fixed commands that never need a model. They keep common navigation instant
 * and free, and bypass inference, transport and provider cost entirely.
 */
// "press tab twice", "go back 3 times", "탭 두 번 눌러", "3回", "两次": a count anywhere in the sentence.
const COUNT =
  /\s*\b(?:(\d+|two|three|four|five)\s+times|(twice))\b|(?<=\b(?:back|forwards?|undo)\s)(?:the\s+last\s+)?(\d+|two|three|four|five)\s+(?:pages?|steps?|things?|changes?)\b|\s*(\d+|한|두|세|네|다섯)\s*번(?!째)|\s*を?\s*(\d+|二|三|四|五)\s*回(?!目)|\s*(?<!第)(\d+|两|二|三|四|五)\s*次|\s*(\d+|दो|तीन|चार|पाँच|पांच)\s+बार(?=\s|$)/i
/** What can be done a few times in a row without waiting for a page in between, and taken back. */
const IN_A_ROW = new Set<Everyday['ask'] | 'press' | 'search' | 'write'>(['back', 'undo', 'redo', 'next-tab', 'previous-tab', 'new-tab', 'zoom', 'scroll', 'volume', 'brightness', 'seek'])
const COUNT_WORDS = lookupTable<number>({ दो: 2, तीन: 3, चार: 4, पाँच: 5, पांच: 5, two: 2, twice: 2, three: 3, four: 4, five: 5, 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5 })
const MAX_REPEAT = 10

// "click", "double click", "right-click here" (Freefall test_instant.py): at the user's pointer, no model.
const CLICK_HERE =
  /^(?:(?:please\s+)?(?:(?:double|right)[\s-]*)?click(?:\s+(?:right\s+)?here)?|여기\s*(?:더블\s*|우|오른쪽\s*)?(?:클릭|눌러)(?:해)?\s*(?:줘요?|주세요)?|ここを?(?:ダブル|右)?(?:クリック|押して)(?:ください)?|(?:双击|雙擊|(?:右键)?点(?:击|擊)?)这(?:里|裡))$/i
const DOUBLE_HERE = /double|더블|ダブル|双击|雙擊/i
const RIGHT_HERE = /^(?:please\s+)?right|우클릭|오른쪽|右/i
const STANDARD_FOLDER_NAME = /^(?:downloads|desktop|documents|pictures|videos|movies|다운로드|바탕화면|문서)$/i

const STANDARD_FOLDER_CMD =
  /^(?:(?:please\s+)?open\s+(?:my\s+)?(downloads|desktop|documents|다운로드|바탕화면|문서)(?:\s*(?:folder|폴더))?|(다운로드|바탕화면|문서)\s*(?:폴더)?\s*(?:을|를)?\s*열어\s*(?:줘요?|주세요)?)$/i

const FOLDER_CANONICAL = lookupTable<string>({
  downloads: 'downloads',
  다운로드: 'downloads',
  desktop: 'desktop',
  바탕화면: 'desktop',
  documents: 'documents',
  문서: 'documents'
})

// Instant "point to <control>" / "highlight <control>" / "<컨트롤> 가리켜줘" (Opensky `controls/map.js`).
const POINT_TO =
  /^(?:(?:please\s+)?(?:point\s+(?:to|at)|highlight|show\s+where)\s+(?:the\s+)?(.{2,64}?)(?:\s+(?:button|tab|link|field|icon))?$)|^(.{2,48}?)\s*(?:버튼|탭|링크|아이콘)?\s*(?:을|를)?\s*(?:가리켜|표시해|하이라이트해)\s*(?:줘요?|주세요)?$|^[请請]?指出\s*(.{2,48}?)(?:按钮|按鈕)?$/i

function parsePointCommand(text: string, context?: LocalCommandContext): LocalCommand | null {
  const elements = context?.elements
  if (!elements || elements.length === 0) return null
  const match = POINT_TO.exec(text.trim())
  const query = match?.slice(1).find(Boolean)?.trim()
  if (!query || query.length < 2) return null
  const asScreen = elements.map((el) => ({ role: 'Control', label: el.label, x: el.x, y: el.y }))
  const target = byName(query, elements) ?? findBySpatialHint(query, asScreen)
  if (!target) return null
  return {
    actions: [
      { type: 'annotate', annotation: { kind: 'circle', x: target.x, y: target.y, radius: 36 } },
      { type: 'annotate', annotation: { kind: 'point', x: target.x, y: target.y, label: target.label } }
    ],
    description: `Point to “${target.label}” (local command)`
  }
}

/**
 * A local command, or null to leave it to the model. A sentence that is not a command as it stands
 * may be one said with a count: keys and scrolls repeat (never clicks, typing, or anything that asks).
 */
export function parseLocalCommand(input: string, context?: LocalCommandContext): LocalCommand | null {
  const known = parseSaid(input, context)
  // "open Notes now", "open Notes please and thank you": an app of any name can be opened, so that goes for one called "Notes now".
  const named = known?.actions.every((one) => one.type === 'open-app' && !/^https?:/i.test(one.app)) === true
  const bare = known && !named ? undefined : withoutHungOn(input)
  return (bare === undefined ? null : parseSaid(bare, context)) ?? known
}

function parseSaid(input: string, context?: LocalCommandContext): LocalCommand | null {
  const everyday = everydaySaid(input, context && everydayHere(context))
  if (everyday) return everyday
  const command = parseRepeated(input, context) ?? everydayAll(everydayPlain(input) ?? [], input, context && everydayHere(context))
  // "유튜브 열어줘" with Safari in front opens it there, not in a default browser that may be another one.
  const front = isBrowserApp(context?.frontApp) ? context!.frontApp!.trim() : undefined
  if (!command || !front) return command
  return {
    ...command,
    actions: command.actions.map((action) =>
      action.type === 'open-app' && !action.browser && /^https?:\/\//i.test(action.app) ? { ...action, browser: front } : action
    )
  }
}

function parseRepeated(input: string, context?: LocalCommandContext): LocalCommand | null {
  const once = parseOnce(input, context)
  const count = once ? null : COUNT.exec(input)
  if (!count) return once
  const said = count.slice(1).find(Boolean)!.toLowerCase()
  const times = COUNT_WORDS[said] ?? Number(said)
  const one = input.replace(count[0], ' ').replace(/\s+/g, ' ').trim()
  const base = parseOnce(one, context) ?? everydaySaid(one, context && everydayHere(context))
  const repeatable = base && !base.confirm && !base.numbered && (base.everyday === undefined || IN_A_ROW.has(base.everyday)) && base.actions.every((a) => a.type === 'key' || a.type === 'scroll')
  if (!repeatable || times < 2 || times > MAX_REPEAT) return null
  return { actions: Array.from({ length: times }, () => base.actions).flat(), description: `${base.description} ×${times}` }
}

/** "크롬에서 유튜브 열어줘", "브라우저 열고 날씨 검색해줘", "open YouTube on Chrome": that page, in that browser, in one step. */
function openInBrowser(text: string, context?: LocalCommandContext): LocalCommand | null {
  const first = parseLaunchFirst(text.replace(/,\s+/g, ' and '), context)
  if (first) return isBrowserApp(first.app) ? pageIn(first.app, first.rest, context) : null
  const ko = /^(.{2,28}?)\s*(?:에서|으로|로)\s+(.{2,80})$/.exec(text)
  const en = ko ? null : /^(.{4,80}?)\s+(?:on|in|with|using)\s+(.{2,28})$/i.exec(text)
  const said = (ko?.[1] ?? en?.[2])?.trim()
  const rest = ko?.[2] ?? en?.[1]
  if (!said || !rest) return null
  const app = browserApp(said) ?? (isBrowserApp(said) ? said : undefined)
  return app ? pageIn(app, rest, context) : null
}

/** What was asked for is one page (a site, a search): opened in this browser. Anything longer is the model's. */
function pageIn(app: string, rest: string, context?: LocalCommandContext): LocalCommand | null {
  const inner = parseOnce(rest, { ...context, frontApp: app })
  const [page, ...more] = inner?.actions ?? []
  if (page?.type !== 'open-app' || more.length > 0 || !/^https?:\/\//i.test(page.app)) return null
  return { ...inner!, actions: [{ ...page, browser: app }] }
}

const sameApp = (a: string, b: string): boolean => {
  const [x, y] = [a, b].map((name) => (knownTarget(name) ?? name).toLowerCase().replace(/\s+/g, ''))
  return x === y
}

/**
 * "메모 닫아줘", "quit Chrome": the app in front, by its name, with its own keys (it asks about unsaved work itself). Any
 * other window goes to the model, and so does a browser's window, which may hold many tabs.
 */
function parseClose(text: string, context?: LocalCommandContext): LocalCommand | null {
  const [, verb, what] = /^(close|quit)\s+(?:the\s+)?(.+?)(?:\s+(?:app|window))?$/i.exec(text) ?? []
  const front = context?.frontApp?.trim()
  if (!verb || !what || !front) return null
  const quits = verb.toLowerCase() === 'quit'
  const thisOne = /^(?:this|window|이|이\s*창|창)$/i.test(what)
  if (!(thisOne && !quits) && !sameApp(what, front)) return null
  if (!quits && !notInBrowser(context)) return null
  const mac = (context?.platform ?? process.platform) === 'darwin'
  const keys = quits ? (mac ? ['cmd', 'q'] : ['alt', 'f4']) : mac ? ['cmd', 'w'] : ['ctrl', 'w']
  return { actions: [{ type: 'key', keys }], description: `${quits ? 'Quit' : 'Close'} ${front} (local command)` }
}

/** "유튜브 구독 목록 보여줘", "show my YouTube watch history": that page of the site, and no more. */
function placeToSee(words: string): LocalCommand | null {
  const site = SITE_NAMES.find(({ names }) => names.some((name) => words.toLowerCase().includes(name)))
  const page = site && onlyToSee(site.url, words) ? placeUrl(site.url, words) : undefined
  return page ? { actions: [{ type: 'open-app', app: page }], description: `Open that page of ${site!.names[0]} (local command)` } : null
}

function parseOnce(input: string, context?: LocalCommandContext): LocalCommand | null {
  if (!input || input.length > MAX_TYPE_CHARS + 64) return null
  // "dictate:  text" (two spaces) keeps one: how dictation mode puts a space between sentences.
  const dictated = DICTATE.exec(input.trim())?.[1]?.trimEnd().replace(/^\s(\s)?\s*/, '$1')
  if (dictated && dictated.length <= MAX_TYPE_CHARS) {
    return { actions: [{ type: 'type', text: dictated }], description: 'Type text (local command)' }
  }
  const words = plainWords(input)
  if (!words) return null
  const browser = browserToOpen(words, context)
  if (browser) {
    return { actions: [{ type: 'open-app', app: browser.app }], description: `Open ${browser.app} (local command)`, ...(browser.newWindow ? { newWindow: true } : {}) }
  }
  const named = nameBrowser(words, context)
  const placed = openInBrowser(named, context) ?? placeToSee(named)
  if (placed) return placed
  const text = fromLocalized(named, context)
  // "사파리 열고 날씨 검색해줘" opens Safari first, then searches: never a search for "사파리 열고 날씨".
  const search = parseLaunchFirst(input, context) ? null : (parseSearch(text, context) ?? (context ? searchHere(text, { ...everydayHere(context), field: context.field, here: context.here }) : null) ?? parseWebSearch(text, context))
  if (search) return search
  const written = context ? writeDown(input, context, MAX_TYPE_CHARS) : null
  if (written) return written
  // "go to youtube.com", "visit YouTube": a known site or an address opens at once.
  const site = /^(?:go\s+to|visit|open)\s+(?:up\s+)?(?:the\s+)?(\S+(?:\s+\S+)?)$/i.exec(text)?.[1]
  // "클로드 열어줘" with the Claude app here means the app; "클로드 사이트" and "go to Claude" the page.
  const app = site && /^open\s/i.test(text) ? appOfSite(site) : undefined
  if (app && context?.hasApp?.(app)) return { actions: [{ type: 'open-app', app }], description: `Open ${app} (local command)` }
  const siteUrl = site ? knownTarget(site) : undefined
  if (siteUrl?.startsWith('https://')) return { actions: [{ type: 'open-app', app: siteUrl }], description: `Open ${site} (local command)` }

  const closed = parseClose(text, context)
  if (closed) return closed

  const target = byName(nameIn(POINT_AT, text), context?.elements)
  if (target) {
    return {
      actions: [{ type: 'annotate', annotation: { kind: 'point', x: target.x, y: target.y, label: target.label } }],
      description: `Point at “${target.label}” (local command)`
    }
  }
  const button = byName(namedControl(text), context?.elements) ?? askedByName(text, context)
  if (button) {
    return {
      actions: [{ type: 'click', x: button.x, y: button.y, label: button.label }],
      description: `Click “${button.label}” (local command)`,
      // Speech can mishear a name: ask first, as for a number.
      confirm: true
    }
  }
  for (const pattern of TYPE_INTO) {
    const { text: words, field: name } = pattern.exec(text)?.groups ?? {}
    const field = byName(name, context?.elements)
    if (words && field && words.length <= MAX_TYPE_CHARS) {
      return {
        actions: [
          { type: 'click', x: field.x, y: field.y, label: field.label },
          { type: 'type', text: words }
        ],
        description: `Type into “${field.label}” (local command)`,
        confirm: true
      }
    }
  }

  const folderMatch = STANDARD_FOLDER_CMD.exec(text)
  if (folderMatch) {
    const rawFolder = (folderMatch[1] ?? folderMatch[2] ?? '').toLowerCase()
    const canonical = FOLDER_CANONICAL[rawFolder]
    if (canonical) {
      return { actions: [{ type: 'open-app', app: canonical }], description: `Open ${canonical} (local command)` }
    }
  }
  if (CLICK_HERE.test(text) && context?.userPointer) {
    const x = Math.min(1000, Math.max(0, Math.round(context.userPointer.x)))
    const y = Math.min(1000, Math.max(0, Math.round(context.userPointer.y)))
    const under = (context.elements ?? []).find((el) => Math.hypot(el.x - x, el.y - y) <= 30)
    const type = DOUBLE_HERE.test(text) ? 'double-click' : RIGHT_HERE.test(text) ? 'right-click' : 'click'
    const verb = type === 'double-click' ? 'Double-click' : type === 'right-click' ? 'Right-click' : 'Click'
    return {
      actions: [{ type, x, y, ...(under ? { label: under.label } : {}) }],
      description: under ? `${verb} “${under.label}” at pointer (local command)` : `${verb} at pointer (${x}, ${y}) (local command)`
    }
  }

  const point = parsePointCommand(text, context)
  if (point) return point

  if (SHOW_NUMBERS.test(text)) {
    const targets = (context?.elements ?? []).filter((el) => el.label.trim()).slice(0, NUMBERS_MAX)
    if (targets.length === 0) return null
    return {
      actions: targets.map((el, i) => ({
        type: 'annotate',
        annotation: { kind: 'label', x: el.x, y: el.y, text: String(i + 1), ttlMs: NUMBERS_WINDOW_MS }
      })),
      description: `Show ${targets.length} numbers (local command)`,
      numbered: targets.map(({ label, x, y }) => ({ label, x, y }))
    }
  }
  const pick = PICK_NUMBER.exec(text)
  if (pick) {
    const numbered = context?.numbered
    const age = (context?.now ?? Date.now()) - (numbered?.at ?? -Infinity)
    const target = age >= 0 && age <= NUMBERS_WINDOW_MS ? numbered?.targets[pickedNumber(pick.slice(1).find(Boolean)!) - 1] : undefined
    // With no numbers on screen, "press 7" is the 7 key (Freefall everyday bench).
    if (!target && /^press\s+\d$/i.test(text)) return { actions: [{ type: 'key', keys: [text.slice(-1)] }], description: `Press ${text.slice(-1)} (local command)` }
    if (!target) return null
    return {
      actions: [{ type: 'click', x: target.x, y: target.y, label: target.label }],
      description: `Click “${target.label}” (local command)`,
      // A number is used once: the screen may change with this click (Opensky NUM-2).
      numbered: [],
      confirm: true
    }
  }

  const lower = text.toLowerCase()
  const phrase = Object.hasOwn(SHORTCUT_ALIASES, lower) ? SHORTCUT_ALIASES[lower]! : lower
  const shortcut = Object.hasOwn(SHORTCUTS, phrase) ? SHORTCUTS[phrase] : undefined
  if (shortcut) {
    if (BROWSER_ONLY.has(phrase) && notInBrowser(context)) return null
    // It closes something: only where a browser is known to be in front.
    if (phrase === 'close tab' && !isBrowserApp(context?.frontApp)) return null
    if (HISTORY_KEYS.has(phrase) && cannotGoBack(context)) return null
    const keys = shortcut((context?.platform ?? process.platform) === 'darwin')
    return { actions: [{ type: 'key', keys }], description: `Press ${keys.join('+')} (local command)` }
  }

  const verb = text.split(/\s+/)[0]?.toLowerCase() ?? ''
  const rest = text.slice(verb.length).trim()

  if (verb === 'type' && rest) {
    const q = quoted(rest)
    let body: string
    if (q !== null) {
      body = q
    } else {
      // Unquoted text is typed literally only when it does not read like a
      // task ("type a reply to Anna" goes to the model; quote it to type it).
      if (ARTICLE.test(rest) || TASKY.test(rest)) return null
      body = rest
    }
    if (!body || body.length > MAX_TYPE_CHARS) return null
    return {
      actions: [{ type: 'type', text: body }],
      description: 'Type text (local command)'
    }
  }

  // "switch to Safari" opens it, which brings it to the front when it is already running.
  const opening = verb === 'open' ? rest : /^switch\s+to\s+(?!.*\btab\b)(.+)$/i.exec(text)?.[1]
  if (opening) {
    // "open Safari and Mail" opens both; "open Calculator and add 2 and 2" is a task for the model.
    // "open my work folder" or "open the chrome folder" names a folder Freedive cannot open by name:
    // here it opened the app instead (Opensky shortcuts.test.js). The model finds it.
    if (/\b(?:folder|directory)\b|폴더/i.test(opening) && !STANDARD_FOLDER_NAME.test(opening.replace(/\s*(?:folder|directory|폴더)$/i, '').replace(/^(?:up\s+)?(?:the|my)\s+/i, '').trim())) return null
    const parts = opening.split(/\s*,\s*(?:and\s+)?|\s+and\s+/i)
    if (
      parts.length > 1 &&
      parts.slice(1).some((part) =>
        /^(?:play|pause|stop|search|find|look|reply|send|message|email|type|write|scroll|click|press|check|show|turn|set|close|delete|create|make|start|go|navigate|read|call|join|mute|unmute)\b/i.test(
          part.trim()
        )
      )
    ) {
      return null
    }
    // "open the third one": of what is on screen, no app of that name.
    if (parts.length === 1 && /\b(?:one|video|song|result|item|link|article|story|file|folder|email|message|product|track|tab)$/i.test(opening) && placeSaid(opening) !== undefined) return null
    const names = parts.map((part) => appName(part, context))
    if (names.some((name) => !name) || (parts.length > 1 && (parts.length > 3 || /\b\d+\b/.test(opening)))) return null
    // "설정 열어줘" with the app in front showing a Settings button means that app's settings, as a person
    // would read it (measured 12-20 on a real desktop: it opened System Settings instead). Only "system
    // settings" said in full opens System Settings then.
    if (names.length === 1 && /^(?:system )?(?:settings|preferences)$/i.test(names[0]!) && !/system|시스템|システム|系统/i.test(opening)) {
      const own = SETTINGS_LABELS.map((label) => byName(label, context?.elements)).find(Boolean)
      if (own) {
        return {
          actions: [{ type: 'click', x: own.x, y: own.y, label: own.label }],
          description: `Click “${own.label}” (local command)`,
          confirm: true
        }
      }
    }
    return {
      actions: names.map((app) => ({ type: 'open-app', app: app! })),
      description: `Open ${names.join(', ')} (local command)`
    }
  }

  const click = CLICK.exec(text)
  if (click && click[1] !== undefined && click[2] !== undefined && click[3] !== undefined) {
    const x = Math.min(1000, Number(click[2]))
    const y = Math.min(1000, Number(click[3]))
    const kind = click[1].toLowerCase()
    const type = kind.startsWith('double')
      ? 'double-click'
      : kind.startsWith('right')
        ? 'right-click'
        : 'click'
    const label = type === 'double-click' ? 'Double-click' : type === 'right-click' ? 'Right-click' : 'Click'
    return {
      actions: [{ type, x, y }],
      description: `${label} ${x},${y} (local command)`
    }
  }

  const wait = /^wait\s+(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds)?$/i.exec(text)
  if (wait && wait[1]) {
    const value = Number(wait[1])
    const unit = (wait[2] ?? 'ms').toLowerCase()
    const ms = Math.min(60000, Math.max(0, unit === 'ms' ? value : value * 1000))
    return {
      actions: [{ type: 'wait', ms: Math.round(ms) }],
      description: `Wait ${Math.round(ms)} ms (local command)`
    }
  }

  const scroll = SCROLL.exec(text)
  if (scroll && scroll[1]) {
    const direction = scroll[1].toLowerCase() as ScrollDirection
    let amount = DEFAULT_NOTCHES
    if (scroll[2]) {
      amount = scrollSteps(Number(scroll[2])) ?? DEFAULT_NOTCHES
    } else if (scroll[3]) {
      const word = scroll[3].toLowerCase()
      amount = word.includes('lot') ? 8 : word === 'more' ? DEFAULT_NOTCHES : 1
    }
    return {
      actions: [{ type: 'scroll', direction, amount }],
      description: `Scroll ${direction} (local command)`
    }
  }

  const pageScroll = PAGE_SCROLL.exec(text)
  if (pageScroll && pageScroll[1]) {
    const direction = pageScroll[1].toLowerCase() as ScrollDirection
    let pages = 1
    if (pageScroll[2]) {
      pages = 0.5
    } else if (pageScroll[3]) {
      const word = pageScroll[3].toLowerCase()
      pages = PAGE_WORDS[word] ?? Number(word)
      if (!Number.isFinite(pages) || pages < 1 || pages > 10) return null
    }
    return {
      actions: [{ type: 'scroll', direction, amount: clampAmount(PAGE_AMOUNT * pages) }],
      description: `Scroll ${direction} a page (local command)`
    }
  }

  const pageKey = PAGE_KEY.exec(text)
  if (pageKey && pageKey[1]) {
    const direction = pageKey[1].toLowerCase() as ScrollDirection
    return {
      actions: [{ type: 'scroll', direction, amount: PAGE_AMOUNT }],
      description: `Scroll ${direction} a page (local command)`
    }
  }

  const anotherPage = ANOTHER_PAGE.exec(text)
  if (anotherPage) {
    const repeated = lastScrollWithin(context)
    const isBareAnother = /^another(?:\s+one)?$/i.test(text)
    if (repeated) {
      return {
        actions: [{ type: 'scroll', direction: repeated.direction, amount: repeated.amount }],
        description: `Scroll ${repeated.direction} (local command)`
      }
    }
    if (isBareAnother) return null
    return {
      actions: [{ type: 'scroll', direction: 'down', amount: PAGE_AMOUNT }],
      description: 'Scroll down a page (local command)'
    }
  }

  const tab = TAB.exec(text)
  if (tab && tab[1]) {
    const next = tab[1].toLowerCase() === 'next'
    const keys = next ? ['ctrl', 'tab'] : ['ctrl', 'shift', 'tab']
    return {
      actions: [{ type: 'key', keys }],
      description: `${next ? 'Next' : 'Previous'} tab (local command)`
    }
  }

  const arrow = ARROW.exec(text)?.[1]?.toLowerCase()
  if (arrow) return { actions: [{ type: 'key', keys: [arrow] }], description: `Press ${arrow} (local command)` }

  // Browsers pick tabs 1–8 by position with the modifier and a digit (Opensky commands.md).
  const tabNumber = TAB_NUMBER.exec(text)?.[1]
  if (tabNumber) {
    if (notInBrowser(context)) return null
    const keys = [(context?.platform ?? process.platform) === 'darwin' ? 'cmd' : 'ctrl', tabNumber]
    return { actions: [{ type: 'key', keys }], description: `Tab ${tabNumber} (local command)` }
  }

  const zoom = ZOOM.exec(text)
  if (zoom && zoom[1]) {
    const modifier = (context?.platform ?? process.platform) === 'darwin' ? 'cmd' : 'ctrl'
    const inward = zoom[1].toLowerCase() === 'in'
    const keys = [modifier, inward ? '=' : '-']
    return {
      actions: [{ type: 'key', keys }],
      description: `Zoom ${inward ? 'in' : 'out'} (local command)`
    }
  }

  if (verb === 'press' && rest) {
    const keys = parseChord(rest)
    if (keys) {
      return {
        actions: [{ type: 'key', keys }],
        description: `Press ${keys.join('+')} (local command)`
      }
    }
  }

  const repeat = REPEAT.exec(text)
  if (repeat) {
    const repeated = lastScrollWithin(context)
    if (!repeated) return null
    const scale = repeat[2] ? 0.5 : 1
    const amount = Math.max(1, Math.round(repeated.amount * scale))
    return {
      actions: [{ type: 'scroll', direction: repeated.direction, amount }],
      description: `Scroll ${repeated.direction} (local command)`
    }
  }

  if (DIRECTIONS.includes(text.toLowerCase() as ScrollDirection)) {
    return {
      actions: [{ type: 'scroll', direction: text.toLowerCase() as ScrollDirection, amount: DEFAULT_NOTCHES }],
      description: `Scroll ${text.toLowerCase()} (local command)`
    }
  }

  return null
}
