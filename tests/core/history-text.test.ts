import { describe, expect, it } from 'vitest'
import { historyText, pointerOn } from '../../src/main/core/orchestrator'
import { buildTurnPrompt } from '../../src/main/core/prompt'

describe('assistant history line', () => {
  it('keeps what ran, so "do the same for the next one" has something to repeat', () => {
    const text = historyText('Archived it.', [
      { type: 'click', x: 120, y: 340, label: 'Archive' },
      { type: 'type', text: 'secret reply' },
      { type: 'key', keys: ['cmd', 'enter'] }
    ])
    expect(text).toBe('Archived it. Did: click "Archive" 120,340; type (12 chars); key cmd+enter')
    expect(text).not.toContain('secret reply')
  })

  it('is no longer empty when the model only acted', () => {
    expect(historyText(undefined, [{ type: 'scroll', direction: 'down', amount: 3 }])).toBe('Did: scroll down 3')
    expect(historyText('Hi', [])).toBe('Hi')
  })
})

describe('user pointer for "click this"', () => {
  const display = { bounds: { x: 1440, y: 0, width: 1920, height: 1080 } }

  it('maps the pointer onto the captured display in model coordinates', () => {
    expect(pointerOn({ x: 1440 + 960, y: 270 }, display)).toEqual({ userPointer: { x: 500, y: 250 } })
  })

  it('says nothing when the pointer is on another display or unknown', () => {
    expect(pointerOn({ x: 100, y: 100 }, display)).toEqual({})
    expect(pointerOn(null, display)).toEqual({})
  })

  it('tells the model what "this" points at', () => {
    const prompt = buildTurnPrompt({
      userText: 'click this',
      activeApp: null,
      guard: true,
      excludedApps: [],
      mode: 'drive',
      approvalMode: 'risky-only',
      userPointer: { x: 500.4, y: 249.6 }
    })
    expect(prompt).toContain(`User's pointer: (500, 250).`)
    expect(buildTurnPrompt({ userText: 'hi', activeApp: null, guard: true, excludedApps: [], mode: 'drive', approvalMode: 'risky-only' })).not.toContain("User's pointer")
  })
})
