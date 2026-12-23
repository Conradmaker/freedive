import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { DisplaySnapshot } from '@shared/bridge'
import type { ApprovalRequest, EngineEvent } from '@shared/events'
import type { Provider, ProviderRequest, ProviderResponse } from '@shared/provider'
import type { BrowserApproval, BrowserControl } from '../../src/main/browser/browser'
import { BrowserError } from '../../src/main/browser/browser'
import type { BrowserStep } from '../../src/main/browser/commands'
import { needsHandApproval } from '../../src/main/audio/voice-approval'
import { sanitizeEventForLog } from '../../src/main/core/event-log'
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

/** A browser window that finds every control and acts only after the approval it is given. */
function fakeBrowser(fail?: string) {
  const performed: BrowserStep[] = []
  const opened: string[] = []
  let open = false
  const control: BrowserControl = {
    open: async (url) => {
      opened.push(url)
      open = true
      return true
    },
    perform: async (step, { signal, check, approve }) => {
      if (!open) throw new BrowserError('missing')
      if (fail) throw new BrowserError(fail)
      const text = 'text' in step ? step.text : undefined
      const proposal: BrowserApproval = {
        action: step.action,
        name: step.name,
        ...(step.scope ? { scope: step.scope } : {}),
        ...(text !== undefined ? { text } : {}),
        role: step.action === 'type' ? 'field' : 'button',
        origin: 'https://example.org',
        signal: signal ?? new AbortController().signal,
        ...(step.action === 'click' ? { frame: 'data:image/png;base64,AAAA', frameWidth: 240, frameHeight: 108, x: 500, y: 500, w: 200, h: 200 } : {})
      }
      if ((await approve(proposal)) !== true) throw new BrowserError('cancelled')
      if (check() === false) throw new BrowserError('cancelled')
      performed.push(step)
      return true
    },
    cancel: () => undefined,
    close: () => {
      open = false
    },
    isOpen: () => open,
    origin: () => (open ? 'https://example.org' : undefined)
  }
  return { control, performed, opened }
}

function harness(answer: (request: ApprovalRequest) => boolean | undefined, browser = fakeBrowser()) {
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
  const executed: Action[] = []
  const events: EngineEvent[] = []
  const cards: ApprovalRequest[] = []
  const asked: string[] = []
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'full-access', localCommands: true, ttsEnabled: false }
  const orchestrator: Orchestrator = new Orchestrator({
    platform: {
      driver: { id: 'fake', execute: async (action: Action) => (executed.push(action), { ok: true }), releaseKeys: async () => undefined },
      activeApp: () => ({ name: 'Notes', title: 'Notes' }),
      visibleElements: () => [],
      isSecureFieldFocused: () => false
    },
    frames: {
      snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: Date.now() }),
      cropPreview: async () => ({ dataUrl: 'data:image/png;base64,DESKTOP', width: 240, height: 108 })
    },
    getProvider: () => provider,
    settings: () => settings,
    emit: (event: EngineEvent) => {
      events.push(event)
      if (event.type === 'approval.request') {
        cards.push(event.request)
        const allow = answer(event.request)
        if (allow !== undefined) queueMicrotask(() => orchestrator.respondToApproval({ requestId: event.request.id, allow }))
      }
    },
    sleep: async () => undefined,
    workflows: new WorkflowRegistry([]),
    browser: () => browser.control,
    controlNames: async (name: string) => (asked.push(name), []),
    maxSteps: 2
  } as never)
  const said = () => events.flatMap((e) => (e.type === 'transcript' && e.role === 'assistant' ? [e.text] : []))
  const heard = () => events.flatMap((e) => (e.type === 'transcript' && e.role === 'user' ? [e.text] : []))
  return { orchestrator, requests, executed, events, cards, said, heard, browser, asked }
}

