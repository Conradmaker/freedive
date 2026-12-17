import { describe, expect, it } from 'vitest'
import { forApp } from '../../src/main/core/prompt'

const notes = ['Keep replies short.', 'In Mail: sign as Sam.', 'Slack에서: 이모지 없이.', 'In general: be polite.'].join('\n')

describe('per-app instruction lines', () => {
  it('keeps a scoped line only while that app is in front, without its prefix', () => {
    expect(forApp(notes, { name: 'Mail' })).toBe('Keep replies short.\nsign as Sam.\nIn general: be polite.')
    expect(forApp(notes, { name: 'Slack' })).toBe('Keep replies short.\n이모지 없이.\nIn general: be polite.')
  })

  it('drops scoped lines in other apps or with no app known', () => {
    expect(forApp(notes, { name: 'Safari' })).toBe('Keep replies short.\nIn general: be polite.')
    expect(forApp(notes, null)).toBe('Keep replies short.\nIn general: be polite.')
  })

  it('reads the prefix as each settings language writes it', () => {
    for (const line of ['In Mail: x', 'Mail에서: x', 'Mailでは: x', 'Mail中：x', 'Mail में: x']) {
      expect(forApp(line, { name: 'Mail' })).toBe('x')
      expect(forApp(line, { name: 'Notes' })).toBe('')
    }
  })
})
