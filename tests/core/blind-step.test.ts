import { describe, expect, it } from 'vitest'
import { blindReady, blindStepRequest, groundedWithoutScreen } from '../../src/main/core/blind-step'

describe('text-first step', () => {
  it('goes without the screenshot only for requests to do something with listed controls', () => {
    for (const said of [
      'use the lighter look',
      'turn off keep focus in Freedive',
      'can you open the safety settings',
      '움직임 효과 줄여줘',
      '스테이지 매니저 켜줘',
      '고급 설정 열어줘',
      'ダークモードにして'
    ]) {
      expect(blindStepRequest(said), said).toBe(true)
    }
    for (const said of [
      // Writing goes into whatever is open, which only the picture shows: typed into the wrong list 3 of 4 times (TASK-56).
      'write be brief in the custom instructions',
      'add milk to my shopping list',
      '장보기 목록에 우유 추가해줘',
      // Questions and reading need the content.
      'what does keep focus do',
      'is dark mode on?',
      '이 설정은 뭐야',
      '배터리 몇 퍼센트야',
      'summarize this page',
      '이 메일 읽어줘',
      'find the cheapest flight',
      // How it looks, where it is, or what the user points at: only the picture shows it.
      'click the blue button',
      'press the icon in the top right',
      '왼쪽 위에 있는 버튼 눌러줘',
      'click this',
      '이거 눌러줘',
      // A number the user saw on screen is not the list's own #3.
      'click 3',
      ''
    ]) {
      expect(blindStepRequest(said), said).toBe(false)
    }
  })

  it('needs a few labeled controls to act from', () => {
    const control = (label: string) => ({ label })
    expect(blindReady(undefined)).toBe(false)
    expect(blindReady([control('Save'), control(''), control(' '), control('Cancel')])).toBe(false)
    expect(blindReady(['Light', 'Dark', 'System', 'Safety'].map(control))).toBe(true)
  })

  it('runs only what the control list grounds', () => {
    const click = { type: 'click' as const, x: 0, y: 0, element: 3 }
    expect(groundedWithoutScreen(click, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'click', x: 320, y: 120 }, undefined)).toBe(false)
    expect(groundedWithoutScreen({ type: 'right-click', x: 320, y: 120 }, undefined)).toBe(false)
    // Typing goes into a listed field, or the listed control clicked just before.
    expect(groundedWithoutScreen({ type: 'type', text: 'hi', element: 2 }, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'type', text: 'hi' }, click)).toBe(true)
    expect(groundedWithoutScreen({ type: 'type', text: 'hi' }, undefined)).toBe(false)
    expect(groundedWithoutScreen({ type: 'type', text: 'hi' }, { type: 'click', x: 5, y: 5 })).toBe(false)
    // Keys, plain scrolls, apps and replies need no picture; points, drags and crops do.
    expect(groundedWithoutScreen({ type: 'key', keys: ['cmd', 'w'] }, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'scroll', direction: 'down', amount: 3 }, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'scroll', direction: 'down', amount: 3, x: 400, y: 300 }, undefined)).toBe(false)
    expect(groundedWithoutScreen({ type: 'open-app', app: 'Notes' }, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'done', summary: 'ok' }, undefined)).toBe(true)
    expect(groundedWithoutScreen({ type: 'drag', from: { x: 1, y: 1 }, to: { x: 2, y: 2 } }, undefined)).toBe(false)
    expect(groundedWithoutScreen({ type: 'inspect', x: 0, y: 0, width: 10, height: 10 }, undefined)).toBe(false)
  })
})
