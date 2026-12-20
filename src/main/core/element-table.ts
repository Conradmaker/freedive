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
  /** Ephemeral native AX handle when grounded via `freedive-ax`. */
  axHandle?: string
  /** True when the native AX element supports direct AXPress. */
  pressable?: boolean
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
