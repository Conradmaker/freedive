// Opt-in live check of the realtime brains: one real turn each, billed to your key.
// Skipped unless the key is set, e.g.
//   GEMINI_API_KEY=… pnpm vitest run tests/live
//   OPENAI_API_KEY=… pnpm vitest run tests/live
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { RealtimeEvent, RealtimeProvider } from '../../src/shared/provider'
import { buildRealtimeInstructions } from '../../src/main/core/prompt'
import { GeminiLiveProvider } from '../../src/main/providers/realtime/gemini-live'
import { OpenAIRealtimeProvider } from '../../src/main/providers/realtime/openai-realtime'

const geminiKey = process.env['GEMINI_API_KEY'] ?? process.env['GOOGLE_API_KEY']
const openaiKey = process.env['OPENAI_API_KEY']

async function oneTurn(provider: RealtimeProvider): Promise<RealtimeEvent[]> {
  const events: RealtimeEvent[] = []
  const session = await provider.connect({
    sessionId: 'live',
    turnId: 'live',
    instructions: buildRealtimeInstructions({
      activeApp: { name: 'Freedive' },
      guard: true,
      excludedApps: [],
      mode: 'dry-run',
      approvalMode: 'full-access'
    }),
    onEvent: (event) => events.push(event),
    signal: AbortSignal.timeout(40_000)
  })
  try {
    // Freedive's own screenshot, not your screen.
    const png = readFileSync(new URL('../../docs/screenshots/quickpanel-light.png', import.meta.url))
    session.sendFrame({ mimeType: 'image/png', dataBase64: png.toString('base64'), width: 960, height: 152 })
    session.sendText('USER REQUEST: scroll down')
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline && !events.some((e) => e.type === 'actions' || (e.type === 'error' && !e.recoverable))) {
      if (events.some((e) => e.type === 'status' && e.status === 'idle')) break
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
    return events
  } finally {
    await session.close()
  }
}

function report(name: string, events: RealtimeEvent[]): void {
  const summary = events.map((e) =>
    e.type === 'status' ? `status:${e.status}` : e.type === 'error' ? `error:${e.message}` : e.type === 'actions' ? `actions:${e.actions.map((a) => a.type).join(',')}` : e.type
  )
  console.log(`[live] ${name}: ${[...new Set(summary)].join(' | ')}`)
}

describe.skipIf(!geminiKey)('Gemini Live (live)', () => {
  it('answers one request with actions', async () => {
    const events = await oneTurn(new GeminiLiveProvider({ apiKey: geminiKey! }))
    report('gemini-live', events)
    expect(events.filter((e) => e.type === 'error')).toEqual([])
    expect(events.some((e) => e.type === 'actions')).toBe(true)
  }, 60_000)
})

describe.skipIf(!openaiKey)('OpenAI Realtime (live)', () => {
  it('answers one request with actions', async () => {
    const events = await oneTurn(new OpenAIRealtimeProvider({ apiKey: openaiKey! }))
    report('openai-realtime', events)
    expect(events.filter((e) => e.type === 'error')).toEqual([])
    expect(events.some((e) => e.type === 'actions')).toBe(true)
  }, 60_000)
})
