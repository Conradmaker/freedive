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
  name: string
  price?: number
  stars?: number
}
const PRICE = /(?:[₩$€£¥]\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s?(?:원|円|元|₩|€|won\b|krw\b|usd\b|dollars?\b))/i
const STARS = /(?:별점|평점|후기|리뷰|★|⭐|\brat(?:ed|ing)|\bstars?|評価|评分|\()\s*:?\s*([0-5]\.\d)(?!\d)|(?<![\d.])([0-5]\.\d)\s*(?:점|stars?\b|\/\s*5)/i
const number = (text: string): number => Number(text.replace(/,/g, ''))

/** "소리샘 A1 검은색 39,000원(4.1), 바람결 …": each with its price and rating, as the brain wrote them down. */
export function candidatesIn(note: string): Candidate[] {
  const found: Candidate[] = []
  for (const part of note.split(/,(?!\d{3}(?!\d))|[;\n|]/)) {
    const price = PRICE.exec(part)
    const stars = STARS.exec(part)
    const rating = stars ? Number(stars[1] ?? stars[2]) : undefined
    const until = Math.min(price?.index ?? Infinity, stars?.index ?? Infinity)
    if (until === Infinity) continue
    const name = part.slice(0, until).replace(/^.*[:：]\s*(?=\S)/, '').replace(/[-–—=:：("'\s]+$/, '').replace(/^[-*•\d.)\s"']+(?=\D)/, '').trim()
    const last = found.at(-1)
    if (name.length < 2) {
      if (last && !price && rating !== undefined) last.stars ??= rating
      continue
    }
    found.push({ name, ...(price ? { price: number(price[1] ?? price[2]!) } : {}), ...(rating !== undefined ? { stars: rating } : {}) })
  }
  return found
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
  return fits.length === 1 ? fits[0] : undefined
}

/** One that beats what is about to be pressed, in every way the request asks for. */
export function betterOne(said: string, known: readonly Candidate[], label: string): { better: string; pressed: string } | undefined {
  const measures = bestBy(said)
  if (measures.length === 0) return undefined
  const pressed = meantBy(label, known)
  if (!pressed) return undefined
  // "흰색 중에 제일 싼 거": a black one that costs less is no better.
  const asked = said.split(/[\s,.]+/).map(plain).filter((word) => word.length > 1 && plain(pressed.name).includes(word))
  const all = known.filter((one) => asked.every((word) => plain(one.name).includes(word)))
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
