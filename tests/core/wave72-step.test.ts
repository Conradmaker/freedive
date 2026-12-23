import { saysItWill } from '../../src/main/core/done-check'
import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { ActionStream } from '../../src/main/core/action-stream'
import { validateActionPlan } from '../../src/main/core/action-validation'
import { wroteName } from '../../src/main/core/everyday-steps'
import { cutNumber, rightSums } from '../../src/main/core/typing-checks'

// TASK-72: what step-5 wrote in the five errands of the published Skydive review, and what the app now makes of it.
describe('a number of the request, cut in the middle', () => {
  const request = '서지우 님이 오크 도마 2개를 전주시 완산구 팔달로 7로 2027년 1월 17일에 받고 싶대. 전화는 010-0000-5050이야.'

  it('is noticed before it is typed', () => {
    expect(cutNumber('전주시 완산구 팔달로 7로 202', request)).toEqual({ number: '2027', date: '2027년 1월 17일' })
    expect(cutNumber('010-0000-50', request)).toEqual({ number: '5050' })
    expect(cutNumber('Ship to 14 Elm Road, unit 1', 'ship to 14 Elm Road, unit 125 please')).toEqual({ number: '125' })
  })

  it('whole numbers, numbers of its own and bare digits pass', () => {
    for (const text of ['전주시 완산구 팔달로 7', '2', '20', '2027-01-17', '010-0000-5050', '팔달로 7로 2027', '서지우', '메모 12', '']) expect(cutNumber(text, request), text).toBeUndefined()
    expect(cutNumber('room 1', 'book room 1, not room 12')).toBeUndefined()
  })
})

describe('sums in a note', () => {
  it('are worked out again, and the wrong ones put right wherever the note says them', () => {
    const { note, wrong } = rightSums('부산 6726-7258=-532, 광주 12,436-7,829=4,707. 가장 많이 늘어난 곳은 광주, 4,707')
    expect(wrong).toEqual([{ sum: '12,436-7,829', said: '4,707', is: '4,607' }])
    expect(note).toBe('부산 6726-7258=-532, 광주 12,436-7,829=4,607. 가장 많이 늘어난 곳은 광주, 4,607')
  })

  it('right ones, rounded ones and what is no sum stay as they are', () => {
    for (const text of ['12436-7829=4607', '100+20+3=123', '1000/3=333.33', '1000/3=333', '250*1.19=297.5', '2,540원-640원=1,900원', '2027-01-17', 'A-1757=2', '10%=5', '3+4*2=14', 'x=5', '']) expect(rightSums(text), text).toEqual({ note: text, wrong: [] })
    expect(rightSums('1200+300=1400').wrong[0]!.is).toBe('1500')
    expect(rightSums('90.5-10.2=80.2').wrong[0]!.is).toBe('80.3')
  })
})

describe('the name of a control written outside its click', () => {
  const reply = [{ type: 'click', element: 33 }, { label: '무제 폴더' }, { type: 'click', label: '파일 > 이름 변경' }]

  it('is left out and the rest of the reply runs', () => {
    const plan = validateActionPlan({ actions: reply })
    expect(plan.ok).toBe(true)
    expect(plan.actions).toHaveLength(2)
  })

  it('the same while the reply is still coming in', () => {
    const got: Action[] = []
    const stream = new ActionStream((action) => got.push(action))
    stream.push(JSON.stringify({ actions: reply }))
    expect(got.map((action) => action.type)).toEqual(['click', 'click'])
  })

  it('a name after anything else is still an error: what to do with it is not known', () => {
    expect(validateActionPlan({ actions: [{ type: 'key', keys: ['tab'] }, { label: 'Save' }] }).ok).toBe(false)
    expect(validateActionPlan({ actions: [{ type: 'click', element: 3, label: 'Open' }, { label: 'Save' }] }).ok).toBe(false)
  })
})

describe('Return after a name', () => {
  const folder = { type: 'click', x: 0, y: 0, label: '파일 > 새로운 폴더', menu: ['파일', '새로운 폴더'] } as Action
  const type = (text: string): Action => ({ type: 'type', text })
  it('is known also with the old name chosen or its field clicked in between', () => {
    expect(wroteName([folder, type('사진')])).toBe(true)
    expect(wroteName([folder, { type: 'key', keys: ['cmd', 'a'] }, type('사진')])).toBe(true)
    expect(wroteName([folder, { type: 'click', x: 1, y: 1, label: '이름' }, type('사진')])).toBe(true)
  })
  it('not after another click, another text, or without a folder', () => {
    expect(wroteName([folder, { type: 'click', x: 1, y: 1, label: '보내기' }, type('사진')])).toBe(false)
    expect(wroteName([folder, type('사진'), type('메모')])).toBe(false)
    expect(wroteName([type('사진')])).toBe(false)
    expect(wroteName([folder])).toBe(false)
  })
})

describe('a reply that only says what comes next', () => {
  it('is told from a question', () => {
    for (const say of ['언어 선택에서 영어판을 다시 선택하겠습니다.', "I'll open the language list again.", 'Now let me go back and pick English.', '我来重新选择英文版。'])
      expect(saysItWill(say), say).toBe(true)
    for (const say of ['어느 계정을 쓸지 알려 주시면 진행하겠습니다.', 'Tell me which file and I will open it.', '영어판으로 바꿨습니다.', '어떤 걸 고를까요?', 'The page is in English now.', undefined])
      expect(saysItWill(say), say).toBe(false)
  })
})
