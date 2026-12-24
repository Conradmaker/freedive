import { describe, expect, it, vi } from 'vitest'
import type { ApprovalRequest } from '@shared/events'
import { AudioController, type AudioControllerDeps } from '../../src/main/audio/audio-controller'
import type { LocalStt } from '../../src/main/audio/stt'
import { VadDetector } from '../../src/main/audio/vad'
import { leavesCardOpen, needsHandApproval, parseVoiceApproval } from '../../src/main/audio/voice-approval'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const RATE = 16000
const size = (ms: number): number => Math.round((ms / 1000) * RATE)

/** A steady room (a fan, a street): the same every run. */
function noise(ms: number, db: number, seed = 7): Int16Array {
  const out = new Int16Array(size(ms))
  const top = 10 ** (db / 20) * Math.sqrt(3) * 32768
  let state = seed
  for (let i = 0; i < out.length; i += 1) {
    state = (state * 1103515245 + 12345) % 2147483648
    out[i] = Math.round((state / 1073741824 - 1) * top)
  }
  return out
}
/** Voice at about -12 dBFS over that room. */
function over(room: Int16Array): Int16Array {
  return room.map((value, i) => value + Math.round(Math.sin((2 * Math.PI * 220 * i) / RATE) * 11000))
}
const b64 = (pcm: Int16Array): string => Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength).toString('base64')
/** As the microphone sends it: 100 ms at a time. */
function* chunks(pcm: Int16Array, ms = 100): Generator<Int16Array> {
  for (let at = 0; at < pcm.length; at += size(ms)) yield pcm.slice(at, at + size(ms))
}

const card = (change: Partial<ApprovalRequest> & { action: ApprovalRequest['action'] }): ApprovalRequest =>
  ({ id: 'a', risk: 'risky', summary: '', reason: '', scopes: ['once'], createdAt: 0, ...change }) as ApprovalRequest

const send = card({ reasonKey: 'hud.reasonClickSends', action: { type: 'click', x: 1, y: 1, label: '보내기' } as ApprovalRequest['action'] })
const type = card({ action: { type: 'type', text: 'hi' } as ApprovalRequest['action'] })
const open = card({ action: { type: 'open-app', app: 'Notes' } as ApprovalRequest['action'] })

describe('answers to an open card, as people say them', () => {
  it('takes a yes with the words around it', () => {
    for (const text of ['네 진행해', '네, 그렇게 해줘', '응 해줘', '어 좋아', '허용해줘', '승인해 주세요', 'yes please', 'yeah go ahead', 'okay do it', 'はい、お願いします', '好的，可以', '네 네']) {
      expect(parseVoiceApproval(text), text).toBe('approve')
    }
  })

  it('takes a no with the words around it', () => {
    for (const text of ['아니 하지 마', '아니요, 보내지 마세요', '취소해줘', '됐어', '안 할래', "no don't", "please don't send it", 'no thanks', 'cancel it', '送らないで']) {
      expect(parseVoiceApproval(text), text).toBe('deny')
    }
  })

  it('takes the action said back only on the card that asks about it', () => {
    for (const text of ['보내줘', '네 보내', 'send it', '보내기 눌러줘', '눌러줘']) expect(parseVoiceApproval(text, send), text).toBe('approve')
    for (const text of ['보내줘', 'send it', '열어줘']) expect(parseVoiceApproval(text, type), text).toBeNull()
    expect(parseVoiceApproval('입력해줘', type)).toBe('approve')
    expect(parseVoiceApproval('열어줘', open)).toBe('approve')
    expect(parseVoiceApproval('보내줘')).toBeNull()
  })

  it('never reads a new request or a correction as a yes', () => {
    for (const text of ['네 근데 제목 바꿔줘', '아니 그거 말고 저장 눌러줘', '취소 버튼 눌러줘', 'yes but change the title', '메일 앱 열어줘', '보내기 말고 저장', '해줘야 할 일 보여줘']) {
      expect(parseVoiceApproval(text, send), text).not.toBe('approve')
    }
  })

  it('answers long or odd words at once (no runaway matching)', () => {
    const started = performance.now()
    for (const text of ['네 '.repeat(21), 'yes, '.repeat(12) + '!', '응응응응응응응응응응응응응응응응응응응응응응응응']) parseVoiceApproval(text, send)
    expect(performance.now() - started).toBeLessThan(50)
  })

  it('still wants a hand on what must be looked at', () => {
    expect(needsHandApproval({ ...send, risk: 'destructive' })).toBe(true)
    expect(needsHandApproval(card({ action: { type: 'click', x: 1, y: 1 } as ApprovalRequest['action'] }))).toBe(true)
    expect(needsHandApproval(send)).toBe(false)
  })

  it('tells the room talking from a correction', () => {
    expect(leavesCardOpen('그 식당 진짜 맛있더라', false)).toBe(true)
    expect(leavesCardOpen('아니 그거 말고', false)).toBe(false)
    expect(leavesCardOpen('wait', false)).toBe(false)
    expect(leavesCardOpen('저장 눌러줘', true)).toBe(false)
  })
})

