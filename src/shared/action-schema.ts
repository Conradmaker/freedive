/**
 * JSON Schema for structured model output shared by BYOK and CLI providers.
 * It mirrors `ActionPlan` in `./actions.ts` and is deliberately vendor-neutral.
 */

const coordinate = { type: 'number', minimum: 0, maximum: 1000 }
// Numbered AX control from the visible element list (click{element: 12}).
const element = { type: 'integer', minimum: 1, maximum: 99999 }
// Visible text of the clicked control ("Send"); risky labels ask first.
const label = { type: 'string', maxLength: 60 }
// A click may name a menu bar command: "File > Export > PDF…".
const clickLabel = { type: 'string', maxLength: 120 }
// Optional modifier keys held during a click (e.g. ["cmd"] to open link in new tab).
const modifiers = {
  type: 'array',
  maxItems: 3,
  items: { enum: ['cmd', 'shift', 'alt', 'ctrl'] }
}

const annotationSchema = {
  oneOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'x', 'y', 'text'],
      properties: {
        kind: { const: 'label' },
        x: coordinate,
        y: coordinate,
        text: { type: 'string', maxLength: 120 },
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'x', 'y', 'width', 'height'],
      properties: {
        kind: { const: 'box' },
        x: coordinate,
        y: coordinate,
        width: coordinate,
        height: coordinate,
        label: { type: 'string', maxLength: 120 },
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'x', 'y', 'radius'],
      properties: {
        kind: { const: 'circle' },
        x: coordinate,
        y: coordinate,
        radius: coordinate,
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'fromX', 'fromY', 'toX', 'toY'],
      properties: {
        kind: { const: 'arrow' },
        fromX: coordinate,
        fromY: coordinate,
        toX: coordinate,
        toY: coordinate,
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'x', 'y'],
      properties: {
        kind: { const: 'point' },
        x: coordinate,
        y: coordinate,
        label: { type: 'string', maxLength: 120 },
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    },
    {
      type: 'object',
      additionalProperties: false,
      required: ['kind', 'points'],
      properties: {
        kind: { const: 'path' },
        points: {
          type: 'array',
          minItems: 2,
          maxItems: 64,
          items: { type: 'object', additionalProperties: false, required: ['x', 'y'], properties: { x: coordinate, y: coordinate } }
        },
        color: { type: 'string' },
        background: { type: 'string' },
        ttlMs: { type: 'number', minimum: 0 }
      }
    }
  ]
}

// One end of a drag: a place, or a thing by its number or words. With `side`, just above or below it.
const dragEnd = {
  type: 'object',
  additionalProperties: false,
  required: [],
  properties: { x: coordinate, y: coordinate, element, label, side: { enum: ['above', 'below'] } }
}

