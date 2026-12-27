import { describe, expect, it } from 'vitest'
import { everydayAsk } from '../../src/main/core/everyday-asks'
import { otherHalf, pickMenu, type MenuCommand } from '../../src/main/core/menu-commands'
import { bothSay } from '../../src/main/core/short-said'
import { withoutRemarks } from '../../src/main/core/said-parts'

const command = (path: string, more: Partial<MenuCommand> = {}): MenuCommand => ({ path: path.split(' > '), ...more }) as MenuCommand

describe('the command that takes another back (TASK-94)', () => {
  it.each([
    ['파일 > 메모 고정', '파일 > 메모 고정 해제'],
    ['보기 > 사이드바 가리기', '보기 > 사이드바 보기'],
    ['File > Pin Note', 'File > Unpin Note'],
    ['View > Hide Sidebar', 'View > Show Sidebar'],
    ['ファイル > メモを固定', 'ファイル > メモの固定を解除']
  ])('%s', (done, back) => {
    const now = [command(back), command('파일 > 새로운 메모'), command('View > Show Toolbar'), command('다른 메뉴 > 메모 고정 해제')]
    expect(otherHalf(done.split(' > '), now)?.path.join(' > ')).toBe(back)
  })
  it('one with a tick is the same once more', () => {
    expect(otherHalf(['보기', '격자선'], [command('보기 > 격자선', { on: true })])?.path).toEqual(['보기', '격자선'])
  })
  it('none for what has no other half, or cannot be run', () => {
    expect(otherHalf(['File', 'Export…'], [command('File > Export…'), command('File > Print…')])).toBeUndefined()
    expect(otherHalf(['File', 'Pin Note'], [command('File > Unpin Note', { disabled: true })])).toBeUndefined()
  })
})

describe('what only looks like a command (TASK-94)', () => {
  const menu = [command('Format > Indentation > Increase'), command('Format > Indentation > Decrease'), command('이동 > 다운로드'), command('Go > Downloads')]
  it('"a bit more" is no indentation, and nothing is taken anywhere by going there', () => {
    expect(pickMenu('increase it a bit more', menu)).toBeUndefined()
    expect(pickMenu('이 파일 다운로드로 옮겨', menu)).toBeUndefined()
    expect(pickMenu('move this file to downloads', menu)).toBeUndefined()
    expect(pickMenu('increase indentation', menu)?.path.at(-1)).toBe('Increase')
  })
  it('"read this out loud" makes nothing louder', () => {
    expect(bothSay('turn up the volume', 'read this out loud')).toBeUndefined()
    expect(bothSay('turn up the volume', 'make it a bit louder')).toEqual([{ ask: 'volume', by: 1 }])
  })
  it('a place in a list may be written in digits', () => expect(bothSay('open the 2nd one', 'open the 2nd one')).toEqual([{ ask: 'item', at: 2, of: 'any' }]))
  it('"wait" in front of something else pauses nothing', () => {
    expect(withoutRemarks('等等，刚才那首再放一遍')).toBe('刚才那首再放一遍')
    expect(withoutRemarks('잠깐, 소리 좀 줄여 줘')).toBe('소리 좀 줄여 줘')
    expect(withoutRemarks('wait')).toBe('wait')
  })
  it('numbers of tabs and speeds as they are said', () => {
    expect(everydayAsk('3번 탭으로 가 줘')).toEqual({ ask: 'tab', at: 3 })
    expect(everydayAsk('배속 1.5로 바꿔')).toEqual({ ask: 'speed', to: 1.5 })
    expect(everydayAsk('일점오 배속으로')).toEqual({ ask: 'speed', to: 1.5 })
    // "More" is as much as usual, not a lot.
    expect(everydayAsk('もっと下')).toEqual(everydayAsk('下にスクロール'))
  })
})
