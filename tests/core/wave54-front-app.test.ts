import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { WorkflowRegistry } from '../../src/main/core/workflows'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

/** An app that comes to the front a few looks after it is opened, as a real launch does. */
function harness(options: { lagLooks?: number; frontName?: (app: string) => string; workflow?: string[] } = {}) {
  const requests: ProviderRequest[] = []
  const provider: Provider = {
    descriptor: {
      id: 'scripted',
      label: 'Scripted',
      kind: 'turn',
      transport: 'offline',
      description: 'test',
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false }
    },
    plan: async (request) => {
      requests.push(request)
      return { providerId: 'scripted', actions: [{ type: 'done', summary: 'ok' }] } as ProviderResponse
    }
  }
  let front = 'Finder'
  let opening: { app: string; looks: number } | undefined
  const log: string[] = []
  const executed: Action[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
  const look = () => {
    if (opening && --opening.looks <= 0) {
      front = options.frontName?.(opening.app) ?? opening.app
      opening = undefined
    }
    return { name: front, title: 'Window' }
  }
  const orchestrator = new Orchestrator({
    platform: {
      driver: {
        id: 'fake',
        execute: async (action) => {
          executed.push(action)
          if (action.type === 'open-app') opening = { app: action.app, looks: options.lagLooks ?? 3 }
          if (action.type === 'type') log.push(`type in ${front}`)
          return { ok: true }
        },
        releaseKeys: async () => undefined
      },
      activeApp: look,
      refreshActiveApp: async () => look(),
      isSecureFieldFocused: () => false
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }) },
    getProvider: () => provider,
    settings: () => settings,
    emit: () => undefined,
    sleep: async () => undefined,
    workflows: new WorkflowRegistry(options.workflow ? [{ name: 'note', params: [], steps: options.workflow }] : []),
    maxSteps: 2
  })
  return { orchestrator, requests, log, executed }
}

describe('TASK-54: what follows opening an app waits until that app is in front', () => {
  it('types into the app "open Notes and type hello" opened, not the one it left', async () => {
    const h = harness()
    await h.orchestrator.sendText('open Notes and type hello')
    expect(h.executed.map((a) => a.type).filter((t) => t !== 'done')).toEqual(['open-app', 'type'])
    expect(h.log).toEqual(['type in Notes'])
  })

  it('takes a new app in front whose process name differs from the name said', async () => {
    const h = harness({ frontName: () => 'Code' })
    await h.orchestrator.sendText('open Visual Studio Code and type hello')
    expect(h.log).toEqual(['type in Code'])
  })

  it('waits between a workflow step that opens an app and the next', async () => {
    const h = harness({ workflow: ['open Notes', 'type hello'] })
    await h.orchestrator.sendText('run workflow note')
    expect(h.requests).toHaveLength(0)
    expect(h.log).toEqual(['type in Notes'])
  })
})
