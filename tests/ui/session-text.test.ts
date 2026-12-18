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
    expect(localizeSessionText('Stopped after reaching the 12-step limit.', ko)).toBe('요청당 단계 한도(12)에 닿았습니다.')
  })

  it('reads the same stop in the Activity log', () => {
    expect(localizeActivitySummary('Stopped after 3 failed steps in a row.', 'error', ko)).toBe('세 단계 연속 실패했습니다.')
    expect(localizeActivitySummary('HTTP 500: upstream error', 'error', ko)).toBe('HTTP 500: upstream error')
  })

  it('words a skipped step in the Activity log as the step list does', () => {
    expect(localizeActivitySummary('Open Figma · skipped — app-not-found', 'action.skipped', ko)).toContain('설치되지 않은 앱입니다.')
  })

  it('leaves the model’s own words as they are', () => {
    expect(localizeSessionText('Sent the reply to Dana.', ko)).toBe('Sent the reply to Dana.')
  })
})
