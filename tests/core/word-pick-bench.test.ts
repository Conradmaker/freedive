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
    { said: 'click the search field', want: null },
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

describe('word pick on three everyday screens', () => {
  it('never clicks the wrong control and answers most single clicks with no model', () => {
    let right = 0
    let passed = 0
    const wrong: string[] = []
    let clickable = 0
    for (const screen of [MAIL, SAFARI, SETTINGS]) {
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
