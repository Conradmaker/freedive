import { describe, expect, it } from 'vitest'
import type { ScreenElement } from '../../src/main/core/element-table'
import { requestedName, wordPick, wordPickRequest } from '../../src/main/core/word-pick'

// Three everyday screens as the accessibility helper lists them (roles without "AX"), and spoken requests.
// `want` is the label to click; null means any click is wrong (ambiguous, typing, "show me", not listed).
// `already` means a toggle is already as asked: Freedive says so and clicks nothing.
type Case = { said: string; want: string | null; already?: boolean }
type Screen = { name: string; elements: ScreenElement[]; cases: Case[] }

const at = (role: string, label: string, i: number, on?: boolean): ScreenElement => ({
  role,
  label,
  x: 40 + ((i * 53) % 900),
  y: 40 + Math.floor(i / 10) * 60,
  ...(on === undefined ? {} : { on })
})

const MAIL: Screen = {
  name: 'Mail',
  elements: [
    ['Button', 'Get Mail'], ['Button', 'New Message'], ['Button', 'Archive'], ['Button', 'Delete'],
    ['Button', 'Junk'], ['Button', 'Reply'], ['Button', 'Reply All'], ['Button', 'Forward'], ['Button', 'Flag'],
    ['SearchField', 'Search'], ['Row', 'Inbox'], ['Row', 'Sent'], ['Row', 'Drafts'], ['Row', 'Junk'],
    ['Row', 'Trash'], ['MenuBarItem', 'Mailbox'], ['MenuBarItem', 'Message'], ['MenuBarItem', 'View']
  ].map(([role, label], i) => at(role!, label!, i)),
  cases: [
    { said: 'click reply', want: 'Reply' },
    { said: 'click reply all', want: 'Reply All' },
    { said: 'press forward', want: 'Forward' },
    { said: 'open the inbox', want: 'Inbox' },
    { said: 'go to drafts', want: 'Drafts' },
    { said: 'open trash', want: 'Trash' },
    { said: 'click new message', want: 'New Message' },
    { said: 'open the message menu', want: 'Message' },
    { said: 'click get mail', want: 'Get Mail' },
    { said: 'click flag', want: 'Flag' },
    { said: 'open junk', want: null },
    // Puts the cursor in it (Freefall `match_ax`: "search field" is the field).
    { said: 'click the search field', want: 'Search' },
    { said: 'delete this email', want: null },
    { said: 'show me the sent mailbox', want: null },
    { said: 'click the blue button', want: null },
    { said: '답장 눌러줘', want: 'Reply' },
    { said: '받은편지함 열어줘', want: 'Inbox' }
  ]
}

const SAFARI: Screen = {
  name: 'Safari',
  elements: [
    ['Button', 'Back'], ['Button', 'Forward'], ['Button', 'Reload this page'], ['Button', 'Show Sidebar'],
    ['Button', 'Share'], ['Button', 'New Tab'], ['Button', 'Show Tab Overview'], ['TextField', 'Smart Search Field'],
    ['Link', 'Sign in'], ['Link', 'Pricing'], ['Link', 'Docs'], ['Link', 'Blog'], ['Link', 'Download'],
    ['Link', 'Download for Mac'], ['Link', 'Open in New Tab']
  ].map(([role, label], i) => at(role!, label!, i)),
  cases: [
    { said: 'click back', want: 'Back' },
    { said: 'click sign in', want: 'Sign in' },
    { said: 'click sign out', want: null },
    { said: 'open sign up', want: null },
    { said: 'open pricing', want: 'Pricing' },
    { said: 'open the docs', want: 'Docs' },
    { said: 'click download', want: 'Download' },
    { said: 'click download for mac', want: 'Download for Mac' },
    { said: 'click share', want: 'Share' },
    { said: 'open the blog', want: 'Blog' },
    { said: 'click open in new tab', want: 'Open in New Tab' },
    { said: 'show the sidebar', want: null },
    { said: 'click the address bar', want: null },
    { said: 'type hello in the search field', want: null }
  ]
}

