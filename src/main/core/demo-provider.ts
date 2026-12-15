import type { Action } from '@shared/actions'
import type {
  Provider,
  ProviderDescriptor,
  ProviderRequest,
  ProviderResponse
} from '@shared/provider'

export const DEMO_DESCRIPTOR: ProviderDescriptor = {
  id: 'demo',
  label: 'Demo (offline)',
  kind: 'demo',
  transport: 'offline',
  description: 'Deterministic scripted provider for offline demos and tests. No network or keys.',
  defaultModel: 'scripted-v1',
  models: ['scripted-v1'],
  capabilities: {
    vision: false,
    streaming: false,
    voiceInput: false,
    voiceOutput: false,
    structuredOutput: true,
    tools: false,
    requiresApiKey: false,
    requiresCli: false
  }
}

/** Deterministic scripted plan keyed by simple intents in the user request. */
export function demoPlanFor(userText: string): { say?: string; actions: Action[] } {
  const text = userText.toLowerCase()
  if (text.includes('fail') || text.includes('error')) {
    throw new Error('Demo provider simulated a failure')
  }
  if (text.includes('delete') || text.includes('remove')) {
    return {
      say: 'I will clear the selected text after you confirm.',
      actions: [{ type: 'key', keys: ['cmd', 'backspace'] }]
    }
  }
  if (text.includes('send') || text.includes('email') || text.includes('submit')) {
    return {
      say: 'Drafting a short reply and submitting it.',
      actions: [
        { type: 'click', x: 420, y: 610 },
        { type: 'type', text: 'Thanks, I will take a look today.' },
        { type: 'key', keys: ['cmd', 'enter'] }
      ]
    }
  }
  if (text.includes('annotate') || text.includes('circle') || text.includes('point')) {
    return {
      say: 'Here is the control you asked about.',
      actions: [
        { type: 'annotate', annotation: { kind: 'circle', x: 500, y: 420, radius: 48 } },
        { type: 'annotate', annotation: { kind: 'label', x: 520, y: 380, text: 'Right here' } },
        { type: 'done', summary: 'Marked the control on screen.' }
      ]
    }
  }
  if (text.includes('open') || text.includes('launch')) {
    return {
      actions: [
        { type: 'open-app', app: 'Calculator' },
        { type: 'wait', ms: 400 },
        { type: 'done', summary: 'Opened Calculator.' }
      ]
    }
  }
  if (text.includes('ask') || text.includes('which')) {
    return {
      actions: [{ type: 'ask', question: 'Which account should I use for this?' }]
    }
  }
  if (text.includes('scroll')) {
    return {
      say: 'Scrolling the page.',
      actions: [
        { type: 'scroll', direction: 'down', amount: 4 },
        { type: 'done', summary: 'Scrolled down.' }
      ]
    }
  }
  return {
    say: 'Clicking the main area and checking the result.',
    actions: [
      { type: 'move', x: 500, y: 500 },
      { type: 'click', x: 500, y: 500 },
      { type: 'wait', ms: 120 },
      { type: 'done', summary: 'Finished the demo task.' }
    ]
  }
}

export class DemoProvider implements Provider {
  readonly descriptor = DEMO_DESCRIPTOR
  planCalls = 0
  lastRequest?: ProviderRequest

  async plan(request: ProviderRequest): Promise<ProviderResponse> {
    this.planCalls += 1
    this.lastRequest = request
    if (request.signal.aborted) throw new Error('Request aborted')
    const startedAt = Date.now()
    const userText = extractUserRequest(request.prompt)
    const plan = demoPlanFor(userText)
    return {
      providerId: this.descriptor.id,
      model: this.descriptor.defaultModel,
      say: plan.say,
      actions: plan.actions,
      latency: { inferenceMs: Math.max(0, Date.now() - startedAt) }
    }
  }
}

/** The orchestrator wraps user text in a prompt preamble; pull the request back out. */
export function extractUserRequest(prompt: string): string {
  const marker = 'USER REQUEST:'
  const index = prompt.lastIndexOf(marker)
  if (index === -1) return prompt
  return prompt.slice(index + marker.length).trim()
}
