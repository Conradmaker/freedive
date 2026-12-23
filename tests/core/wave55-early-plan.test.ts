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

describe('TASK-55: a plan started at the pause survives a stale mid-speech partial', () => {
  it('uses the pause plan for "Use the lighter look." after "Use the lighter loop" was heard mid-speech', async () => {
    const asked: string[] = []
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
        asked.push(/USER REQUEST:\n(.*)/.exec(req.userPrompt ?? req.prompt)?.[1] ?? '?')
        await new Promise((resolve) => setTimeout(resolve, 20))
        return { providerId: 'scripted', actions: [{ type: 'click', x: 100, y: 100, label: 'Light' }, { type: 'done', summary: 'ok' }] }
      }
    }
    const clicks: string[] = []
    const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (action) => (action.type === 'click' && clicks.push(action.label ?? ''), { ok: true }), releaseKeys: async () => undefined },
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
    await orchestrator.handlePartialTranscript('Use the lighter loop')
    await orchestrator.prefetchPlan('Use the lighter look.')
    await orchestrator.steer('Use the lighter look.')
    expect(asked.filter((text) => text === 'Use the lighter look.')).toHaveLength(1)
    expect(clicks).toEqual(['Light'])
  })
})

describe('TASK-55 Wave 21: the on-device name for a word pick is asked at the pause', () => {
  it('asks "밝은 테마" while the end of "밝은 테마로 바꿔줘" is confirmed, and clicks Light with no brain step', async () => {
    let clock = 0
    const asked: Array<{ at: number; name: string }> = []
    const brain: number[] = []
    const provider: Provider = {
      descriptor: {
        id: 'scripted',
        label: 'Scripted',
        kind: 'turn',
        transport: 'offline',
        description: 'test',
        capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
      },
      plan: async () => {
        brain.push(clock)
        return { providerId: 'scripted', actions: [{ type: 'done', summary: 'ok' }] }
      }
    }
    // The helper answers in 0.35 s; one answer per name, as the app's ControlNames caches it.
    const answers = new Map<string, Promise<string[]>>()
    const controlNames = (name: string): Promise<string[]> => {
      const key = name.trim().toLowerCase()
      const cached = answers.get(key)
      if (cached) return cached
      asked.push({ at: clock, name })
      const answer = Promise.resolve(name === '밝은 테마' ? ['Light Theme'] : [])
      answers.set(key, answer)
      return answer
    }
    const clicks: string[] = []
    const elements = [
      { role: 'AXRadioButton', label: 'Dark', x: 600, y: 180 },
      { role: 'AXRadioButton', label: 'Light', x: 680, y: 180 },
      { role: 'AXCheckBox', label: 'Reduce motion', x: 700, y: 400 }
    ]
    const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
    const orchestrator = new Orchestrator({
      platform: {
        driver: { id: 'fake', execute: async (action) => (action.type === 'click' && clicks.push(action.label ?? ''), { ok: true }), releaseKeys: async () => undefined },
        activeApp: () => ({ name: 'Freedive', title: 'Settings' }),
        visibleElements: () => elements,
        refreshElements: async () => elements
      },
      frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAA', width: 1280, height: 800, display: DISPLAY, capturedAt: Date.now() }) },
      controlNames,
      getProvider: () => provider,
      settings: () => settings,
      earlyStart: () => true,
      emit: () => undefined,
      maxSteps: 1
    })
    await orchestrator.startSession({ mode: 'drive' })
    clock = 200
    await orchestrator.prefetchPlan('밝은 테마로 바꿔줘')
    clock = 460
    await orchestrator.steer('밝은 테마로 바꿔줘.')
    // Asked once, at the pause (before: at the end of speech, 0.26 s later, then waited on).
    expect(asked).toEqual([{ at: 200, name: '밝은 테마' }])
    expect(clicks).toEqual(['Light'])
  })
})