const SETTINGS: Screen = {
  name: 'System Settings',
  elements: [
    at('Row', 'Wi-Fi', 0), at('Row', 'Bluetooth', 1), at('Row', 'Network', 2), at('Row', 'Notifications', 3),
    at('Row', 'Sound', 4), at('Row', 'Appearance', 5), at('Switch', 'Wi-Fi', 6, true),
    at('CheckBox', 'Ask to join networks', 7, false), at('CheckBox', 'Ask to join hotspots', 8, true),
    at('Button', 'Details…', 9), at('Button', 'Details…', 19), at('Button', 'Advanced…', 10),
    at('RadioButton', 'Light', 11, false), at('RadioButton', 'Dark', 12, true)
  ],
  cases: [
    { said: 'turn off wi-fi', want: 'Wi-Fi' },
    { said: 'turn on wi-fi', want: 'Wi-Fi', already: true },
    { said: 'open wi-fi settings', want: 'Wi-Fi' },
    { said: 'enable ask to join networks', want: 'Ask to join networks' },
    { said: 'uncheck ask to join networks', want: 'Ask to join networks', already: true },
    { said: 'check ask to join hotspots', want: 'Ask to join hotspots', already: true },
    { said: 'click details', want: null },
    { said: 'open advanced', want: 'Advanced…' },
    { said: 'go to bluetooth', want: 'Bluetooth' },
    { said: 'open notifications', want: 'Notifications' },
    { said: 'open sound settings', want: 'Sound' },
    { said: 'turn on bluetooth', want: null },
    { said: 'switch to the light theme', want: 'Light' },
    { said: 'switch to dark mode', want: 'Dark' },
    { said: 'turn off light', want: null },
    { said: '와이파이 꺼줘', want: 'Wi-Fi' },
    { said: '블루투스 열어줘', want: 'Bluetooth' },
    { said: '세부 정보 눌러줘', want: null },
    { said: 'ライトモードをオンにして', want: 'Light' }
  ]
}

// A Korean Mac (the user's): System Settings › Desktop & Dock and Appearance, labels as macOS shows them.
const SETTINGS_KO: Screen = {
  name: '시스템 설정',
  elements: [
    at('Row', '데스크탑 및 Dock', 0), at('Row', '디스플레이', 1), at('Row', '배경화면', 2), at('Row', '화면 보호기', 3),
    at('Row', '손쉬운 사용', 4), at('CheckBox', '자동으로 Dock 가리기 및 보기', 5, false), at('Switch', '확대', 6, false),
    at('Switch', 'Dock에서 최근 사용한 앱 보기', 7, true), at('RadioButton', '라이트', 8, false),
    at('RadioButton', '다크', 9, true), at('RadioButton', '자동', 10, false), at('Button', '세부사항…', 11),
    at('Button', '세부사항…', 21)
  ],
  cases: [
    { said: '데스크탑 및 Dock 열어줘', want: '데스크탑 및 Dock' },
    { said: '데스크탑 Dock 열어줘', want: '데스크탑 및 Dock' },
    { said: '화면 보호기 열어줘', want: '화면 보호기' },
    { said: '배경화면 열어줘', want: '배경화면' },
    { said: '디스플레이 설정 열어줘', want: '디스플레이' },
    { said: '손쉬운 사용 열어줘', want: '손쉬운 사용' },
    { said: '확대 켜줘', want: '확대' },
    { said: '자동으로 Dock 가리기 및 보기 켜줘', want: '자동으로 Dock 가리기 및 보기' },
    { said: 'Dock에서 최근 사용한 앱 보기 꺼줘', want: 'Dock에서 최근 사용한 앱 보기' },
    { said: '다크 모드 켜줘', want: '다크', already: true },
    { said: '라이트 모드로 바꿔줘', want: '라이트' },
    // "Dock" alone must not reach the auto-hide switch; a shortened label and a tie go to the model.
    { said: 'Dock 확대 켜줘', want: null },
    { said: 'Dock 위치 바꿔줘', want: null },
    { said: '자동으로 Dock 가리기 켜줘', want: null },
    { said: '세부사항 눌러줘', want: null },
    { said: '라이트 꺼줘', want: null }
  ]
}

