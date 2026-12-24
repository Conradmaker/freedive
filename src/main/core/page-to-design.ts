import { SITE_NAMES } from './known-names'

// "피그마에 네이버 메인페이지 클론해서 프레임 만들어줘": Freedive reads the page itself and pastes it as layers (`page-copy.ts`), so
// the brain neither redraws it from a screenshot nor writes a word of it (TASK-85).

const DESIGN = /figma|피그마|フィグマ|फिग्मा|\bsketch\b|penpot/i
const COPY = /클론|복제|똑같이|그대로|따라\s*(?:그려|만들)|옮겨|카피|\b(?:clone|copy|recreate|replicate|reproduce|rebuild|import)\b|クローン|複製|そっくり|再現|克隆|复制|照着|क्लोन|कॉपी/i
const PAGE = /페이지|사이트|홈\s*화면|메인|화면|웹|\b(?:page|site|website|homepage|home\s*page|front\s*page|landing)\b|ページ|サイト|页面|网站|首页|主页|पेज|साइट|वेबसाइट/i
const ADDRESS = /\bhttps:\/\/[^\s"'<>]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|kr|jp|cn|in|ai|co|me|so|xyz)\b(?:\/[^\s"'<>]*)?/i

const plain = (text: string): string => text.toLowerCase().replace(/\s+/g, '')

/** The page to copy into a design app, by the user's own words; undefined for anything else. */
export function pageToCopy(said: string): string | undefined {
  if (!DESIGN.test(said) || !COPY.test(said)) return undefined
  const address = ADDRESS.exec(said.replace(/\bfigma\.com\S*/gi, ''))?.[0]
  if (address) return /^https:/i.test(address) ? address : `https://${address}`
  if (!PAGE.test(said)) return undefined
  const words = plain(said)
  // The longest name said: "네이버지도" is not "네이버".
  const named = SITE_NAMES.flatMap(({ url, names }) => names.filter((name) => name.length > 1 && !DESIGN.test(name) && words.includes(name)).map((name) => ({ url, name }))).sort((a, b) => b.name.length - a.name.length)[0]
  return named?.url
}

export const designApp = (said: string): 'Figma' | 'Sketch' | 'Penpot' | undefined => (/figma|피그마|フィグマ|फिग्मा/i.test(said) ? 'Figma' : /\bsketch\b/i.test(said) ? 'Sketch' : /penpot/i.test(said) ? 'Penpot' : undefined)

const DRAWS = /그려|디자인\s*(?:해|좀|하나)|만들어|짜\s*줘|\b(?:design|draw|make|create|mock\s*up|lay\s*out)\b|デザイン|描いて|作って|设计|画[一个]|做[一个]|डिज़ाइन|बना/i
const THING =
  /화면|페이지|버튼|카드|아이콘|로고|배너|포스터|목업|와이어프레임|레이아웃|썸네일|모달|대시보드|\b(?:screen|page|button|card|icon|logo|banner|poster|mock-?up|wireframe|layout|thumbnail|modal|dashboard|form)s?\b|画面|ページ|ボタン|カード|ロゴ|界面|页面|按钮|卡片|图标|海报|स्क्रीन|पेज|बटन|कार्ड/i
/** Something that is there already: changed in place, not drawn anew beside it. */
const THERE = /있는\s|안에|위에|옆에|추가|선택한|이\s*(?:프레임|버튼|레이어|화면|카드)|\b(?:existing|selected|inside|add|this)\b|この|選択|这个|选中|इस\s/i

/** "피그마에 로그인 화면 하나 디자인해줘": drawn whole and pasted, where tool by tool took eleven replies and left nothing (gemma4:31b, TASK-85). */
export const designToDraw = (said: string): boolean => DESIGN.test(said) && DRAWS.test(said) && THING.test(said) && !THERE.test(said) && !HOW.test(said) && pageToCopy(said) === undefined
const HOW = /방법|하는\s*법|어떻게|\bhow\s+(?:to|do)\b|やり方|怎么|कैसे/i

export const DRAW_NOTE =
  "Draw it in one go. With an empty design file open in front (make a new one if a list of files or a start page shows), write one action: {\"type\":\"type\",\"text\":\"<svg …>…</svg>\"}. It is pasted into the file and becomes a frame with every shape and word as a layer of its own. Click no drawing tool. All on one line, single quotes in the tags: <svg xmlns='http://www.w3.org/2000/svg' width height viewBox> in pixels (a phone screen is 390 by 844), first a <rect> of the whole size as the background, then <rect rx>, <circle>, <line>, <path>, and <text x y font-family='Inter' font-size font-weight fill text-anchor> for every word, y at its baseline. Even margins, clear sizes, one accent colour, under 3,500 characters. Every word of the design is in the language of the request, as a real product would say it, and what stands on one line together is one <text>. Then done."
export const DRAWN_NOTE = 'The drawing was pasted. If its frame is in the design file, reply with done. If the file is still empty, bring it to the front, press escape and type the drawing once more.'

/** What stands for the drawing in the reply, on the card and in the log. */
const PLACE = /^\s*<svg\s+from=["'](https:\/\/[^"'\s]+)["']\s*(?:\/>|>\s*<\/svg>)\s*$/i
export const copyWanted = (text: string): string | undefined => PLACE.exec(text)?.[1]

export const copyNote = (url: string, pasted: boolean): string =>
  pasted
    ? `The copy of ${url} was pasted. If its frame is in the design file, the request is done: reply with done. If the design file is still empty, bring that file to the front, press escape, and type {"type":"type","text":"<svg from=\\"${url}\\"/>"} once more.`
    : `Freedive has a copy of ${url} ready as a drawing: frame, words, pictures and boxes as layers. Do not open that page, and draw nothing yourself, no frame either. With an empty design file open in the design app (make a new one if a list of files or a start page shows), write one action: {"type":"type","text":"<svg from=\\"${url}\\"/>"}. It pastes the whole page as a frame, wherever the pointer is.`