describe('TASK-55 Wave 22: the separate browser window, by command (Opensky)', () => {
  it('opens a site and acts on a named control after a hand-only card, with no model and no desktop input', async () => {
    const h = harness(() => true)
    await h.orchestrator.sendText('open browser https://example.org/search?q=private')
    await h.orchestrator.sendText('browser click Find flights')
    await h.orchestrator.sendText('browser in Trip > type Notes = my words')
    expect(h.browser.opened).toEqual(['https://example.org/search?q=private'])
    expect(h.browser.performed).toEqual([
      { action: 'click', name: 'Find flights' },
      { action: 'type', name: 'Notes', text: 'my words', scope: 'Trip' }
    ])
    expect(h.requests).toHaveLength(0)
    expect(h.executed).toHaveLength(0)
    expect(h.said()).toEqual(['Opened example.org in a separate window.', 'Done', 'Done'])
    // The card: the window's own picture of the control, never the desktop; always asked; clicked by hand.
    const [click, type] = h.cards
    expect(click).toMatchObject({ action: { type: 'click', label: 'Find flights' }, reasonKey: 'hud.reasonBrowser', scopes: ['once'] })
    expect(click?.targetCrop).toEqual({ dataUrl: 'data:image/png;base64,AAAA', width: 240, height: 108, at: { x: 0.5, y: 0.5 } })
    expect(type?.targetCrop).toBeUndefined()
    expect(type?.preview).toEqual(['Browser window: example.org', 'Control: Notes', 'In: Trip', 'Types 8 characters'])
    expect(h.cards.every((card) => needsHandApproval(card))).toBe(true)
    // What was typed and the address's query stay out of the conversation and the log.
    expect(h.heard()).toEqual(['open browser https://example.org/…', 'browser click Find flights', 'browser in Trip > type Notes = [8 chars]'])
    const logged = JSON.stringify(h.events.map(sanitizeEventForLog))
    expect(logged).not.toContain('my words')
    expect(logged).not.toContain('private')
  })

  it('a refused or failed action is reported with a fixed message and runs nothing', async () => {
    const h = harness(() => false)
    await h.orchestrator.sendText('open browser https://example.org')
    await h.orchestrator.sendText('browser click Pay now')
    expect(h.browser.performed).toEqual([])
    expect(h.said().at(-1)).toMatch(/cancelled/i)
    const broken = harness(() => true, fakeBrowser('ambiguous'))
    await broken.orchestrator.sendText('open browser https://example.org')
    await broken.orchestrator.sendText('browser click Same')
    expect(broken.cards).toHaveLength(0)
    expect(broken.said().at(-1)).toMatch(/one matching control/i)
    const bad = harness(() => true)
    await bad.orchestrator.sendText('browser type Password = hunter2')
    expect(bad.heard()).toEqual(['browser …'])
    expect(bad.said()).toHaveLength(1)
    expect(JSON.stringify(bad.events)).not.toContain('hunter2')
  })

  it('never sends browser words to a model: half said, at the pause, or from a saved workflow', async () => {
    const h = harness(() => true)
    await h.orchestrator.handlePartialTranscript('browser type Search = some')
    await h.orchestrator.prefetchPlan('browser type Search = something private')
    expect(h.orchestrator.wordPickReady('browser click Next')).toBe(false)
    await h.orchestrator.prefetchPlan('browser click Find flights')
    expect(h.asked).toEqual([])
    await h.orchestrator.sendText('save workflow trip: open Safari then browser click Next')
    expect(h.said().at(-1)).toMatch(/only when you say or type them/)
    expect(h.requests).toHaveLength(0)
  })

  it('a plain "open browser" still opens the browser app the old way', async () => {
    const h = harness(() => true)
    await h.orchestrator.sendText('open browser')
    expect(h.browser.opened).toEqual([])
    expect(h.heard()).toEqual(['open browser'])
  })

  it('Stop during the card ends the browser action without input', async () => {
    const h = harness(() => undefined)
    await h.orchestrator.sendText('open browser https://example.org')
    const pending = h.orchestrator.sendText('browser click Next')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(h.cards).toHaveLength(1)
    await h.orchestrator.stop('user')
    await pending
    expect(h.browser.performed).toEqual([])
  })
})
