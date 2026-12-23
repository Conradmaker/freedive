import { describe, expect, it } from 'vitest'
import { translate } from '../../src/renderer/src/i18n'
import '../../src/renderer/src/i18n/locales'
import { localizeActivitySummary, localizeSessionText } from '../../src/renderer/src/lib/session-text'

const ko = (key: string, params?: Record<string, string | number>): string => translate('ko', 'session', key, params)

describe('localizeSessionText', () => {
  it('names why the engine stopped, in the interface language', () => {
    expect(localizeSessionText('Stopped after 3 failed steps in a row.', ko)).toBe('세 단계 연속 실패했습니다.')
    expect(localizeSessionText('Stopped after 3 consecutive steps with no visible screen change.', ko)).toBe(
      '세 단계 연속 화면이 바뀌지 않았습니다.'
    )
    expect(localizeSessionText('Stopped after reaching the 12-step limit.', ko)).toBe('요청당 단계 한도(12)에 닿았습니다. “계속해”라고 하면 이어서 합니다.')
  })

  it('reads the same stop in the Activity log', () => {
    expect(localizeActivitySummary('Stopped after 3 failed steps in a row.', 'error', ko)).toBe('세 단계 연속 실패했습니다.')
    expect(localizeActivitySummary('HTTP 500: upstream error', 'error', ko)).toBe('HTTP 500: upstream error')
  })

  it('words a skipped step in the Activity log as the step list does', () => {
    expect(localizeActivitySummary('Open Figma · skipped — app-not-found', 'action.skipped', ko)).toContain('설치되지 않은 앱입니다.')
  })

  it('says every kind of step in the Activity log in your language', () => {
    expect(localizeActivitySummary('click “보내기” · done', 'action.done', ko)).toMatch(/^“보내기” 클릭/)
    expect(localizeActivitySummary('move at 10,20 · done', 'action.done', ko)).not.toContain('move')
    expect(localizeActivitySummary('Drag 1,2 to 3,4 · done', 'action.done', ko)).not.toContain('Drag')
    expect(localizeActivitySummary('Wait 400 ms · done', 'action.done', ko)).not.toContain('Wait')
  })

  it('names every way you can stop a session in your language', () => {
    expect(localizeSessionText('Stopped (hotkey)', ko)).toBe('중지됨 (단축키)')
    expect(localizeSessionText('Stopped (tray)', ko)).toBe('중지됨 (메뉴)')
    expect(localizeSessionText('Stopped (voice)', ko)).toBe('중지됨 (음성)')
    expect(localizeSessionText('Stopped (display)', ko)).toBe('중지됨 (화면 바뀜)')
    expect(localizeSessionText('Stopped (locked)', ko)).toBe('중지됨 (화면 잠김)')
  })

  it('leaves the model’s own words as they are', () => {
    expect(localizeSessionText('Sent the reply to Dana.', ko)).toBe('Sent the reply to Dana.')
  })

  it('words the engine’s own answers in the person’s language', () => {
    const t = (key: string, params?: Record<string, string | number>): string => `${key}:${params?.['name'] ?? ''}`
    expect(localizeSessionText('Pressed “길찾기”.', t)).toBe('pressedName:길찾기')
    expect(localizeSessionText('“음소거” is already on.', t)).toBe('alreadyOn:음소거')
    expect(localizeSessionText('“Wi-Fi” is already off.', t)).toBe('alreadyOff:Wi-Fi')
  })
})
