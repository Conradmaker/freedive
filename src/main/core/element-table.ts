import { isEntry } from './entries'
import { accounted, contentWords } from './said-words'
import { sameUnit, units } from './ui-words'
/** Everywhere else a filler word ("소리 설정" is "사운드"), so it is looked for by itself. */
const SETTINGS_NAME = /설정|\b(?:settings|preferences|options)\b|設定|设置|सेटिंग/i

/**
 * Numbered controls (Freefall `#N`, open-skydive element table): the prompt lists the controls on
 * screen with a number, and the model answers click{element: 12} instead of guessing pixels.
 * Freedive then clicks the control's own centre, and the label it shows and checks for risk is the
 * control's real label, not the model's spelling.
 *
 * A control keeps its number for the session while it stays on screen (same role and label, about the
 * same place), so a plan made from an earlier list still means the same control. A number whose control
 * is gone is refused, never guessed (Freefall `stale_target`).
 */

export interface ScreenElement {
  role: string
  label: string
  /** The whole name (up to 300 characters) of a control whose `label` was cut at 64. */
  whole?: string
  /** Centre in the 0–1000 display grid. */
  x: number
  y: number
  /** Optional normalized bounding box size in [0, 1000]. */
  width?: number
  height?: number
  /** Ephemeral native AX handle when grounded via `freedive-ax`. */
  axHandle?: string
  /** True when the native AX element supports direct AXPress. */
  pressable?: boolean
  /** Just scrolled to, and perhaps still gliding: it is pressed itself, never the spot it seems to be at. */
  revealed?: boolean
  /** On/off state of a checkbox, switch or radio button, when known. */
  on?: boolean
  /** A row of a list that is chosen now. */
  selected?: boolean
  /** Part of a web page (true) or of the app's own window (false), when known. */
  inPage?: boolean
  /** Greyed out: it does nothing when clicked. */
  disabled?: boolean
  /** A setting's current value: a pop-up's chosen item, a slider's position. */
  value?: string
  /** The dialog or sheet it is in: its number in this list. */
  dialog?: number
  /** What tells its row from the others, when several controls have its name. */
  row?: string
  /** So often it was pressed in that row for this request. */
  pressed?: number
}

const SECRET_LABEL_PATTERN =
  /\b(?:sk-[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9]{12,}|xox[baprs]-[a-z0-9-]{8,}|akia[0-9a-z]{12,}|bearer\s+\S+)\b|\b(?:otp|passcode|verification\s+code|security\s+code)\b.*\d|\b(?:password|passcode|api[ _-]?key)\s*[:=]\s*\S+|\b(?:\d{4}[ -]){3}\d{4}\b|\b\d{6,}\b/i

/**
 * Privacy-clean AX label filter (adapted from Opensky `controls/map.js` `cleanName`):
 * strips control/format characters and drops labels that appear to contain API keys,
 * tokens, OTP/6-digit codes, or passwords before any label can reach a model prompt.
 */
export function cleanAxLabel(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return ''
  const stripped = raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().replace(/\s+/gu, ' ')
  if (!stripped || stripped.length > 96) return ''
  if (SECRET_LABEL_PATTERN.test(stripped)) return ''
  return stripped
}

/** `cleanAxLabel` for a whole name: long is fine here, a secret in it is not. */
export function cleanWholeName(raw: string | undefined | null): string {
  if (typeof raw !== 'string') return ''
  const stripped = raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().replace(/\s+/gu, ' ').slice(0, 300)
  return SECRET_LABEL_PATTERN.test(stripped) ? '' : stripped
}

export interface NumberedElement extends ScreenElement {
  id: number
}

// Same control after a small layout shift or a re-read: within 3% of the screen.
const SAME_PLACE = 30
const MAX_REMEMBERED = 400

const keyOf = (element: ScreenElement): string => `${element.role.toLowerCase()}|${element.label.trim().toLowerCase()}`

export class ElementTable {
  private next = 1
  private readonly known: NumberedElement[] = []
  /** The list as it was numbered last. */
  private latest: readonly NumberedElement[] = []

  /** Number the controls on screen now, reusing the number of a control already seen. */
  number(elements: readonly ScreenElement[]): NumberedElement[] {
    const used = new Set<number>()
    return (this.latest = elements.map((element) => {
      const key = keyOf(element)
      const match = this.known
        .filter((old) => !used.has(old.id) && keyOf(old) === key && Math.hypot(old.x - element.x, old.y - element.y) <= SAME_PLACE)
        .sort((a, b) => Math.hypot(a.x - element.x, a.y - element.y) - Math.hypot(b.x - element.x, b.y - element.y))[0]
      if (match) {
        match.x = element.x
        match.y = element.y
        used.add(match.id)
        return { ...element, id: match.id }
      }
      const numbered = { ...element, id: this.next++ }
      this.known.push({ ...numbered })
      used.add(numbered.id)
      if (this.known.length > MAX_REMEMBERED) this.known.splice(0, this.known.length - MAX_REMEMBERED)
      return numbered
    }))
  }

