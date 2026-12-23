import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'
import { learnWorkflowSteps, parseWorkflowCommand, WorkflowRegistry } from '../../src/main/core/workflows'

const display: DisplaySnapshot = {
  id: 1,
  name: 'Test',
  bounds: { x: 0, y: 0, width: 1000, height: 1000 },
  workArea: { x: 0, y: 0, width: 1000, height: 1000 },
  scaleFactor: 1,
  primary: true
}

function harness(plan: Action[]) {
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
      return { providerId: 'scripted', actions: requests.length === 1 ? plan : [{ type: 'done', summary: 'ok' }] } as ProviderResponse
    }
  }
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const notes: string[] = []
  const controls = [{ role: 'Button', label: 'New Note', x: 100, y: 100 }]
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action: Action) => (executed.push(action), { ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Notes', title: 'Notes' }),
      visibleElements: () => controls,
      isSecureFieldFocused: () => false
    },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }) },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event: EngineEvent) => {
      events.push(event)
      if (event.type === 'approval.request') queueMicrotask(() => orchestrator.respondToApproval({ requestId: event.request.id, allow: true }))
    },
    remember: (note: string) => notes.push(note),
    sleep: async () => undefined,
    workflows: new WorkflowRegistry([]),
    maxSteps: 2
  } as never)
  const said = () => events.flatMap((e) => (e.type === 'transcript' && e.role === 'assistant' ? [e.text] : []))
  return { orchestrator, requests, executed, said, notes }
}

describe('TASK-55: "save what you just did as workflow X" (Opensky FLOW-9)', () => {
  it('reads the request in English and Korean', () => {
    expect(parseWorkflowCommand('save what you just did as workflow grocery')).toMatchObject({ kind: 'learn', name: 'grocery' })
    expect(parseWorkflowCommand('방금 한 거 장보기 워크플로우로 저장해줘')).toMatchObject({ kind: 'learn', name: '장보기' })
    expect(parseWorkflowCommand('방금 한 거 워크플로 장보기로 저장해줘')).toMatchObject({ kind: 'learn', name: '장보기' })
  })

  it('keeps control names and shortcuts, never what was typed', () => {
    const learned = learnWorkflowSteps([
      { type: 'open-app', app: 'Notes' },
      { type: 'key', keys: ['cmd', 'n'] },
      { type: 'click', x: 1, y: 2, label: 'New Note' },
      { type: 'type', text: 'my secret list', submit: true },
      { type: 'done', summary: 'ok' }
    ] as Action[])
    expect(learned).toEqual({ ok: true, steps: ['open Notes', 'press cmd+n', 'click New Note', 'type {{text}}', 'press enter'], params: ['text'] })
    expect(learnWorkflowSteps([{ type: 'key', keys: ['a'] } as Action])).toMatchObject({ ok: false })
    expect(learnWorkflowSteps([{ type: 'click', x: 1, y: 2 } as Action])).toMatchObject({ ok: false })
  })

  it('learns from the last task, then runs it again with no model call', async () => {
    const h = harness([
      { type: 'open-app', app: 'Notes' },
      { type: 'key', keys: ['cmd', 'n'] },
      { type: 'type', text: 'milk and eggs' },
      { type: 'done', summary: 'Wrote it.' }
    ] as Action[])
    await h.orchestrator.sendText('start a grocery note with milk and eggs')
    expect(h.requests).toHaveLength(1)
    await h.orchestrator.sendText('save what you just did as workflow grocery')
    expect(h.said().at(-1)).toMatch(/Saved workflow “grocery” \(3 steps\): open Notes → press cmd\+n → type \{\{text\}\}/)
    // The note keeps the steps, not what was typed.
    expect(h.notes.join('\n')).toContain('Workflow “grocery”')
    expect(h.notes.join('\n')).not.toContain('milk and eggs')

    const before = h.executed.length
    await h.orchestrator.sendText('run workflow grocery with text=bread')
    expect(h.requests).toHaveLength(1)
    expect(h.executed.slice(before).filter((a) => a.type !== 'done')).toEqual([
      { type: 'open-app', app: 'Notes' },
      expect.objectContaining({ type: 'key', keys: ['cmd', 'n'] }),
      expect.objectContaining({ type: 'type', text: 'bread' })
    ])
  })

  it('says there is nothing to save before anything ran', async () => {
    const h = harness([])
    await h.orchestrator.sendText('save that as workflow grocery')
    expect(h.said().at(-1)).toMatch(/nothing I just did/)
  })
})
