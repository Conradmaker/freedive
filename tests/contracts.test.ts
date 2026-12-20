import { describe, expect, it } from 'vitest'
import { ACTION_PLAN_JSON_SCHEMA, ACTION_TYPES, COORDINATE_SPACE, isActionType, toStrictJsonSchema } from '@shared/index'
import { GEMINI_PLAN_SCHEMA } from '../src/main/providers/gemini-plan-schema'

describe('shared contracts', () => {
  it('exposes the normalized coordinate space', () => {
    expect(COORDINATE_SPACE).toBe(1000)
  })

  it('recognises every action type', () => {
    for (const type of ACTION_TYPES) expect(isActionType(type)).toBe(true)
    expect(isActionType('teleport')).toBe(false)
  })

  it('describes an action plan schema for structured output', () => {
    expect(ACTION_PLAN_JSON_SCHEMA.type).toBe('object')
    expect(ACTION_PLAN_JSON_SCHEMA.properties.actions.type).toBe('array')
  })

  it('allows numbered AX element targeting in strict JSON schema for clicks and annotations', () => {
    const strict = toStrictJsonSchema(ACTION_PLAN_JSON_SCHEMA) as {
      properties: { actions: { items: { anyOf: Array<{ properties: Record<string, unknown>; required: string[] }> } } }
    }
    const variants = strict.properties.actions.items.anyOf
    for (const kind of ['click', 'double-click', 'right-click', 'annotate']) {
      const variant = variants.find((v) => (v.properties['type'] as { const?: string })?.const === kind)
      expect(variant, `missing variant ${kind}`).toBeDefined()
      expect(variant?.properties['element']).toBeDefined()
      expect(variant?.required).toContain('element')
    }
  })

  it('keeps Gemini plan schema aligned with say, durationMs and path annotations', () => {
    const types = GEMINI_PLAN_SCHEMA.properties.actions.items.properties.type.enum
    expect(types).toContain('say')
    expect(GEMINI_PLAN_SCHEMA.properties.actions.items.properties.durationMs).toBeDefined()
    const annotationProps = GEMINI_PLAN_SCHEMA.properties.actions.items.properties.annotation.properties
    expect(annotationProps.kind.enum).toContain('path')
    expect(annotationProps.points).toBeDefined()
    expect(annotationProps.color).toBeDefined()
    expect(annotationProps.ttlMs).toBeDefined()
  })
})
