import type { Action } from '@shared/actions'
import { systemKey, type SoundNow } from '@shared/system-keys'
import { everydayAsk, everydayCompound, type Everyday, type Folder, type Pane, type SortBy } from './everyday-asks'
import { withoutHungOn } from './hung-on'
import { cutsOf, putRight, withoutRemarks, withoutSecondThought } from './said-parts'
import { withoutTold } from './told-behind'
import { bothSay } from './short-said'
import { spokenNames } from './known-names'
import type { LocalCommand } from './local-commands'
import type { MenuCommand } from './menu-commands'
import { countedOn, type Leads, type Passed } from './page-items'
import { menuClick } from './menu-commands'

// How an everyday request (everyday-asks.ts) is done here: by the app or site in front, the controls listed and what plays
// now. Without a sure way it stays the brain's.

export interface EverydayContext {
  platform?: string
  frontApp?: string | null
  /** The front window's title, only looked at here. */
  title?: string | null
  /** The cursor is in a text field: a letter would be written, not obeyed. */
  typing?: boolean
  elements?: ReadonlyArray<{ role?: string; label: string; x: number; y: number; on?: boolean; whole?: string; width?: number; height?: number; inPage?: boolean; axHandle?: string }> | null
  /** Where the listed links lead, read when one of a list is asked for. */
  leads?: Leads
  /** What was counted of the list before the page was moved on. */
  counted?: Passed
  menu?: readonly MenuCommand[] | null
  sound?: SoundNow | null
  isBrowser?: boolean
  /** An app of exactly this name is on this computer. */
  hasApp?: (name: string) => boolean
}

const YOUTUBE = /(?:^|[\s–—-])YouTube(?:\s|$)/i
/**
 * YouTube writes a button's key into its name, in every language: "일시중지(k)", "全画面（f）", and while that button has the
 * keyboard "Mute keyboard shortcut m". So its own buttons are told by the key (names read off the page in five languages, 2026-12-26).
 */
const KEY_IN_NAME = /\s*(?:[(（]\s*([a-z])\s*[)）]|(?:키보드 단축키|keyboard shortcut|キーボード ショートカット|键盘快捷键|कीबोर्ड शॉर्टकट)\s+([a-z]))\s*$/i
const keyOf = (label: string): string | undefined => {
  const found = KEY_IN_NAME.exec(label)
  return (found?.[1] ?? found?.[2])?.toLowerCase()
}
/** What only a player can do, and whether YouTube's is on the page: it comes well after the name of the page. */
const OF_A_PLAYER = new Set<Everyday['ask']>(['captions', 'fullscreen', 'theater', 'seek', 'to-time', 'speed', 'faster', 'slower', 'restart'])
export const asksThePlayer = (asked: readonly Everyday[] | undefined): boolean => asked?.[0] !== undefined && OF_A_PLAYER.has(asked[0].ask)
export const playerListed = (elements: readonly { label: string }[]): boolean => elements.some((one) => /^[kf]$/.test(keyOf(one.label) ?? ''))
const VIDEO_SITE = /netflix|넷플릭스|tving|티빙|wavve|웨이브|disney\s?\+|디즈니|watcha|왓챠|laftel|라프텔|coupang\s?play|쿠팡플레이|prime video|twitch|vimeo|치지직|chzzk|bilibili|哔哩哔哩|niconico|ニコニコ|abema|hotstar/i
const PLAYER_APP = /^(?:music|음악|ミュージック|音乐|spotify|스포티파이|podcasts?|팟캐스트|tv|quicktime player|vlc|iina|melon|멜론|genie|벅스|bugs|flo|youtube music|tidal|vibe)$/i
const EDITOR = /^(?:code|visual studio code|code - insiders|cursor|windsurf|vscodium|antigravity)$/i
const MAKES_NEW = /^(?:notes|메모|メモ|备忘录|textedit|텍스트 편집기|テキストエディット|文本编辑|pages|numbers|keynote|microsoft (?:word|excel|powerpoint)|word|bear|obsidian|notion|노션|craft|reminders|미리 알림)$/i
const FINDER = /^(?:finder|파인더|访达)$/i
const KEEPS_BOOKMARK_AT_ONCE = /chrome|edge|brave|whale|vivaldi|arc|chromium/i

/** What a player's button would do now, by its name without the key: it says the opposite of what is. */
const PAUSES = /^(?:일시\s?(?:중지|정지)|잠시 멈춤|정지|pause|一時停止|暂停|暫停|ठहरें|रोकें|पॉज़ करें)(?:하기)?$/i
const PLAYS = /^(?:재생|이어서? 재생|계속 재생|play|resume|再生|播放|继续播放|चलाएं|वीडियो चलाएं)(?:하기)?$/i
const UNMUTES = /해제|취소|unmute|解除|取消|अनम्यूट/i
const LEAVES_FULL = /종료|닫기|해제|나가기|exit|終了|解除|退出|结束|結束|बाहर/i

