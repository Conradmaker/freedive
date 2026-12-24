import { describe, expect, it, vi } from 'vitest'
import { AudioController } from '../../src/main/audio/audio-controller'
import { ServerSpeech, ServerTts } from '../../src/main/audio/server-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { cleanTranscript, isRepeatedSyllableHallucination } from '../../src/main/audio/utterance'
import { parseVoiceApproval } from '../../src/main/audio/voice-approval'
import { parseLocalCommand } from '../../src/main/core/local-commands'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

function pcmChunkBase64(amplitude: number, samples = 1600): string {
  const buf = Buffer.alloc(samples * 2)
  for (let i = 0; i < samples; i += 1) {
    // Alternating wave produces realistic RMS energy without DC offset.
    const val = Math.round(Math.sin(i * 0.25) * amplitude)
    buf.writeInt16LE(val, i * 2)
  }
  return buf.toString('base64')
}

describe('Wave 5: Voice precision, hallucination filters, smart barge-in & local commands', () => {
  it('filters multilingual Whisper broadcast phantoms and repeated-syllable hallucinations', () => {
    expect(cleanTranscript('MBC 뉴스')).toBe('')
    expect(cleanTranscript('자막 제공')).toBe('')
    expect(cleanTranscript('amara.org')).toBe('')
    expect(cleanTranscript('字幕提供')).toBe('')
    expect(cleanTranscript('请订阅')).toBe('')
    expect(cleanTranscript('देखने के लिए धन्यवाद')).toBe('')

    expect(isRepeatedSyllableHallucination('어 어 어 어')).toBe(true)
    expect(isRepeatedSyllableHallucination('the the the the')).toBe(true)
    expect(isRepeatedSyllableHallucination('아아아아아아')).toBe(true)
    expect(cleanTranscript('어 어 어 어')).toBe('')

    // Legitimate commands survive untouched.
    expect(cleanTranscript('click Save')).toBe('click Save')
    expect(cleanTranscript('사파리 열어줘')).toBe('사파리 열어줘')
    expect(isRepeatedSyllableHallucination('111111')).toBe(false)
  })

  it('triggers onSustainedVoice after ~180 ms of clear speech for smart auto barge-in', async () => {
    const sustained = vi.fn()
    const stt = new LocalStt({ transcriber: async () => 'stop that' })
    const audio = new AudioController({
      stt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: true, pushToTalk: false }),
      onTranscript: () => undefined,
      onSustainedVoice: sustained
    })
    audio.startListening()

    // Feed 3 quiet noise-floor chunks first so noiseFloorDb calibrates low.
    const quiet = pcmChunkBase64(30, 1600) // 100ms
    for (let i = 0; i < 3; i += 1) await audio.handleChunk(quiet, 16000)
    expect(sustained).not.toHaveBeenCalled()

    // Feed 1 loud 100ms chunk (below 180ms threshold -> should not fire yet).
    const loud = pcmChunkBase64(9000, 1600) // 100ms
    await audio.handleChunk(loud, 16000)
    expect(sustained).not.toHaveBeenCalled()

    // Second loud 100ms chunk reaches 200ms >= 180ms -> fires once!
    await audio.handleChunk(loud, 16000)
    await audio.handleChunk(loud, 16000)
    expect(sustained).toHaveBeenCalledTimes(1)
  })

  it('debounces identical duplicate final transcripts within 1.5s while allowing repeat commands', async () => {
    const transcripts: string[] = []
    let reply = 'open Safari'
    const stt = new LocalStt({ transcriber: async () => reply })
    const audio = new AudioController({
      stt,
      getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: false, pushToTalk: true }),
      onTranscript: (t) => {
        transcripts.push(t)
      }
    })

    const speakAndRelease = async (): Promise<void> => {
      audio.holdStart()
      await audio.handleChunk(pcmChunkBase64(8000, 3200), 16000)
      audio.holdEnd()
      await new Promise((r) => setTimeout(r, 20))
    }

    await speakAndRelease()
    await speakAndRelease() // duplicate within 1.5s -> dropped
    expect(transcripts).toEqual(['open Safari'])

    // Explicit repeat commands ("again", "다시") are NEVER deduplicated!
    reply = '다시'
    await speakAndRelease()
    await speakAndRelease()
    expect(transcripts).toEqual(['open Safari', '다시', '다시'])
  })

  it('records per-engine STT diagnostics, retries ServerSpeech once on 503, and warms ServerTts', async () => {
    const stt = new LocalStt({
      engine: 'auto',
      onDevice: {
        available: true,
        warm: () => undefined,
        transcribe: async () => 'hello world'
      }
    })
    const text = await stt.transcribe(new Int16Array(1600).fill(500), 16000)
    expect(text).toBe('hello world')
    expect(stt.getDiagnostics().lastEngine).toBe('apple-speech')
    expect(typeof stt.getDiagnostics().lastLatencyMs).toBe('number')
    expect(stt.cacheStatus().lastEngine).toBe('apple-speech')

    let attempts = 0
    const serverSpeech = new ServerSpeech({
      baseUrl: 'http://127.0.0.1:8080/v1',
      model: 'whisper-1',
      fetchImpl: async () => {
        attempts += 1
        if (attempts === 1) return new Response('busy', { status: 503 })
        return new Response(JSON.stringify({ text: 'recovered' }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      }
    })
    expect(await serverSpeech.transcribe(new Int16Array(1600).fill(500), 'en')).toBe('recovered')
    expect(attempts).toBe(2)

    const warmFetch = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    const serverTts = new ServerTts({
      baseUrl: 'http://127.0.0.1:8880/v1',
      model: 'kokoro',
      voice: 'af_heart',
      fetchImpl: warmFetch
    })
    serverTts.warm()
    expect(warmFetch).toHaveBeenCalledTimes(1)
  })

  it('parses spoken session-scope approvals alongside once/deny answers', () => {
    expect(parseVoiceApproval('allow for this session')).toBe('approve-session')
    expect(parseVoiceApproval('이번 세션 동안 허용')).toBe('approve-session')
    expect(parseVoiceApproval('セッション中許可')).toBe('approve-session')
    expect(parseVoiceApproval('yes')).toBe('approve')
    expect(parseVoiceApproval('아니요')).toBe('deny')
    // Apple's recognizer writes Hindi in Latin letters.
    expect(['Haan ji.', 'theek hai', 'Nahin', 'mat karo'].map((said) => parseVoiceApproval(said))).toEqual(['approve', 'approve', 'deny', 'deny'])
  })

  it('supports instant window/folder commands and pointer-aware click here commands', () => {
    expect(parseLocalCommand('minimize window', { platform: 'darwin' })?.actions).toEqual([
      { type: 'key', keys: ['cmd', 'm'] }
    ])
    expect(parseLocalCommand('창 숨기기', { platform: 'darwin' })?.actions).toEqual([
      { type: 'key', keys: ['cmd', 'h'] }
    ])
    expect(parseLocalCommand('open downloads')?.actions).toEqual([{ type: 'open-app', app: 'downloads' }])
    expect(parseLocalCommand('바탕화면 열어줘')?.actions).toEqual([{ type: 'open-app', app: 'desktop' }])

    const clickHere = parseLocalCommand('여기 눌러줘', {
      userPointer: { x: 410, y: 220 },
      elements: [{ label: 'Reply', x: 415, y: 222 }]
    })
    expect(clickHere?.actions).toEqual([{ type: 'click', x: 410, y: 220, label: 'Reply' }])
    expect(parseLocalCommand('click here', { userPointer: null })).toBeNull()
  })
})
