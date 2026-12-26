import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import { parseLocalCommand, type LocalCommandContext } from '../../src/main/core/local-commands'
import { normalizeKeyName, parseKeyCombo } from '../../src/main/core/risk'

// Cases taken from the reference projects' own tests, not written for Freedive (both MIT):
// Freefall tests/test_instant.py, test_instant_shortcuts.py, test_instant_browser_only.py
// (github.com/walidboulanouar/freefall) and Opensky test/shortcuts.test.js (github.com/saadkamal/opensky).
// Freedive's action shape differs, so each case checks the first action only. Where Freedive decides
// differently on purpose, the case says why instead of matching the reference.

const MAC: LocalCommandContext = { now: 100_000, platform: 'darwin', frontApp: 'Safari', userPointer: { x: 500, y: 500 }, lastScroll: null }

const show = (action: Action | undefined): string => {
  if (!action) return 'none'
  switch (action.type) {
    case 'scroll':
      return `scroll:${action.direction}`
    case 'key':
      return `key:${action.keys.join('+')}`
    case 'type':
      return `type:${action.text}`
    case 'open-app':
      return `open:${action.app}`
    default:
      return action.type
  }
}
const first = (text: string, context: LocalCommandContext = MAC): string => show(parseLocalCommand(text, context)?.actions[0])

