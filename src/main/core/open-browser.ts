import { isBrowserApp } from './browsers'

// "브라우저 열어줘" names no app. Which one is meant: the Mac's default, unless that is only a helper that passes links
// on (Velja, Choosy); then the browser in front, then one that is installed. "다른 브라우저": one that is neither.
// The word is replaced by that name, and the sentence goes on as if it had been said ("크롬 열고 유튜브 들어가줘").

export interface BrowserChoice {
  /** The Mac's default browser, by name. */
  defaultBrowser?: string | null
  hasApp?: (name: string) => boolean
  frontApp?: string | null
  platform?: string
}

/** The default handler of links on some Macs, but nothing one can browse with. */
const PASSES_LINKS_ON = /^(?:velja|choosy|finicky|browserosaurus|openin(?: \d)?|bumpr|browser fairy|link ?unshortener|hyperlink|default browser)$/i

/** Most used first. */
const USUAL = ['Google Chrome', 'Safari', 'Arc', 'Microsoft Edge', 'Firefox', 'Brave Browser', 'Dia', 'Zen', 'Vivaldi', 'Opera', 'Orion', 'Naver Whale', 'Whale', 'ChatGPT Atlas', 'Comet', 'Chromium', 'Firefox Developer Edition']

export function chooseBrowser(context: BrowserChoice | undefined, other = false): string | undefined {
  const own = context?.defaultBrowser?.trim()
  const usual = own && !PASSES_LINKS_ON.test(own) ? own : undefined
  const front = context?.frontApp && isBrowserApp(context.frontApp) ? context.frontApp.trim() : undefined
  const here = USUAL.filter((name) => context?.hasApp?.(name))
  if (other) return here.find((name) => name !== usual && name !== front)
  // Every Mac has Safari, listed or not.
  return usual ?? front ?? here[0] ?? ((context?.platform ?? process.platform) === 'darwin' ? 'Safari' : undefined)
}

const KO_WORD =
  '(새로운\\s*|새\\s*)?(?:(기본|내|제|(?:내가|제가)\\s*(?:자주\\s*|주로\\s*|항상\\s*)?쓰는|쓰던|아무|다른|딴)\\s*)?(?:(?:웹|인터넷)\\s*)?(?:브라우저|브라우져|부라우저|부라우져|브라우즈|인터넷)(?:나|든)?(?:\\s*(?:창|앱|프로그램))?(?:\\s*(?:하나|아무거나))?'
const KO_ALONE = new RegExp(
  `^${KO_WORD}\\s*(?:을|를|으로|로)?\\s*(?:(새로|하나|좀|다시|얼른|빨리|바로|한번|한\\s*번)\\s*)*(?:열어|열|켜|키|틀어|띄워|띄어|띄우|실행|시작|꺼내|불러|가|이동|들어가)(?:해|시켜|와)?\\s*(?:봐|놔|둬|줘)?\\s*(?:줘요?|주세요|요|라)?$`
)
const KO_THEN = new RegExp(`^${KO_WORD}(?=\\s*(?:을|를)?\\s*(?:새로\\s*|하나\\s*)?(?:열|켜|키고|키서|띄우|띄워|실행)|\\s*에서\\s|\\s*(?:으로|로)\\s)`)
const KO_THEN_VERB = /^\s*(?:을|를)?\s*(?:새로\s*|하나\s*)?(?:열고|켜고|키고|띄우고|실행하고|열어서|켜서|키고서|띄워서|실행해서)/

const EN_WORD = "(?:(?:a|an|the|my|our|any)\\s+)?(new\\s+)?(?:(default|usual|main|other|different|another)\\s+)?(?:(?:web|internet)\\s+)?(?:browser|internet)(?:\\s+(window|app))?"
const EN_ALONE = new RegExp(`^(?:open|launch|start|bring\\s+up|pull\\s+up|fire\\s+up|show(?:\\s+me)?|go\\s+to|switch\\s+to|get)(?:\\s+(?:me|up))?\\s+(another\\s+)?${EN_WORD}(?:\\s+(?:up|for\\s+me))?$`, 'i')
const EN_THEN = new RegExp(`^(open|launch|start)(?:\\s+up)?\\s+${EN_WORD}(?=\\s+(?:and|then)\\b)`, 'i')
const EN_IN = new RegExp(`\\s+(?:in|on|with|using)\\s+${EN_WORD}$`, 'i')