/** Names of other buttons, in the five languages. */
const BUTTON = {
  next: /^(?:다음(?:\s*(?:동영상|영상|곡|트랙|화|회차|에피소드))?(?:\s*(?:재생|보기))?|next(?:\s+(?:video|track|song|episode))?|次(?:の(?:動画|曲|トラック|エピソード))?|下一(?:个|個|首|曲|集)?(?:视频|影片)?|अगला(?: वीडियो| गाना)?)(?:\s*\(|하기|$)/i,
  previous: /^(?:이전(?:\s*(?:동영상|영상|곡|트랙|화))?|previous(?:\s+(?:video|track|song))?|前(?:の(?:動画|曲))?|上一(?:个|個|首|曲|集)?(?:视频|影片)?|पिछला(?: वीडियो| गाना)?)(?:\s*\(|하기|$)/i,
  skip: /^(?:광고\s*)?(?:건너뛰기|스킵)$|^skip(?:\s+(?:ads?|this\s+ad))?$|^(?:広告を)?スキップ$|^跳过(?:广告)?$|^(?:विज्ञापन )?स्किप करें$/i,
  fullscreen: /^(?:전체\s?화면(?:\s*(?:보기|모드|으로 보기))?|(?:enter )?full\s?-?screen|全画面(?:表示)?|全屏|全螢幕|फ़ुल स्क्रीन)$/i,
  captions: /자막|captions?|subtitles?|字幕|सबटाइटल|कैप्शन/i,
  noCaptions: /사용 불가|없음|unavailable|not available|利用できません|无法|不可用|उपलब्ध नहीं/i,
  like: /(?<!싫어요 표시)좋아요(?: 표시)?$|^(?:i )?like(?: this video| this)?(?:\b|$)|高く評価|^(?:点赞|.*顶此视频)|(?<!ना)पसंद करें/i,
  dislike: /싫어요|dislike|低く評価|踩|नापसंद/i,
  nextPage: /^(?:다음(?:\s?페이지)?|next(?:\s+page)?|次(?:のページ)?(?:へ)?|下一页|下一頁|अगला(?: पेज)?)(?:\s*[›»>→]+)?$/i,
  previousPage: /^(?:이전(?:\s?페이지)?|prev(?:ious)?(?:\s+page)?|前(?:のページ)?(?:へ)?|上一页|上一頁|पिछला(?: पेज)?)$/i
} as const
/** The menu bar of a player, by the end of a command's path. */
const MENU = {
  pause: /^(?:일시\s?정지|pause|一時停止|暂停|暫停)$/i,
  play: /^(?:재생|play|再生|播放)$/i,
  next: /^(?:다음(?:\s*(?:곡|노래|트랙))?|next(?:\s+(?:song|track))?|次(?:の曲)?|下一首)$/i,
  previous: /^(?:이전(?:\s*(?:곡|노래|트랙))?|previous(?:\s+(?:song|track))?|前(?:の曲)?|上一首)$/i,
  louder: /^(?:(?:음량|볼륨)\s*(?:크게|높이기|증가)|(?:increase\s+volume|volume\s+up)|音量を上げる|增大音量|提高音量)$/i,
  quieter: /^(?:(?:음량|볼륨)\s*(?:작게|낮추기|감소)|(?:decrease\s+volume|volume\s+down)|音量を下げる|减小音量|降低音量)$/i
} as const

/** A video in a list has its length at the end of its name: "고양이 목욕시키는 법 5분 40초". */
const LENGTH_AT_END = /\d\s*(?:시간|분|초|hours?|minutes?|seconds?|時間|分|秒|小时|分钟|秒钟|分鐘|秒鐘|घंटे|घंटा|मिनट|सेकंड)$/i
/** Where the addresses of its links are not told: a video in a list is known by the length in its name. */
function videosByName(elements: EverydayContext['elements']): Listed[] {
  const seen = new Set<string>()
  const name = (one: Listed): string => one.whole ?? one.label
  return (elements ?? [])
    .filter((one) => /link/i.test(one.role ?? '') && LENGTH_AT_END.test(name(one)))
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .filter((one) => !seen.has(name(one)) && seen.add(name(one)))
}
/** "The first song", "the second video": the address of one says so. */
const OF_SOUND = /video|watch|movie|film|clip|\btv\b|vod|play|episode|song|track|music|album|listen|vimeo|soundcloud|bilibili|nicovideo|twitch/i
/** What a shop or a list calls its orders. */
const SORT_NAMES: Record<SortBy, RegExp> = {
  'price-low': /^(?:낮은\s*가격\s*순?|가격\s*낮은\s*순|저가\s*순|최저가\s*순?|price:?\s*(?:from\s+)?low(?:est)?\s*(?:to|-|→)\s*high(?:est)?|lowest\s+price(?:\s+first)?|cheapest(?:\s+first)?|(?:価格[:：]?(?:の|が)?)?安い順(?:番)?|价格(?:从低到高|由低到高|升序)|価格の低い順|कीमत:?\s*कम से ज़्यादा)$/i,
  'price-high': /^(?:높은\s*가격\s*순?|가격\s*높은\s*순|고가\s*순|최고가\s*순?|price:?\s*(?:from\s+)?high(?:est)?\s*(?:to|-|→)\s*low(?:est)?|highest\s+price(?:\s+first)?|(?:価格[:：]?(?:の|が)?)?高い順(?:番)?|价格(?:从高到低|由高到低|降序)|कीमत:?\s*ज़्यादा से कम)$/i,
  newest: /^(?:최신\s*순?|최신\s*등록\s*순|신상품\s*순?|신상\s*순?|등록일\s*순|최근\s*등록\s*순|최근에 업로드된 동영상|newest(?:\s+(?:arrivals|first))?|new\s+arrivals|most\s+recent|recently\s+uploaded|新着順|新しい順|最近アップロードされた動画|上架时间|新品|最新|最近上传|नए|हाल ही में अपलोड किए गए)$/i,
  sales: /^(?:판매량?\s*순|판매\s*많은\s*순|많이\s*팔린\s*순|판매\s*높은\s*순|best\s*-?sell(?:ers|ing)|most\s+sold|売れ筋順?|売れている順|销量(?:优先|排序)?|销售量|सबसे ज़्यादा बिकने वाले)$/i,
  popular: /^(?:인기\s*순?|인기\s*많은\s*순|popularity|(?:most\s+)?popular|人気順|人气|热门|लोकप्रिय(?:ता)?)$/i,
  reviews: /^(?:리뷰\s*(?:많은\s*)?순|상품평\s*(?:많은\s*)?순|후기\s*(?:많은\s*)?순|most\s+review(?:s|ed)|number\s+of\s+reviews|レビュー(?:件)?数順|レビューの?多い順|评论(?:数|最多)|评价数|सबसे ज़्यादा रिव्यू)$/i,
  rating: /^(?:(?:별점|평점|만족도)\s*(?:높은\s*)?순|top\s+rated|highest\s+rated|(?:avg\.?\s+)?customer\s+(?:rating|review)s?|評価(?:の)?高い順|评分(?:最高)?|好评(?:优先)?|रेटिंग)$/i,
  name: /^(?:이름\s*순?|가나다\s*순|name|名前(?:順)?|名称|नाम)$/i,
  size: /^(?:크기\s*순?|size|サイズ(?:順)?|大小|आकार)$/i
}
/** The same orders in a menu ("정렬 > 수정일", "Sort By > Name"). */
const SORT_MENU = /^(?:정렬|sort by|表示順序|並べ替え|排序方式|क्रम)$/i
const SORT_COMMANDS: Partial<Record<SortBy, RegExp>> = {
  newest: /^(?:수정일|date modified|変更日|修改日期|बदलने की तिथि)$/i,
  name: /^(?:이름|name|名前|名称|नाम)$/i,
  size: /^(?:크기|size|サイズ|大小|आकार)$/i
}
const CART = /^(?:장바구니|카트|(?:shopping\s+)?(?:cart|basket|bag)|カート|购物车|購物車|कार्ट)(?:\s*[(（]?\s*\d+\s*[)）]?(?:\s*items?)?)?$/i
const COMMENTS = /^(?:댓글|comments?|コメント|评论|टिप्पणियां?|टिप्पणी)(?:\s*[(（]?\d[\d,]*[)）]?(?:개)?)?$|^\d[\d,]*\s*(?:개의\s*댓글|comments?|件のコメント|条评论|टिप्पणियां?)$/i
const SHUFFLE = /^(?:임의 재생|셔플(?: 재생)?|shuffle|シャッフル|随机播放|शफ़ल(?: करें)?)$/i
const REPEAT = /^(?:반복(?: 재생)?|repeat|リピート|重复|重复播放|दोहराएँ)$/i
const SWITCHED = { on: /^(?:켬|켜기|on|オン|开|开启|चालू)$/i, off: /^(?:끔|끄기|off|オフ|关|关闭|बंद)$/i, one: /^(?:한 개의 항목|한 곡|하나|one|1項目|单曲|एक)$/i, all: /^(?:모두|전체|all|すべて|全部|सभी)$/i } as const
const LYRICS = { show: /^(?:가사 보기|show lyrics|歌詞を表示|显示歌词|गीत के बोल दिखाएँ)$/i, hide: /^(?:가사 가리기|hide lyrics|歌詞を非表示|隐藏歌词|गीत के बोल छिपाएँ)$/i } as const
/** Finder's own keys for its places, the same in every language. */
const FOLDER_KEYS: Record<Folder, readonly string[]> = {
  downloads: ['cmd', 'alt', 'l'], documents: ['cmd', 'shift', 'o'], desktop: ['cmd', 'shift', 'd'], home: ['cmd', 'shift', 'h'], applications: ['cmd', 'shift', 'a'], recents: ['cmd', 'shift', 'f']
}
const MAIL = /^(?:mail|메일|メール|邮件)$/i
const MAILS = {
  reply: /^(?:답장|답장하기|reply|返信|回复|जवाब दें)$/i,
  replyAll: /^(?:모두 답장|전체 답장|reply all|全員に返信|回复所有人|回复全部|सभी को जवाब दें)$/i,
  forward: /^(?:전달|forward|転送|转发|फ़ॉरवर्ड करें)$/i,
  archive: /^(?:보관|archive|アーカイブ|归档|आर्काइव करें)$/i
} as const

const NOTES = /^(?:notes|메모|メモ|备忘录)$/i
const SETTINGS = /^(?:system settings|system preferences|시스템 설정|システム設定|系统设置|सिस्टम सेटिंग्स)$/i
/** The rows of System Settings, as macOS writes them in the five languages. */
const PANES: Record<Pane, RegExp> = {
  bluetooth: /^(?:bluetooth|블루투스|蓝牙)$/i,
  wifi: /^(?:wi-?\s?fi|와이파이|无线局域网|वाई-?फ़ाई)$/i,
  sound: /^(?:sound|사운드|サウンド|声音|साउंड|ध्वनि)$/i,
  display: /^(?:displays?|디스플레이|ディスプレイ|显示器|डिस्प्ले)$/i,
  notifications: /^(?:notifications|알림|通知|सूचनाएँ|सूचनाएं|नोटिफ़िकेशन)$/i,
  keyboard: /^(?:keyboard|키보드|キーボード|键盘|कीबोर्ड)$/i,
  wallpaper: /^(?:wallpaper|배경화면|壁紙|墙纸|वॉलपेपर)$/i,
  battery: /^(?:battery|배터리|バッテリー|电池|बैटरी)$/i,
  general: /^(?:general|일반|一般|通用|सामान्य)$/i,
  accessibility: /^(?:accessibility|손쉬운 사용|アクセシビリティ|辅助功能|ऐक्सेसिबिलिटी|एक्सेसिबिलिटी)$/i,
  trackpad: /^(?:trackpad|트랙패드|トラックパッド|触控板|ट्रैकपैड)$/i,
  mouse: /^(?:mouse|마우스|マウス|鼠标|माउस)$/i,
  focus: /^(?:focus|집중 모드|集中モード|专注模式|फ़ोकस)$/i,
  privacy: /^(?:privacy (?:&|and) security|개인정보 보호 및 보안|プライバシーとセキュリティ|隐私与安全性|गोपनीयता और सुरक्षा)$/i,
  network: /^(?:network|네트워크|ネットワーク|网络|नेटवर्क)$/i
}

/** Nothing to do, and why: said in the language of the request. */
const SO_ALREADY: Record<'paused' | 'playing' | 'muted' | 'unmuted' | 'full' | 'liked' | 'captions' | 'no-captions' | 'hidden-captions' | 'so', Record<string, string>> = {
  paused: { ko: '이미 멈춰 있어요.', en: "It's already paused.", ja: 'もう止まっています。', zh: '已经暂停了。', hi: 'यह पहले से रुका हुआ है।' },
  playing: { ko: '이미 재생 중이에요.', en: "It's already playing.", ja: 'もう再生中です。', zh: '已经在播放了。', hi: 'यह पहले से चल रहा है।' },
  muted: { ko: '이미 음소거예요.', en: "It's already muted.", ja: 'もうミュートです。', zh: '已经静音了。', hi: 'यह पहले से म्यूट है।' },
  unmuted: { ko: '소리가 이미 켜져 있어요.', en: 'The sound is already on.', ja: '音はもう出ています。', zh: '声音已经开着。', hi: 'आवाज़ पहले से चालू है।' },
  full: { ko: '이미 전체 화면이에요.', en: "It's already full screen.", ja: 'もう全画面です。', zh: '已经是全屏了。', hi: 'यह पहले से फ़ुल स्क्रीन है।' },
  liked: { ko: '이미 좋아요를 눌렀어요.', en: "It's already liked.", ja: 'もう高評価しています。', zh: '已经点过赞了。', hi: 'यह पहले से पसंद किया हुआ है।' },
  captions: { ko: '자막이 이미 켜져 있어요.', en: 'Captions are already on.', ja: '字幕はもう出ています。', zh: '字幕已经打开。', hi: 'सबटाइटल पहले से चालू हैं।' },
  'hidden-captions': { ko: '자막이 이미 꺼져 있어요.', en: 'Captions are already off.', ja: '字幕はもう消えています。', zh: '字幕已经关闭。', hi: 'सबटाइटल पहले से बंद हैं।' },
  so: { ko: '이미 그렇게 되어 있어요.', en: "It's already like that.", ja: 'もうそうなっています。', zh: '已经是这样了。', hi: 'पहले से ऐसा ही है।' },
  'no-captions': { ko: '이 영상에는 자막이 없어요.', en: 'This video has no captions.', ja: 'この動画には字幕がありません。', zh: '这个视频没有字幕。', hi: 'इस वीडियो में सबटाइटल नहीं हैं।' }
}
const languageOf = (said: string): string =>
  /[가-힣]/.test(said) ? 'ko' : /[\u3040-\u30ff]/.test(said) ? 'ja' : /[\u0900-\u097f]/.test(said) ? 'hi' : /[\u4e00-\u9fff]/.test(said) ? 'zh' : 'en'

/** These depend on what plays and on what the buttons say right now: read again before they are answered. */
const OF_THE_MOMENT = new Set<Everyday['ask']>([
  'pause', 'play', 'next', 'previous', 'restart', 'seek', 'to-time', 'speed', 'faster', 'slower', 'captions', 'fullscreen', 'theater', 'mute',
  'volume', 'volume-to', 'skip-ad', 'like', 'next-page', 'previous-page', 'item', 'sort', 'shuffle', 'cart', 'comments', 'bigger'
])
export const needsStateNow = (asked: Everyday): boolean => OF_THE_MOMENT.has(asked.ask)

const times = <T>(count: number, one: T): T[] => Array.from({ length: count }, () => one)
const keyAction = (...keys: string[]): Action => ({ type: 'key', keys })

type Listed = NonNullable<EverydayContext['elements']>[number]

/** How long a video is and where it stands, from the player's own words: "0 분 1 초/10 분 34 초", "0 Minutes 1 Seconds of 10 Minutes 34 Seconds". */
function clockOf(elements: EverydayContext['elements']): { now: number; whole: number } | undefined {
  const UNITS: ReadonlyArray<[RegExp, number]> = [[/^(?:시간|hours?|時間|小时|小時|घंटे|घंटा)/i, 3600], [/^(?:분|minutes?|分钟|分鐘|分|मिनट)/i, 60], [/^(?:초|seconds?|秒|सेकंड)/i, 1]]
  for (const one of elements ?? []) {
    if (!/button/i.test(one.role ?? '') || !/\d/.test(one.label)) continue
    const parts = [...one.label.matchAll(/(\d+)\s*([^\d\s/]+)/g)].map(([, count, word]) => {
      const unit = UNITS.find(([name]) => name.test(word!))?.[1]
      return unit ? { unit, seconds: Number(count) * unit } : undefined
    })
    if (parts.length < 2 || parts.some((part) => part === undefined)) continue
    // Two times in a row: the second begins where the units go up again.
    const second = parts.findIndex((part, at) => at > 0 && part!.unit >= parts[at - 1]!.unit)
    if (second < 0) continue
    const sum = (from: number, to: number): number => parts.slice(from, to).reduce((all, part) => all + part!.seconds, 0)
    const [a, b] = [sum(0, second), sum(second, parts.length)]
    return { now: Math.min(a, b), whole: Math.max(a, b) }
  }
  return undefined
}

/** Keys that take YouTube from anywhere to this second: a digit goes to that tenth of the video, the rest in tens and fives. */
function toTime(target: number, whole: number): Action[] | null {
  if (target >= whole) return null
  const tenth = whole / 10
  const digit = Math.min(9, Math.round(target / tenth))
  const steps = Math.round((target - digit * tenth) / 5)
  const [tens, fives] = [Math.trunc(steps / 2), steps % 2]
  if (Math.abs(steps) > 60) return null
  const forward = steps > 0
  return [keyAction(String(digit)), ...times(Math.abs(tens), keyAction(forward ? 'l' : 'j')), ...times(Math.abs(fives), keyAction(forward ? 'right' : 'left'))]
}

/** Done in place: what comes after it finds the same screen, so both can be worked out at once. */
const IN_PLACE = new Set<Everyday['ask']>(['pause', 'play', 'seek', 'speed', 'faster', 'slower', 'captions', 'mute', 'volume', 'volume-to', 'brightness', 'zoom', 'like', 'shuffle', 'repeat', 'undo', 'theater', 'fullscreen', 'copy-all', 'save', 'mark-unread'])

/** "It's too loud, turn it down" says why, and asks for it once. */
const WHY = /^(?:(?:it|that|this)(?:'?s| is)\s+)?(?:\w+\s+)?too\s+\w+\s*[,.]/i

/** What is asked, once or in a few things at a time. */
export function everydayAsks(input: string): Everyday[] | undefined {
  const asks = (words: string): Everyday[] | undefined => {
    const asked = everydayAsk(words)
    if (asked) return [asked]
    const both = everydayCompound(words)
    return both && WHY.test(words.trim()) && JSON.stringify(both[0]) === JSON.stringify(both[1]) ? both.slice(1) : both
  }
  // "音を小さくして早く": in a hurry, and no faster video.
  const whole = input.replace(/(?<=[てで])[、,\s]*(?:早く|はやく|急いで|すぐに?)[。.!！]*$/, '')
  // "소리 좀 줄여 줘, 너무 시끄럽다": asked for once, and why. As two requests it went down twice.
  const less = everydayAsk(whole) || putRight(whole) ? undefined : withoutTold(whole)
  const asked = (less === undefined ? undefined : asks(less)) ?? asks(whole)
  const said = withoutSecondThought(input)
  if (asked || putRight(said)) return asked
  // "안 들려서 그러는데 소리 좀 키워 줘": what is told beside it asks for nothing.
  const bare = withoutRemarks(said)
  const told = bare.length < input.trim().replace(/[.!。！…\s]+$/u, '').length ? asks(bare) : undefined
  const plain = told ? undefined : withoutHungOn(bare)
  return plain === undefined ? told : asks(plain)
}

const IN_ENGLISH = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}\p{S}]+$/u
/** "Click Save" is the button of that name; "press play" is what the button does. */
const PRESSES = /^(?:please\s+)?(?:click|tap|push|press|hit|select|choose)\b(?!.*\b(?:play|pause|mute|unmute|skip|undo|full\s?screen|captions|subtitles)\b| (?:on )?the (?:\w+ )?(?:one|video|song|result|item|article|link)$)/i
/** Said in English a short request is its own short command (short-said.ts): for what no other rule knows. */
export function everydayPlain(input: string): Everyday[] | undefined {
  // "crank it up I love the next one": the next one is not what is asked for; "pause this open a new tab" is two things.
  const said = withoutRemarks(input)
  const bare = withoutHungOn(said)
  // "Next, play the first one": "next" is when, and no song.
  return (bare !== undefined && /^next\b/i.test(said) ? undefined : plainly(said)) ?? (bare === undefined ? undefined : plainly(bare))
}
/** "Pause this in ten minutes", "close the tab on the left", "skip two songs": not now, not this one, or not once. */
const NOT_HERE = /\btwice\b|\b(?:two|three|four|five|six|seven|eight|nine|ten|\d+)\s+(?:more\s+|new\s+|last\s+|other\s+)?(?:times|pages?|songs?|tracks?|videos?|episodes?|tabs?|folders?|windows?|things?|steps?)\b|\b(?:last|next|previous|first)\s+(?:two|three|four|five|\d+)\b|\bin\s+(?:\d+|an?|one|two|three|five|ten|fifteen|twenty|thirty|half\s+an)\s+(?:sec(?:ond)?s?|min(?:ute)?s?|hours?)\b|\b(?:after|when|once|until|till|unless|later|tomorrow|tonight)\b|\bon\s+the\s+(?:left|right|other)\b/i
const plainly = (said: string): Everyday[] | undefined =>
  IN_ENGLISH.test(said) && !NOT_HERE.test(said) && (cutsOf(said).length === 0 || / and |,/i.test(said)) && said.split(/\s+/).length <= 12 && !PRESSES.test(said) && !/[/~\\@#"“”]|\.\w/.test(said) ? bothSay(said, said) : undefined

/** "슬랙 최소화", "설정 창 닫아" in front of that app: "this window". */
function ofThisApp(input: string, app: string): string | undefined {
  const names = [app, ...spokenNames(app), ...(/^google chrome$/i.test(app) ? ['chrome'] : [])]
  const said = input.trim()
  const name = names.sort((a, b) => b.length - a.length).find((one) => said.toLowerCase().startsWith(one.toLowerCase()))
  const rest = name ? said.slice(name.length) : ''
  if (!name || !rest || /^[\p{L}\p{N}]/u.test(rest) && /[a-z0-9]$/i.test(name)) return undefined
  return `이 창 ${rest.replace(/^\s*(?:앱|어플|창|윈도우)?(?:을|를|은|는|좀)?(?=\s|$)/u, '').trim()}`
}

/** The things of the list in front in their order, as "the third one" counts them. */
export function itemsHere(context: EverydayContext): ReadonlyArray<Listed | undefined> | undefined {
  if (context.leads) return countedOn(context.elements, context.leads, context.counted)?.shown
  return context.isBrowser && YOUTUBE.test(context.title ?? '') ? videosByName(context.elements) : undefined
}

/** An everyday request carried out where it is said, or null: then it is somebody else's. */
export function everydaySaid(input: string, context?: EverydayContext): LocalCommand | null {
  if (!context?.frontApp) return null
  const asked = everydayAsks(input)
  if (asked) return everydayAll(asked, input, context)
  const window = ofThisApp(input, context.frontApp)
  const about = window ? everydayAsk(window) : undefined
  // "메모 앱 꺼 줘" quits it, which is not this window's.
  return about?.ask === 'minimize' || (about?.ask === 'close-window' && !/꺼|끄|종료/.test(input)) ? everydayDone(about, input, context) : null
}

/** A few things one after the other, when each has its way here and the ones before the last leave the screen as it is. */
export function everydayAll(asked: readonly Everyday[], input: string, context?: EverydayContext): LocalCommand | null {
  if (asked.length === 1) return everydayDone(asked[0]!, input, context)
  if (asked.length === 0 || asked.slice(0, -1).some((one) => !IN_PLACE.has(one.ask))) return null
  const done = asked.map((one) => everydayDone(one, input, context))
  if (done.some((one) => one === null)) return null
  const todo = (done as LocalCommand[]).filter((one) => one.actions[0]?.type !== 'done')
  if (todo.length < 2) return todo[0] ?? done.at(-1) ?? null
  return { ...todo[0]!, actions: todo.flatMap((one) => one.actions), description: todo.map((one) => one.description).join(', '), focus: todo.find((one) => one.focus)?.focus, everyday: asked.at(-1)!.ask, asked: asked.at(-1)! }
}

/** What was asked, done in the app in front; `input` are the person's own words. */
export function everydayDone(asked: Everyday, input: string, context?: EverydayContext): LocalCommand | null {
  if (!context?.frontApp) return null
  const mac = (context.platform ?? process.platform) === 'darwin'
  const mod = mac ? 'cmd' : 'ctrl'
  const app = context.frontApp.trim()
  const browser = context.isBrowser === true
  const youtube = browser && YOUTUBE.test(context.title ?? '')
  const playerApp = !browser && PLAYER_APP.test(app)
  const sound = context.sound
  const command = (what: string, actions: Action[], more: Partial<LocalCommand> = {}): LocalCommand => ({ actions, description: `${what} (everyday)`, everyday: asked.ask, asked, ...more })
  const key = (what: string, ...keys: string[]): LocalCommand => command(what, [keyAction(...keys)])
  const system = (what: string, name: Parameters<typeof systemKey>[0], amount?: number): LocalCommand => key(what, systemKey(name, amount))
  const already = (state: keyof typeof SO_ALREADY): LocalCommand => command(`Already ${state}`, [{ type: 'done', summary: SO_ALREADY[state][languageOf(input)]! }])
  const listed = (name: RegExp, role?: RegExp): Listed | undefined => context.elements?.find((one) => name.test(one.label.trim()) && (!role || !one.role || role.test(one.role)))
  const press = (what: string, found: Listed | undefined): LocalCommand | null => (found ? command(what, [{ type: 'click', x: found.x, y: found.y, label: found.label }]) : null)
  const menu = (what: string, name: RegExp, count = 1): LocalCommand | null => {
    const found = browser ? undefined : context.menu?.find((one) => !one.disabled && name.test(one.path.at(-1)?.trim() ?? ''))
    return found ? command(what, times(count, menuClick(found))) : null
  }
  /** A choice in a menu of a menu: "Shuffle > On". */
  const submenu = (what: string, group: RegExp, name: RegExp): LocalCommand | null => {
    const found = context.menu?.find((one) => !one.disabled && group.test(one.path.at(-2)?.trim() ?? '') && name.test(one.path.at(-1)?.trim() ?? ''))
    return found ? command(what, [menuClick(found)]) : null
  }
  /** A letter the page obeys, unless it would be written into a field. */
  const letter = (what: string, ...keys: string[]): LocalCommand | null => (context.typing ? null : key(what, ...keys))

  // The player in front, and what it does now. A video not begun yet has a second, large "재생" over it, a list of results
  // only buttons without a key.
  const own = new Map<string, { one: Listed; name: string }>()
  for (const one of youtube ? (context.elements ?? []) : []) {
    const letterOf = keyOf(one.label)
    if (letterOf && !own.has(letterOf)) own.set(letterOf, { one, name: one.label.replace(KEY_IN_NAME, '').trim() })
  }
  const watching = own.has('k') || own.has('f')
  const button = /button/i
  const playButton = own.get('k')?.one ?? listed(PAUSES, button) ?? listed(PLAYS, button)
  const playName = own.get('k')?.name ?? playButton?.label.trim() ?? ''
  const plays = PAUSES.test(playName) ? true : PLAYS.test(playName) ? false : undefined
  const nextButton = listed(BUTTON.next, button)
  const inFront = watching || playerApp || (browser && (plays === true || (plays === false && (VIDEO_SITE.test(context.title ?? '') || (youtube && nextButton !== undefined)))))

  switch (asked.ask) {
    case 'pause':
      if (inFront && !playerApp && plays === false) return already('paused')
      if (inFront && !playerApp && plays) return (watching ? letter('Pause', 'k') : null) ?? press('Pause', playButton)
      if (sound?.playing) return system('Pause', 'pause')
      if (sound?.paused) return already('paused')
      return menu('Pause', MENU.pause)
    case 'play':
      if (inFront && !playerApp && plays) return already('playing')
      if (inFront && !playerApp && plays === false) return (watching ? letter('Play', 'k') : null) ?? press('Play', playButton)
      // The key starts the Music app when nothing was playing: only for what was paused here.
      if (sound?.paused) return system('Play', 'play')
      return playerApp ? menu('Play', MENU.play) : null
    case 'next':
      if (watching) return letter('Next video', 'shift', 'n')
      if (inFront) return press('Next', nextButton) ?? menu('Next', MENU.next) ?? (sound?.playing ? system('Next', 'next-track') : null)
      return sound?.playing && /노래|곡|트랙|song|track|music|曲|歌|首|गाना/i.test(input) ? system('Next', 'next-track') : null
    case 'previous':
      if (watching) return /영상|거|것|video|one|動画|やつ|视频|वीडियो/i.test(input) ? key('Back', ...(mac ? [mod, '['] : ['alt', 'left'])) : null
      if (inFront) return press('Previous', listed(BUTTON.previous, button)) ?? menu('Previous', MENU.previous) ?? (sound?.playing ? system('Previous', 'previous-track') : null)
      return sound?.playing && /노래|곡|트랙|song|track|曲|歌|首|गाना/i.test(input) ? system('Previous', 'previous-track') : null
    case 'restart':
      return watching ? letter('From the start', '0') : null
    case 'seek': {
      const [forward, far] = [asked.seconds > 0, Math.abs(asked.seconds)]
      if (!watching || context.typing) return null
      const [tens, fives] = [Math.floor(far / 10), Math.round((far % 10) / 5)]
      if (tens + fives > 40) return null
      return command(`${forward ? 'Forward' : 'Back'} ${far} s`, [...times(tens, keyAction(forward ? 'l' : 'j')), ...times(fives, keyAction(forward ? 'right' : 'left'))])
    }
    case 'to-time': {
      const clock = watching && !context.typing ? clockOf(context.elements) : undefined
      const keys = clock ? toTime(asked.seconds, clock.whole) : null
      return keys && command(`To ${asked.seconds} s`, keys)
    }
    case 'speed': {
      if (!watching || context.typing || Math.abs(asked.to * 4 - Math.round(asked.to * 4)) > 1e-9) return null
      // Down to the slowest first: the speed it has now is written nowhere.
      return command(`Speed ${asked.to}`, [...times(7, keyAction('shift', ',')), ...times(Math.round((asked.to - 0.25) * 4), keyAction('shift', '.'))])
    }
    case 'faster':
      return watching ? letter('Faster', 'shift', '.') : null
    case 'slower':
      return watching ? letter('Slower', 'shift', ',') : null
    case 'captions': {
      const captions = own.get('c')?.one ?? listed(BUTTON.captions, /button|checkbox/i)
      if (!inFront || !captions) return null
      if (BUTTON.noCaptions.test(captions.label)) return asked.on ? already('no-captions') : already('hidden-captions')
      if (captions.on === undefined) return null
      if (captions.on === asked.on) return already(asked.on ? 'captions' : 'hidden-captions')
      return (watching ? letter('Captions', 'c') : null) ?? press('Captions', captions)
    }
    case 'fullscreen': {
      const full = own.get('f')
      const leaves = full ? LEAVES_FULL.test(full.name) : listed(/./, button) !== undefined && context.elements!.some((one) => /전체\s?화면|full\s?-?screen|全画面|全屏|全螢幕|फ़ुल स्क्रीन/i.test(one.label) && LEAVES_FULL.test(one.label))
      if (playerApp || (!inFront && !leaves)) return null
      if (asked.on) return leaves ? already('full') : ((watching ? letter('Full screen', 'f') : null) ?? press('Full screen', full?.one ?? listed(BUTTON.fullscreen, button)))
      return leaves ? key('Leave full screen', 'escape') : null
    }
    case 'theater':
      return watching ? letter('Theater mode', 't') : null
    case 'skip-ad':
      return press('Skip the ad', listed(BUTTON.skip))
    case 'like': {
      const like = inFront ? context.elements?.find((one) => BUTTON.like.test(one.label.trim()) && !BUTTON.dislike.test(one.label) && /checkbox|button/i.test(one.role ?? 'button')) : undefined
      return like?.on === true ? already('liked') : (press('Like', like) ?? menu('Favorite', /^(?:즐겨찾기(?:에 추가)?|favou?rite|love|お気に入り(?:に追加)?|喜爱|收藏|पसंदीदा)$/i))
    }
    case 'mute': {
      if (sound?.muted !== undefined) return sound.muted === asked.on ? already(asked.on ? 'muted' : 'unmuted') : system(asked.on ? 'Mute' : 'Unmute', asked.on ? 'mute' : 'unmute')
      // The speakers have no switch of their own (a monitor): the player does.
      const speaker = own.get('m')
      if (!speaker) return mac ? null : system('Mute', 'mute')
      const silent = UNMUTES.test(speaker.name)
      if (silent === asked.on) return already(asked.on ? 'muted' : 'unmuted')
      return letter(asked.on ? 'Mute the video' : 'Unmute the video', 'm') ?? press('Mute', speaker.one)
    }
    case 'volume': {
      const [louderNow, steps] = [asked.by > 0, Math.abs(asked.by)]
      if (sound?.volume !== undefined || !mac) return system(louderNow ? 'Louder' : 'Quieter', louderNow ? 'volume-up' : 'volume-down', steps)
      // YouTube's arrows change the sound, 5% each, while its sound button has the keyboard.
      const speaker = own.get('m')
      if (speaker) return context.typing ? null : command(louderNow ? 'Louder' : 'Quieter', times(steps === 1 ? 2 : steps === 2 ? 3 : 8, keyAction(louderNow ? 'up' : 'down')), { focus: speaker.one.label })
      return playerApp ? menu(louderNow ? 'Louder' : 'Quieter', louderNow ? MENU.louder : MENU.quieter, steps) : null
    }
    case 'volume-to':
      return sound?.volume !== undefined ? system(`Volume ${asked.percent}%`, 'volume-to', asked.percent) : null
    case 'brightness':
      return mac ? system(asked.by > 0 ? 'Brighter' : 'Darker', asked.by > 0 ? 'brightness-up' : 'brightness-down', Math.abs(asked.by)) : null
    case 'back':
      return browser || FINDER.test(app) ? key('Go back', ...(mac ? [mod, '['] : ['alt', 'left'])) : null
    case 'scroll':
      return playerApp ? null : command(`Scroll ${asked.direction}`, [{ type: 'scroll', direction: asked.direction, amount: asked.amount }])
    case 'zoom':
      return browser || /preview|미리보기|プレビュー|预览|acrobat/i.test(app) || EDITOR.test(app) ? command(`Zoom ${asked.by > 0 ? 'in' : 'out'}`, times(Math.abs(asked.by), keyAction(mod, asked.by > 0 ? '=' : '-'))) : null
    case 'zoom-reset':
      return browser || EDITOR.test(app) ? key('Actual size', mod, '0') : null
    case 'reload':
      return browser ? key('Reload', mod, 'r') : null
    case 'new-tab':
      return browser ? key('New tab', mod, 't') : null
    case 'next-tab':
      return browser || FINDER.test(app) || EDITOR.test(app) ? key('Next tab', 'ctrl', 'tab') : null
    case 'previous-tab':
      return browser || FINDER.test(app) || EDITOR.test(app) ? key('Previous tab', 'ctrl', 'shift', 'tab') : null
    case 'last-tab':
      return browser ? key('Last tab', mod, '9') : null
    case 'tab':
      return browser ? key(`Tab ${asked.at}`, mod, String(asked.at)) : null
    case 'reopen-tab':
      return browser ? key('Reopen the closed tab', mod, 'shift', 't') : null
    case 'close-tab':
      return browser || EDITOR.test(app) || FINDER.test(app) ? key('Close the tab', mod, 'w') : null
    case 'bookmark':
      // Elsewhere a dialog asks where it goes, and the brain answers that.
      return browser && KEEPS_BOOKMARK_AT_ONCE.test(app) ? key('Bookmark', mod, 'd') : null
    case 'next-page':
    case 'previous-page': {
      const name = asked.ask === 'next-page' ? BUTTON.nextPage : BUTTON.previousPage
      const all = context.elements?.filter((one) => name.test(one.label.trim())) ?? []
      return browser && all.length === 1 && !inFront ? press(asked.ask === 'next-page' ? 'Next page' : 'Previous page', all[0]) : null
    }
    case 'new':
      return MAKES_NEW.test(app) ? key('New', mod, 'n') : null
    case 'new-folder':
      return FINDER.test(app) ? key('New folder', 'cmd', 'shift', 'n') : null
    case 'parent-folder':
      return FINDER.test(app) ? key('Enclosing folder', 'cmd', 'up') : null
    case 'icon-view':
    case 'list-view':
    case 'column-view':
      return FINDER.test(app) && !context.typing ? key('View', 'cmd', { 'icon-view': '1', 'list-view': '2', 'column-view': '3' }[asked.ask]) : null
    case 'quick-look':
      return FINDER.test(app) && !context.typing ? key('Quick Look', 'space') : null
    case 'copy-all':
      return command('Copy everything', [keyAction(mod, 'a'), keyAction(mod, 'c')])
    case 'copy':
      return key('Copy', mod, 'c')
    case 'paste':
      return key('Paste', mod, 'v')
    case 'save':
      return browser ? null : key('Save', mod, 's')
    case 'undo':
      return command('Undo', times(asked.times ?? 1, keyAction(mod, 'z')))
    case 'close-window':
      // A browser's window may hold many tabs.
      return browser ? null : key('Close the window', ...(mac ? [mod, 'w'] : ['alt', 'f4']))
    case 'minimize':
      return key('Minimize', ...(mac ? ['cmd', 'm'] : ['win', 'down']))
    case 'sidebar':
      return EDITOR.test(app) ? key('Sidebar', mod, 'b') : null
    case 'terminal':
      return EDITOR.test(app) ? key('Terminal', 'ctrl', '`') : null
    case 'commands':
      return EDITOR.test(app) ? key('Command palette', mod, 'shift', 'p') : null
    case 'comment-line':
      return EDITOR.test(app) ? key('Comment', mod, '/') : null
    case 'line':
      return EDITOR.test(app) ? command(`Line ${asked.at}`, [keyAction('ctrl', 'g'), { type: 'type', text: String(asked.at) }, keyAction('enter')]) : null
    case 'to-top':
    case 'to-bottom': {
      const top = asked.ask === 'to-top'
      return watching || playerApp ? null : key(top ? 'To the top' : 'To the bottom', ...(mac ? [mod, top ? 'up' : 'down'] : [mod, top ? 'home' : 'end']))
    }
    case 'item': {
      if (!browser || asked.of === 'file') return null
      const list = itemsHere(context)
      // The list of an ordinary page goes on below what is in view: which is its last, is not seen here.
      if (!list || (asked.at < 0 && !youtube)) return null
      const found = asked.at < 0 ? list.at(-1) : list[asked.at - 1]
      if (!youtube && asked.of !== 'any' && !OF_SOUND.test(context.leads?.to.get(found?.axHandle ?? '') ?? '')) return null
      return press(`Item ${asked.at}`, found)
    }
    case 'sort': {
      const inMenu = SORT_COMMANDS[asked.by]
      if (!browser) return inMenu ? submenu(`Sort by ${asked.by}`, SORT_MENU, inMenu) : null
      const all = context.elements?.filter((one) => SORT_NAMES[asked.by].test(one.label.trim())) ?? []
      const chosen = all.length === 1 ? all[0] : undefined
      return chosen?.on === true ? already('so') : press(`Sort by ${asked.by}`, chosen)
    }
    case 'cart': {
      const all = context.elements?.filter((one) => CART.test(one.label.trim())) ?? []
      return browser && all.length === 1 ? press('Cart', all[0]) : null
    }
    case 'comments': {
      const all = context.elements?.filter((one) => /link|button/i.test(one.role ?? '') && COMMENTS.test(one.label.trim())) ?? []
      if (browser && !inFront) return all.length === 1 ? press('Comments', all[0]) : null
      // Under the player, a screen further down.
      return watching ? command('Down to the comments', [{ type: 'scroll', direction: 'down', amount: 8 }]) : null
    }
    case 'bigger':
      if (watching) return own.get('f') && LEAVES_FULL.test(own.get('f')!.name) ? already('full') : letter('Full screen', 'f')
      return browser || /preview|미리보기|プレビュー|预览|acrobat/i.test(app) || EDITOR.test(app) ? command('Zoom in', times(2, keyAction(mod, '='))) : null
    case 'shuffle': {
      if (!playerApp) return null
      const box = listed(SHUFFLE, /checkbox|button/i)
      if (box?.on !== undefined) return box.on === asked.on ? already('so') : press(asked.on ? 'Shuffle' : 'No shuffle', box)
      return submenu(asked.on ? 'Shuffle' : 'No shuffle', SHUFFLE, asked.on ? SWITCHED.on : SWITCHED.off)
    }
    case 'repeat':
      return playerApp ? submenu('Repeat', REPEAT, SWITCHED[asked.what]) : null
    case 'lyrics':
      return playerApp ? menu('Lyrics', asked.on ? LYRICS.show : LYRICS.hide) : null
    case 'reply':
      return MAIL.test(app) ? (press('Reply', listed(MAILS.reply, button)) ?? key('Reply', mod, 'r')) : null
    case 'reply-all':
      return MAIL.test(app) ? (press('Reply all', listed(MAILS.replyAll, button)) ?? key('Reply all', mod, 'shift', 'r')) : null
    case 'forward':
      return MAIL.test(app) ? (press('Forward', listed(MAILS.forward, button)) ?? key('Forward', mod, 'shift', 'f')) : null
    case 'archive':
      return MAIL.test(app) ? (press('Archive', listed(MAILS.archive, button)) ?? (mac ? key('Archive', 'ctrl', 'cmd', 'a') : null)) : null
    case 'mark-unread':
      return MAIL.test(app) ? key('Unread', mod, 'shift', 'u') : null
    case 'next-message':
      return MAIL.test(app) && !context.typing ? key('Next message', 'down') : null
    case 'next-unread':
      return /^slack$/i.test(app) ? key('Next unread', 'alt', 'shift', 'down') : null
    case 'new-message':
      return MAIL.test(app) || /^slack$/i.test(app) ? key('New message', mod, 'n') : null
    case 'unreads':
      return /^slack$/i.test(app) ? key('All unreads', mod, 'shift', 'a') : null
    case 'format':
      return browser || FINDER.test(app) || EDITOR.test(app) ? null : key(asked.as, mod, { bold: 'b', italic: 'i', underline: 'u' }[asked.as])
    case 'cursor':
      return context.typing ? key(`Cursor to the ${asked.to}`, ...(mac ? [mod, asked.to === 'end' ? 'down' : 'up'] : [mod, asked.to])) : null
    case 'folder':
      return mac && FINDER.test(app) ? key(`Folder ${asked.name}`, ...FOLDER_KEYS[asked.name]) : null
    case 'search-box': {
      const fields = context.elements?.filter((one) => /text\s*field|search\s*field|combo\s*box/i.test(one.role ?? '')) ?? []
      const named = fields.filter((one) => /검색|search|検索|搜索|搜尋|खोज/i.test(one.label))
      return press('Search box', (named.length > 0 ? named : fields).length === 1 ? (named[0] ?? fields[0]) : undefined)
    }
    case 'rename':
      return FINDER.test(app) && !context.typing ? key('Rename', 'enter') : null
    case 'redo':
      return key('Redo', mod, 'shift', 'z')
    case 'select-all':
      return key('Select all', mod, 'a')
    case 'new-window':
      return browser || FINDER.test(app) ? key('New window', mod, 'n') : null
    case 'duplicate':
      return FINDER.test(app) && !context.typing ? key('Duplicate', 'cmd', 'd') : null
    case 'compress': {
      return FINDER.test(app) ? menu('Compress', /^(?:압축|compress|圧縮|压缩|壓縮|कंप्रेस)/i) : null
    }
    // It asks before it does it, as every deletion does; nothing chosen, and the command is greyed out.
    case 'trash':
      return FINDER.test(app) ? menu('To the Trash', /^(?:휴지통으로 이동|move to (?:the )?(?:trash|bin)|ゴミ箱に入れる|移到废纸篓|移至废纸篓|丟到垃圾桶|(?:ट्रैश|रद्दी) में (?:डालें|भेजें|ले जाएँ))/i) : MAIL.test(app) && !context.typing ? menu('Delete', /^(?:삭제|delete|削除|删除|刪除|हटाएँ|हटाएं)$/i) : null
    case 'print':
      return browser ? key('Print', mod, 'p') : menu('Print', /^(?:프린트|인쇄|print|プリント|打印|列印|प्रिंट)(?:\s?(?:करें))?(?:…|\.\.\.)?$/i)
    case 'copy-link':
      // Out of the address bar again, and the page has the keys as before.
      return browser && mac && !context.typing ? command('Copy the link', [keyAction(mod, 'l'), keyAction(mod, 'c'), keyAction('escape'), keyAction('escape')]) : null
    case 'flag':
      return mac && MAIL.test(app) ? key('Flag', mod, 'shift', 'l') : null
    case 'junk':
      return mac && MAIL.test(app) ? key('To the junk', mod, 'shift', 'j') : null
    case 'heading':
      return mac && NOTES.test(app) ? key('Heading', mod, 'shift', 'h') : null
    case 'checklist':
      return mac && NOTES.test(app) ? key('Checklist', mod, 'shift', 'l') : null
    case 'format-document':
      return EDITOR.test(app) ? key('Format', 'shift', 'alt', 'f') : null
    case 'direct-messages':
      return /^slack$/i.test(app) ? key('Direct messages', mod, 'shift', 'k') : null
    case 'pane': {
      const rows = SETTINGS.test(app) ? (context.elements ?? []).filter((one) => PANES[asked.name].test(one.label.trim())) : []
      return rows.length === 1 ? press('Settings', rows[0]) : null
    }
    case 'app':
      return context.hasApp?.(asked.name) ? command(`Open ${asked.name}`, [{ type: 'open-app', app: asked.name }]) : null
  }
  return null
}
