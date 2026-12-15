/**
 * JSON Schema for structured model output shared by BYOK and CLI providers.
 * It mirrors `ActionPlan` in `./actions.ts` and is deliberately vendor-neutral.
 */

const coordinate = { type: 'number', minimum: 0, maximum: 1000 }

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
    say: { type: 'string', maxLength: 400 },
    actions: {
      type: 'array',
      maxItems: 8,
      items: {
        oneOf: [
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'x', 'y'],
            properties: { type: { const: 'click' }, x: coordinate, y: coordinate }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'x', 'y'],
            properties: { type: { const: 'double-click' }, x: coordinate, y: coordinate }
          },
          {
            type: 'object',
            additionalProperties: false,
            required: ['type', 'x', 'y'],
            properties: { type: { const: 'right-click' }, x: coordinate, y: coordinate }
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
              text: { type: 'string', maxLength: 4000 }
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
            required: ['type', 'annotation'],
            properties: {
              type: { const: 'annotate' },
              annotation: annotationSchema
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
    }
  }
} as const

export const MAX_ACTIONS_PER_TURN = 8
