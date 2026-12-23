import { describe, expect, it } from 'vitest'
import { appPlaybook } from '../../src/main/core/app-playbooks'
import { buildSystemPrompt, buildTurnUserPrompt } from '../../src/main/core/prompt'

const base = { userText: 'open a new tab', guard: true, excludedApps: [], mode: 'drive' as const, approvalMode: 'risky-only' as const }

describe('app playbooks', () => {
  it('names the keys of the app in front, localized names too, with the platform’s modifier', () => {
    expect(appPlaybook('Safari', 'darwin')).toMatch(/cmd\+l focuses the address bar/)
    expect(appPlaybook('Google Chrome', 'win32')).toMatch(/ctrl\+l focuses the address bar/)
    expect(appPlaybook('메일', 'darwin')).toMatch(/cmd\+r reply/)
    expect(appPlaybook('Finder', 'linux')).toBeUndefined()
    expect(appPlaybook('Terminal', 'darwin')).toBeUndefined()
    expect(appPlaybook(undefined)).toBeUndefined()
  })

  it('says sending is only for when the user asked', () => {
    for (const app of ['Mail', 'Messages', 'Slack']) expect(appPlaybook(app, 'darwin')).toMatch(/only when the user asked to send/)
  })

  it('puts the keys in the turn, never in the cached system prompt', () => {
    const turn = buildTurnUserPrompt({ ...base, activeApp: { name: 'Safari', title: 'Start' }, platform: 'darwin' })
    expect(turn).toMatch(/^Keys in this app: cmd\+l/m)
    const other = buildTurnUserPrompt({ ...base, activeApp: { name: 'Terminal' }, platform: 'darwin' })
    expect(other).not.toMatch(/Keys in this app/)
    const system = buildSystemPrompt({ ...base, platform: 'darwin' })
    expect(system).not.toMatch(/Keys in this app/)
    expect(system).toMatch(/Put the most useful action first/)
    expect(system).toMatch(/use open-app \([^)]*\); never Spotlight/)
  })
})
