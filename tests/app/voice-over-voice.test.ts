import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent } from '@shared/bridge'
import type { AudioControllerDeps } from '../../src/main/audio/audio-controller'
import { AppController, type AppControllerDeps } from '../../src/main/app/controller'
import { SettingsStore } from '../../src/main/settings/store'

// People talk while Freedive works and while it talks (TASK-85). What the recognizer reads is given here; the sound
// itself is measured by tests/live/voice-overlap-live.test.ts.

const SAYS = '2번 사진에 별표를 달았어요. 이어서 다음 사진으로 넘어갈게요.'
const display = { id: 1, name: 'Test', bounds: { x: 0, y: 0, width: 1000, height: 1000 }, workArea: { x: 0, y: 0, width: 1000, height: 1000 }, scaleFactor: 1, primary: true }
const opened: Array<() => void> = []
afterEach(() => {
  for (const close of opened.splice(0)) close()
})

async function open(speaking: boolean) {
  let now = 10_000
  const dir = mkdtempSync(join(tmpdir(), 'freedive-over-'))
  const events: BridgeEvent[] = []
  let said!: () => void
  const speaks = new Promise<void>((resolve) => (said = resolve))
  const controller = new AppController({
    version: 'test',
    store: new SettingsStore(dir),
    driver: { id: 'fake', label: 'Fake', available: true, execute: async () => ({ ok: true }), releaseKeys: async () => undefined, activeApp: () => ({ name: 'Photos', title: 'Photos' }), isSecureFieldFocused: () => false },
    frames: { snapshot: async () => ({ mimeType: 'image/jpeg', dataBase64: 'AAAA', width: 640, height: 400, display, capturedAt: 1 }) },
    stt: { transcribe: async () => '' },
    broadcast: (event: BridgeEvent) => events.push(event),
    platformInfo: () => ({}),
    permissions: async () => [],
    requestPermission: async () => ({}),
    doctor: async () => ({}),
    setOverlayInteractive: () => undefined,
    showMainWindow: () => undefined,
    now: () => now,
    speakHook: (_: string, signal: AbortSignal) => {
      said()
      return new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
    }
  } as unknown as AppControllerDeps)
  opened.push(() => (controller.dispose(), rmSync(dir, { recursive: true, force: true })))
  await controller.invoke('settings.update', [{ autoListen: true, pushToTalk: false, ttsEnabled: true }])
  await controller.invoke('session.start', [{}])
  const heard = (controller.audio as unknown as { deps: AudioControllerDeps }).deps
  const { orchestrator } = controller
  const working = vi.spyOn(orchestrator, 'working', 'get').mockReturnValue(true)
  const steer = vi.spyOn(orchestrator, 'steer').mockResolvedValue(undefined)
  const holds = vi.spyOn(orchestrator, 'voiceHeard')
  const letsGo = vi.spyOn(orchestrator, 'voiceIsElsewhere')
  if (speaking) {
    orchestrator.readAloud(SAYS)
    await speaks
  }
  events.length = 0
  return {
    controller,
    working,
    heard,
    steer,
    holds,
    letsGo,
    silenced: (): boolean => events.some((event) => event.type === 'tts' && event.action === 'stop'),
    /** One reading of the words so far, `after` ms later than the last. */
    reads: (text: string, sure: number, after = 350): void => {
      now += after
      const { words, enough } = heard.personsWords!(text, sure)
      if (words) heard.onWordsSoFar!(words, sure, enough)
    }
  }
}