describe('a room with a steady noise', () => {
  const listen = (vad: VadDetector, pcm: Int16Array): string[] => [...chunks(pcm)].flatMap((chunk) => vad.push(chunk).map((event) => event.type))

  it('is learned, and what it had opened is dropped instead of being sent as words', () => {
    const vad = new VadDetector(RATE, { silenceHangoverMs: 900 })
    const heard = listen(vad, noise(5000, -36))
    expect(heard.filter((type) => type === 'speech-end' || type === 'forced-end')).toEqual([])
    expect(vad.currentState).toBe('silence')
    expect(vad.noiseFloorDb).toBeGreaterThan(-42)
  })

  it('lets a sentence over it end at the usual pause', () => {
    const vad = new VadDetector(RATE, { silenceHangoverMs: 900 })
    listen(vad, noise(3000, -36))
    expect(listen(vad, over(noise(900, -36, 3)))).toContain('speech-start')
    expect(listen(vad, noise(850, -36, 5))).toEqual([])
    expect(vad.trailingSilenceSamples / RATE).toBeGreaterThan(0.7)
    expect(listen(vad, noise(200, -36, 9))).toEqual(['speech-end'])
  })

  it('is remembered when the mic is opened again', () => {
    const vad = new VadDetector(RATE, { silenceHangoverMs: 900 })
    listen(vad, noise(3000, -36))
    vad.reset()
    expect(vad.noiseFloorDb).toBeGreaterThan(-42)
    expect(listen(vad, noise(1000, -36, 3))).toEqual([])
  })

  it('does not take a voice for the room', () => {
    const vad = new VadDetector(RATE, { silenceHangoverMs: 900 })
    // Five seconds of words with the short gaps of speech, in a quiet room.
    for (let i = 0; i < 5; i += 1) listen(vad, Int16Array.from([...over(noise(850, -60)), ...noise(150, -60)]))
    expect(vad.currentState).toBe('speech')
    expect(vad.noiseFloorDb).toBeLessThan(-40)
  })
})

