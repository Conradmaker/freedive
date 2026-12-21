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

export type ClickModifier = 'cmd' | 'shift' | 'alt' | 'ctrl'

export type Action =
  /**
   * `label` is the control's visible text ("Send"); it drives the risk check. `element` is the number
   * of a listed control: Freedive replaces x, y and label with that control's own before anything runs.
   */
  | { type: 'click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'double-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'triple-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'right-click'; x: number; y: number; label?: string; element?: number; modifiers?: ClickModifier[] }
  | { type: 'move'; x: number; y: number; durationMs?: number }
  | { type: 'drag'; from: Point; to: Point; durationMs?: number }
  | { type: 'scroll'; direction: ScrollDirection; amount: number; x?: number; y?: number }
  /** `element`: focus a listed input before typing; `clear`: select-all + delete first; `submit`: press Enter after. */
  | { type: 'type'; text: string; element?: number; clear?: boolean; submit?: boolean }
  | { type: 'key'; keys: string[] }
  /** `browser` (local commands only, for an http(s) `app`): open the page in that browser, not the default one. */
  | { type: 'open-app'; app: string; browser?: string }
  | { type: 'wait'; ms: number }
  | { type: 'say'; text: string }
  /** `element`: point at a listed control; Freedive places the annotation on it before it is shown. */
  | { type: 'annotate'; annotation: Annotation; element?: number }
  /** Zoom into a normalized [0, 1000] screen region on the next step without touching OS input (Freefall `inspect`). */
  | { type: 'inspect'; x: number; y: number; width: number; height: number }
  | { type: 'ask'; question: string }
  | { type: 'done'; summary?: string }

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
  'wait',
  'say',
  'annotate',
  'inspect',
  'ask',
  'done'
] as const

export interface ActionPlan {
  /** Optional spoken/visible summary accompanying the action list. */
  say?: string
  actions: Action[]
}

export function isActionType(value: unknown): value is ActionType {
  return typeof value === 'string' && (ACTION_TYPES as readonly string[]).includes(value)
}
