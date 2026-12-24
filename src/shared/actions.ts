/**
 * Freedive action contract.
 *
 * Every model-produced action is expressed in a normalized coordinate space
 * where [0, 0] is the top-left and [1000, 1000] is the bottom-right of the
 * active display. The engine maps normalized coordinates to OS coordinates.
 */

export const COORDINATE_SPACE = 1000 as const

export interface Point {
  x: number
  y: number
}

export type ScrollDirection = 'up' | 'down' | 'left' | 'right'

export interface AnnotationStyle {
  color?: string
  background?: string
  ttlMs?: number
}

export type Annotation =
  | (AnnotationStyle & { kind: 'label'; x: number; y: number; text: string })
  | (AnnotationStyle & {
      kind: 'box'
      x: number
      y: number
      width: number
      height: number
      label?: string
    })
  | (AnnotationStyle & { kind: 'circle'; x: number; y: number; radius: number })
  | (AnnotationStyle & {
      kind: 'arrow'
      fromX: number
      fromY: number
      toX: number
      toY: number
    })
  | (AnnotationStyle & { kind: 'point'; x: number; y: number; label?: string })
  /** A freehand line through the points: an underline, a check mark, a simple drawing (Skydive). */
  | (AnnotationStyle & { kind: 'path'; points: Point[] })

export const CLICK_EFFECTS = ['deletes', 'sends', 'pays', 'grants'] as const
export type ClickEffect = (typeof CLICK_EFFECTS)[number]

export type ClickModifier = 'cmd' | 'shift' | 'alt' | 'ctrl'

/** One end of a drag: a place, or a thing by its number or its words. `side`: between it and its neighbour, to put a row there. */
export interface DragEnd extends Point {
  element?: number
  label?: string
  side?: 'above' | 'below'
}

export type Action =
  /**
   * `label` is the control's visible text ("Send"); it drives the risk check. `element` is the number
   * of a listed control: Freedive replaces x, y and label with that control's own before anything runs.
   */
  /** `byName`: written with a label only, for a control that is not up yet; x and y mean nothing until it is found. */
  /** `effect`: what the click brings about when its label does not say so ("OK" under "Delete 3 files?"). Only ever adds a question. */
  /** `row`: with a label alone, words of the row it stands in, where every row has a control of that name. */
  /** `menu`: a menu bar command by its titles, run without opening the menu; x and y mean nothing. Set by Freedive only. */
  | { type: 'click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[]; effect?: ClickEffect; byName?: true; row?: string; menu?: readonly string[] }
  | { type: 'double-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'triple-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'right-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  /** `byName`: written with a label only: the words to point at, a plain text included. */
  | { type: 'move'; x: number; y: number; durationMs?: number; label?: string; byName?: true }
  | { type: 'drag'; from: DragEnd; to: DragEnd; durationMs?: number }
  | { type: 'scroll'; direction: ScrollDirection; amount: number; x?: number; y?: number }
  /** `element`: focus a listed input before typing; `clear`: select-all + delete first; `submit`: press Enter after. */
  /** `label`: the field or picker by its name, for one that is not listed yet. */
  | { type: 'type'; text: string; element?: number; label?: string; clear?: boolean; submit?: boolean }
  | { type: 'key'; keys: string[] }
  /** `browser` (local commands only, for an http(s) `app`): open the page in that browser, not the default one. */
  | { type: 'open-app'; app: string; browser?: string }
  /** `from`: the address it is downloaded from, looked up by Freedive and never taken from a reply. Always asked about. */
  | { type: 'install-app'; app: string; from?: string }
  | { type: 'wait'; ms: number }
  | { type: 'say'; text: string }
  /** `element`: point at a listed control; Freedive places the annotation on it before it is shown. */
  | { type: 'annotate'; annotation: Annotation; element?: number }
  /** Zoom into a normalized [0, 1000] screen region on the next step without touching OS input (Freefall `inspect`). */
  | { type: 'inspect'; x: number; y: number; width: number; height: number }
  /** The text of the pages behind these links of the page in front, by number or exact name, read without opening them. */
  | { type: 'read'; links: Array<number | string> }
  /** `options`: two to four answers to pick from by number, by click or by saying one. */
  | { type: 'ask'; question: string; options?: string[] }
  /** `when`: words the window's title will show once the last click worked. Freedive looks for them itself. */
  | { type: 'done'; summary?: string; when?: string }

export type ActionType = Action['type']

export const ACTION_TYPES: readonly ActionType[] = [
  'click',
  'double-click',
  'triple-click',
  'right-click',
  'move',
  'drag',
  'scroll',
  'type',
  'key',
  'open-app',
  'install-app',
  'wait',
  'say',
  'annotate',
  'inspect',
  'read',
  'ask',
  'done'
] as const

export interface ActionPlan {
  /** Optional spoken/visible summary accompanying the action list. */
  say?: string
  actions: Action[]
}

/** The furthest one scroll goes, in steps of about 100 pixels. */
export const MAX_SCROLL_STEPS = 50

/** Models write a scroll in steps ("5") or in pixels ("600"): anything past the furthest scroll is pixels. */
export function scrollSteps(amount: unknown): number | undefined {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return undefined
  const steps = amount > MAX_SCROLL_STEPS ? amount / 100 : amount
  return Math.min(MAX_SCROLL_STEPS, Math.max(1, Math.round(steps * 10) / 10))
}

/** True for a click's label that names a place in the menu bar ("File > Export…"). */
export const isMenuPath = (label: string | undefined): boolean => /\S\s*[>›▸→]\s*\S/.test(label ?? '')

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && (ACTION_TYPES as readonly string[]).includes(value)
}