export const ACTION_PLAN_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['actions'],
  properties: {
    // Emit `actions` BEFORE `say` so constrained decoding (OpenAI, Codex, Claude CLI)
    // streams the first executable action immediately instead of stalling behind narration.
    actions: {
      type: 'array',
      maxItems: 12,
      items: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: { type: { const: 'click' }, x: coordinate, y: coordinate, element, label: clickLabel, modifiers, effect: { enum: ['deletes', 'sends', 'pays', 'grants'] } }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: { type: { const: 'double-click' }, x: coordinate, y: coordinate, element, label, modifiers }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: { type: { const: 'triple-click' }, x: coordinate, y: coordinate, element, label, modifiers }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: { type: { const: 'right-click' }, x: coordinate, y: coordinate, element, label, modifiers }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: {
              type: { const: 'move' },
              x: coordinate,
              y: coordinate,
              label,
              durationMs: { type: 'number', minimum: 0, maximum: 5000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'from', 'to'],
            properties: {
              type: { const: 'drag' },
              from: dragEnd,
              to: dragEnd,
              durationMs: { type: 'number', minimum: 0, maximum: 5000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'direction', 'amount'],
            properties: {
              type: { const: 'scroll' },
              direction: { enum: ['up', 'down', 'left', 'right'] },
              amount: { type: 'number', minimum: 1, maximum: 5000 },
              x: coordinate,
              y: coordinate
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'text'],
            properties: {
              type: { const: 'type' },
              text: { type: 'string', maxLength: 4000 },
              element,
              clear: { type: 'boolean' },
              submit: { type: 'boolean' }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'keys'],
            properties: {
              type: { const: 'key' },
              keys: {
                type: 'array',
                minItems: 1,
                maxItems: 4,
                items: { type: 'string', minLength: 1, maxLength: 24 }
              }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'app'],
            properties: {
              type: { const: 'open-app' },
              app: { type: 'string', minLength: 1, maxLength: 120 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'ms'],
            properties: {
              type: { const: 'wait' },
              ms: { type: 'number', minimum: 0, maximum: 60000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'text'],
            properties: {
              type: { const: 'say' },
              text: { type: 'string', maxLength: 1000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: {
              type: { const: 'annotate' },
              element,
              annotation: annotationSchema
            }
          },
          // Branches of their own: under a strict schema every field of a branch is written out, null or not.
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'label', 'row'],
            properties: { type: { const: 'click' }, label, row: { type: 'string', minLength: 1, maxLength: 80 } }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'label', 'text'],
            properties: { type: { const: 'type' }, label, text: { type: 'string', maxLength: 4000 }, clear: { type: 'boolean' }, submit: { type: 'boolean' } }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'links'],
            properties: {
              type: { const: 'read' },
              links: { type: 'array', minItems: 1, maxItems: 10, items: { anyOf: [{ type: 'integer', minimum: 1, maximum: 99999 }, { type: 'string', minLength: 1, maxLength: 120 }] } }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'x', 'y', 'width', 'height'],
            properties: {
              type: { const: 'inspect' },
              x: coordinate,
              y: coordinate,
              width: { type: 'number', minimum: 20, maximum: 1000 },
              height: { type: 'number', minimum: 20, maximum: 1000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'question'],
            properties: {
              type: { const: 'ask' },
              question: { type: 'string', maxLength: 400 },
              options: { type: 'array', maxItems: 4, items: { type: 'string', maxLength: 60 } }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: {
              type: { const: 'done' },
              summary: { type: 'string', maxLength: 1000 },
              when: { type: 'string', maxLength: 80 }
            }
          }
        ]
      }
    },
    note: { type: 'string', maxLength: 300 },
    left: { type: 'string', maxLength: 300 },
    say: { type: 'string', maxLength: 1000 }
  }
} as const

/**
 * Schema variant for Realtime / Live sessions that see frames without a numbered
 * `#N` element list: omitting `element` prevents hallucinated element IDs.
 */
export function stripElementFromActionSchema(schema: unknown): unknown {
  const copy = structuredClone(schema) as {
    properties?: {
      actions?: {
        items?: {
          oneOf?: Array<{ properties?: Record<string, unknown> }>
          anyOf?: Array<{ properties?: Record<string, unknown> }>
        }
      }
    }
  }
  const branches =
    copy.properties?.actions?.items?.oneOf ?? copy.properties?.actions?.items?.anyOf ?? []
  for (const branch of branches) {
    delete branch.properties?.['element']
    // Both ends of a drag as well.
    for (const end of [branch.properties?.['from'], branch.properties?.['to']]) delete (end as { properties?: Record<string, unknown> } | undefined)?.properties?.['element']
  }
  return copy
}

/** More than the prompt asks for (12): inviting eleven people or filling a form five times is one reply (TASK-88). */
export const MAX_ACTIONS_PER_TURN = 40

/**
 * Convert a standard JSON Schema into the OpenAI strict `response_format`
 * dialect (`anyOf` instead of `oneOf`, explicit `type` on `const` nodes,
 * `additionalProperties: false`, and every property listed in `required` with
 * optional fields nullable). Shared by OpenAI Responses API and Codex CLI.
 */
export function toStrictJsonSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(toStrictJsonSchema)
  if (!schema || typeof schema !== 'object') return schema
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(schema as Record<string, unknown>)) {
    if (key === 'oneOf') out['anyOf'] = toStrictJsonSchema(value)
    else out[key] = toStrictJsonSchema(value)
  }
  if (out['const'] !== undefined && out['type'] === undefined) {
    out['type'] =
      typeof out['const'] === 'string'
        ? 'string'
        : typeof out['const'] === 'number'
          ? 'number'
          : 'boolean'
  }
  const properties = out['properties']
  if (
    out['type'] === 'object' &&
    properties &&
    typeof properties === 'object' &&
    !Array.isArray(properties)
  ) {
    const required = new Set(Array.isArray(out['required']) ? (out['required'] as string[]) : [])
    const next: Record<string, unknown> = {}
    for (const [name, propSchema] of Object.entries(properties as Record<string, unknown>)) {
      next[name] = required.has(name) ? propSchema : { anyOf: [propSchema, { type: 'null' }] }
    }
    out['properties'] = next
    out['required'] = Object.keys(next)
    out['additionalProperties'] = false
  }
  return out
}

