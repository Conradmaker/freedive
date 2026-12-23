import { describe, expect, it } from 'vitest'
import {
  buildSystemPrompt,
  buildTurnPrompt,
  buildTurnUserPrompt,
  type TurnPromptInput
} from '../../src/main/core/prompt'

const baseInput: TurnPromptInput = {
  userText: 'open settings',
  activeApp: { name: 'Safari', title: 'Home' },
  guard: true,
  excludedApps: ['1Password'],
  mode: 'drive',
  approvalMode: 'risky-only',
  customInstructions: 'Prefer keyboard shortcuts.'
}

describe('prompt split & actions-first ordering', () => {
  it('keeps buildSystemPrompt identical across different user turns for KV cache reuse', () => {
    const sys1 = buildSystemPrompt(baseInput)
    const secondInput: TurnPromptInput = {
      ...baseInput,
      userText: 'click the search bar',
      activeApp: { name: 'Slack', title: '#general' },
      uiElements: [{ id: 1, role: 'button', label: 'Search', x: 100, y: 50 }]
    }
    const sys2 = buildSystemPrompt(secondInput)
    expect(sys1).toBe(sys2)
  })

  it('lists a toggle with its state and says to click it only to change it (Opensky AX state)', () => {
    const user = buildTurnUserPrompt({
      ...baseInput,
      uiElements: [
        { id: 1, role: 'switch', label: 'Wi-Fi', x: 300, y: 80, on: true },
        { id: 2, role: 'button', label: 'Done', x: 900, y: 900 }
      ]
    })
    expect(user).toContain('#1 [switch] "Wi-Fi" (on) @ (300, 80)')
    expect(user).toContain('#2 [button] "Done" @ (900, 900)')
    expect(user).toMatch(/click it only when it must change/)
    const plain = buildTurnUserPrompt({ ...baseInput, uiElements: [{ id: 2, role: 'button', label: 'Done', x: 900, y: 900 }] })
    expect(plain).not.toMatch(/must change/)
  })

  it('keeps dynamic context strictly inside buildTurnUserPrompt', () => {
    const user = buildTurnUserPrompt({
      ...baseInput,
      userText: 'click search',
      activeApp: { name: 'Slack', title: '#general' },
      uiElements: [{ id: 1, role: 'button', label: 'Search', x: 100, y: 50 }],
      feedback: ['Last click missed']
    })
    expect(user).toContain('Slack')
    expect(user).toContain('#1')
    expect(user).toContain('Last click missed')
    expect(user).toContain('click search')
  })

  it('preserves buildTurnPrompt as systemPrompt + userPrompt', () => {
    const combined = buildTurnPrompt(baseInput)
    const system = buildSystemPrompt(baseInput)
    const user = buildTurnUserPrompt(baseInput)
    expect(combined).toBe(`${system}\n\n${user}`)
  })

  it('instructs models to emit "actions" before "say" for streaming execution', () => {
    const sys = buildSystemPrompt(baseInput)
    const actionsPos = sys.indexOf('{"actions":')
    const sayPos = sys.indexOf('"say":')
    expect(actionsPos).toBeGreaterThan(-1)
    expect(sayPos).toBeGreaterThan(actionsPos)
  })
})