  /**
   * Where control `id` is now: the control on screen with its role and label nearest to where it was.
   * Undefined when it is no longer on screen, or when its number was never given.
   */
  resolve(id: number, current: readonly ScreenElement[] | null): ScreenElement | undefined {
    const known = this.known.find((element) => element.id === id)
    if (!known) return undefined
    // Without a fresh read, the place the list showed is the best Freedive knows.
    if (!current) return known
    const key = keyOf(known)
    const same = current.filter((element) => keyOf(element) === key)
    // Straight up or down, and the only one ever seen with this role and name: a menu that closed above it moved
    // it. With a second "Delete" around, or sideways, only the place tells them apart.
    if (
      same.length === 1 &&
      Math.abs(same[0]!.x - known.x) <= SAME_PLACE &&
      // Seen elsewhere before as well, it is still the only one of the list it was picked from: a calendar opened above the
      // button and shut again.
      (this.known.filter((element) => keyOf(element) === key).length === 1 || (this.latest.some((element) => element.id === id) && this.latest.filter((element) => keyOf(element) === key).length === 1))
    ) {
      return same[0]
    }
    const here = same
      .sort((a, b) => Math.hypot(a.x - known.x, a.y - known.y) - Math.hypot(b.x - known.x, b.y - known.y))[0]
    // It moved a long way, or is gone: a different control may sit where it was.
    if (!here || Math.hypot(here.x - known.x, here.y - known.y) > SAME_PLACE * 4) return undefined
    return here
  }

  /** What control `id` was called when it was listed. */
  name(id: number): string | undefined {
    return this.known.find((element) => element.id === id)?.label
  }

  reset(): void {
    this.known.length = 0
    this.latest = []
    this.next = 1
  }
}

const plain = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/**
 * The one control on screen with the label the model gave (Opensky turns a click near a button into a
 * press of that button; open-skydive resolves Live's `@"name"` against the accessibility tree). "Issues"
 * also names "Issues 352", "Star" names "Star 33.3k": a whole-word start, three letters or more. Several
 * such controls, or none: undefined, and the model's own place stands.
 * Measured 12-20 on 14 spoken requests: gemini-3.1-flash-live 4/14 by its coordinates, 9/14 by its labels.
 */
export function namedControl(label: string | undefined, elements: readonly ScreenElement[] | null): ScreenElement | undefined {
  const said = plain(label ?? '')
  if (said.length < 2 || !elements) return undefined
  const named = elements.filter((element) => {
    const own = plain(element.label)
    // A long name is told to the model cut short, maybe within a word, and comes back so.
    return own === said || (said.length >= 3 && (own.startsWith(`${said} `) || said.startsWith(`${own} `))) || (said.length >= 40 && (own.startsWith(said) || said.startsWith(own)) && own.length >= 40)
  })
  if (named.length === 1) return named[0]
  const exact = named.filter((element) => plain(element.label) === said)
  return exact.length === 1 ? exact[0] : undefined
}

/** Two names with a word in common, or one that means the same ("Close", "닫기"). */
export function alikeNames(a: string, b: string): boolean {
  const own = contentWords(b)
  const wanted = units(a).filter((unit) => unit.means || unit.word.length > 1)
  return plain(a) === plain(b) || contentWords(a).some((word) => accounted(word, own, own.join(' '))) || units(b).some((unit) => wanted.some((want) => sameUnit(want, unit)))
}

/**
 * A number and a name that belong to two controls of one family: "마루실 15시" was taken and so on no list, and its number was that of
 * "누리실 15시", which was booked (step-5, 12-25). Not a paraphrase ("Search button" for "Search"): each has a word the other has
 * not, and the one asked for stands in the name of another control too.
 */
export function mixedUp(label: string, own: string, onScreen: readonly ScreenElement[] | null): boolean {
  const [said, is] = [plain(label).split(' '), plain(own).split(' ')]
  const missing = said.filter((word) => !is.includes(word))
  if (missing.length === 0 || missing.length === said.length) return false
  // "Send message" for "Send" is one button. "마루실 15시" is not the row "마루실".
  if (is.every((word) => said.includes(word)) && !missing.some((word) => /\d/.test(word))) return false
  if ((onScreen ?? []).some((one) => !one.disabled && plain(one.label) === plain(label))) return false
  return missing.some((word) => (onScreen ?? []).some((one) => plain(one.label).split(' ').includes(word)))
}

