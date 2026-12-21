import {
  COORDINATE_SPACE,
  isActionType,
  type Action,
  type Annotation,
  type AnnotationStyle,
  type ClickModifier,
  type Point,
  type ScrollDirection
} from '@shared/actions'
import { MAX_ACTIONS_PER_TURN } from '@shared/action-schema'

export interface ActionPlanValidation {
  ok: boolean
  actions: Action[]
  errors: string[]
  warnings: string[]
}

const MAX_TEXT_LENGTH = 4000
const MAX_ANNOTATION_TEXT = 120
const SCROLL_DIRECTIONS: readonly ScrollDirection[] = ['up', 'down', 'left', 'right']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(max, Math.max(min, value))
}

/**
 * x and y on the 0–1000 grid. Local models on plain JSON mode sometimes send
 * "512" or a 0–1 fraction; like OpenDive, both are read rather than rejected
 * (or clicked at the top-left corner).
 */
/** A listed control's number, as the model wrote it ("#12", "12" or 12). */
function elementNumber(raw: unknown): number | undefined {
  const value = typeof raw === 'string' ? Number(raw.trim().replace(/^#/, '')) : raw
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 100000 ? value : undefined
}

function gridPoint(rawX: unknown, rawY: unknown): Point | undefined {
  const read = (v: unknown): unknown => (typeof v === 'string' && v.trim() !== '' ? Number(v) : v)
  let x = clampNumber(read(rawX), 0, Infinity)
  let y = clampNumber(read(rawY), 0, Infinity)
  if (x === undefined || y === undefined) return undefined
  if (x <= 1 && y <= 1 && (x % 1 !== 0 || y % 1 !== 0)) {
    x *= COORDINATE_SPACE
    y *= COORDINATE_SPACE
  }
  return { x: Math.min(x, COORDINATE_SPACE), y: Math.min(y, COORDINATE_SPACE) }
}

function parsePoint(value: unknown, errors: string[], label: string): Point | undefined {
  if (!isRecord(value)) {
    errors.push(`${label}: expected an object with x and y`)
    return undefined
  }
  const point = gridPoint(value['x'], value['y'])
  if (!point) errors.push(`${label}: x and y must be numbers`)
  return point
}

// "red", "#e5484d": a color word or hex only, never url(…) or other CSS that could reach out.
const ANNOTATION_COLOR = /^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]{3,20})$/i
const MAX_PATH_POINTS = 64

/** The model's colors and how long it stays (1–60 s): Skydive changes overlay colors on request. */
function annotationStyle(value: Record<string, unknown>): AnnotationStyle {
  const style: AnnotationStyle = {}
  for (const key of ['color', 'background'] as const) {
    const color = value[key]
    if (typeof color === 'string' && ANNOTATION_COLOR.test(color.trim())) style[key] = color.trim().toLowerCase()
  }
  const ttlMs = clampNumber(value['ttlMs'], 1000, 60_000)
  if (ttlMs !== undefined) style.ttlMs = ttlMs
  return style
}

function parseAnnotation(value: unknown, errors: string[], label: string): Annotation | undefined {
  const annotation = parseAnnotationShape(value, errors, label)
  return annotation && isRecord(value) ? { ...annotation, ...annotationStyle(value) } : annotation
}

