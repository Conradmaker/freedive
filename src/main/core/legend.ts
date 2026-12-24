// "감자국 (5.6.18)" with "5.대두 6.밀 … 18.조개류" at the foot of the page: numbers that stand for words. Looked up by a model on the way,
// 2 (milk) was read as 5 and soy milk was taken for milk, by the plan and by the check of the rows alike (step-5, 12-25).
const ENTRY = /(?<![\d.,:/-])(\d{1,2})\s*[.):=·–-]?\s*(\p{L}[\p{L}/&'’()-]*(?:\s(?!\d)\p{L}[\p{L}/&'’-]*){0,2})/gu
const CODES = /([([])\s*(\d{1,2}(?:\s*[.,·/、]\s*\d{1,2})*)\s*[.,]?\s*([)\]])/g
const LEAST = 5

/** What each number stands for, from a list on the page that counts up from 1 with a word for each. */
export function legendOn(page: string): Map<number, string> | undefined {
  for (const line of page.split('\n').filter((one) => /\d/.test(one))) {
    const found = [...line.matchAll(ENTRY)].map((one) => [Number(one[1]), one[2]!.trim()] as const)
    if (found.length >= LEAST && found.every(([number], at) => number === at + 1)) return new Map(found)
  }
  return undefined
}

/** The page with the words behind such numbers: "감자국 (5 대두, 6 밀, 18 조개류)". `whole`: where the list may stand if this is a part. */
export function spelledOut(page: string, whole = page): string {
  const legend = legendOn(whole)
  if (!legend) return page
  return page.replace(CODES, (all, open: string, codes: string, close: string) => {
    const numbers = codes.split(/\D+/).filter(Boolean).map(Number)
    return numbers.every((one) => legend.has(one)) ? `${open}${numbers.map((one) => `${one} ${legend.get(one)!}`).join(', ')}${close}` : all
  })
}
