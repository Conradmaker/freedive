import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS, type FreediveSettings } from '../../src/main/core/settings'

function pcmBase64(samples: Int16Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64')
}

function speechChunk(ms: number, sampleRate = 16000): string {
  const count = Math.round((ms / 1000) * sampleRate)
  const samples = new Int16Array(count)
  for (let i = 0; i < count; i += 1) {
    samples[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / sampleRate) * 12000)
  }
  return pcmBase64(samples)
}

function silenceChunk(ms: number, sampleRate = 16000): string {
  return pcmBase64(new Int16Array(Math.round((ms / 1000) * sampleRate)))
}

function makeAudio(
  options: {
    settings?: Partial<FreediveSettings>
    transcript?: string | ((pcm: Int16Array, rate: number) => Promise<string> | string)
    personsWords?: (text: string, sure: number) => { words: string; enough: boolean }
    isInstant?: (text: string) => boolean
    instantSoon?: (text: string) => Promise<boolean>
    onPausedTranscript?: (text: string) => void
    onPauseResumed?: () => void
  } = {}
) {
  // Push-to-talk on and keep-listening off unless a test says otherwise.
  const settings: FreediveSettings = { ...DEFAULT_SETTINGS, pushToTalk: true, autoListen: false, ...options.settings }
  const transcripts: string[] = []
  const levels: number[] = []
  let processedSeconds = 0
  let speechEnds = 0
  let stopPhrases = 0
  const transcribe = vi.fn(async (pcm: Int16Array, rate: number) => {
    expect(rate).toBe(16000)
    expect(pcm.length).toBeGreaterThan(0)
    return typeof options.transcript === 'function'
      ? options.transcript(pcm, rate)
      : (options.transcript ?? 'hello world')
  })
  const audio = new AudioController({
    stt: { transcribe } as unknown as LocalStt,
    getSettings: () => settings,
    personsWords: options.personsWords,
    isInstant: options.isInstant,
    instantSoon: options.instantSoon,
    onPausedTranscript: options.onPausedTranscript,
    onPauseResumed: options.onPauseResumed,
    onTranscript: (text) => {
      transcripts.push(text)
    },
    onLevel: (level) => {
      levels.push(level)
    },
    onProcessed: (seconds) => {
      processedSeconds += seconds
    },
    onSpeechEnd: () => {
      speechEnds += 1
    },
    onStopPhrase: () => {
      stopPhrases += 1
    }
  })
  return {
    audio,
    transcripts,
    levels,
    transcribe,
    get processedSeconds() {
      return processedSeconds
    },
    get speechEnds() {
      return speechEnds
    },
    get stopPhrases() {
      return stopPhrases
    }
  }
}