function parseAnnotationShape(value: unknown, errors: string[], label: string): Annotation | undefined {
  if (!isRecord(value)) {
    errors.push(`${label}: expected an annotation object`)
    return undefined
  }
  const kind = value['kind']
  const text = (v: unknown): string | undefined =>
    typeof v === 'string' ? v.slice(0, MAX_ANNOTATION_TEXT) : undefined
  switch (kind) {
    case 'label': {
      const x = clampNumber(value['x'], 0, COORDINATE_SPACE)
      const y = clampNumber(value['y'], 0, COORDINATE_SPACE)
      const label = text(value['text'])
      if (x === undefined || y === undefined || label === undefined) {
        errors.push(`${label}: label needs x, y and text`)
        return undefined
      }
      return { kind: 'label', x, y, text: label }
    }
    case 'box': {
      const x = clampNumber(value['x'], 0, COORDINATE_SPACE)
      const y = clampNumber(value['y'], 0, COORDINATE_SPACE)
      const width = clampNumber(value['width'], 0, COORDINATE_SPACE)
      const height = clampNumber(value['height'], 0, COORDINATE_SPACE)
      // A box with a point and no size (Gemini, measured 12-20): ring that point instead.
      if (x !== undefined && y !== undefined && (width === undefined || height === undefined)) {
        return { kind: 'circle', x, y, radius: 40 }
      }
      if (x === undefined || y === undefined || width === undefined || height === undefined) {
        errors.push(`${label}: box needs x, y, width and height`)
        return undefined
      }
      const box: Annotation = { kind: 'box', x, y, width, height }
      const boxLabel = text(value['label'])
      if (boxLabel !== undefined) box.label = boxLabel
      return box
    }
    case 'circle': {
      const x = clampNumber(value['x'], 0, COORDINATE_SPACE)
      const y = clampNumber(value['y'], 0, COORDINATE_SPACE)
      const radius = clampNumber(value['radius'], 0, COORDINATE_SPACE)
      if (x === undefined || y === undefined || radius === undefined) {
        errors.push(`${label}: circle needs x, y and radius`)
        return undefined
      }
      return { kind: 'circle', x, y, radius }
    }
    case 'arrow': {
      const fromX = clampNumber(value['fromX'], 0, COORDINATE_SPACE)
      const fromY = clampNumber(value['fromY'], 0, COORDINATE_SPACE)
      const toX = clampNumber(value['toX'], 0, COORDINATE_SPACE)
      const toY = clampNumber(value['toY'], 0, COORDINATE_SPACE)
      if (fromX === undefined || fromY === undefined || toX === undefined || toY === undefined) {
        errors.push(`${label}: arrow needs fromX, fromY, toX and toY`)
        return undefined
      }
      return { kind: 'arrow', fromX, fromY, toX, toY }
    }
    case 'point': {
      const x = clampNumber(value['x'], 0, COORDINATE_SPACE)
      const y = clampNumber(value['y'], 0, COORDINATE_SPACE)
      if (x === undefined || y === undefined) {
        errors.push(`${label}: point needs x and y`)
        return undefined
      }
      const point: Annotation = { kind: 'point', x, y }
      const pointLabel = text(value['label'])
      if (pointLabel !== undefined) point.label = pointLabel
      return point
    }
    case 'path': {
      const raw = Array.isArray(value['points']) ? value['points'].slice(0, MAX_PATH_POINTS) : []
      const points = raw.map((p) => (isRecord(p) ? gridPoint(p['x'], p['y']) : undefined))
      if (points.length < 2 || points.some((p) => p === undefined)) {
        errors.push(`${label}: path needs at least two points with x and y`)
        return undefined
      }
      return { kind: 'path', points: points as Point[] }
    }
    default:
      errors.push(`${label}: unknown annotation kind`)
      return undefined
  }
}

function clickModifiers(raw: unknown): ClickModifier[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: ClickModifier[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const lower = item.trim().toLowerCase()
    const mapped: ClickModifier | undefined =
      lower === 'cmd' || lower === 'command' || lower === 'meta' || lower === 'super'
        ? 'cmd'
        : lower === 'shift'
          ? 'shift'
          : lower === 'alt' || lower === 'option'
            ? 'alt'
            : lower === 'ctrl' || lower === 'control'
              ? 'ctrl'
              : undefined
    if (mapped && !out.includes(mapped)) out.push(mapped)
    if (out.length >= 3) break
  }
  return out.length > 0 ? out : undefined
}

