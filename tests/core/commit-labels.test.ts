import { describe, expect, it } from 'vitest'
import { assessAction } from '../../src/main/core/risk'

const click = (label: string) => assessAction({ type: 'click', x: 500, y: 500, label })

describe('clicks that grant, install, sign up or commit', () => {
  it('ask first, in every language Freedive speaks', () => {
    for (const label of ['Allow', 'Accept all', 'I agree', 'Install', 'Subscribe', 'Unsubscribe', 'Upgrade', 'Book now', 'Reserve', 'Sign up', 'Create account', '허용', '구독하기', '設定を許可', '立即预约']) {
      const risk = click(label)
      expect(risk.risk, label).toBe('risky')
      expect(risk.reasonKey, label).toBe('hud.reasonClickCommits')
    }
  })

  it('leave everyday clicks alone', () => {
    for (const label of ['Light', 'Safety', 'Inbox', 'Reply All', 'New Tab', 'Allowance report', 'Bookmarks']) {
      expect(click(label).risk, label).toBe(label === 'Reply All' ? 'risky' : 'safe')
    }
  })
})