/** What is there instead: the free hours of that room, and the rooms free at that hour. */
export function kinOf(label: string, onScreen: readonly ScreenElement[] | null): string[] {
  const words = plain(label).split(' ')
  return words.flatMap((word) => {
    const names = [...new Set((onScreen ?? []).filter((one) => !one.disabled && plain(one.label).split(' ').includes(word)).map((one) => one.label))]
    return words.length > 1 && names.length > 0 && names.length <= 12 ? [`with "${word}": ${names.map((name) => `"${name}"`).join(', ')}`] : []
  })
}

/** A row is called by the text in it: next to the link or button of that name in it, it is not a second one (Hacker News "More"). */
const withoutRows = (elements: readonly ScreenElement[]): readonly ScreenElement[] => {
  const inside = elements.filter((element) => !/^row$/i.test(element.role))
  return inside.length > 0 ? inside : elements
}

/**
 * The control a plan named before it was on screen ("Friday" in the menu its last click opens): the whole name, and
 * only one that has it. No part of a name as in `namedControl`: nothing says the control came up at all, and with the
 * dialog's "Delete" missing, "Delete draft" on the page behind is another button.
 */
export function expectedControl(label: string | undefined, elements: readonly ScreenElement[] | null, onePlace = false): ScreenElement | undefined {
  const said = plain(label ?? '')
  if (said.length === 0 || !elements) return undefined
  const usable = elements.filter((element) => !element.disabled)
  // A long name is told to the model cut short, and comes back so.
  const named = withoutRows(usable.filter((element) => plain(element.label) === said || (said.length >= 40 && (plain(element.label).startsWith(said) || (plain(element.label).length >= 40 && said.startsWith(plain(element.label)))))))
  if (named.length === 1) return named[0]
  // All lead to one place: the lowest box, since the middle of a link that wraps over lines may lie beside its text.
  if (named.length > 1) return onePlace ? named.reduce((best, next) => ((next.height ?? 0) < (best.height ?? 0) ? next : best)) : undefined
  // A count does not make it another control: "Issues" is "Issues (5k+)".
  // Nor does a sentence for screen readers behind it: "Release history. Focus will be moved to …" is "Release history".
  const counted = withoutRows(
    usable.filter(
      (element) =>
        (plain(element.label).startsWith(`${said} `) && /^\d\S*(?: \d\S*)*$/.test(plain(element.label).slice(said.length + 1))) ||
        // "2,043 Versions", with the count in front.
        (said.length > 2 && plain(element.label).endsWith(` ${said}`) && /^\d+(?: \d{3})*(?: \d)?[km천만]?\+?$/.test(plain(element.label).slice(0, -said.length - 1))) ||
        (element.label.includes('. ') && plain(element.label.slice(0, element.label.indexOf('. '))) === said)
    )
  )
  if (counted.length > 0 || said.length < 8) return counted.length === 1 ? counted[0] : undefined
  // An item of a list is named with all that stands in it: "Taxi to the trade fair" is "Taxi to the trade fair $58.75 Ben Achterberg Waiting".
  const begun = usable.filter((element) => plain(element.label).startsWith(`${said} `))
  return begun.length === 1 && isEntry(begun[0]!, usable) ? begun[0] : undefined
}

/**
 * Exact bounding-box hit test (Opensky `controls/map.js` `hit`): returns the
 * unique element whose bounding box contains `(x, y)` in [0, 1000] space, or
 * undefined when zero or multiple overlapping elements contain the point.
 */
export function hitAt<T extends { label: string; x: number; y: number; width?: number; height?: number }>(
  x: number,
  y: number,
  elements: readonly T[] | null | undefined
): T | undefined {
  if (!elements || elements.length === 0) return undefined
  const hits: T[] = []
  for (const el of elements) {
    if (!el.width || !el.height || el.width <= 0 || el.height <= 0) continue
    const halfW = el.width / 2
    const halfH = el.height / 2
    if (x >= el.x - halfW && x <= el.x + halfW && y >= el.y - halfH && y <= el.y + halfH) {
      hits.push(el)
    }
  }
  if (hits.length === 1) return hits[0]
  // When nested controls overlap, prefer the smallest innermost box if uniquely smallest.
  if (hits.length > 1) {
    const sorted = [...hits].sort((a, b) => (a.width! * a.height!) - (b.width! * b.height!))
    if (sorted[0] && sorted[1] && sorted[0].width! * sorted[0].height! < sorted[1].width! * sorted[1].height! * 0.75) {
      return sorted[0]
    }
  }
  return undefined
}

