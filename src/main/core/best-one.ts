// "무선 이어폰 제일 싼 거": the reply pressed the one for 31,500 and only then wrote its list, with one for 27,900 in it (step-5,
// TASK-85). What the brain wrote down is held against what it is about to press, once, before anything is bought.

type Measure = 'cheap' | 'dear' | 'liked'
const ASKS: ReadonlyArray<readonly [Measure, RegExp]> = [
  ['cheap', /(?:제일|가장|젤)\s*(?:싼|싸|저렴|낮은\s*(?:가격|금액))|최저가|\b(?:cheapest|lowest[- ]priced?|least expensive)\b|最安|(?:一番|最も)安い|最便宜|सबसे सस्त/i],
  ['dear', /(?:제일|가장|젤)\s*(?:비싼|비싸|높은\s*(?:가격|금액))|최고가|\b(?:most expensive|highest[- ]priced?|priciest)\b|(?:一番|最も)高い|最贵|सबसे महंग/i],
  ['liked', /(?:후기|리뷰|평점|별점|평가)(?:가|이|는)?\s*(?:제일|가장|젤)\s*(?:좋|높)|(?:제일|가장)\s*(?:후기|리뷰|평점|별점|평가)(?:가|이)?\s*(?:좋|높)|\b(?:best|highest|top)[- ](?:rated|reviewed|rating)\b|(?:評価|レビュー)が?(?:一番|最も)(?:高い|良い|いい)|(?:评分|评价)最[高好]/i]
]
/** What is to be the most or the least, as far as it is a price or a rating. */
export const bestBy = (said: string): Measure[] => ASKS.flatMap(([measure, asked]) => (asked.test(said) ? [measure] : []))

