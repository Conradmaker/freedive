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
  /** On/off state of a checkbox, switch or radio button, when known. */
  on?: boolean
  /** Greyed out: it does nothing when clicked. */
  disabled?: boolean
  /** A setting's current value: a pop-up's chosen item, a slider's position. */
  value?: string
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

  /** Number the controls on screen now, reusing the number of a control already seen. */
  number(elements: readonly ScreenElement[]): NumberedElement[] {
    const used = new Set<number>()
    return elements.map((element) => {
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
    })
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
    const here = current
      .filter((element) => keyOf(element) === key)
      .sort((a, b) => Math.hypot(a.x - known.x, a.y - known.y) - Math.hypot(b.x - known.x, b.y - known.y))[0]
    // It moved a long way, or is gone: a different control may sit where it was.
    if (!here || Math.hypot(here.x - known.x, here.y - known.y) > SAME_PLACE * 4) return undefined
    return here
  }

  reset(): void {
    this.known.length = 0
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
    return own === said || (said.length >= 3 && (own.startsWith(`${said} `) || said.startsWith(`${own} `)))
  })
  if (named.length === 1) return named[0]
  const exact = named.filter((element) => plain(element.label) === said)
  return exact.length === 1 ? exact[0] : undefined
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
 * primary buttons/fields, and controls near the user's pointer) survive truncation,
 * while preserving top-to-bottom spatial order in the returned slice.
 */
export function rankElementsForPrompt<
  T extends { role: string; label: string; x: number; y: number }
>(
  elements: readonly T[],
  pointer?: { x: number; y: number } | null,
  limit = 80
): T[] {
  if (elements.length <= limit) return [...elements]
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
    return { el, index, score }
  })
  return scored
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit)
    .sort((a, b) => a.index - b.index)
    .map((entry) => entry.el)
}