const SPATIAL_HINTS: ReadonlyArray<{ pattern: RegExp; score: (el: ScreenElement) => number }> = [
  { pattern: /\b(?:top[- ]?right|upper[- ]?right)\b|오른쪽\s*위|우측\s*상단|右上/i, score: (e) => e.x - e.y },
  { pattern: /\b(?:top[- ]?left|upper[- ]?left)\b|왼쪽\s*위|좌측\s*상단|左上/i, score: (e) => -e.x - e.y },
  { pattern: /\b(?:bottom[- ]?right|lower[- ]?right)\b|오른쪽\s*아래|우측\s*하단|右下/i, score: (e) => e.x + e.y },
  { pattern: /\b(?:bottom[- ]?left|lower[- ]?left)\b|왼쪽\s*아래|좌측\s*하단|左下/i, score: (e) => -e.x + e.y },
  { pattern: /\b(?:top|upper)\b|맨\s*위|상단|上/i, score: (e) => -e.y },
  { pattern: /\b(?:bottom|lower)\b|맨\s*아래|하단|下/i, score: (e) => e.y },
  { pattern: /\b(?:left)\b|왼쪽|좌측|左/i, score: (e) => -e.x },
  { pattern: /\b(?:right)\b|오른쪽|우측|右/i, score: (e) => e.x }
]

/**
 * Spatial disambiguation for duplicate control labels ("top right Close", "왼쪽 메뉴"):
 * strips directional hints, matches the remaining label, and selects the candidate
 * matching the requested corner/edge.
 */
export function findBySpatialHint(
  query: string,
  elements: readonly ScreenElement[] | null | undefined
): ScreenElement | undefined {
  if (!elements || elements.length === 0) return undefined
  const hint = SPATIAL_HINTS.find((h) => h.pattern.test(query))
  if (!hint) return undefined
  const labelPart = plain(query.replace(hint.pattern, ' '))
  if (labelPart.length < 2) return undefined
  const candidates = elements.filter((el) => {
    const own = plain(el.label)
    return own === labelPart || (labelPart.length >= 3 && (own.startsWith(`${labelPart} `) || own.includes(labelPart)))
  })
  if (candidates.length === 0) return undefined
  return [...candidates].sort((a, b) => hint.score(b) - hint.score(a))[0]
}

const HIGH_PRIORITY_ROLE = /^(?:menuitem|menu|dialog|sheet|popover)$/i
const INTERACTIVE_PRIMARY_ROLE = /^(?:button|textfield|searchfield|combobox|tab|tabbutton|link)$/i
const SECONDARY_ROLE = /^(?:checkbox|switch|radiobutton|popupbutton|slider)$/i

/**
 * Ranks dense AX element lists (> limit) so high-value controls (open menus/dialogs,
 * primary buttons/fields, controls near the user's pointer, and what the request names) survive truncation,
 * while preserving top-to-bottom spatial order in the returned slice.
 */
export function rankElementsForPrompt<
  T extends { role: string; label: string; x: number; y: number }
>(
  elements: readonly T[],
  pointer?: { x: number; y: number } | null,
  limit = 80,
  said = ''
): T[] {
  if (elements.length <= limit) return [...elements]
  const words = contentWords(said)
  const asksSettings = SETTINGS_NAME.test(said)
  const asked = units(said).filter((unit) => unit.means || unit.word.length > 1)
  const scored = elements.map((el, index) => {
    let score = 0
    if (HIGH_PRIORITY_ROLE.test(el.role)) score += 50
    else if (INTERACTIVE_PRIMARY_ROLE.test(el.role)) score += 30
    else if (SECONDARY_ROLE.test(el.role)) score += 20
    if (el.label.trim().length > 0 && el.label.trim().length <= 32) score += 8
    if (pointer) {
      const dist = Math.hypot(el.x - pointer.x, el.y - pointer.y)
      if (dist <= 180) score += Math.round(((180 - dist) / 180) * 40)
    }
    if (el.y <= 140) score += 6
    // A long page has more controls than fit: the ones the request is about come first, whatever their language.
    if (words.length > 0 || asksSettings) {
      const own = contentWords(el.label)
      const run = own.join(' ')
      if ((asksSettings && SETTINGS_NAME.test(el.label)) || words.some((word) => accounted(word, own, run)) || units(el.label).some((unit) => asked.some((want) => sameUnit(want, unit)))) score += 45
    }
    return { el, index, score }
  })
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.el)
}
