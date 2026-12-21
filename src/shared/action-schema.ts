/**
 * JSON Schema for structured model output shared by BYOK and CLI providers.
 * It mirrors `ActionPlan` in `./actions.ts` and is deliberately vendor-neutral.
 */

const coordinate = { type: 'number', minimum: 0, maximum: 1000 }
// Numbered AX control from the visible element list (click{element: 12}).
const element = { type: 'integer', minimum: 1, maximum: 99999 }
// Visible text of the clicked control ("Send"); risky labels ask first.
const label = { type: 'string', maxLength: 60 }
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

const pointSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['x', 'y'],
  properties: { x: coordinate, y: coordinate }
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
      maxItems: 8,
      items: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: { type: { const: 'click' }, x: coordinate, y: coordinate, element, label, modifiers }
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
            required: ['type', 'x', 'y'],
            properties: {
              type: { const: 'move' },
              x: coordinate,
              y: coordinate,
              durationMs: { type: 'number', minimum: 0, maximum: 5000 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'from', 'to'],
            properties: {
              type: { const: 'drag' },
              from: pointSchema,
              to: pointSchema,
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
              text: { type: 'string', maxLength: 400 }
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
              question: { type: 'string', maxLength: 400 }
            }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type'],
            properties: {
              type: { const: 'done' },
              summary: { type: 'string', maxLength: 400 }
            }
          }
        ]
      }
    },
    say: { type: 'string', maxLength: 400 }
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
    if (branch.properties && 'element' in branch.properties) {
      delete branch.properties['element']
    }
  }
  return copy
}

export const MAX_ACTIONS_PER_TURN = 8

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

/** {"scroll":{"direction":"down"}} → {"type":"scroll","direction":"down"}: an action named by its only key (Gemini, unschema'd). */
export function typedActions(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { actions?: unknown }).actions)) return payload
  const actions = (payload as { actions: unknown[] }).actions.map((action) => {
    if (!action || typeof action !== 'object' || 'type' in action) return action
    const keys = Object.keys(action)
    const only = keys.length === 1 ? keys[0] : undefined
    const body = only ? (action as Record<string, unknown>)[only] : undefined
    return only && body && typeof body === 'object' && !Array.isArray(body) ? { type: only, ...(body as Record<string, unknown>) } : action
  })
  return { ...(payload as Record<string, unknown>), actions }
}