describe('the words so far, on screen', () => {
  function rig(change: Partial<AudioControllerDeps> = {}, took = 0) {
    const shown: string[] = []
    const partial: string[] = []
    const said: string[] = []
    const asked: number[] = []
    const audio = new AudioController({
      stt: {
        transcribe: async (pcm: Int16Array) => {
          asked.push(Math.round((pcm.length / RATE) * 1000))
          if (took) await new Promise((resolve) => setTimeout(resolve, took))
          return `${Math.round((pcm.length / RATE) * 10)} words`
        }
      } as unknown as LocalStt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, pushToTalk: false, autoListen: true }),
      onTranscript: (text) => void said.push(text),
      onPartialTranscript: (text) => void partial.push(text),
      onPreviewTranscript: (text) => void shown.push(text),
      previewIntervalMs: () => 350,
      ...change
    })
    audio.startListening()
    const hear = async (pcm: Int16Array): Promise<void> => {
      for (const chunk of chunks(pcm)) {
        await audio.handleChunk(b64(chunk), RATE)
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    }
    return { audio, shown, partial, said, asked, hear }
  }
  const voice = (ms: number): Int16Array => over(new Int16Array(size(ms)))
  const quiet = (ms: number): Int16Array => new Int16Array(size(ms))

  it('appear within half a second of speech, and planning still reads once a second', async () => {
    const { shown, partial, hear } = rig()
    await hear(voice(500))
    expect(shown).toHaveLength(1)
    expect(partial).toEqual([])
    await hear(voice(1500))
    expect(partial.length).toBeLessThanOrEqual(2)
    expect(shown.length).toBeGreaterThanOrEqual(2)
  })

  it('stay at the slow cadence when the recognizer is slow or paid for', async () => {
    const { shown, asked, hear } = rig({ previewIntervalMs: () => undefined })
    await hear(voice(900))
    expect(shown).toEqual([])
    expect(asked).toEqual([])
  })

  it('stop following a long dictation, which would be read whole each time', async () => {
    const { asked, hear } = rig()
    for (let i = 0; i < 12; i += 1) {
      await hear(voice(850))
      await hear(quiet(100))
    }
    const late = asked.filter((ms) => ms > 8500)
    expect(late.length).toBeLessThanOrEqual(5)
  })

  it('answer for the finished sentence when they already heard its end', async () => {
    const { asked, said, hear } = rig({}, 60)
    await hear(voice(300))
    await hear(quiet(100)) // the preview starts here, after the last word
    const before = asked.length
    await hear(quiet(200))
    await vi.waitFor(() => expect(asked.length).toBe(before))
    await hear(quiet(900))
    await vi.waitFor(() => expect(said).toHaveLength(1))
    expect(asked).toHaveLength(before)
  })
})

