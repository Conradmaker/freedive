// Opt-in, live: word pick against every control of real System Settings panes, read through Freedive's own AX
// helper. The requests are not hand-written: each control's own label is said with the verb its kind takes
// ("<label> 열어줘", "<label> 켜줘/꺼줘", "<label> 눌러줘" on a Korean Mac, "open/turn on/turn off/click <label>"
// otherwise). Right = that control (or "already" for a toggle in that state). When another control the verb could
// mean has the same name, the request must go to the model: for "open" any other control but a toggle or a text
// field, for "press" any other but a text field, for "turn on/off" a checkbox any other control at all (a
// "Wi‑Fi" checkbox beside the "Wi‑Fi" row only shows it in the menu bar) and a switch any other but a row (the
// Wi‑Fi pane's own power switch is named like its row). Any other pick is a wrong click and fails the
// test. Nothing is clicked.
//   FREEDIVE_LIVE_AX=1 pnpm vitest run tests/live/word-pick-real-settings.test.ts
// Panes that can show personal names (Wi-Fi networks, Bluetooth and audio devices) are not opened.
import { execFileSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { axHelperBinary, MacOsAxClient } from '../../src/main/platform/macos-ax'
import { wordPick } from '../../src/main/core/word-pick'

const live = process.env['FREEDIVE_LIVE_AX'] === '1' && process.platform === 'darwin'
const binary = axHelperBinary()
const ax = binary ? new MacOsAxClient(binary) : undefined
const BOUNDS = { x: -20000, y: -20000, width: 40000, height: 40000 }
const PANES = [
  'com.apple.Appearance-Settings.extension',
  'com.apple.Desktop-Settings.extension',
  'com.apple.ControlCenter-Settings.extension',
  'com.apple.Keyboard-Settings.extension',
  'com.apple.Trackpad-Settings.extension',
  'com.apple.Lock-Screen-Settings.extension',
  'com.apple.Displays-Settings.extension',
  'com.apple.Accessibility-Settings.extension'
]
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
const running = (): boolean => {
  try {
    execFileSync('/usr/bin/pgrep', ['-x', 'System Settings'])
    return true
  } catch {
    return false
  }
}
const wasRunning = live ? running() : true
afterAll(() => {
  if (live && !wasRunning) execFileSync('/usr/bin/pkill', ['-x', 'System Settings'])
})

type Element = NonNullable<Awaited<ReturnType<MacOsAxClient['query']>>>['elements'][number]

describe.skipIf(!live || !ax)('word pick on real System Settings panes (live)', () => {
  it('never clicks the wrong control', async () => {
    const korean = /[\p{Script=Hangul}]/u
    let requests = 0
    let right = 0
    let toModel = 0
    let controlsSeen = 0
    const wrong: string[] = []
    const perPane: string[] = []
    // The pane's own controls (the sidebar is the same on every pane).
    const signature = (list: Element[]): string => list.filter((e) => e.role !== 'Row').map((e) => `${e.role}:${e.label}`).join('|')
    let lastPane = ''
    for (const pane of PANES) {
      execFileSync('/usr/bin/open', [`x-apple.systempreferences:${pane}`])
      let elements: Element[] = []
      let previous = ''
      // Read until the pane has changed from the last one and settled (the same controls twice).
      for (let i = 0; i < 25; i++) {
        await pause(400)
        const pid = Number(execFileSync('/usr/bin/pgrep', ['-x', 'System Settings']).toString().trim().split('\n')[0])
        elements = (await ax!.query(BOUNDS, { pid }))?.elements ?? []
        const now = signature(elements)
        if (elements.length > 0 && now === previous && now !== lastPane) break
        previous = now
      }
      if (signature(elements) === lastPane) {
        perPane.push(`${pane}: did not open`)
        continue
      }
      lastPane = signature(elements)
      // The account row carries a person's name: never part of a request.
      const listed = elements.filter((e) => !/계정|Account/i.test(e.label))
      controlsSeen += listed.length
      const ko = listed.some((e) => korean.test(e.label))
      let paneRight = 0
      let paneRequests = 0
      const key = (label: string): string => label.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')
      const field = (e: Element): boolean => /text|search|combo/i.test(e.role)
      const toggle = (e: Element): boolean => /check|switch|radio/i.test(e.role)
      for (const target of listed) {
        const named = listed.filter((e) => e !== target && key(e.label) === key(target.label))
        const said: Array<{ text: string; state?: boolean; rivals: Element[] }> = []
        if (target.role === 'Row' || target.role === 'PopUpButton' || target.role === 'Tab' || target.role === 'RadioButton') {
          said.push({ text: ko ? `${target.label} 열어줘` : `open ${target.label}`, rivals: named.filter((e) => !field(e) && !(toggle(e) && e.role !== 'RadioButton')) })
        } else if (target.on !== undefined) {
          const rivals = target.role === 'Switch' ? named.filter((e) => e.role !== 'Row') : named
          said.push({ text: ko ? `${target.label} 켜줘` : `turn on ${target.label}`, state: true, rivals })
          said.push({ text: ko ? `${target.label} 꺼줘` : `turn off ${target.label}`, state: false, rivals })
        } else if (target.role === 'Button') {
          said.push({ text: ko ? `${target.label} 눌러줘` : `click ${target.label}`, rivals: named.filter((e) => !field(e)) })
        } else continue
        for (const { text, state, rivals } of said) {
          requests += 1
          paneRequests += 1
          const pick = wordPick(text, listed)
          if (!pick) {
            toModel += 1
            continue
          }
          const already = state !== undefined && target.on === state
          if (pick.element === target && rivals.length === 0 && (pick.already ?? false) === already) {
            right += 1
            paneRight += 1
          } else {
            wrong.push(`${pane.replace('com.apple.', '')}: "${text}" -> ${pick.element.role} "${pick.element.label}"${pick.already ? ' (already)' : ''}`)
          }
        }
      }
      perPane.push(`${pane.replace('com.apple.', '').replace('-Settings.extension', '')}: ${listed.length} controls, ${paneRight}/${paneRequests} answered with no model`)
    }
    console.log(`${perPane.join('\n')}\nreal panes: ${controlsSeen} controls, ${requests} requests, ${right} right with no model, ${toModel} to the model, ${wrong.length} wrong\n${wrong.join('\n')}`)
    expect(controlsSeen, 'no controls: is the screen locked?').toBeGreaterThan(0)
    expect(wrong).toEqual([])
  }, 240_000)
})
