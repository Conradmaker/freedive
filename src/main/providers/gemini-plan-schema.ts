const NUMBER = { type: 'number' }
const STRING = { type: 'string' }

// The action plan in the OpenAPI subset Gemini accepts: Live's act-tool arguments and the turn model's
// responseSchema. Measured 12-19 without it: Live wrote the plan as a half-quoted string ({"x":676,y:181})
// and gemini-3.5-flash-lite left out "type" in every action; with it, both answer in this shape.
export const GEMINI_PLAN_SCHEMA = {
  type: 'object',
  // Stream `actions` BEFORE `say` so ActionStream dispatches the first action while Gemini still streams.
  propertyOrdering: ['actions', 'note', 'left', 'say'],
  properties: {
    actions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['click', 'double-click', 'triple-click', 'right-click', 'move', 'drag', 'scroll', 'type', 'key', 'open-app', 'wait', 'say', 'annotate', 'inspect', 'read', 'ask', 'done']
          },
          x: NUMBER,
          y: NUMBER,
          width: NUMBER,
          height: NUMBER,
          element: { type: 'integer', description: 'The number of a listed control to click or type into, instead of x and y.' },
          label: { type: 'string', description: 'The visible text of the control clicked.' },
          row: { type: 'string', description: 'With a label many rows have: the name of its own row.' },
          links: { type: 'array', items: STRING, description: 'With read: the numbers or names of the links whose pages are to be read.' },
          modifiers: { type: 'array', items: { type: 'string', enum: ['cmd', 'shift', 'alt', 'ctrl'] }, description: 'Optional modifier keys held during click.' },
          effect: { type: 'string', enum: ['deletes', 'sends', 'pays', 'grants'], description: 'What a click brings about when its label does not say so.' },
          clear: { type: 'boolean', description: 'Select all and clear the field before typing.' },
          submit: { type: 'boolean', description: 'Press Enter after typing.' },
          direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
          amount: NUMBER,
          durationMs: NUMBER,
          text: { type: 'string', description: 'Text to type or say.' },
          keys: { type: 'array', items: STRING, description: 'Key combo, e.g. ["cmd","c"].' },
          app: { type: 'string', description: 'App name or https URL to open.' },
          ms: NUMBER,
          from: { type: 'object', properties: { x: NUMBER, y: NUMBER, element: { type: 'integer' }, label: STRING } },
          to: { type: 'object', properties: { x: NUMBER, y: NUMBER, element: { type: 'integer' }, label: STRING, side: { type: 'string', enum: ['above', 'below'] } } },
          question: STRING,
          options: { type: 'array', items: STRING, description: 'With ask: two to four short answers to pick from.' },
          summary: STRING,
          when: STRING,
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
    note: { type: 'string', description: 'Exact facts on this screen that a later screen needs; it will not be shown again.' },
    left: { type: 'string', description: 'What of a request in several parts is still to do once these actions have run; empty when nothing is.' },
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
  const fields = copy.properties.actions.items.properties
  for (const one of [fields, fields.from.properties, fields.to.properties]) delete (one as Record<string, unknown>)['element']
  // A live session has seen every screen itself.
  delete (copy.properties as Record<string, unknown>)['note']
  delete (copy.properties as Record<string, unknown>)['left']
  copy.propertyOrdering = copy.propertyOrdering.filter((name) => name !== 'note' && name !== 'left')
  return copy
}