function parseAction(value: unknown, index: number, errors: string[]): Action | undefined {
  const label = `actions[${index}]`
  if (!isRecord(value)) {
    errors.push(`${label}: expected an object`)
    return undefined
  }
  const type = value['type']
  if (!isActionType(type)) {
    errors.push(`${label}: unknown action type ${JSON.stringify(type)}`)
    return undefined
  }
  switch (type) {
    case 'click':
    case 'double-click':
    case 'triple-click':
    case 'right-click':
    case 'move': {
      const element = type === 'move' ? undefined : elementNumber(value['element'])
      // A listed control needs no coordinates: Freedive fills in its own (0, 0 until then, never clicked).
      const point = gridPoint(value['x'], value['y']) ?? (element !== undefined ? { x: 0, y: 0 } : undefined)
      if (!point) {
        errors.push(`${label}: ${type} needs numeric x and y`)
        return undefined
      }
      const { x, y } = point
      if (type === 'move') {
        const duration = clampNumber(value['durationMs'], 0, 5000)
        return duration === undefined
          ? { type, x, y }
          : { type, x, y, durationMs: duration }
      }
      const text = typeof value['label'] === 'string' ? value['label'].trim().slice(0, 60) : ''
      const modifiers = clickModifiers(value['modifiers'])
      return {
        type,
        x,
        y,
        ...(text ? { label: text } : {}),
        ...(element !== undefined ? { element } : {}),
        ...(modifiers ? { modifiers } : {})
      }
    }
    case 'drag': {
      const from = parsePoint(value['from'], errors, `${label}.from`)
      const to = parsePoint(value['to'], errors, `${label}.to`)
      if (!from || !to) return undefined
      const duration = clampNumber(value['durationMs'], 0, 5000)
      return duration === undefined
        ? { type: 'drag', from, to }
        : { type: 'drag', from, to, durationMs: duration }
    }
    case 'scroll': {
      const direction = value['direction']
      if (typeof direction !== 'string' || !SCROLL_DIRECTIONS.includes(direction as ScrollDirection)) {
        errors.push(`${label}: scroll direction must be up/down/left/right`)
        return undefined
      }
      const amount = clampNumber(value['amount'], 1, 50) ?? 3
      const action: Action = { type: 'scroll', direction: direction as ScrollDirection, amount }
      const at = gridPoint(value['x'], value['y'])
      if (at) Object.assign(action, at)
      return action
    }
    case 'type': {
      const text = value['text']
      if (typeof text !== 'string') {
        errors.push(`${label}: type needs text`)
        return undefined
      }
      if (text.length > MAX_TEXT_LENGTH) {
        errors.push(`${label}: text exceeds ${MAX_TEXT_LENGTH} characters`)
        return undefined
      }
      const element = elementNumber(value['element'])
      const clear = value['clear'] === true ? true : undefined
      const submit = value['submit'] === true ? true : undefined
      return {
        type: 'type',
        text,
        ...(element !== undefined ? { element } : {}),
        ...(clear ? { clear: true } : {}),
        ...(submit ? { submit: true } : {})
      }
    }
    case 'key': {
      const keys = value['keys']
      const normalized = Array.isArray(keys)
        ? keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
        : typeof keys === 'string'
          ? [keys]
          : []
      if (normalized.length === 0) {
        errors.push(`${label}: key needs keys`)
        return undefined
      }
      return { type: 'key', keys: normalized.slice(0, 6) }
    }
    case 'open-app': {
      const app = value['app']
      if (typeof app !== 'string' || app.trim().length === 0) {
        errors.push(`${label}: open-app needs app`)
        return undefined
      }
      const opened = app.trim().slice(0, 120)
      const browser = value['browser']
      // Only for a web page: which browser shows it, never a second app to launch.
      return typeof browser === 'string' && browser.trim() && /^https?:\/\//i.test(opened)
        ? { type: 'open-app', app: opened, browser: browser.trim().slice(0, 60) }
        : { type: 'open-app', app: opened }
    }
    case 'wait': {
      const ms = clampNumber(value['ms'], 0, 60000) ?? 0
      return { type: 'wait', ms }
    }
    case 'say': {
      if (typeof value['text'] !== 'string') {
        errors.push(`${label}: say needs text`)
        return undefined
      }
      return { type: 'say', text: value['text'].slice(0, 400) }
    }
    case 'annotate': {
      const raw = isRecord(value['annotation']) ? value['annotation'] : undefined
      const element = elementNumber(value['element'] ?? raw?.['element'])
      if (element !== undefined) {
        // "Show me Pull requests": a circle on the listed control, placed where it is when it runs.
        const shape = raw?.['kind'] === 'point' ? { kind: 'point' as const, x: 0, y: 0 } : { kind: 'circle' as const, x: 0, y: 0, radius: clampNumber(raw?.['radius'], 0, COORDINATE_SPACE) ?? 40 }
        return { type: 'annotate', annotation: raw ? { ...shape, ...annotationStyle(raw) } : shape, element }
      }
      const annotation = parseAnnotation(value['annotation'], errors, `${label}.annotation`)
      if (!annotation) return undefined
      return { type: 'annotate', annotation }
    }
    case 'inspect': {
      const origin = gridPoint(value['x'], value['y'])
      const rawW = typeof value['width'] === 'number' && Number.isFinite(value['width']) ? value['width'] : undefined
      const rawH = typeof value['height'] === 'number' && Number.isFinite(value['height']) ? value['height'] : undefined
      if (!origin || rawW === undefined || rawH === undefined || rawW < 10 || rawH < 10) {
        errors.push(`${label}: inspect needs numeric x, y and width/height >= 10`)
        return undefined
      }
      const width = clampNumber(rawW, 20, COORDINATE_SPACE)!
      const height = clampNumber(rawH, 20, COORDINATE_SPACE)!
      return { type: 'inspect', x: origin.x, y: origin.y, width, height }
    }
    case 'ask': {
      if (typeof value['question'] !== 'string') {
        errors.push(`${label}: ask needs question`)
        return undefined
      }
      return { type: 'ask', question: value['question'].slice(0, 400) }
    }
    case 'done': {
      const summary = value['summary']
      return typeof summary === 'string'
        ? { type: 'done', summary: summary.slice(0, 400) }
        : { type: 'done' }
    }
  }
}

