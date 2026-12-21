import { describe, expect, it } from 'vitest'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderRequest } from '@shared/provider'
import { localAddressed } from '../../src/main/core/decision'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

const DISPLAY: DisplaySnapshot = {
  id: 1,
  name: 'Main',
  bounds: { x: 0, y: 0, width: 1280, height: 800 },
  workArea: { x: 0, y: 0, width: 1280, height: 800 },
  scaleFactor: 1,
  primary: true
}

describe('TASK-55: planning starts at the pause for requests the verb list missed', () => {
  it('reads Korean request endings and more English requests as addressed to Freedive', () => {
    for (const text of ['움직임 효과 줄여줘', '밝은 테마로 바꿔줘.', '글자 크기 좀 키워 주세요', 'Use the lighter look.', 'turn on dark mode', "I'd like to change the wallpaper", '音量を下げてください']) {
      expect(localAddressed({ text, partial: true }, ['freedive']), text).toBeGreaterThanOrEqual(0.7)
    }
    // Statements and chatter stay unknown (fail-closed): no planning before the sentence ends.
    for (const text of ['날씨가 좋네', '그거 진짜 재밌었어', 'I think it looks nice', 'maybe later']) {
      expect(localAddressed({ text, partial: true }, ['freedive']), text).toBeNull()
    }
  })

  it('asks the brain at the pause for "Use the lighter look", and the turn takes that answer', async () => {
    const requests: Array<{ at: number; req: ProviderRequest }> = []
    let clock = 0
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'offline',
        description: 'test',
        capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
      },
      plan: async (req) => {
        requests.push({ at: clock, req })
        return { providerId: 'scripted', actions: [{ type: 'click', x: 100, y: 100, label: 'Light' }, { type: 'done', summary: 'ok' }] }
      }
    }
    const clicks: number[] = []
    const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (action) => (action.type === 'click' && clicks.push(clock), { ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Freedive', title: 'Settings' })
      },
      frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAA', width: 1280, height: 800, display: DISPLAY, capturedAt: Date.now() }) },
      getProvider: () => provider,
      settings: () => settings,
      earlyStart: () => true,
      emit: () => undefined,
      maxSteps: 1
    })
    await orchestrator.startSession({ mode: 'drive' })
    // The pause: 0.2 s after the last word. The end of the sentence is confirmed 0.7 s later.
    clock = 200
    await orchestrator.prefetchPlan('Use the lighter look.')
    clock = 900
    await orchestrator.steer('Use the lighter look.')
    expect(requests.map((r) => r.at)).toEqual([200])
    expect(clicks).toHaveLength(1)
  })
})
