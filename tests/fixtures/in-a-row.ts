import { vi } from 'vitest'
import type { EngineEvent } from '@shared/events'
import type { Provider } from '@shared/provider'
import { endsEarly, parseLocalCommand } from '../../src/main/core/local-commands'
import { Orchestrator } from '../../src/main/core/orchestrator'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'
import { livingDesk, type DeskOptions, type LivingDesk } from './living-desk'

// One request after the other is said to the engine, as the voice brings them: a word takes 350 ms, a page 900 ms and the brain, a
// script that only says it is done, 1.3 s. For tests with fake timers.
const [WORD_MS, BRAIN_MS] = [350, 1300]

export interface Options {
  front?: string
  lang?: string
  desk?: DeskOptions
  settings?: Record<string, unknown>
  /** How long the brain takes. */
  brain?: number
  /** So long after the first words something else happens. */
  at?: Record<number, (engine: Orchestrator, desk: LivingDesk) => void>
}
/** What is said: the words, or how long after the last word of the one before they begin, and the words. */
export type Row = ReadonlyArray<string | readonly [gap: number, text: string]>

/** Says one after the other, the next so long after the last word of the one before, and waits until all is done. */
export async function inARow(said: Row, { front = 'chrome-youtube-results', lang = 'ko', ...options }: Options = {}) {
  const desk = livingDesk(front, lang, { loads: 900, timers: true, stream: true, reads: 60, apps: ['Google Chrome', 'Slack', '메모'], ...options.desk })
  const asked: Array<{ at: number; prompt: string; dropped?: true }> = []
  const events: Array<EngineEvent & { at: number }> = []
  const provider = {
    descriptor: { id: 'scripted', label: 'S', kind: 'turn', transport: 'offline', description: '', capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: false } },
    plan: async (request: { turnId: string; prompt: string; signal?: AbortSignal }) => {
      if (request.turnId.endsWith('-pick')) return { providerId: 'scripted', actions: [] }
      const one: (typeof asked)[number] = { at: desk.now(), prompt: request.prompt }
      asked.push(one)
      await Promise.race([desk.sleep(options.brain ?? BRAIN_MS), new Promise<void>((done) => request.signal?.addEventListener('abort', () => { one.dropped = true; done() }, { once: true }))])
      if (one.dropped) throw new Error('aborted')
      return { providerId: 'scripted', actions: [{ type: 'done', summary: '다 했습니다.' }] }
    }
  } as unknown as Provider
  const engine = new Orchestrator({
    platform: desk.platform as never,
    frames: desk.frames as never,
    getProvider: () => provider,
    settings: () => ({ ...DEFAULT_SETTINGS, providerId: 'scripted', mode: 'drive', approvalMode: 'risky-only', ttsEnabled: false, learnNames: false, localCommands: true, excludedApps: [], ...options.settings }),
    emit: (event: EngineEvent) => void events.push({ ...event, at: desk.now() } as EngineEvent & { at: number }),
    earlyStart: () => true,
    now: desk.now,
    sleep: desk.sleep,
    maxSteps: 6
  } as never)
  const pass = async (ms: number): Promise<void> => { for (let gone = 0; gone < ms; gone += 10) await vi.advanceTimersByTimeAsync(10) }
  void engine.startSession()
  await pass(400)
  const began = desk.now()
  for (const [ms, what] of Object.entries(options.at ?? {})) setTimeout(() => what(engine, desk), Number(ms))
  const ends: number[] = []
  let left = said.length
  /** When the one before was taken: a sentence is never over sooner than the one before it. */
  let taken = 0
  for (const one of said) {
    const [gap, text] = typeof one === 'string' ? [0, one] : one
    await pass(gap)
    engine.speechStarted()
    engine.voiceHeard(1500)
    const words = text.split(' ')
    for (const [at] of words.entries()) {
      await pass(WORD_MS)
      const heard = words.slice(0, at + 1).join(' ')
      engine.showHeard(heard)
      engine.voiceHeard(1500, heard)
      // As the controller asks of every reading whether that is all: it has the screen read ahead.
      if (at < words.length - 1 && !parseLocalCommand(heard)) engine.everydayCommand(heard)
    }
    ends.push(desk.now())
    const local = parseLocalCommand(text) ?? engine.everydayCommand(text)
    const instant = local ? endsEarly(local) : engine.asksOneThing(text) || engine.wordPickReady(text) || engine.partsReady(text) || engine.knowsWay(text)
    setTimeout(() => (instant ? engine.pausedAt(text) : void engine.prefetchPlan(text)), 150)
    taken = Math.max(taken, desk.now() + (instant ? 260 : 900))
    setTimeout(() => {
      engine.voiceHeard(1200)
      void engine.steer(text).finally(() => (left -= 1))
    }, taken - desk.now())
  }
  for (let gone = 0; (left > 0 || engine.working) && gone < 30_000; gone += 10) await vi.advanceTimersByTimeAsync(10)
  await pass(1200)
  const queue = events.flatMap((event) => (event.type === 'session.queue' ? [event] : []))
  return { did: desk.did, desk, engine, events, queue, ends, asked: asked.filter(({ dropped }) => !dropped), dropped: asked.filter(({ dropped }) => dropped).length, /** When it was done, after the last word of the request with that number. */ after: (deed: number, request: number) => desk.at[deed]! - ends[request]!, began }
}
