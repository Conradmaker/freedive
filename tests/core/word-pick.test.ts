import { describe, expect, it } from 'vitest'
import { oneClickRequest } from '../../src/main/core/quick-pick'
import { nameWords, requestedName, toggleIntent, wordPick } from '../../src/main/core/word-pick'
import { SETTINGS_ELEMENTS, SETTINGS_REQUESTS } from '../fixtures/settings-screen'

// The live brain bench's screen (Freedive Settings), with the switch's state as the AX helper now reports it.
const settings = SETTINGS_ELEMENTS.map((el) => (el.id === 15 ? { ...el, on: true } : el))

describe('word pick (no model)', () => {
  it('answers the five spoken settings requests the brains took 2-3 s for', () => {
    for (const request of SETTINGS_REQUESTS.filter((r) => /[a-z]/i.test(r.text))) {
      expect(oneClickRequest(request.text)).toBe(true)
      expect(wordPick(request.text, settings)?.element.id).toBe(request.element)
    }
    // "고급 설정 열어줘": the on-device model's English names stand in for the words.
    expect(requestedName('고급 설정 열어줘')).toBe('고급 설정')
    expect(wordPick('고급 설정 열어줘', settings, { names: ['Advanced Settings', 'Advanced'] })?.element.id).toBe(8)
  })

  it('reads the value after "to" as the whole control', () => {
    expect(wordPick('switch to dark mode', settings)?.element.label).toBe('Dark')
    expect(wordPick('set motion to reduce motion', settings)?.element.label).toBe('Reduce motion')
    // "Full" alone is no label here: the model decides.
    expect(wordPick('set motion to full', settings)).toBeUndefined()
  })

  it('leaves ties, half-said labels, fields and unknown toggles to the model', () => {
    const twoDeletes = [
      { role: 'Button', label: 'Delete', x: 100, y: 100 },
      { role: 'Button', label: 'Delete', x: 100, y: 300 }
    ]
    expect(wordPick('click delete', twoDeletes)).toBeUndefined()
    // Every word of the label must have been said.
    expect(wordPick('open safety', [{ role: 'Row', label: 'Safety and Privacy', x: 50, y: 50 }])).toBeUndefined()
    // Clicking a text field is not typing into it.
    expect(wordPick('click search', [{ role: 'SearchField', label: 'Search', x: 500, y: 40 }])).toBeUndefined()
    // "turn off" with a switch whose state is unknown might turn it on.
    const unknown = SETTINGS_ELEMENTS
    expect(wordPick('turn off keep focus in Freedive', unknown)).toBeUndefined()
    // "turn off" on a button would not turn anything off.
    expect(wordPick('turn off the radio', [{ role: 'Button', label: 'Radio', x: 1, y: 1 }])).toBeUndefined()
    // On and off both said: the state asked for is unclear.
    expect(wordPick('turn off notifications on Slack', [{ role: 'Switch', label: 'Notifications', x: 1, y: 1, on: true }])).toBeUndefined()
  })

  it('knows a toggle already in the state asked for', () => {
    const off = settings.map((el) => (el.id === 15 ? { ...el, on: false } : el))
    expect(wordPick('turn off keep focus in Freedive', off)).toMatchObject({ already: true })
    expect(wordPick('turn on keep focus in Freedive', off)).toMatchObject({ element: { id: 15 } })
    expect(wordPick('turn on keep focus in Freedive', off)?.already).toBeUndefined()
    expect(toggleIntent('Keep focus 꺼줘')).toBe('off')
    expect(toggleIntent('enable dark mode')).toBe('on')
    expect(toggleIntent('uncheck remember me')).toBe('off')
    expect(toggleIntent('open the safety settings')).toBeUndefined()
  })

  it('prefers the control the request is about over a generic word ("the Safety settings" is not "Settings")', () => {
    expect(wordPick('open the safety settings', settings)?.element.label).toBe('Safety')
    expect(wordPick('open settings', [{ role: 'Button', label: 'Settings', x: 1, y: 1 }])?.element.label).toBe('Settings')
  })

  it('only takes short one-click requests', () => {
    expect(oneClickRequest('type hello into the search box')).toBe(false)
    expect(oneClickRequest('send the email to Mina')).toBe(false)
    expect(oneClickRequest('click 3')).toBe(false)
    expect(oneClickRequest('turn off keep focus in Freedive')).toBe(true)
    expect(oneClickRequest('다크 모드로 바꿔줘')).toBe(true)
    expect(requestedName('click Save')).toBeUndefined()
    expect(requestedName('다크 모드 켜줘')).toBe('다크 모드')
    expect(nameWords('Notes’ Settings')).toEqual(['note', 'setting'])
  })

  it('leaves a checkbox named like a sidebar row to the model (Control Center: "Wi‑Fi" = show in menu bar)', () => {
    // As macOS 26 lists System Settings › 제어 센터: the sidebar row and the menu bar checkbox share "Wi‑Fi".
    const screen = [
      { role: 'Row', label: 'Wi\u2011Fi', x: 80, y: 200 },
      { role: 'Row', label: '사운드', x: 80, y: 260 },
      { role: 'CheckBox', label: 'Wi\u2011Fi', x: 700, y: 300, on: true },
      { role: 'CheckBox', label: '사운드', x: 700, y: 340, on: false },
      { role: 'Switch', label: '스테이지 매니저', x: 700, y: 380, on: false }
    ]
    expect(wordPick('Wi-Fi 꺼줘', screen)).toBeUndefined()
    expect(wordPick('사운드 켜줘', screen)).toBeUndefined()
    // Opening still means the row, and a switch with a name of its own is still clicked.
    expect(wordPick('Wi-Fi 열어줘', screen)?.element.role).toBe('Row')
    expect(wordPick('스테이지 매니저 켜줘', screen)?.element.label).toBe('스테이지 매니저')
    // The Wi‑Fi pane's own power switch is a switch named like the row: the thing itself.
    const wifiPane = [{ role: 'Row', label: 'Wi\u2011Fi', x: 80, y: 200 }, { role: 'Switch', label: 'Wi\u2011Fi', x: 700, y: 120, on: true }]
    expect(wordPick('Wi-Fi 꺼줘', wifiPane)?.element.role).toBe('Switch')
  })
})