// What the on-device model gives for the names (tests/live/control-names-live.test.ts checks the real one).
const ENGLISH: Record<string, string[]> = {
  답장: ['Reply'],
  받은편지함: ['Inbox'],
  와이파이: ['Wi-Fi'],
  블루투스: ['Bluetooth'],
  '세부 정보': ['Details'],
  ライトモード: ['Light mode', 'Light']
}

/** The orchestrator's order: words first, then the on-device names for a non-English request. */
function decide(said: string, elements: ScreenElement[]) {
  if (!wordPickRequest(said)) return undefined
  const picked = wordPick(said, elements)
  if (picked) return picked
  const name = requestedName(said)
  return name ? wordPick(said, elements, { names: ENGLISH[name] ?? [] }) : undefined
}

describe('word pick on four everyday screens', () => {
  it('never clicks the wrong control and answers most single clicks with no model', () => {
    let right = 0
    let passed = 0
    const wrong: string[] = []
    let clickable = 0
    for (const screen of [MAIL, SAFARI, SETTINGS, SETTINGS_KO]) {
      for (const c of screen.cases) {
        if (c.want) clickable++
        const picked = decide(c.said, screen.elements)
        if (!picked) {
          passed++
          continue
        }
        const ok = picked.element.label === c.want && Boolean(picked.already) === Boolean(c.already)
        if (ok) right++
        else wrong.push(`${screen.name}: "${c.said}" → ${picked.element.label}${picked.already ? ' (already)' : ''}`)
      }
    }
    console.log(`word pick bench: ${right}/${clickable} answered with no model, ${passed} left to the model, ${wrong.length} wrong`)
    expect(wrong).toEqual([])
    expect(right / clickable).toBeGreaterThanOrEqual(0.9)
  })
})

// Freefall's own resolver fixture and cases (tests/test_live.py `test_match_ax_targets_and_ordinals`), as the AX
// helper would list them: written by another project, so not tuned to this matcher.
describe("word pick on Freefall's resolver fixture", () => {
  const fixture: ScreenElement[] = [
    { role: 'StaticText', label: 'Fixture', x: 605, y: 351 },
    { role: 'TextField', label: 'Search', x: 605, y: 372 },
    { role: 'Button', label: 'Search', x: 781, y: 372 },
    { role: 'StaticText', label: 'Results for Jev', x: 605, y: 393 },
    { role: 'Button', label: 'Jev result 1', x: 605, y: 408 },
    { role: 'Button', label: 'Jev result 2', x: 605, y: 421 },
    { role: 'Button', label: 'Jev result 3', x: 605, y: 435 }
  ]
  const pick = (said: string) => {
    const picked = wordPick(said, fixture)
    return picked ? `${picked.element.role}:${picked.element.label}` : null
  }

  it('finds targets by kind and by place, and nothing that is not there', () => {
    expect(pick('click the search field')).toBe('TextField:Search')
    expect(pick('click the Search button')).toBe('Button:Search')
    expect(pick('click the second result')).toBe('Button:Jev result 2')
    expect(pick('click the second result in the list')).toBe('Button:Jev result 2')
    expect(pick('click the last result')).toBe('Button:Jev result 3')
    expect(pick('click the send button')).toBeNull()
    // Past the end of the list: not on screen.
    expect(pick('click the fifth result')).toBeNull()
  })

  it('takes the place from what was said in Korean, Japanese and Chinese, and the name from the on-device model', () => {
    for (const said of ['두 번째 결과 눌러줘', '二番目の結果を押して', '点击第二个结果']) {
      expect(wordPick(said, fixture, { names: ['Result'] })?.element.label, said).toBe('Jev result 2')
    }
    expect(requestedName('두 번째 결과 눌러줘')).toBe('결과')
    expect(wordPick('마지막 결과 눌러줘', fixture, { names: ['Result'] })?.element.label).toBe('Jev result 3')
  })
})