/** Remove null-valued object keys introduced by strict nullable optional fields. */
export function stripNullValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNullValues)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (item === null) continue
    out[key] = stripNullValues(item)
  }
  return out
}

/** The actions a plan without a schema may name by their key, with more keys beside it. */
const NAMED_BY_KEY = /^(?:(?:double-|triple-|right-)?click|move|drag|scroll|key|open-app)$/
const isPart = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** {"from":[400,400]}: a place written as two numbers. */
function dragEnds(action: unknown): unknown {
  if (!isPart(action) || action['type'] !== 'drag') return action
  const place = (end: unknown): unknown => (Array.isArray(end) && end.length === 2 && end.every((n) => typeof n === 'number') ? { x: end[0], y: end[1] } : end)
  return { ...action, from: place(action['from']), to: place(action['to']) }
}

/**
 * {"scroll":{"direction":"down"}} → {"type":"scroll","direction":"down"}: an action named by a key of its own (Gemini, gemma4,
 * unschema'd). What stands beside that key belongs to it as well: {"click":{"label":"보류"},"element":8} was thrown away and
 * asked for again until the request ran out of tries (gemma4:31b, 2026-12-23).
 */
function typedAction(action: unknown): unknown {
  if (!isPart(action)) return action
  if ('type' in action) {
    const { type } = action
    // {"type":"click","element":10,"click":{"label":"11:00"}}
    if (typeof type !== 'string' || !NAMED_BY_KEY.test(type) || !isPart(action[type])) return action
    const { [type]: body, ...beside } = action
    return { ...beside, ...(body as Record<string, unknown>), type }
  }
  const keys = Object.keys(action)
  const named = keys.filter((key) => NAMED_BY_KEY.test(key))
  const name = keys.length === 1 ? keys[0]! : named.length === 1 ? named[0]! : undefined
  if (name === undefined) return action
  const { [name]: body, ...beside } = action
  // {"click":32}: the number of a listed control (gemma4:31b, 2026-12-22), thrown away and asked for again until then.
  if (/click$/.test(name) && Number.isInteger(body)) return { ...beside, type: name, element: body }
  if (name === 'say' && typeof body === 'string') return { type: name, text: body }
  if (name === 'open-app' && typeof body === 'string') return { ...beside, type: name, app: body }
  // {"key":["cmd","s"]} and wait{1000}, as the list of actions in the prompt writes them (gemma4:31b, 2026-12-23).
  if (name === 'key' && (typeof body === 'string' || (Array.isArray(body) && body.length > 0 && body.every((one) => typeof one === 'string')))) return { ...beside, type: name, keys: typeof body === 'string' ? [body] : body }
  if (name === 'wait' && typeof body === 'number') return { type: name, ms: body }
  return isPart(body) ? { ...beside, ...body, type: name } : action
}

export function typedActions(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object') return payload
  // {"note":"…","say":"모두 초대했습니다","done":{…}}, with nothing more to press and so no list at all (step-5, 12-25: refused, and asked for again).
  const { actions: listed, done: over, say } = payload as { actions?: unknown; done?: unknown; say?: unknown }
  if (listed === undefined && ((over !== undefined && over !== null && over !== false) || (typeof say === 'string' && say.trim()))) return typedActions({ ...payload, actions: [] })
  if (!Array.isArray(listed)) return payload
  const actions = (payload as { actions: unknown[] }).actions.map((action) => dragEnds(typedAction(action)))
  // {"actions":[…],"done":{"summary":"…"}}: the done of the plan, put beside it (gpt-6-luna without a schema, 2026-12-22).
  const done = (payload as { done?: unknown }).done
  const told = typeof done === 'string' && done.trim().length > 1 && !/^(?:false|no|none|null)$/i.test(done.trim())
  const ended = done === true || told || (typeof done === 'object' && done !== null && !Array.isArray(done))
  if (ended && !actions.some((action) => (action as { type?: unknown } | null)?.type === 'done')) actions.push({ type: 'done', ...(done === true ? {} : told ? (/^(?:true|yes)$/i.test(done.trim()) ? {} : { summary: done }) : (done as Record<string, unknown>)) })
  return { ...(payload as Record<string, unknown>), actions }
}
