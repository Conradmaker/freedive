import type { ScreenElement } from './element-table'

// "첫 번째 거", "the third one": which things on a page are its list, and in which order. Told by where the links lead: the items
// of a list all have one kind of address (/watch?v=…, /products/…, /questions/…), a menu's and a filter's have another, and
// what is paid for leads through a counter. Read off 20 real pages (2026-12-26), then tried on others not seen before.

type Listed = Pick<ScreenElement, 'label' | 'x' | 'y'> & Partial<Pick<ScreenElement, 'role' | 'whole' | 'width' | 'height' | 'inPage' | 'axHandle'>>

/** A link of the page, in view or not. Never shown, sent or kept. */
export interface PageLink { handle: string; to: string; label: string }
/** Where the links on the page in front lead, by handle, and the page's own address. Never shown, sent or kept. */
export interface Leads {
  page?: string
  to: ReadonlyMap<string, string>
  /** On YouTube's results: whether anything found for these words is there yet, in view or not. */
  found?: boolean
}

/** The way to what is paid for goes through somebody who counts it. */
const COUNTED =
  /googleadservices|doubleclick|adservice|adoffice|adclick|adnxs|criteo|taboola|outbrain|dable\.io|\bad(?:cr|er)\.naver\.|\/(?:aclk|pagead|sspa)\/?|\/redirect_rpp|\/bid\/click|powershopping|[?&](?:clickdata|adurl|ad_id|adid)=/i
