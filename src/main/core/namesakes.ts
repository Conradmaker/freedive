/**
 * "지민이한테 보내줘" with 김지민 and 박지민 in the list. What went to the wrong person does not come back, and one brain in two
 * just took the first (ask-live, 2026-12-23). Only whoever something goes to is looked at: a wrong page is one step back.
 */
const TO_WHOM: readonly RegExp[] = [
  /(?:^|\s)([가-힣]{2,5}?)\s?(?:이|님|씨)?\s?(?:한테|에게|께)(?=\s|$)/u,
  /\b(?:(?:send|reply|write|forward|share)\b.*?\bto|tell|message|text|email|call|invite)\s+(?!the\b|a\b|an\b|my\b|our\b|everyone\b|all\b|me\b|him\b|her\b|them\b|it\b)([A-Za-z][a-z'’-]{1,20})\b/i,
  /([\p{Script=Han}\p{Script=Katakana}ー]{2,8})(?:さん|くん|ちゃん|様)?に(?=.*(?:送|返信|伝え|連絡|共有|招待))/u,
  /(?:发给|發給|告诉|告訴|回复|回覆|给|給)\s?([\p{Script=Han}]{2,4}?)(?=发|發|打|说|說|回|$|\s|，|。)/u
]
const LATIN = /^[a-z]/i
const words = (text: string): string[] => text.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => [...word].length >= 2)

/** The people a label may mean by `name`: "김지민" for "지민", "alex kim" for "Alex". */
function personIn(label: string, name: string): string | undefined {
  const said = label.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}'’-]+/u).filter(Boolean)
  const at = said.findIndex((word) => (LATIN.test(name) ? word === name : word.includes(name)))
  if (at < 0) return undefined
  return LATIN.test(name) ? [said[at], said[at + 1]].filter(Boolean).join(' ') : said[at]
}

/** The listed people the request may mean, when it does not say which; undefined when one fits, or its own words tell them apart. */
export function namesakes(request: string, labels: Iterable<string>): string[] | undefined {
  const name = TO_WHOM.map((form) => form.exec(request)?.[1]).find(Boolean)?.normalize('NFC').toLowerCase()
  if (!name) return undefined
  const people = new Map<string, string>()
  for (const label of labels) {
    if (label.length > 80) continue
    const person = personIn(label, name)
    // Listed by that very name: that is who was meant.
    if (person === name) return undefined
    if (person && !people.has(person)) people.set(person, label.trim())
  }
  if (people.size < 2 || people.size > 4) return undefined
  const listed = [...people.values()]
  const others = words(request).filter((word) => !word.includes(name))
  const told = others.some((word) => listed.filter((label) => label.toLowerCase().includes(word)).length === 1)
  return told ? undefined : listed
}

export const namesakesNote = (listed: readonly string[]): string =>
  `The request does not say which of these it is for: ${listed.map((label) => `"${label}"`).join(', ')}. Unless something on screen settles it, ask, with these as options, before anything goes to one of them.`
