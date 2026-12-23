import { describe, expect, it } from 'vitest'
import type { ApprovalRequest } from '@shared/events'
import { resamplePcm } from '../../src/main/audio/vad'
import { soundsFinished } from '../../src/main/audio/sentence-end'
import { CloudTts } from '../../src/main/audio/tts'
import {
  needsHandApproval,
  parseVoiceApproval,
  VOICE_APPROVAL_ARM_MS
} from '../../src/main/audio/voice-approval'
import { knownTarget } from '../../src/main/core/known-names'
import { parseLocalCommand } from '../../src/main/core/local-commands'

class PooledVoiceSocket {
  static instances: PooledVoiceSocket[] = []
  sent: Array<Record<string, unknown>> = []
  closed = false
  private listeners = new Map<string, Array<(event: { data?: unknown }) => void>>()

  constructor(readonly url: string) {
    PooledVoiceSocket.instances.push(this)
    setTimeout(() => this.emit('open', {}), 0)
  }

  send(data: string): void {
    const parsed = JSON.parse(data) as Record<string, unknown>
    this.sent.push(parsed)
    if (parsed['type'] === 'response.create') {
      setTimeout(() => {
        this.emit('message', {
          data: JSON.stringify({
            type: 'response.output_audio.delta',
            delta: Buffer.from([1, 2, 3, 4]).toString('base64')
          })
        })
        this.emit('message', { data: JSON.stringify({ type: 'response.done' }) })
      }, 0)
    }
  }

  close(): void {
    this.closed = true
  }

  addEventListener(type: string, listener: (event: { data?: unknown }) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  emit(type: string, event: { data?: unknown }): void {
    for (const fn of this.listeners.get(type) ?? []) fn(event)
  }
}

describe('anti-aliasing resampler (Iter 38)', () => {
  it('suppresses Nyquist high-frequency aliasing when downsampling 48kHz -> 16kHz', () => {
    // Alternating +16000 / -16000 at 48 kHz is a pure 24 kHz tone (above 8 kHz Nyquist of 16 kHz).
    const input = new Int16Array(480)
    for (let i = 0; i < input.length; i += 1) input[i] = i % 2 === 0 ? 16000 : -16000
    const down = resamplePcm(input, 48000, 16000)
    expect(down.length).toBe(160)
    // With anti-aliasing filter, 24 kHz energy is heavily attenuated instead of aliasing at full amplitude.
    const maxAmp = Math.max(...Array.from(down.slice(4, -4), (v) => Math.abs(v)))
    expect(maxAmp).toBeLessThan(6000)
  })
})

describe('sentence-end Chinese closing particles (Iter 39)', () => {
  it('recognizes Chinese closing phrases while keeping joiners open', () => {
    expect(soundsFinished('打开一下')).toBe(true)
    expect(soundsFinished('帮我看看吧')).toBe(true)
    expect(soundsFinished('打开然后')).toBe(false)
  })
})

describe('pooled CloudTts WebSocket (Iter 41)', () => {
  it('reuses one Realtime WebSocket across consecutive utterances and omits reasoning', async () => {
    PooledVoiceSocket.instances = []
    const chunks: ArrayBuffer[] = []
    const tts = new CloudTts({
      apiKey: 'sk-test',
      webSocketImpl: PooledVoiceSocket,
      onAudioChunk: (pcm) => chunks.push(pcm)
    })

    expect(await tts.speak('First sentence.')).toBe(true)
    expect(await tts.speak('Second sentence.')).toBe(true)

    expect(PooledVoiceSocket.instances).toHaveLength(1)
    const ws = PooledVoiceSocket.instances[0]!
    const updates = ws.sent.filter((m) => m['type'] === 'session.update')
    const creates = ws.sent.filter((m) => m['type'] === 'response.create')
    expect(updates).toHaveLength(1)
    const session = updates[0]?.['session'] as Record<string, unknown> | undefined
    expect(session?.['reasoning']).toBeUndefined()
    expect(creates).toHaveLength(2)
    expect(chunks).toHaveLength(2)
    await tts.stop()
    expect(ws.closed).toBe(true)
  })
})

describe('voice approval & needsHandApproval guard (Iter 42)', () => {
  const baseReq: ApprovalRequest = {
    id: 'apr-1',
    sessionId: 's1',
    action: { type: 'click', x: 500, y: 500, label: 'Submit' },
    risk: 'risky',
    reason: 'Risky click',
    preview: ['Click Submit'],
    scopes: ['once', 'session'],
    createdAt: 1000,
    expiresAt: 16000,
    countdownMs: 15000
  }

  it('parses multilingual approval and denial phrases', () => {
    expect(VOICE_APPROVAL_ARM_MS).toBe(160)
    expect(parseVoiceApproval('yes')).toBe('approve')
    expect(parseVoiceApproval('확인')).toBe('approve')
    // Was null "to stay cautious", but an unknown answer denies the card and starts a new request (TASK-57).
    expect(parseVoiceApproval('허용해 줘')).toBe('approve')
    expect(parseVoiceApproval('허용')).toBe('approve')
    expect(parseVoiceApproval('はい')).toBe('approve')
    expect(parseVoiceApproval('no')).toBe('deny')
    expect(parseVoiceApproval('취소')).toBe('deny')
    expect(parseVoiceApproval('아니요')).toBe('deny')
    expect(parseVoiceApproval('open safari instead')).toBeNull()
  })

  it('requires manual hand click for destructive, number-pick, and unlabeled clicks', () => {
    expect(needsHandApproval(baseReq)).toBe(false)
    expect(needsHandApproval({ ...baseReq, risk: 'destructive' })).toBe(true)
    expect(needsHandApproval({ ...baseReq, reasonKey: 'hud.reasonNumberPick' })).toBe(true)
    expect(needsHandApproval({ ...baseReq, action: { type: 'click', x: 100, y: 200 } })).toBe(true)
  })
})

describe('expanded known names and screenshot shortcut (Iter 43)', () => {
  it('resolves newly added Korean/English apps and sites', () => {
    expect(knownTarget('옵시디언')).toBe('Obsidian')
    expect(knownTarget('커서')).toBe('Cursor')
    expect(knownTarget('아크')).toBe('Arc')
    expect(knownTarget('클로드')).toBe('https://claude.ai')
    expect(knownTarget('리니어')).toBe('https://linear.app')
    expect(knownTarget('활성 상태 보기')).toBe('Activity Monitor')
  })

  it('parses screenshot voice command across languages', () => {
    const macShot = parseLocalCommand('스크린샷 찍어줘', { platform: 'darwin' })
    expect(macShot?.actions).toEqual([{ type: 'key', keys: ['cmd', 'shift', '3'] }])
    const winShot = parseLocalCommand('take a screenshot', { platform: 'win32' })
    expect(winShot?.actions).toEqual([{ type: 'key', keys: ['meta', 'shift', 's'] }])
  })
})