describe('a voice over the voice of Freedive', () => {
  it('goes on talking when only its own words come back, misread', async () => {
    const h = await open(true)
    for (const [text, sure] of [['이', 0.85], ['이번', 0.76], ['이번 사진의 별.', 0.83], ['이번 사진에 별표를 알았어요.', 0.94]] as const) h.reads(text, sure)
    // The next sentence, read badly: two different beginnings, then its own words again.
    for (const [text, sure] of [['여기 아.', 0.43], ['여직 .', 0.61], ['여자 다음 사진으로.', 0.83]] as const) h.reads(text, sure)
    for (const [text, sure] of [['여자 다음.', 0.73], ['여자 다음.', 0.68], ['이 여자 다음.', 0.46], ['이 여자 다음.', 0.54], ['여자.', 0.8], ['여자.', 0.65]] as const) h.reads(text, sure)
    expect(h.silenced()).toBe(false)
    expect(h.heard.personsWords!('이번 사진에 별표를 알았어요.', 0.94)).toEqual({ words: '', enough: false })
    // One word left over from a misreading is no request.
    expect(h.heard.personsWords!('이번 사진의 월요일날.', 0.8).enough).toBe(false)
  })

  it('falls silent at a stop, a whole phrase, or the same beginning twice', async () => {
    const stop = await open(true)
    stop.reads('그만해.', 0.88)
    expect(stop.silenced()).toBe(true)
    // In doubt it only falls silent; whether to stop is read again without its own voice in it.
    const doubtful = await open(true)
    doubtful.reads('이번 사진에 그만해', 0.48)
    expect(doubtful.silenced()).toBe(true)
    const phrase = await open(true)
    phrase.reads('아니 별표 말고 하트로', 0.89)
    expect(phrase.silenced()).toBe(true)
    const twice = await open(true)
    twice.reads('아니', 0.75)
    expect(twice.silenced()).toBe(false)
    twice.reads('아니', 0.86)
    expect(twice.silenced()).toBe(true)
    // The work waits as well: what is being said may change it.
    expect(twice.holds).toHaveBeenCalled()
  })

  it('takes the words of the person out of the mixture', async () => {
    const h = await open(true)
    expect(h.heard.personsWords!('이번 사진에 하트로 바꿔 줘', 0.8)).toEqual({ words: '하트로 바꿔 줘', enough: true })
    expect(h.heard.personsWords!('이번 사진에 그만해', 0.9)).toEqual({ words: '그만해', enough: true })
    // "별표" misread as a stop at the end of its own words stops nothing.
    expect(h.heard.personsWords!('이번 사진에 그만해', 0.55).enough).toBe(false)
  })
})

describe('a command that was heard as something else (TASK-98)', () => {
  it('is put right, but no answer to a card or to a question ever is', async () => {
    const h = await open(false)
    h.working.mockReturnValue(false)
    expect(h.heard.heardRight!('창타다', ['창 닫아'])).toBe('창 닫아')
    // What says something already stays, whatever else it may be.
    expect(h.heard.heardRight!('소리 줄여', ['소리 꺼'])).toBe('소리 줄여')
    const { controller } = h as unknown as { controller: { lastDone?: { verification: string; at: number }; openCard: () => unknown } }
    controller.lastDone = { verification: 'asked', at: 1 }
    expect(h.heard.heardRight!('창타다', ['창 닫아'])).toBe('창타다')
    controller.lastDone = undefined
    vi.spyOn(controller, 'openCard').mockReturnValue({ id: 'card' })
    expect(h.heard.heardRight!('창타다', ['창 닫아'])).toBe('창타다')
  })
})

describe('a voice over the work', () => {
  it('waits while the words may be for Freedive, however doubtful, and not for the talk of the room', async () => {
    const h = await open(false)
    h.heard.onTranscript('사진 열네 장에 하나씩 별표를 달아 줘', 0.95)
    h.reads('아니 절 말고', 0.45)
    expect(h.holds).toHaveBeenCalledTimes(1)
    expect(h.letsGo).not.toHaveBeenCalled()
    h.reads('응 좋아', 0.9)
    expect(h.letsGo).toHaveBeenCalledTimes(1)
    h.reads('어제 그 식당 진짜', 0.9)
    expect(h.letsGo).toHaveBeenCalledTimes(2)
    // Nor does the end of that sentence hold it again.
    h.heard.onSpeechEnd!()
    expect(h.holds).toHaveBeenCalledTimes(1)
  })

  it('takes a correction it is only fairly sure of, and still leaves a song alone', async () => {
    const h = await open(false)
    h.heard.onTranscript('No, use the heart instead of a star.', 0.77)
    expect(h.steer).toHaveBeenCalledWith('No, use the heart instead of a star.', expect.objectContaining({ unclear: true }))
    h.steer.mockClear()
    h.heard.onTranscript('and I will always love you', 0.77)
    h.heard.onTranscript('No, use the hard inst', 0.45)
    expect(h.steer).toHaveBeenCalledTimes(0)
  })
})