describe('reference instant commands (Freefall, Opensky)', () => {
  it('runs the instant grammar Freefall runs, with no model', () => {
    const cases: Array<[string, string]> = [
      ['scroll down', 'scroll:down'],
      ['Scroll up 5', 'scroll:up'],
      ['scroll down by 2 notches', 'scroll:down'],
      ['scroll down a bit', 'scroll:down'],
      ['scroll up a lot', 'scroll:up'],
      ['please scroll down.', 'scroll:down'],
      ['Scroll down a full page', 'scroll:down'],
      ['scroll down a page', 'scroll:down'],
      ['scroll up one whole screen', 'scroll:up'],
      ['scroll down 2 pages', 'scroll:down'],
      ['scroll down three pages', 'scroll:down'],
      ['scroll up half a page', 'scroll:up'],
      ['page down', 'scroll:down'],
      ['Page up.', 'scroll:up'],
      ['Another page, please', 'scroll:down'],
      ['one more page', 'scroll:down'],
      ['next tab', 'key:ctrl+tab'],
      ['go to the previous tab', 'key:ctrl+shift+tab'],
      ['zoom in', 'key:cmd+='],
      ['zoom out', 'key:cmd+-'],
      ['press cmd+t', 'key:cmd+t'],
      ['press command shift t', 'key:cmd+shift+t'],
      ['press return', 'key:return'],
      ['click', 'click'],
      ['double click', 'double-click'],
      ['right-click here', 'right-click'],
      ['type hello world', 'type:hello world'],
      ['open Safari', 'open:Safari'],
      ['open System Settings', 'open:System Settings']
    ]
    for (const [text, want] of cases) expect(first(text), text).toBe(want)
  })

  it('maps the shortcut phrases to one chord each, per platform', () => {
    const phrases: Array<[string, string, string]> = [
      ['Open the find bar.', 'key:cmd+f', 'key:ctrl+f'],
      ['find', 'key:cmd+f', 'key:ctrl+f'],
      ['Find on this page', 'key:cmd+f', 'key:ctrl+f'],
      ['search this page', 'key:cmd+f', 'key:ctrl+f'],
      ['show find', 'key:cmd+f', 'key:ctrl+f'],
      ['Go back', 'key:cmd+[', 'key:alt+left'],
      ['back', 'key:cmd+[', 'key:alt+left'],
      ['go forward', 'key:cmd+]', 'key:alt+right'],
      ['Reload the page', 'key:cmd+r', 'key:ctrl+r'],
      ['refresh', 'key:cmd+r', 'key:ctrl+r'],
      ['New tab', 'key:cmd+t', 'key:ctrl+t'],
      ['open a new tab', 'key:cmd+t', 'key:ctrl+t'],
      ['undo', 'key:cmd+z', 'key:ctrl+z'],
      ['Undo that, please', 'key:cmd+z', 'key:ctrl+z']
    ]
    for (const [text, mac, other] of phrases) {
      expect(first(text), text).toBe(mac)
      expect(first(text, { ...MAC, platform: 'win32', frontApp: 'chrome.exe' }), text).toBe(other)
    }
  })

  it('leaves to the model what the references leave to theirs', () => {
    for (const text of [
      'find the cheapest flight to Lisbon',
      'open settings and turn on dark mode',
      'open the file in Preview',
      'type a reply to Anna',
      'type thanks, see you then',
      'press the blue button',
      'scroll down and click buy',
      'click the Send button',
      'again',
      'a little more',
      'type',
      'open',
      'find Jev on this page',
      'go back to the inbox',
      'go back and close it',
      'undo the last three edits',
      'forward',
      'forward this to Anna',
      'reload the app',
      'new tab with gmail',
      '"undo"',
      "search 'this page'",
      '“go back”',
      'scroll down 40 pages',
      'scroll down a page and click the link',
      'go to the next page of results',
      'another tab',
      'another',
      'another one',
      // Opensky
      'open ../Documents',
      'open the chrome folder',
      "don't open Chrome",
      'open the safari folder',
      'open app',
      'open up',
      'click and scroll down',
      'press enter then click',
      "Please don't press primary+.",
      'Please can you not open Chrome',
      'scroll up if needed',
      'open downloads and erase them',
      'double click the second one',
      'open my work folder',
      "Hey, Freedive, don't open Chrome",
      'scroll down, then go back up',
      'go to the next tab and close it',
      'switch to the previous tab if it is open',
      'open ~/Projects'
    ]) {
      expect(parseLocalCommand(text, MAC), text).toBeNull()
    }
    // Decided differently on purpose: "scroll down 500" scrolls the most one command scrolls (Freefall asks
    // its model what 500 means); "scroll more" goes on down; "open https://example.com" and "open google chrome and safari" open at once.
  })

  it('opens what a polite spoken request names, the question form included (Opensky)', () => {
    const cases: Array<[string, string]> = [
      ['Hey Freedive, can you open Chrome?', 'open:Chrome'],
      ['Hey, Freedive, can you open Chrome?', 'open:Chrome'],
      ['Freedive, please open my Downloads folder.', 'open:Downloads'],
      ['Open the desktop', 'open:desktop'],
      ['Open my documents', 'open:documents'],
      ['Could you open pictures, please?', 'open:pictures'],
      ['Please can you open Chrome?', 'open:Chrome'],
      ['Hey Freedive, please could you please open my Downloads folder', 'open:Downloads'],
      ['open videos', 'open:videos'],
      ['open Google Chrome', 'open:Google Chrome'],
      ['Open up Finder.', 'open:Finder'],
      ['open the calculator app', 'open:Calculator'],
      ['Can you open System Settings?', 'open:System Settings'],
      ['open up my downloads', 'open:downloads'],
      ['Would you scroll down?', 'scroll:down']
    ]
    // Folder names go to the driver as said; it matches them case-insensitively (standardFolder).
    for (const [text, want] of cases) expect(first(text).toLowerCase(), text).toBe(want.toLowerCase())
  })

  it('takes a Korean request asked as a question as the request (the Korean form of the case above)', () => {
    const cases: Array<[string, string]> = [
      ['크롬 열어줄래?', 'open:Google Chrome'],
      ['크롬 좀 열어줄래?', 'open:Google Chrome'],
      ['크롬 열어 줄 수 있어?', 'open:Google Chrome'],
      ['크롬 열어줄 수 있어요?', 'open:Google Chrome'],
      ['크롬 켜줘', 'open:Google Chrome'],
      ['계산기 켜줄래?', 'open:Calculator'],
      ['유튜브 열어줄래?', 'open:https://www.youtube.com'],
      ['아래로 스크롤 해줄래?', 'scroll:down'],
      ['스크롤 좀 내려줄래?', 'scroll:down'],
      ['위로 올려줘', 'scroll:up'],
      ['뒤로 가줄래?', 'key:cmd+['],
      ['새로고침해줄래?', 'key:cmd+r'],
      ['새 탭 열어줄래?', 'key:cmd+t'],
      ['탭 닫아줘', 'key:cmd+w'],
      ['찾기 열어줘', 'key:cmd+f'],
      ['여기 눌러줄래?', 'click'],
      ['여기 더블클릭해줘', 'double-click'],
      ['여기 우클릭해줘', 'right-click'],
      ['전체 화면으로 해줘', 'key:cmd+ctrl+f']
    ]
    for (const [text, want] of cases) expect(first(text), text).toBe(want)
    // A setting switched on, a question about ability, or music to play: the model decides.
    for (const text of ['블루투스 켜줘', '다크 모드 켜줄래?', '와이파이 켜줘', '음악 켜줘', '소리 좀 켜줘', '크롬 열 수 있어?', '이거 열어줄래?', '메일 보내줄래?']) {
      expect(parseLocalCommand(text, MAC), text).toBeNull()
    }
  })

  it('goes back with ⌘[ only where it navigates (Freefall browser-only)', () => {
    for (const app of ['Safari', 'Google Chrome', 'Finder', '시스템 설정', 'System Settings']) {
      expect(first('go back', { ...MAC, frontApp: app }), app).toBe('key:cmd+[')
    }
    for (const app of ['Mail', 'Xcode', 'Visual Studio Code', 'Cursor', 'Notes', 'Microsoft Outlook']) {
      expect(parseLocalCommand('go back', { ...MAC, frontApp: app }), app).toBeNull()
      expect(parseLocalCommand('go forward', { ...MAC, frontApp: app }), app).toBeNull()
    }
  })

  it('never reads built-in object names as words (Opensky "open constructor", "__proto__")', () => {
    for (const word of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
      for (const text of [`open ${word}`, `go to ${word}`, `press ${word}`, `scroll down ${word}`, `${word} times`, word, `click the ${word}`]) {
        expect(() => parseLocalCommand(text, MAC), text).not.toThrow()
      }
      expect(normalizeKeyName(word)).toBe(word.toLowerCase())
    }
  })
})