describe('music in the room', () => {
  /** A song: loud, with a gap of 60 ms before each beat, so the room is learned as quiet and no pause is ever long enough. */
  const song = (ms: number): Int16Array => noise(ms, -20).map((value, i) => (i % size(500) < size(60) ? Math.round(value * 0.03) : value))

  async function play(pcm: Int16Array, reads: (samples: number) => { text: string; sure?: number }, more: Partial<AudioControllerDeps> = {}, held = false) {
    const lengths: number[] = []
    const said: Array<[string, number | undefined, number]> = []
    const planned: string[] = []
    let at = 0
    const controller = new AudioController({
      stt: {
        hear: async (clip: Int16Array) => {
          lengths.push(clip.length)
          return reads(at)
        }
      } as unknown as LocalStt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: true, pushToTalk: false }),
      onTranscript: (text, sure) => void said.push([text, sure, at / RATE]),
      onPartialTranscript: (text) => void planned.push(text),
      onPreviewTranscript: (text) => void planned.push(text),
      previewIntervalMs: () => 350,
      ...more
    })
    controller.startListening(held)
    for (const chunk of chunks(pcm)) {
      at += chunk.length
      await controller.handleChunk(b64(chunk), RATE)
      for (let i = 0; i < 8; i += 1) await Promise.resolve()
    }
    return { said, lengths, planned, controller }
  }

  it('ends a request when its words stop coming, though the sound goes on', async () => {
    // The last word at 2 s; the song goes on to 6 s.
    const { said } = await play(song(6000), (at) => ({ text: at < size(1000) ? '크롬에서' : at < size(2000) ? '크롬에서 네이버' : '크롬에서 네이버 지도 열어줘', sure: 0.9 }))
    expect(said[0]?.[0]).toBe('크롬에서 네이버 지도 열어줘')
    expect(said[0]?.[1]).toBe(0.9)
    expect(said[0]![2]).toBeLessThan(3.2)
  })

  it('listens once more to a finished request it was not sure of, and only to that one', async () => {
    const asked: boolean[] = []
    const { said } = await play(song(6000), () => ({ text: '' }), {
      stt: {
        hear: async (_clip: Int16Array, _rate: number, finished = false) => {
          asked.push(finished)
          return finished ? { text: '깃허브 열어줘', sure: 0.91 } : { text: '기타부 열어줘', sure: 0.8 }
        }
      } as unknown as LocalStt
    })
    expect(said[0]?.slice(0, 2)).toEqual(['깃허브 열어줘', 0.91])
    expect(asked.indexOf(true)).toBeGreaterThan(1)
  })

  it('does not end a doubtful request on a reading that stood still while the words went on (TASK-85)', async () => {
    // Two people at once: the growing clip read the same for a second, and the full reading held the request behind it.
    const { said } = await play(song(6000), () => ({ text: '' }), {
      stt: {
        hear: async (clip: Int16Array, _rate: number, finished = false) => {
          if (clip.length > size(3000)) return { text: '어제 그 아니 하트로 해 줘', sure: 0.9 }
          return finished ? { text: '어제 그 아니', sure: 0.62 } : { text: '어제 그', sure: 0.6 }
        }
      } as unknown as LocalStt
    })
    expect(said[0]?.[0]).toBe('어제 그 아니 하트로 해 줘')
  })

  it('never has two readings of a pause under way (TASK-85)', async () => {
    // Pauses of 150 ms come and go while a slow reading runs.
    let running = 0
    let most = 0
    const stutter = over(noise(4000, -50)).map((value, i) => (i % size(400) < size(200) ? Math.round(value * 0.001) : value))
    const controller = new AudioController({
      stt: {
        hear: async () => {
          most = Math.max(most, (running += 1))
          await new Promise((done) => setTimeout(done, 40))
          running -= 1
          return { text: '아니 별표 말고', sure: 0.7 }
        }
      } as unknown as LocalStt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: true, pushToTalk: false }),
      onTranscript: () => undefined
    })
    controller.startListening()
    for (const chunk of chunks(stutter, 20)) {
      await controller.handleChunk(b64(chunk), RATE)
      await new Promise((done) => setTimeout(done, 1))
    }
    expect(most).toBe(1)
    await new Promise((done) => setTimeout(done, 60))
  })

  it('remembers a stop that the rest of the clip drowned (TASK-85)', async () => {
    const stopped = vi.fn()
    const own = 'Photo 2 and star now.'
    const clip = new Int16Array([...song(1500), ...new Int16Array(size(1500))])
    const hears = (sure: number) =>
      play(clip, (at) => (at < size(900) ? { text: 'Stop.', sure } : { text: own, sure: 0.55 }), {
        personsWords: (text) => (text === own ? { words: '', enough: false } : { words: text, enough: true }),
        onStopPhrase: stopped
      })
    expect((await hears(0.62)).said).toEqual([])
    await new Promise((done) => setTimeout(done, 20))
    expect(stopped).not.toHaveBeenCalled()
    expect((await hears(0.78)).said).toEqual([])
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledTimes(1))
    // The last reading, in doubt, made another word of it; a sentence that only begins so is no stop.
    const ends = (text: string, sure: number) => play(clip, (at) => (at < size(900) ? { text: 'Stop.', sure: 0.79 } : { text, sure }), { onStopPhrase: stopped })
    expect((await ends('Stock.', 0.71)).said).toEqual([])
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledTimes(2))
    const { said } = await ends('Stop by the shop page.', 0.75)
    await vi.waitFor(() => expect(said).toHaveLength(1))
    expect(stopped).toHaveBeenCalledTimes(2)
  })

  it('waits longer after words that promise more, and not at all while the button is held', async () => {
    const more = (): { text: string } => ({ text: '메모장을 열고' })
    expect((await play(song(2000), more)).said).toEqual([])
    expect((await play(song(6000), more, {}, true)).said).toEqual([])
  })

  it('does not read a request behind minutes of a song without words', async () => {
    const { lengths, said } = await play(song(20_000), () => ({ text: '' }))
    expect(said).toEqual([])
    expect(Math.max(...lengths)).toBeLessThan(size(4500))
  })

  it('plans nothing on words it is not sure of', async () => {
    const { planned, said } = await play(song(4000), () => ({ text: 'Take me e a', sure: 0.38 }))
    expect(planned).toEqual([])
    expect(said[0]?.slice(0, 2)).toEqual(['Take me e a', 0.38])
  })
})
