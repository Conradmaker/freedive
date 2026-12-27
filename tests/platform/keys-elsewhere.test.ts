import { describe, expect, it } from 'vitest'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { parseKeyCombo } from '../../src/main/core/risk'
import { toXdotoolKeySym } from '../../src/main/platform/linux'
import { windowsKeyCode } from '../../src/main/platform/windows'
import { systemKeyOf } from '../../src/shared/system-keys'
import { EVERYDAY_PHRASES } from '../fixtures/everyday-phrases'

// The rules that need no brain press keys on Windows and Linux too, where nobody here sees them do it: each has to be a key of that
// system, and one its driver knows. "주석 처리해 줘" in VS Code came to nothing on Windows, which had no "/" (found before 0.10.0).

/** What is in front, as the two drivers tell it: a name and a title. No controls and no menu bar are read there. */
const FRONTS = [
  { frontApp: 'Google Chrome', title: 'Big Buck Bunny - YouTube - Google Chrome', isBrowser: true },
  { frontApp: 'Code', title: 'index.ts - app - Visual Studio Code', isBrowser: false },
  { frontApp: 'Slack', title: 'dev-team - Slack', isBrowser: false },
  { frontApp: 'explorer', title: 'Downloads', isBrowser: false }
]
const IN_AN_EDITOR = ['터미널 열어 줘', 'open the terminal', '주석 처리해 줘', 'comment this out', '사이드바 닫아 줘']
const known = {
  win32: (key: string) => windowsKeyCode(key) !== undefined,
  linux: (key: string) => /^(?:[a-z0-9]|F\d{1,2}|[A-Za-z]{2,})$/.test(toXdotoolKeySym(key))
}

describe.each(['win32', 'linux'] as const)('the keys that the rules press on %s', (platform) => {
  it('are keys of that system, and its driver has them', () => {
    const [unknown, pressed] = [new Set<string>(), new Set<string>()]
    for (const front of FRONTS) {
      const said = [...EVERYDAY_PHRASES.flatMap(({ ko, en, ja, zh, hi }) => [...ko, ...en, ...ja, ...zh, ...hi]), ...(front.frontApp === 'Code' ? IN_AN_EDITOR : [])]
      for (const words of said) for (const action of parseLocalCommand(words, { ...front, activeApp: front.frontApp, platform, now: 0, typing: false } as never)?.actions ?? []) {
        if (action.type !== 'key' || systemKeyOf(action.keys)) continue
        const { modifiers, key } = parseKeyCombo(action.keys)
        pressed.add([...modifiers, key].join('+'))
        if (modifiers.includes('cmd') || !known[platform](key)) unknown.add(`${words} (${front.frontApp}): ${action.keys.join('+')}`)
      }
    }
    expect([...unknown]).toEqual([])
    // It did look at some.
    expect([...pressed]).toEqual(expect.arrayContaining(['ctrl+t', 'alt+left', 'ctrl+`', 'ctrl+/', 'ctrl+b']))
  })
  it('has the keys with a sign on them', () => {
    expect(['=', '-', '[', ']', '\\', ';', "'", ',', '.', '/', '`'].filter((key) => !known[platform](key))).toEqual([])
    expect(known[platform]('no such key')).toBe(false)
  })
})