/** "스폰서 광고 - …", "[PR] …", "Sponsored". */
const PAID = /^[[(【]?\s*(?:스폰서|광고|sponsored|ad\b|promoted|スポンサー|広告|PR\b|赞助|推广|广告|贊助|廣告|प्रायोजित|विज्ञापन)/i
/** What a page is looked through with: another value there is another list, not a thing on it. */
const LOOKS_FOR = /^(?:q|k|s|p|wd|kw|kwd|key|keyword|keywords|query|search|searchword|searchkeyword|search_query|search_text|term|text|word|nkw|sc|cat|category|tab|sort|order|page|lang|type|filter)$/i
/** Pages whose results stand between answers, maps and paid ones: which is the first there, is for eyes. */
const SEARCH_ENGINE = /^https?:\/\/(?:www\.|m\.)?(?:google\.[a-z.]+\/search|bing\.com\/search|duckduckgo\.com\/|search\.naver\.com|search\.daum\.net|search\.yahoo\.[a-z.]+|baidu\.com\/s|yandex\.[a-z.]+\/search)/i

/** A number, a code or a title in an address, where other pages of the kind have another. */
const names = (part: string): boolean =>
  !part.includes('=') &&
  ((/\d/.test(part) && part.length >= 3 && !/^v\d$/i.test(part)) || part.length >= 24 || (part.match(/[-_]/g)?.length ?? 0) >= 3 || /[^\x20-\x7e]/.test(part))
/** The key of one thing, whatever its value looks like: watch?v=aqz-KE-bpKQ. */
const OF_ONE = /^(?:v|id|no|idx|seq|code|[a-z]{0,8}_?(?:id|no|idx|seq|code))$/i

const decoded = (part: string): string => {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}
const site = (host: string): string => {
  const parts = host.toLowerCase().split('.')
  const two = parts.length > 2 && /^(?:co|com|or|ne|go|ac|net|org|gov|edu)$/.test(parts.at(-2)!) && parts.at(-1)!.length === 2
  return parts.slice(two ? -3 : -2).join('.')
}

interface Address { host: string; parts: string[]; query: Array<[string, string]> }
function read(address: string | undefined): Address | undefined {
  if (!address || !/^https?:/i.test(address)) return undefined
  try {
    const url = new URL(address)
    return { host: url.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, ''), parts: url.pathname.split('/').filter(Boolean).map(decoded), query: [...url.searchParams] }
  } catch {
    return undefined
  }
}

/** What was looked for, in the address of its results: all there with the same words are these results again, filtered or in another order. */
const WORDS = /^(?:q|k|s|kwd|keyword|query|search|search_query|searchword|searchkeyword|wd|word|term|text)$/i

/** Which kind of page a link leads to, and which one of them. `loose`: told by nothing in the address but how many parts it has. */
interface Kind { family: string; one: string; loose?: boolean }
function kindOf(to: Address, page: Address | undefined): Kind | undefined {
  const own = page !== undefined && site(to.host) === site(page.host)
  const path = `/${to.parts.join('/')}`
  // What the page's own address says as well (id=dcbest, the board) is not which one of them it is.
  const said = to.query.filter(([key, value]) => value.length >= 3 && value.length <= 80 && !page?.query.some(([other, same]) => other === key && same === value))
  const id = said.find(([key]) => OF_ONE.test(key)) ?? said.find(([key, value]) => !LOOKS_FOR.test(key) && names(value))
  if (page && own) {
    if (!to.parts.some(names) && to.query.some(([key, value]) => WORDS.test(key) && page.query.some(([other, looked]) => WORDS.test(other) && looked === value))) return undefined
    const here = `/${page.parts.join('/')}`
    // The page itself with something else chosen on it; and what is below the page of one thing or one search is more about that.
    if (to.host === page.host && path === here && (!id || to.query.some(([key]) => WORDS.test(key)))) return undefined
    // Not so below a board's number: those are its posts.
    if (to.host === page.host && page.parts.length > 0 && path.startsWith(`${here}/`) && names(page.parts.at(-1)!) && !/^\d+$/.test(page.parts.at(-1)!)) return undefined
  }
  if (!own) return to.parts.length > 0 || id ? { family: 'elsewhere', one: `${to.host}${path}${id ? `?${id[1]}` : ''}` } : undefined
  // What came out on a day is an article, whatever its part of the paper: /2026/12/25/a-title, /tecnologia/2026-12-26/a-title.
  if (/\/(?:19|20)\d\d[/-]?(?:0?[1-9]|1[0-2])(?:[/-]?[0-3]?\d)?\/[^/]{6,}/.test(path)) return { family: `${site(to.host)}/dated`, one: `${to.host}${path}` }
  // The word before the number says what it is: /products/123, /a-slug/dp/B0…, /mnews/article/001/0015.
  const at = to.parts.findIndex((part, index) => index > 0 && names(part) && !names(to.parts[index - 1]!) && to.parts[index - 1]!.length > 0)
  if (at > 0) return { family: `${to.host}/${to.parts[at - 1]}/*`, one: `${to.host}/${to.parts.slice(at - 1).filter((part) => names(part)).slice(0, 3).join('/')}`, ...(to.parts.length === 2 ? { loose: true } : {}) }
  // /133613910?sid=…: the number in the path is the thing's own.
  if (id && !names(to.parts[0] ?? '')) return { family: `${to.host}${path}?${id[0]}`, one: `${to.host}${path}?${id[0]}=${id[1]}` }
  // One word is a part of the site: /news, /pricing.
  if (to.parts.length < 2 && !names(to.parts[0] ?? '')) return undefined
  return { family: names(to.parts[0]!) ? `/+${to.parts.length}` : `${to.host}/${to.parts[0]}/+`, one: `${to.host}${path}`, loose: true }
}

/** `of`: which thing it leads to; `family`: what kind of page that is. */
interface Box<T> { left: number; top: number; right: number; bottom: number; links: T[]; of: string; family: string }
const boxOf = <T extends Listed>(one: T, kind?: Kind): Box<T> => {
  const [width, height] = [one.width ?? 0, one.height ?? 0]
  return { left: one.x - width / 2, top: one.y - height / 2, right: one.x + width / 2, bottom: one.y + height / 2, links: [one], of: kind?.one ?? '', family: kind?.family ?? '' }
}
const together = <T>(a: Box<T>, b: Box<T>): Box<T> => ({
  ...a,
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
  links: [...a.links, ...b.links]
})
const about = (a: number, b: number, within = 5): boolean => Math.abs(a - b) <= within
const wide = (one: Box<unknown>): number => one.right - one.left
const tall = (one: Box<unknown>): number => one.bottom - one.top
const area = (one: Box<unknown>): number => Math.max(1, wide(one)) * Math.max(1, tall(one))
/** What Chrome says for a picture without a description. */
const NO_NAME = /missing image descriptions?|이미지 설명을 확인|画像の説明を|图片说明|圖片說明|descripciones? de (?:la |las )?im[aá]gen/i
const nameOf = (one: Listed): string => {
  const name = (one.whole ?? one.label).trim()
  return name.length < 90 && NO_NAME.test(name) ? '' : name
}
const middle = (all: readonly number[]): number => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0

/** Under each other from one edge, or beside each other in one line and one size. Cards of one make are a list wherever they lead. */
const inOneList = (a: Box<unknown>, b: Box<unknown>): boolean =>
  a.family === b.family
    ? about(a.left, b.left) || (about(a.top, b.top) && about(wide(a), wide(b), 8))
    : (about(a.left, b.left, 2) && about(wide(a), wide(b), 3) && wide(a) >= 100) || (about(a.top, b.top, 2) && about(wide(a), wide(b), 3) && about(tall(a), tall(b), 3) && wide(a) >= 60)

/** A picture, a title and "12 comments" that lead to one page are one thing, where they stand together. */
function united<T extends Listed>(all: ReadonlyArray<Box<T>>): Box<T>[] {
  const things: Box<T>[] = []
  // The large ones first: the rest of a card lies on or right beside its picture.
  for (const next of [...all].sort((a, b) => area(b) - area(a))) {
    const at = things.findIndex((one) => one.of === next.of && Math.max(one.left, next.left) - Math.min(one.right, next.right) <= 15 && Math.max(one.top, next.top) - Math.min(one.bottom, next.bottom) <= 60)
    if (at < 0) things.push(next)
    else things[at] = together(things[at]!, next)
  }
  return things
}

function lists<T>(boxes: readonly Box<T>[]): Box<T>[][] {
  const groups: Box<T>[][] = []
  const left = [...boxes]
  while (left.length > 0) {
    const group = [left.shift()!]
    for (let grew = true; grew; ) {
      grew = false
      for (let at = left.length - 1; at >= 0; at -= 1) {
        if (!group.some((one) => inOneList(one, left[at]!))) continue
        group.push(...left.splice(at, 1))
        grew = true
      }
    }
    // The colors of a thing and "8,080 ratings" lead to its kind of page too.
    const least = Math.max(middle(group.map(area)), Math.max(...group.map(area)) * 0.5) * 0.12
    groups.push(group.filter((one) => area(one) >= least))
  }
  return groups
}

/** Line by line, from the left: what stands beside something belongs to its line. */
function inOrder<T>(boxes: readonly Box<T>[]): Box<T>[] {
  const rows: Box<T>[][] = []
  for (const one of [...boxes].sort((a, b) => a.top - b.top || a.left - b.left)) {
    const row = rows.at(-1)
    if (row && one.top < row[0]!.top + Math.min(tall(row[0]!), tall(one)) * 0.6 && row.every((other) => one.left >= other.right - 5 || one.right <= other.left + 5)) row.push(one)
    else rows.push([one])
  }
  return rows.flatMap((row) => row.sort((a, b) => a.left - b.left))
}

/** How much there is to read in one of them, up to a line of it. */
const lettersIn = <T extends Listed>(list: readonly Box<T>[]): number => Math.max(10, Math.min(40, list.reduce((sum, one) => sum + nameOf(named(one)).length, 0) / list.length))
/** Low things in one line, or short words: the parts of the site, or tags. */
const isMenu = <T extends Listed>(list: readonly Box<T>[]): boolean => {
  const line = list.every((one) => about(one.top, list[0]!.top, 12))
  return list.every((one) => tall(one) < 80 && (line || (lettersIn(list) <= 10 && wide(one) < 120))) || (line && lettersIn(list) <= 10 && list.every((one) => tall(one) < 120))
}
/** A narrow column on the right is what else there is. */
const atTheSide = (list: readonly Box<unknown>[]): boolean => {
  const [left, right] = [Math.min(...list.map((one) => one.left)), Math.max(...list.map((one) => one.right))]
  return left > 620 && right - left < 330
}
const isColumn = (list: readonly Box<unknown>[]): boolean => list.every((one) => about(one.left, list[0]!.left))
const stepOf = (list: readonly Box<unknown>[]): number => middle(list.slice(1).map((one, at) => one.top - list[at]!.top))

/** The link that carries the name: the longest of them, or the one whose name that says over ("서울역", "서울역의 섬네일"). */
function named<T extends Listed>(box: Box<T>): T {
  const longest = box.links.reduce((a, b) => (nameOf(b).length > nameOf(a).length ? b : a))
  return box.links.find((one) => one !== longest && nameOf(one).length >= 2 && nameOf(longest).startsWith(nameOf(one)) && nameOf(one).length >= nameOf(longest).length * 0.4) ?? longest
}
/** What stands on the page twice is counted where it stands first. */
const once = <T>(list: readonly Box<T>[]): Box<T>[] => list.filter((one, at) => list.findIndex((other) => other.of === one.of) === at)

/**
 * A column with a hole in it has something there that leads elsewhere ("Ask HN" among the stories): it counts. Where nothing is
 * found for the hole the count ends before it.
 */
function withoutHoles<T extends Listed>(list: Box<T>[], all: readonly Box<T>[]): Box<T>[] {
  if (list.length < 4 || !isColumn(list)) return list
  const [step, height] = [stepOf(list), middle(list.map(tall))]
  const whole = [list[0]!]
  for (const next of list.slice(1)) {
    for (;;) {
      const last = whole.at(-1)!
      if (next.top - last.top < step * 1.6) break
      const there = all.find((one) => about(one.left, last.left, 2) && about(tall(one), height, 4) && about(one.top, last.top + step, step * 0.2))
      if (!there) return whole
      whole.push(there)
    }
    whole.push(next)
  }
  return whole
}

/** How many of them can be counted: up to where something as large stands that is not one of them, and none beside something larger. */
function sure<T extends Listed>(list: Box<T>[], others: readonly Box<T>[]): number {
  const column = isColumn(list)
  const step = column ? stepOf(list) : middle(list.map(tall))
  const usual = column ? Math.max(...list.map(wide)) * step : middle(list.map(area))
  const [from, to] = [list[0]!.top - step * 0.5, Math.max(...list.map((one) => one.bottom))]
  const strange = others.filter((one) => one.bottom > from && one.top < to && nameOf(named(one)).length >= 10 && !list.some((own) => own.of === one.of))
  if (strange.some((one) => area(one) >= usual)) return 0
  const near = strange.filter((one) => area(one) >= usual * 0.3)
  if (near.length === 0) return list.length
  const all = inOrder([...list, ...near])
  return all.findIndex((one) => near.includes(one))
}

const LINK = /^(?:ax)?link$/i
/** How many there have to be before it is a list. */
const FEWEST = 3
/** Smaller than this on a page of 1000 x 1000, with what there is to read in it, it is a box at the edge. */
const LEAST = 500_000
/** A post that is there for everybody to read first is not "the first one". */
const NOTICE = /^(?:이벤트\s*)?(?:공지(?:사항)?|필독|고정)$|^(?:notice|pinned|sticky)$|^(?:お知らせ|固定)$|^(?:公告|置顶)$/i

const YOUTUBE = /(?:^|\.)youtube\.com$/
/** What was looked for stands in the address of all that YouTube found for it (pp=): two bytes, how long it is, and the words. */
function wordsIn(to: string): string | undefined {
  const mark = /[?&]pp=([^&#]+)/.exec(to)?.[1]
  const bytes = mark ? Buffer.from(mark.replace(/%[0-9a-f]{2}/gi, (one) => String.fromCharCode(parseInt(one.slice(1), 16))), 'base64url') : undefined
  if (!bytes || bytes[0] !== 0xca || bytes[1] !== 0x05) return undefined
  const from = bytes[2]! < 128 ? 3 : 4
  return bytes.subarray(from, from + (from === 3 ? bytes[2]! : (bytes[2]! & 127) + bytes[3]! * 128)).toString('utf8')
}
const plainly = (words: string): string => words.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()
/**
 * Which videos were found for what is looked for on this page. An advertisement has no such words, and what is left of the page before
 * has others: it stays for 0.8 s under the new address. Undefined on any other page than YouTube's results.
 */
function foundOn(leads: Leads): ((to: string) => boolean) | undefined {
  const page = leads.page && /youtube\.com\/results\?/.test(leads.page) ? read(leads.page) : undefined
  const words = page?.query.find(([name]) => name === 'search_query')?.[1]
  return words ? (to) => plainly(wordsIn(to) ?? '') === plainly(words) : undefined
}
/** Whether anything found for it is on the page yet, in view or not; undefined on any other page than YouTube's results. */
export function foundYet(leads: Leads, all: Iterable<string>): boolean | undefined {
  const found = foundOn(leads)
  return found && [...all].some(found)
}
/** The videos that are none of what was found; a mix has no words, and is one of them as soon as others are there. */
function notFound(leads: Leads, all: Iterable<string>): (to: string) => boolean {
  const found = foundOn(leads)
  const there = found && (leads.found ?? [...all].some(found))
  return (to) => found !== undefined && /\/watch\?/.test(to) && !(there && (found(to) || /[?&]list=/.test(to)))
}

/** Which one of its list a thing is, wherever the page has been moved to. */
const keyIn = (to: string, leads: Leads): string => {
  const address = read(to)
  return (address && kindOf(address, read(leads.page))?.one) || to
}
const keyOf = (one: Listed, leads: Leads): string => keyIn(leads.to.get(one.axHandle ?? '') ?? '', leads)

/** A list as far as it was counted: the keys of its things in order, and the thing itself where it is in view. */
export interface Counted<T> { keys: string[]; shown: Array<T | undefined> }
/** What was counted before the page was moved on. `joined`: by less than a window, on a page whose things are all told: none was jumped over. */
export interface Passed { keys: readonly string[]; joined?: boolean }

/**
 * "세 번째 거" with two in view: the page is moved on, and those that came up are counted after those counted before. Undefined
 * when nothing is left in view of what was counted, or something stands between them now: how many there are is not sure then.
 */
export function countedOn<T extends Listed>(elements: readonly T[] | null | undefined, leads: Leads | undefined, { keys: before, joined }: Passed = { keys: [] }): Counted<T> | undefined {
  const items = pageItems(elements, leads)
  if (!leads || !items) return undefined
  const keys = items.map((one) => keyOf(one, leads))
  if (before.length === 0) return { keys, shown: items }
  const last = keys.findLastIndex((key) => before.includes(key))
  const [first, end] = [before.indexOf(keys[0]!), last < 0 ? -1 : before.indexOf(keys[last]!)]
  // A shelf of something else filled the window in between.
  if (last < 0 && joined) return { keys: [...before, ...keys], shown: [...before.map(() => undefined), ...items] }
  if (last < 0 || keys.slice(0, last + 1).some((key, at) => before[first + at] !== key)) return undefined
  if (last < keys.length - 1 && end !== before.length - 1) return undefined
  const all = [...before, ...keys.slice(last + 1)]
  return { keys: all, shown: all.map((key) => items[keys.indexOf(key)]) }
}

/** "freenet.org" beside a story is where it stands, not what it is called. */
const WHERE_IT_IS = /^\s*(?:https?:\/\/|www\.)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?\s*$/i
/**
 * "The fried rice one": the one thing in view that is called so, wherever on it that is written. Of several the one that is of the
 * page's list (`items`), for a menu and a tag say the same words; `at` is its number in that list, 0 for none. Undefined when there is
 * none, or still more than one.
 */
export function thingCalled<T extends Listed>(isCalledSo: (name: string, listed: boolean) => boolean, elements: readonly T[] | null | undefined, leads: Leads | undefined, items: ReadonlyArray<Listed | undefined> = []): { one: T; at: number } | undefined {
  const things = new Map<string, T>()
  const list = leads ? items.map((one) => one && keyOf(one, leads)) : []
  for (const one of elements ?? []) {
    const [to, name] = [leads?.to.get(one.axHandle ?? ''), one.whole ?? one.label]
    if (!to || !leads || one.inPage === false || WHERE_IT_IS.test(name)) continue
    const key = keyIn(to, leads)
    if (!isCalledSo(name, list.includes(key))) continue
    if (!things.has(key)) things.set(key, one)
  }
  const named = [...things.keys()]
  const [key, ...more] = named.length > 1 ? named.filter((one) => list.includes(one)) : named
  return key !== undefined && more.length === 0 ? { one: things.get(key)!, at: list.indexOf(key) + 1 } : undefined
}

/** One thing of the page with all of its links: a mix is "Mix" and "Related playlist - Coldplay". */
export interface ThingThere { links: PageLink[]; at: number }
/** The things of one kind on the whole page, in the order the page itself has them; on YouTube its videos, without what is paid for. */
function thingsThere(all: readonly PageLink[], leads: Leads, family: string): ThingThere[] {
  const page = read(leads.page)
  const youtube = page !== undefined && YOUTUBE.test(page.host)
  const [counter, paid] = [(place: number): boolean => COUNTED.test(all[place]?.to ?? ''), notFound({ ...leads, found: undefined }, all.map((link) => link.to))]
  const things = new Map<string, ThingThere>()
  all.forEach((link, place) => {
    const address = read(link.to)
    const kind = address && kindOf(address, page)
    // The button of an advertisement stands between what is counted before and after it.
    if (!kind || kind.family !== family || (youtube && (paid(link.to) || (counter(place - 1) && counter(place + 1))))) return
    const of = /[?&]list=([^&]+)/.exec(link.to)?.[1] ?? kind.one
    const same = things.get(of)
    if (same) same.links.push(link)
    else things.set(of, { links: [link], at: place })
  })
  return [...things.values()]
}
export const videosThere = (all: readonly PageLink[], leads: Leads): ThingThere[] => thingsThere(all, leads, 'youtube.com/watch?v')
export const titleOf = ({ links }: ThingThere): string => links.reduce((most, { label }) => (label.length > most.length ? label : most), '')

/**
 * "다섯 번째 거" with two in view: which one that is, by the page's own order of its links, counted from those in view. Undefined where
 * these are of more than one kind, do not stand one after the other there, or something paid for comes before the one asked for.
 * On YouTube none need be in view: what is no video there is known.
 */
export function itemBelow(count: Counted<Listed> | undefined, all: readonly PageLink[], leads: Leads, at: number): { keys: string[]; link: PageLink } | undefined {
  const page = read(leads.page)
  const youtube = page ? YOUTUBE.test(page.host) : false
  if (!page || (!count && !youtube)) return undefined
  const { keys: known, shown } = count ?? { keys: [], shown: [] }
  const from = Math.max(0, shown.findIndex((one) => one !== undefined))
  const seen = shown.flatMap((one, index) => (one ? [{ index, address: read(leads.to.get(one.axHandle ?? '') ?? '') }] : []))
  const families = new Set(count ? seen.map(({ address }) => (address && kindOf(address, page)?.family) || '') : [`${page.host}/watch?v`])
  const [family] = families
  if (families.size !== 1 || !family || family === 'elsewhere' || family.startsWith('/')) return undefined
  const things = thingsThere(all, leads, family)
  const keys = things.map(({ links }) => keyIn(links[0]!.to, leads))
  const first = count ? keys.indexOf(known[from]!) : 0
  const wanted = first + at - 1 - from
  if (first < 0 || !things[wanted] || seen.some(({ index }, step) => index !== from + step || keys[first + step] !== known[index])) return undefined
  if (!youtube && all.slice(things[first + seen.length - 1]!.at, things[wanted]!.at).some((link) => COUNTED.test(link.to) || PAID.test(link.label))) return undefined
  return { keys: [...known.slice(0, from), ...keys.slice(first)], link: youtube ? things[wanted]!.links[0]! : named({ links: things[wanted]!.links } as unknown as Box<PageLink & Listed>) }
}

/** The things of the list a page is there for, in reading order, each as the link that carries its name; undefined when it is not clear. */
export function pageItems<T extends Listed>(elements: readonly T[] | null | undefined, leads: Leads | undefined): T[] | undefined {
  if (!leads || !elements || (leads.page && SEARCH_ENGINE.test(leads.page))) return undefined
  const page = read(leads.page)
  const notices = elements.filter((one) => /row|cell/i.test(one.role ?? '') && NOTICE.test(one.label.trim())).map((one) => boxOf(one))
  const paid: Array<Box<T>> = []
  const found: Array<{ one: T; kind: Kind }> = []
  const other = notFound(leads, leads.to.values())
  for (const one of elements) {
    const to = one.axHandle ? leads.to.get(one.axHandle) : undefined
    if (!to || other(to) || !LINK.test(one.role ?? '') || one.inPage === false || !((one.width ?? 0) > 0 && (one.height ?? 0) > 0)) continue
    if (notices.some((row) => one.y > row.top && one.y < row.bottom)) continue
    const address = read(to)
    const kind = address && kindOf(address, page)
    if (COUNTED.test(to) || PAID.test(nameOf(one))) paid.push(boxOf(one))
    else if (kind) found.push({ one, kind })
  }
  const youtube = page ? YOUTUBE.test(page.host) : false
  // The button in an advertisement leads to a video as well.
  const kinds = found.filter(({ one }) => !paid.some((ad) => one.y > ad.top - 2 && one.y < ad.bottom + 2 && (youtube || (one.x > ad.left && one.x < ad.right))))
  if (youtube) {
    // A mix, its songs below it and the button that plays it have one list in their addresses: they are one thing.
    const listOf = (one: T): string | undefined => /[?&]list=([^&]+)/.exec(leads.to.get(one.axHandle!)!)?.[1]
    const videos = kinds.filter(({ kind }) => /\/watch\?v$/.test(kind.family)).map(({ one, kind }) => ({ ...boxOf(one, kind), of: listOf(one) ?? kind.one }))
    return videos.length > 0 ? once(inOrder(videos)).map(named) : undefined
  }
  // /electron/electron, /vercel/next.js: nothing is alike in them but how many parts they have.
  const many = new Map<string, Set<string>>()
  for (const { kind } of kinds) many.set(kind.family, (many.get(kind.family) ?? new Set()).add(kind.one))
  const things = united(kinds.map(({ one, kind }) => boxOf(one, kind.loose && many.get(kind.family)!.size < 3 ? { ...kind, family: `/+${kind.one.split('/').length - 1}` } : kind)))
  const weighed = lists(things)
    .filter((list) => new Set(list.map((one) => one.of)).size >= FEWEST && !isMenu(list) && !atTheSide(list))
    .map((list) => ({ list, weight: area(list.reduce(together)) * lettersIn(list) }))
    .sort((a, b) => b.weight - a.weight)
  const [first, second] = weighed
  if (!first || first.weight < LEAST || (second && second.weight * 1.5 > first.weight)) return undefined
  const list = inOrder(first.list)
  // Paid ones in the same list, of the same make: which of them is "the first" is for eyes.
  if (paid.some((ad) => list.some((one) => (about(one.left, ad.left) || about(one.top, ad.top)) && about(wide(one), wide(ad), 12)) && ad.top < list[0]!.top + 5)) return undefined
  const listed = once(withoutHoles(list, kinds.map(({ one, kind }) => boxOf(one, kind))))
  const known = new Set(weighed.flatMap((one) => one.list))
  const count = sure(listed, things.filter((one) => !known.has(one)))
  return count > 0 ? listed.slice(0, count).map(named) : undefined
}
