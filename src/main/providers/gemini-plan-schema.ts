const NUMBER = { type: 'number' }
const STRING = { type: 'string' }

// The action plan in the OpenAPI subset Gemini accepts: Live's act-tool arguments and the turn model's
// responseSchema. Measured 12-19 without it: Live wrote the plan as a half-quoted string ({"x":676,y:181})
// and gemini-3.5-flash-lite left out "type" in every action; with it, both answer in this shape.
export const GEMINI_PLAN_SCHEMA = {
  type: 'object',
  // Stream `actions` BEFORE `say` so ActionStream dispatches the first action while Gemini still streams.
  propertyOrdering: ['actions', 'say'],
  properties: {
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['click', 'double-click', 'triple-click', 'right-click', 'move', 'drag', 'scroll', 'type', 'key', 'open-app', 'wait', 'say', 'annotate', 'inspect', 'ask', 'done']
          },
          x: NUMBER,
          y: NUMBER,
          width: NUMBER,
          height: NUMBER,
          element: { type: 'integer', description: 'The number of a listed control to click or type into, instead of x and y.' },
          label: { type: 'string', description: 'The visible text of the control clicked.' },
          modifiers: { type: 'array', items: { type: 'string', enum: ['cmd', 'shift', 'alt', 'ctrl'] }, description: 'Optional modifier keys held during click.' },
          clear: { type: 'boolean', description: 'Select all and clear the field before typing.' },
          submit: { type: 'boolean', description: 'Press Enter after typing.' },
          direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
          amount: NUMBER,
          durationMs: NUMBER,
          text: { type: 'string', description: 'Text to type or say.' },
          keys: { type: 'array', items: STRING, description: 'Key combo, e.g. ["cmd","c"].' },
          app: { type: 'string', description: 'App name or https URL to open.' },
          ms: NUMBER,
          from: { type: 'object', properties: { x: NUMBER, y: NUMBER } },
          to: { type: 'object', properties: { x: NUMBER, y: NUMBER } },
          question: STRING,
          summary: STRING,
          annotation: {
            type: 'object',
            properties: {
              kind: { type: 'string', enum: ['point', 'circle', 'box', 'arrow', 'label', 'path'] },
              x: NUMBER,
              y: NUMBER,
              width: NUMBER,
              height: NUMBER,
              radius: NUMBER,
              fromX: NUMBER,
              fromY: NUMBER,
              toX: NUMBER,
              toY: NUMBER,
              points: { type: 'array', items: { type: 'object', properties: { x: NUMBER, y: NUMBER } } },
              text: STRING,
              label: STRING,
              color: STRING,
              background: STRING,
              ttlMs: NUMBER
            },
            required: ['kind']
          }
        },
        required: ['type']
      }
    },
    say: { type: 'string', description: 'One short sentence to the user, in their language.' }
  },
  required: ['actions']
}

/**
 * Live sees frames, never the numbered list: measured 12-20, gemini-3.1-flash-live made up numbers
 * ("element": 1782) when the field was offered. Live names controls by label instead.
 */
export const GEMINI_LIVE_ACT_SCHEMA = withoutElement(GEMINI_PLAN_SCHEMA)

function withoutElement(schema: typeof GEMINI_PLAN_SCHEMA): typeof GEMINI_PLAN_SCHEMA {
  const copy = structuredClone(schema)
  delete (copy.properties.actions.items.properties as Record<string, unknown>)['element']
  return copy
}