interface Candidate {
  /** What is written behind its price: "(새우 포함)". */
  about?: string
  name: string
  price?: number
  stars?: number
}
const PRICE = /(?:[₩$€£¥]\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:원|円|元|₩|€|won\b|krw\b|usd\b|dollars?\b))/i
const STARS = /(?:별점|평점|후기|리뷰|★|⭐|\brat(?:ed|ing)|\bstars?|評価|评分|\()\s*:?\s*([0-5]\.\d)(?!\d)|(?<![\d.])([0-5]\.\d)\s*(?:점|stars?\b|\/\s*5)/i
const TOTAL = /=|→|\b(?:total|in all)\b|합계|합쳐|총\s?(?:액|합)?|合計|合计|总[计共]/i
const number = (text: string): number => Number(text.replace(/,/g, ''))

const RULED_OUT = /제외|알레르기|못\s*먹|안\s*먹|\b(?:excluded|ruled\s+out|left\s+out|allerg\w+)\b|除外|食べられない|アレルギー|排除|过敏/i

/** "소리샘 A1 검은색 39,000원(4.1), 바람결 …": each with its price and rating, as the brain wrote them down. */
export function candidatesIn(note: string): Candidate[] {
  // "하나상회: 14800+3000=17800원": the sum it was worked out from is no name of anything (step-5, 12-25).
  note = note.replace(/(?<![\d.,])\d[\d.,]*(?:\s*[+\-−×*]\s*\d[\d.,]*)+\s*(?:원|円|元)?\s*=\s*/g, '')
  const found: Candidate[] = []
  const heads: string[] = []
  for (const part of note.split(/,(?!\d{3}(?!\d))|[;\n|]/)) {
    const price = PRICE.exec(part)
    // "14,800원 + 배송비 3,000원 = 17,800원": what it comes to is what counts.
    const sum = TOTAL.exec(part)
    const total = sum ? PRICE.exec(part.slice(sum.index + sum[0].length)) : null
    const stars = STARS.exec(part)
    const rating = stars ? Number(stars[1] ?? stars[2]) : undefined
    // "하나상회 14,800+3,000=17,800원": the name ends where the first number that looks like an amount begins.
    const until = Math.min(price?.index ?? Infinity, stars?.index ?? Infinity, price ? (/(?<![\d.])\d{1,3}(?:,\d{3})+/.exec(part)?.index ?? Infinity) : Infinity)
    if (until === Infinity) continue
    // "새우 볶음밥 7,500원 (알레르기로 제외)": it says itself why that one is out.
    if (RULED_OUT.test(part.slice(price ? price.index : until))) continue
    const name = part.slice(0, until).replace(/^.*(?:：|:(?!\d\d(?!\d)))\s*(?=\S)/, '').replace(/[-–—=:：("'\s]+$/, '').replace(/^(?:[-*•\s"']|\d+[.)](?!\d))+/, '').trim().replace(/(?<=[가-힣]{2})[은는]$/, '')
    const last = found.at(-1)
    if (name.length < 2) {
      if (last && !price && rating !== undefined) last.stars ??= rating
      continue
    }
    const about = price ? (/\([^)]*\p{L}{2}[^)]*/u.exec(part.slice(price.index + price[0].length))?.[0] ?? '') : ''
    heads.push(/^(.*?)(?:：|:(?!\d\d(?!\d)))\s*\S/.exec(part.slice(0, until))?.[1]?.replace(/^(?:[-*•\s"']|\d+[.)](?!\d))+/, '').trim() ?? '')
    found.push({ name, ...(about ? { about } : {}), ...(price ? { price: number((total ?? price)[1] ?? (total ?? price)[2]!) } : {}), ...(rating !== undefined ? { stars: rating } : {}) })
  }
  // "하나상회: 선크림 14,800원, 두리마트: 선크림 13,900원": the same thing in several shops is told apart by the shop (step-5, 12-25).
  const shops = (name: string): Set<string> => new Set(found.flatMap((one, at) => (one.name === name ? [heads[at]!] : [])))
  return found.map((one, at) => (heads[at] && shops(one.name).size > 1 ? { ...one, name: `${heads[at]} ${one.name}` } : one))
}

/**
 * The goods on a page that lists them all alike: name, price and rating stand at the same places of every so many lines. Where
 * they do not (a badge here, an old price there) nothing is said.
 */
export function goodsOn(text: string): Candidate[] {
  const lines = text.split('\n').map((line) => line.trim())
  const at = lines.flatMap((line, index) => (line.length <= 80 && PRICE.test(line) ? [index] : []))
  if (at.length < 2) return []
  const steps = at.slice(1).map((index, one) => index - at[one]!)
  const step = steps[0]!
  if (steps.some((one) => one !== step)) return []
  const column = (offset: number): string[] => at.map((index) => lines[index + offset] ?? '')
  const names = (offset: number): boolean => {
    const all = column(offset)
    return all.every((line) => line.length >= 2 && /\p{L}/u.test(line) && !PRICE.test(line) && !STARS.test(line)) &&
      // Every one's button stands after the last one as well; what stands before the first is the page's.
      new Set([...all.slice(1), lines[at.at(-1)! + offset + step] ?? '']).size > 1
  }
  let first = 0
  while (first - 1 > -step && names(first - 1)) first -= 1
  const onLine = at.map((index) => lines[index]!)
  // The name may stand on the price's own line.
  if (first === 0 && !onLine.every((line) => /\p{L}{2}/u.test(line.slice(0, PRICE.exec(line)!.index)))) return []
  return at.map((index, one) => {
    const priced = PRICE.exec(onLine[one]!)!
    const beside = onLine[one]!.slice(0, priced.index).replace(/^[\s·|,/-]+|[\s·|,/:-]+$/g, '')
    const stars = Array.from({ length: step }, (_, offset) => STARS.exec(lines[index + first + offset] ?? '')).find(Boolean)
    const name = [...lines.slice(index + first, index), beside].filter(Boolean).join(' ')
    return { name, price: number(priced[1] ?? priced[2]!), ...(stars ? { stars: Number(stars[1] ?? stars[2]) } : {}) }
  })
}

const plain = (text: string): string => text.toLowerCase().replace(/[\s"'’“”·,()[\]-]+/g, '')
/** The one a button is for: every word of its name stands in the button's. */
function meantBy(label: string, all: readonly Candidate[]): Candidate | undefined {
  const button = plain(label)
  const fits = all.filter((one) => one.name.split(/\s+/).map(plain).filter(Boolean).every((word) => button.includes(word)))
  // Written down twice at the same price is one.
  return fits.length > 0 && new Set(fits.map((one) => `${one.price}|${one.stars ?? fits.find((other) => other.stars !== undefined)?.stars}`)).size === 1 ? fits[0] : undefined
}

/** The best of them by what the request asks for, when the page about to be opened is another one's: "세모스토어 선크림" with 두리마트 the cheapest. */
export function betterPage(said: string, known: readonly Candidate[], label: string): string | undefined {
  const [measure] = bestBy(said)
  if (!measure || bestBy(said).length > 1) return undefined
  const names = known.map((one) => plain(one.name))
  // What every one of them is called tells none apart.
  const words = label.split(/\s+/).map(plain).filter((word) => word.length > 1 && !names.every((name) => name.includes(word)))
  const mine = known.filter((one) => words.some((word) => plain(one.name).includes(word)))
  const value = (one: Candidate): number | undefined => (measure === 'liked' ? one.stars : one.price === undefined ? undefined : measure === 'cheap' ? -one.price : one.price)
  const values = new Set(mine.map(value))
  const [own] = values
  if (values.size !== 1 || own === undefined) return undefined
  const best = known.reduce((top, one) => ((value(one) ?? -Infinity) > (value(top) ?? -Infinity) ? one : top))
  return value(best)! > own ? best.name : undefined
}

/** "오전 중에 제일 싼 거": the one at 13:20 costs less and is none of them. */
function inTime(said: string, name: string): boolean {
  const at = /(?<!\d)([01]?\d|2[0-3]):[0-5]\d(?!\d)/.exec(name)
  if (!at) return true
  const [early, late] = [/오전|아침|\bmorning\b|\bbefore noon\b|午前|朝|上午|早上|सुबह/i.test(said), /오후|저녁|밤|\b(?:afternoon|evening|tonight)\b|午後|夕方|夜|下午|晚上|दोपहर|शाम/i.test(said)]
  return early === late || (/\bpm\b|오후|午後|下午/i.test(name) ? late : Number(at[1]) < 12 === early)
}

/** One that beats what is about to be pressed, in every way the request asks for. */
export function betterOne(said: string, known: readonly Candidate[], label: string): { better: string; pressed: string } | undefined {
  const measures = bestBy(said)
  if (measures.length === 0) return undefined
  const pressed = meantBy(label, known)
  if (!pressed) return undefined
  // "흰색 중에 제일 싼 거": a black one that costs less is no better.
  const asked = said.split(/[\s,.]+/).map(plain).filter((word) => word.length > 1 && plain(pressed.name).includes(word))
  const all = known.filter((one) => asked.every((word) => plain(one.name).includes(word)) && inTime(said, one.name))
  const beaten: Candidate[] = []
  for (const measure of measures) {
    const value = (one: Candidate): number | undefined => (measure === 'liked' ? one.stars : one.price === undefined ? undefined : measure === 'cheap' ? -one.price : one.price)
    const mine = value(pressed)
    if (mine === undefined) return undefined
    const best = all.reduce((top, one) => ((value(one) ?? -Infinity) > (value(top) ?? -Infinity) ? one : top), pressed)
    if (value(best)! <= mine) return undefined
    if (!beaten.includes(best)) beaten.push(best)
  }
  const told = (one: Candidate): string => `"${one.name}"${one.price !== undefined ? ` at ${one.price.toLocaleString('en-US')}` : ''}${one.stars !== undefined ? ` rated ${one.stars}` : ''}`
  return { better: beaten.map(told).join(' and '), pressed: told(pressed) }
}

const LEFT_OUT = /(?:없|안 되|안되|불가|못|미제공|제외|않|아니|초과)|\b(?:no|not|without|except|but|isn't|doesn't|can't)\b|(?:ない|ません|なし|不可|除く)|(?:没有|不含|不能|除外)|नहीं/i

/**
 * An answer that beats itself: "점심이 나오는 것은 동굴과 폭포(64,000원), 귤밭과 돌담길(58,000원)입니다. 가장 싼 것은 동굴과 폭포로 64,000원"
 * (step-5, 12-25). Only what the answer itself lists, and not what it says is left out.
 */
export function answerBeaten(said: string, answer: string): { better: string; told: string } | undefined {
  const [measure] = bestBy(said)
  if (!measure || measure === 'liked' || bestBy(said).length > 1) return undefined
  const best = ASKS.find(([one]) => one === measure)![1].exec(answer)
  const price = best ? PRICE.exec(answer.slice(best.index, best.index + 120)) : null
  if (!best || !price) return undefined
  const own = number(price[1] ?? price[2]!)
  const beats = (one: number): boolean => (measure === 'cheap' ? one < own : one > own)
  // Named side by side with the one it chose: a fee or a saving stands in a sentence of its own.
  const listed = answer.split(/(?<=[.!?。])\s+/).map((part) => part.split('\n').filter((line) => !LEFT_OUT.test(line)).flatMap(candidatesIn)).filter((some) => some.some((one) => one.price === own)).flat()
  const better = listed.filter((one) => one.price !== undefined && beats(one.price)).sort((a, b) => (beats(a.price!) && a.price! < b.price! === (measure === 'cheap') ? -1 : 1))[0]
  return better ? { better: `${better.name} ${better.price!.toLocaleString('en-US')}`, told: price[0].trim() } : undefined
}
