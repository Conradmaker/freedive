import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { picksByValue } from '../../src/main/core/blind-step'
import { goesOut, stillUntyped } from '../../src/main/core/came-up'
import { claimsUndone } from '../../src/main/core/done-check'
import { buildTurnUserPrompt } from '../../src/main/core/prompt'
import { listElsewhere } from '../../src/main/core/scroll-where'

// TASK-75: what ten more brains got wrong and Freedive let through (2026-12-23).
describe('modifiers written as a word', () => {
  const held = (modifiers: unknown): unknown => (validateActionPlan({ actions: [{ type: 'click', x: 1, y: 2, modifiers }] }).actions[0] as { modifiers?: unknown }).modifiers
  it('count as much as a list', () => {
    expect(held('cmd')).toEqual(['cmd'])
    expect(held('cmd+shift')).toEqual(['cmd', 'shift'])
    expect(held(['cmd'])).toEqual(['cmd'])
    expect(held('sideways')).toBeUndefined()
  })
})

describe('a done that claims a deed when nothing was done', () => {
  it('is one that says something was made otherwise', () => {
    expect(claimsUndone('Switch my subscription to the plan with the most storage', 'Switched to Family plan')).toBe(true)
    expect(claimsUndone('다크 모드로 바꿔 줘', '다크 모드로 바꿨어요.')).toBe(true)
    expect(claimsUndone('메모 저장해 줘', '요청을 완료했습니다.')).toBe(true)
  })
  it('and not one that says it was so, answers a question or tells what is there', () => {
    expect(claimsUndone('다크 모드로 바꿔 줘', '이미 다크 모드로 설정했던 상태예요.')).toBe(false)
    expect(claimsUndone('Turn on Wi-Fi', 'Wi-Fi is already turned on.')).toBe(false)
    expect(claimsUndone('who sent the last mail?', 'Dana sent it.')).toBe(false)
    expect(claimsUndone('이 메일 요약해 줘', '지민 님이 회의를 옮겼어요.')).toBe(false)
    expect(claimsUndone('안녕', '안녕하세요!')).toBe(false)
    // To look and tell is the whole request: what others did is the answer.
    for (const [said, answer] of [['화면 내용 말해줘', '지민 님이 파일을 보냈어요.'], ['메일 왔는지 확인해 줘', '다나가 메일을 보냈습니다.'], ['check my mail', 'Dana sent the report.'], ['이거 뭐라고 쓴 거야', '회의를 옮겼다는 뜻이에요.']] as const) expect(claimsUndone(said, answer), said).toBe(false)
    expect(claimsUndone('Mark all mail as read', 'I updated all mail as read.')).toBe(true)
  })
})

describe('sending without the text that was to go with it', () => {
  const type = (text: string, field: string): { action: Action; field: string } => ({ action: { type: 'type', text }, field })
  it('knows which text is still missing', () => {
    const missing = [{ text: 'INV-48213', field: 'Message' }]
    expect(stillUntyped(missing, [], [])).toEqual(missing)
    expect(stillUntyped(missing, ['ok: type'], [type('INV-48213', 'Message')])).toEqual([])
    expect(stillUntyped(missing, ['ok: type'], [type('INV-48218', 'Message')])).toEqual([])
    expect(stillUntyped(missing, ['skipped: x'], [type('INV-48213', 'Message')])).toEqual(missing)
  })
  it('and what sends', () => {
    const click = (label: string, effect?: 'sends' | 'pays' | 'deletes'): Action => ({ type: 'click', x: 1, y: 1, label, ...(effect ? { effect } : {}) })
    for (const label of ['Send', '보내기', 'Submit', '주문하기', '送信', '发送']) expect(goesOut(click(label)), label).toBe(true)
    expect(goesOut(click('OK', 'sends'))).toBe(true)
    for (const label of ['Message', '저장', 'Cancel', 'Sender']) expect(goesOut(click(label)), label).toBe(false)
  })
})

describe('the most or least of something', () => {
  it('is a pick by value, not the newest or the first', () => {
    for (const said of ['Switch my subscription to the plan with the most storage', '제일 싼 거 담아 줘', '가장 큰 파일 지워 줘', 'pick the cheapest flight', 'delete the largest file', 'open the nearest store', '一番安いのを選んで', '选最便宜的']) expect(picksByValue(said), said).toBe(true)
    for (const said of ['open the most recent mail', '가장 최근 메일 열어 줘', '제일 위에 있는 거 눌러 줘', 'send the request to the west team', '설정 열어 줘']) expect(picksByValue(said), said).toBe(false)
  })
  it('asks for the values before the choice', () => {
    const shape = { apps: [], parts: false, long: false }
    const prompt = (compares: boolean): string => buildTurnUserPrompt({ userText: 'the plan with the most storage', shape: { ...shape, compares } } as unknown as Parameters<typeof buildTurnUserPrompt>[0])
    expect(prompt(true)).toContain('each candidate with its value')
    expect(prompt(false)).not.toContain('each candidate with its value')
  })
})

describe('a scroll beside the list', () => {
  const rows = Array.from({ length: 9 }, (_, index) => ({ role: 'Button', label: `Row ${index + 1}`, x: 140, y: 120 + index * 60, width: 200, height: 50 }))
  it('is told where the list is', () => {
    expect(listElsewhere(rows, { x: 500, y: 500 })).toEqual({ x: 140, y: 360, first: 'Row 1' })
  })
  it('and not when it was on it, or there is none', () => {
    expect(listElsewhere(rows, { x: 180, y: 400 })).toBeUndefined()
    expect(listElsewhere(rows.slice(0, 4), { x: 500, y: 500 })).toBeUndefined()
    expect(listElsewhere(undefined, { x: 500, y: 500 })).toBeUndefined()
  })
})
