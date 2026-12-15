import { describe, expect, it } from 'vitest'
import { ACTION_PLAN_JSON_SCHEMA, ACTION_TYPES, COORDINATE_SPACE, isActionType } from '@shared/index'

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
})