describe('AudioController', () => {
  it('drops audio without processing while push-to-talk is not held', async () => {
    const h = makeAudio()
    // Push-to-talk on, autoListen off: nothing is heard until held.
    expect(h.audio.canCapture()).toBe(false)
    const result = await h.audio.handleChunk(speechChunk(200), 16000)
    expect(result).toEqual({ accepted: false })
    expect(h.transcribe).not.toHaveBeenCalled()
    expect(h.levels).toEqual([])
    expect(h.processedSeconds).toBe(0)
  })

  it('transcribes an utterance after VAD detects the end of speech', async () => {
    const h = makeAudio({ transcript: 'open the mail app' })
    h.audio.startListening()
    const speechResult = await h.audio.handleChunk(speechChunk(300), 16000)
    expect(speechResult.accepted).toBe(true)
    expect(h.transcribe).not.toHaveBeenCalled()
    await h.audio.handleChunk(silenceChunk(1000), 16000)
    await vi.waitFor(() => {
      expect(h.transcripts).toEqual(['open the mail app'])
    })
    expect(h.transcribe).toHaveBeenCalledTimes(1)
    expect(h.speechEnds).toBe(1)
    expect(h.levels.length).toBeGreaterThan(0)
    // 300 ms speech + 1000 ms silence at 16 kHz = 1.3 s processed.
    expect(h.processedSeconds).toBeCloseTo(1.3, 2)
  })

  it('keeps a sentence whole through a pause for thought, but ends an instant command at once (Opensky #376)', async () => {
    const h = makeAudio({ transcript: 'open the mail app' })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(700), 16000)
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(1000), 16000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['open the mail app']))
    expect(h.speechEnds).toBe(1)

    const instant = makeAudio({ transcript: 'scroll down', isInstant: (text) => text === 'scroll down' })
    instant.audio.startListening()
    await instant.audio.handleChunk(speechChunk(300), 16000)
    await instant.audio.handleChunk(silenceChunk(150), 16000)
    // Transcribed at 120 ms of quiet, but a command still waits for 260 ms.
    await vi.waitFor(() => expect(instant.transcribe).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(instant.speechEnds).toBe(0)
    await instant.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(instant.transcripts).toEqual(['scroll down']))
    expect(instant.speechEnds).toBe(1)
    expect(instant.transcribe).toHaveBeenCalledTimes(1)

    // A long clip is not a command: its early start waits for the usual 200 ms.
    const long = makeAudio({ transcript: 'a long sentence' })
    long.audio.startListening()
    await long.audio.handleChunk(speechChunk(3500), 16000)
    await long.audio.handleChunk(silenceChunk(150), 16000)
    expect(long.transcribe).not.toHaveBeenCalled()
  })

  it('ends a request that closes its sentence ("…눌러줘") at the short pause, unless the user speaks slowly', async () => {
    const h = makeAudio({ transcript: '마이크 버튼 눌러줘' })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(600), 16000)
    await h.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(h.transcribe).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    await h.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['마이크 버튼 눌러줘']))
    expect(h.speechEnds).toBe(1)

    const slow = makeAudio({ settings: { slowSpeech: true }, transcript: '마이크 버튼 눌러줘' })
    slow.audio.startListening()
    await slow.audio.handleChunk(speechChunk(600), 16000)
    await slow.audio.handleChunk(silenceChunk(300), 16000)
    await vi.waitFor(() => expect(slow.transcribe).toHaveBeenCalledTimes(1))
    await slow.audio.handleChunk(silenceChunk(300), 16000)
    expect(slow.speechEnds).toBe(0)
  })

  it('ends early once words no rule knows are understood on this Mac, and only in the same pause (TASK-92)', async () => {
    let known: (yes: boolean) => void = () => undefined
    const said = (yes?: boolean) => makeAudio({
      settings: { pushToTalk: false, autoListen: true },
      transcript: '소리 쪼매만 높여보소',
      instantSoon: () => (yes === undefined ? new Promise((resolve) => (known = resolve)) : Promise.resolve(yes))
    })
    const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5))
    // Known within the short pause: it ends there.
    const quick = said(true)
    quick.audio.startListening()
    await quick.audio.handleChunk(speechChunk(300), 16000)
    await quick.audio.handleChunk(silenceChunk(150), 16000)
    await settle()
    expect(quick.speechEnds).toBe(0)
    await quick.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(quick.transcripts).toEqual(['소리 쪼매만 높여보소']))
    // Known a moment later: it ends then, not at the next chunk.
    const later = said()
    later.audio.startListening()
    await later.audio.handleChunk(speechChunk(300), 16000)
    await later.audio.handleChunk(silenceChunk(400), 16000)
    await settle()
    expect(later.speechEnds).toBe(0)
    known(true)
    await vi.waitFor(() => expect(later.transcripts).toEqual(['소리 쪼매만 높여보소']))
    // Not understood: the usual pause.
    const never = said(false)
    never.audio.startListening()
    await never.audio.handleChunk(speechChunk(300), 16000)
    await never.audio.handleChunk(silenceChunk(700), 16000)
    await settle()
    expect(never.speechEnds).toBe(0)
    await never.audio.handleChunk(silenceChunk(300), 16000)
    await vi.waitFor(() => expect(never.speechEnds).toBe(1))
    // Speech went on meanwhile: it was only the first half.
    const half = said()
    half.audio.startListening()
    await half.audio.handleChunk(speechChunk(300), 16000)
    await half.audio.handleChunk(silenceChunk(300), 16000)
    await settle()
    const first = known
    await half.audio.handleChunk(speechChunk(300), 16000)
    first(true)
    await settle()
    await half.audio.handleChunk(silenceChunk(400), 16000)
    await settle()
    expect(half.speechEnds).toBe(0)
  })

  it('hands the words at the first pause to planning, and says so when speech goes on', async () => {
    const paused: string[] = []
    let resumed = 0
    const h = makeAudio({
      settings: { pushToTalk: false, autoListen: true },
      transcript: 'open the mail app',
      onPausedTranscript: (text) => paused.push(text),
      onPauseResumed: () => {
        resumed += 1
      }
    })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(300), 16000)
    await vi.waitFor(() => expect(paused).toEqual(['open the mail app']))
    // The sentence goes on: what was started for the pause is dropped.
    await h.audio.handleChunk(speechChunk(300), 16000)
    expect(resumed).toBe(1)
    await h.audio.handleChunk(silenceChunk(1000), 16000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['open the mail app']))
  })

  it('a finished request goes to planning at the short pause, before its end is confirmed', async () => {
    const paused: string[] = []
    const h = makeAudio({ settings: { pushToTalk: false, autoListen: true }, transcript: '로그인 눌러줘', onPausedTranscript: (text) => paused.push(text) })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(paused).toEqual(['로그인 눌러줘']))
    expect(h.speechEnds).toBe(0)
    await h.audio.handleChunk(silenceChunk(150), 16000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['로그인 눌러줘']))
    // "stop" and local instant commands need no model.
    const stop: string[] = []
    const s = makeAudio({ settings: { pushToTalk: false, autoListen: true }, transcript: 'scroll down', isInstant: () => true, onPausedTranscript: (text) => stop.push(text) })
    s.audio.startListening()
    await s.audio.handleChunk(speechChunk(300), 16000)
    await s.audio.handleChunk(silenceChunk(300), 16000)
    await vi.waitFor(() => expect(s.transcripts).toEqual(['scroll down']))
    expect(stop).toEqual([])
  })

  it('"I speak slowly" keeps a 1.5 s pause inside the sentence (P2-17)', async () => {
    const h = makeAudio({ settings: { slowSpeech: true }, transcript: 'open the mail app' })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(1500), 16000)
    await h.audio.handleChunk(speechChunk(300), 16000)
    expect(h.speechEnds).toBe(0)
    await h.audio.handleChunk(silenceChunk(1900), 16000)
    await vi.waitFor(() => expect(h.transcripts).toEqual(['open the mail app']))
    expect(h.speechEnds).toBe(1)
  })

  it('flushes the open utterance when push-to-talk is released', async () => {
    const h = makeAudio({ transcript: 'scroll down' })
    h.audio.holdStart()
    await h.audio.handleChunk(speechChunk(300), 16000)
    expect(h.transcribe).not.toHaveBeenCalled()
    h.audio.holdEnd()
    await vi.waitFor(() => {
      expect(h.transcripts).toEqual(['scroll down'])
    })
    expect(h.speechEnds).toBe(1)
    // After release, further chunks are dropped again.
    const after = await h.audio.handleChunk(speechChunk(200), 16000)
    expect(after).toEqual({ accepted: false })
  })

  it('accepts chunks without holding when auto-listen is explicitly enabled', async () => {
    const h = makeAudio({ settings: { autoListen: true, pushToTalk: false } })
    expect(h.audio.canCapture()).toBe(true)
    const result = await h.audio.handleChunk(silenceChunk(100), 16000)
    expect(result.accepted).toBe(true)
  })

  it('drops a whole-utterance stop phrase instead of sending it as a request', async () => {
    const h = makeAudio({ transcript: '  [BLANK_AUDIO] 제발 멈춰! ' })
    h.audio.holdStart()
    await h.audio.handleChunk(speechChunk(300), 16000)
    h.audio.holdEnd()
    await vi.waitFor(() => {
      expect(h.stopPhrases).toBe(1)
    })
    expect(h.transcripts).toEqual([])
    expect(h.speechEnds).toBe(1)
  })

  it('cleans noise tags and skips cloud/STT calls for silent utterance audio', async () => {
    const cleaned = makeAudio({ transcript: '♪ open [noise] mail' })
    cleaned.audio.holdStart()
    await cleaned.audio.handleChunk(speechChunk(300), 16000)
    cleaned.audio.holdEnd()
    await vi.waitFor(() => {
      expect(cleaned.transcripts).toEqual(['open mail'])
    })

    const silent = makeAudio({ transcript: 'should not be transcribed' })
    silent.audio.holdStart()
    // Handle chunks that never cross VAD speech-start so state is forced via a
    // low-amplitude tone below the utterance gate: VAD may open, but STT must
    // not run when every 30 ms window is below -55 dBFS.
    const count = Math.round(0.3 * 16000)
    const quiet = new Int16Array(count)
    for (let i = 0; i < count; i += 1) {
      quiet[i] = Math.round(Math.sin((2 * Math.PI * 220 * i) / 16000) * 60)
    }
    await silent.audio.handleChunk(pcmBase64(quiet), 16000)
    silent.audio.holdEnd()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(silent.transcribe).not.toHaveBeenCalled()
    expect(silent.transcripts).toEqual([])
  })

  it('queues utterances that finish while transcription is still in flight', async () => {
    let releaseFirst!: (text: string) => void
    let call = 0
    const h = makeAudio({
      transcript: () => {
        call += 1
        if (call === 1) {
          return new Promise<string>((resolve) => {
            releaseFirst = resolve
          })
        }
        return 'second utterance'
      }
    })
    h.audio.startListening()
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(1000), 16000)
    await vi.waitFor(() => {
      expect(h.transcribe).toHaveBeenCalledTimes(1)
    })
    expect(h.transcripts).toEqual([])

    // A second utterance ends while the first STT call is still pending;
    // it must be queued, not silently dropped by `if (transcribing) return`.
    await h.audio.handleChunk(speechChunk(300), 16000)
    await h.audio.handleChunk(silenceChunk(1000), 16000)
    expect(h.transcribe).toHaveBeenCalledTimes(1)

    releaseFirst('first utterance')
    await vi.waitFor(() => {
      expect(h.transcripts).toEqual(['first utterance', 'second utterance'])
    })
    expect(h.transcribe).toHaveBeenCalledTimes(2)
    expect(h.speechEnds).toBe(2)
  })

  it('drops ignored echo transcripts before stop-phrase handling and callbacks', async () => {
    const echo = makeAudio({
      transcript: 'stop',
      personsWords: () => ({ words: '', enough: false })
    })
    echo.audio.holdStart()
    await echo.audio.handleChunk(speechChunk(300), 16000)
    echo.audio.holdEnd()
    await vi.waitFor(() => {
      expect(echo.transcribe).toHaveBeenCalledTimes(1)
    })
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(echo.transcripts).toEqual([])
    expect(echo.stopPhrases).toBe(0)
  })

  it('guards partial transcript callbacks with the echo filter', async () => {
    const settings: FreediveSettings = {
      ...DEFAULT_SETTINGS,
      autoListen: true,
      pushToTalk: false
    }
    const partials: string[] = []
    const audio = new AudioController({
      stt: {
        transcribe: async () => 'echo of the assistant speech'
      } as unknown as LocalStt,
      getSettings: () => settings,
      personsWords: () => ({ words: '', enough: false }),
      onTranscript: () => undefined,
      onPartialTranscript: (text) => {
        partials.push(text)
      },
      partialIntervalMs: 100,
      partialMinMs: 100
    })
    audio.startListening()
    await audio.handleChunk(speechChunk(300), 16000)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(partials).toEqual([])
  })

  it('rejects empty, malformed and out-of-range audio chunks', async () => {
    const h = makeAudio()
    h.audio.startListening()
    expect(await h.audio.handleChunk('', 16000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(speechChunk(100), 4000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(speechChunk(100), 192000)).toEqual({ accepted: false })
    expect(await h.audio.handleChunk(pcmBase64(new Int16Array(0)), 16000)).toEqual({ accepted: false })
    expect(h.transcribe).not.toHaveBeenCalled()
  })
})