describe('reference key names (Opensky normalizeShortcut)', () => {
  it('reads the names models write for the same key', () => {
    const cases: Array<[string, string[], string]> = [
      ['control+return', ['ctrl'], 'return'],
      ['Ctrl + Option + Del', ['ctrl', 'alt'], 'delete'],
      ['cmd+shift+p', ['cmd', 'shift'], 'p'],
      ['win+r', ['meta'], 'r'],
      ['super+e', ['meta'], 'e'],
      ['opt+bs', ['alt'], 'backspace'],
      ['esc', [], 'escape'],
      ['cr', [], 'enter'],
      ['spacebar', [], 'space'],
      ['Space Bar', [], 'space'],
      ['option+arrowleft', ['alt'], 'left'],
      ['ArrowDown', [], 'down'],
      ['arrow_right', [], 'right'],
      ['page_up', [], 'pageup'],
      ['Page Down', [], 'pagedown'],
      ['shift+pgdn', ['shift'], 'pagedown'],
      ['equal', [], '='],
      ['minus', [], '-'],
      ['dash', [], '-'],
      ['comma', [], ','],
      ['dot', [], '.'],
      ['forwardslash', [], '/'],
      ['bracketleft', [], '['],
      ['rightbracket', [], ']'],
      ['Ctrl+Alt+T', ['ctrl', 'alt'], 't'],
      ['-', [], '-'],
      ['cmd+-', ['cmd'], '-'],
      ['_', [], '_']
    ]
    for (const [keys, modifiers, key] of cases) {
      const combo = parseKeyCombo(keys)
      expect({ keys, modifiers: combo.modifiers, key: combo.key }).toEqual({ keys, modifiers, key })
    }
  })

  it('keeps "press next" a word for the model, not Page Down', () => {
    expect(normalizeKeyName('next')).toBe('next')
    expect(parseLocalCommand('press next', MAC)).toBeNull()
  })
})