const JA_ALONE = /^(新しい|別の|他の|いつもの|既定の)?\s*(?:ウェブ|Web|web)?\s*ブラウザー?\s*(?:の?ウィンドウ|の?窓)?\s*(?:を|に)?\s*(?:開いて|開け|開く|起動して|起動|立ち上げて|切り替えて)(?:くれる|もらえる|ください|ほしい)?$/
const ZH_ALONE = /^(?:请|請|帮我|幫我)?\s*(?:打开|打開|开启|開啟|启动|啟動|开|開)\s*(?:一下|一个|一個|我的|默认|預設)?\s*(新的?|别的|別的|其他|另一个|另一個)?\s*(?:网页|網頁|网络|網路)?\s*(?:浏览器|瀏覽器)\s*(?:窗口|視窗)?$/
const HI_ALONE = /^(नया|दूसरा|मेरा)?\s*(?:वेब\s*)?(?:ब्राउज़र|ब्राउजर)\s*(?:को\s*)?(?:खोल|चालू\s*कर|शुरू\s*कर)(?:ो|ें|िए|ना|\s*दो|\s*दीजिए)?$/

const isOther = (word: string | undefined): boolean => /^(?:다른|딴|other|different|another|別の|他の|别的|別的|其他|另一[个個]|दूसरा)$/i.test(word?.trim() ?? '')

/** The app a model means by "browser" in {"type":"open-app","app":"browser"}; any other name is left as it is. */
export function browserMeant(app: string, context: BrowserChoice | undefined): string {
  return /^(?:(?:the|my|your|user's|default|web|internet)\s+)*browser$|^(?:기본\s*|웹\s*)?브라우저$|^(?:既定の)?ブラウザー?$|^(?:默认|預設)?(?:浏览器|瀏覽器)$/i.test(app.trim()) ? (chooseBrowser(context) ?? app) : app
}

/** The whole request is to open the browser: which one, and whether a new window of it is wanted. */
export function browserToOpen(text: string, context: BrowserChoice | undefined): { app: string; newWindow: boolean } | null {
  const ko = KO_ALONE.exec(text)
  const en = ko ? null : EN_ALONE.exec(text)
  const more = ko || en ? null : (JA_ALONE.exec(text) ?? ZH_ALONE.exec(text) ?? HI_ALONE.exec(text))
  const found = ko ?? en ?? more
  if (!found) return null
  const other = isOther(ko ? ko[2] : en ? (en[1] ?? en[3]) : more![1])
  const app = chooseBrowser(context, other)
  if (!app) return null
  const newWindow = !other && Boolean(ko ? ko[1] || ko[3] === '새로' : en ? en[2] : /^(?:新|नया)/.test(more![1] ?? ''))
  return { app, newWindow }
}

/** The same sentence with the browser's name where it said only "browser": in "브라우저 열고 …", "브라우저에서 …", "… in my browser". */
export function nameBrowser(text: string, context: BrowserChoice | undefined): string {
  const ko = KO_THEN.exec(text)
  if (ko) {
    const app = chooseBrowser(context, isOther(ko[2]))
    const rest = text.slice(ko[0].length)
    // "인터넷 연결 확인해줘" is no browser; what follows has to be opening it, or doing something in it.
    if (app && (KO_THEN_VERB.test(rest) || /^\s*(?:에서|으로|로)\s/.test(rest))) return `${app}${rest}`
  }
  const then = EN_THEN.exec(text)
  if (then) {
    const app = chooseBrowser(context, isOther(then[3]))
    if (app) return `${then[1]} ${app}${text.slice(then[0].length)}`
  }
  const inside = EN_IN.exec(text)
  if (inside) {
    const app = chooseBrowser(context, isOther(inside[2]))
    if (app) return `${text.slice(0, inside.index)} on ${app}`
  }
  return text
}