/**
 * Validate and normalize a model-produced plan. Coordinates are clamped into
 * the normalized space, unknown actions are rejected, and overly long plans are
 * truncated to MAX_ACTIONS_PER_TURN with a warning.
 */
export function validateActionPlan(input: unknown): ActionPlanValidation {
  const errors: string[] = []
  const warnings: string[] = []

  let rawActions: unknown
  if (Array.isArray(input)) {
    rawActions = input
  } else if (isRecord(input)) {
    rawActions = input['actions']
  }

  if (!Array.isArray(rawActions)) {
    return { ok: false, actions: [], errors: ['Plan must contain an actions array'], warnings }
  }

  if (rawActions.length > MAX_ACTIONS_PER_TURN) {
    warnings.push(
      `Plan had ${rawActions.length} actions; truncated to ${MAX_ACTIONS_PER_TURN}`
    )
  }

  const actions: Action[] = []
  const dropped: string[] = []
  const limited = rawActions.slice(0, MAX_ACTIONS_PER_TURN)
  limited.forEach((candidate, index) => {
    const found: string[] = []
    const parsed = parseAction(candidate, index, found)
    // A mark drawn wrong changes nothing on the computer: drop it, keep the plan.
    if (found.length > 0 && isRecord(candidate) && candidate['type'] === 'annotate') {
      warnings.push(...found.map((error) => `${error} (mark dropped)`))
      dropped.push(...found)
      return
    }
    errors.push(...found)
    if (parsed) actions.push(parsed)
  })

  // Nothing left but broken marks: an invalid plan, so the model is asked again.
  if (actions.length === 0 && dropped.length > 0) errors.push(...dropped)
  return { ok: errors.length === 0, actions: errors.length === 0 ? actions : [], errors, warnings }
}

/** Extract an `say` summary from a plan envelope if present. */
export function extractSay(input: unknown): string | undefined {
  if (isRecord(input) && typeof input['say'] === 'string' && input['say'].trim().length > 0) {
    return input['say'].slice(0, 400)
  }
  return undefined
}
