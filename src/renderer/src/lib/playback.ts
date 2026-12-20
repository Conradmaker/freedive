/**
 * PCM16 playback queue for Realtime & Cloud TTS audio events.
 * Uses a master GainNode with an 8 ms fade-out on barge-in (eliminating
 * audible clicks/pops), exposes live playback telemetry, and auto-suspends
 * the AudioContext after 30 s of silence to save power.
 */
let context: AudioContext | undefined
let masterGain: GainNode | undefined
let nextStartTime = 0
let activeSources: AudioBufferSourceNode[] = []
let idleSuspendTimer: ReturnType<typeof setTimeout> | undefined

const BARGE_IN_FADE_SEC = 0.008
const IDLE_SUSPEND_MS = 30_000

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function clearIdleSuspend(): void {
  if (idleSuspendTimer !== undefined) {
    clearTimeout(idleSuspendTimer)
    idleSuspendTimer = undefined
  }
}

function scheduleIdleSuspend(): void {
  clearIdleSuspend()
  if (!context || activeSources.length > 0) return
  const target = context
  idleSuspendTimer = setTimeout(() => {
    idleSuspendTimer = undefined
    if (context === target && activeSources.length === 0 && target.state === 'running') {
      void target.suspend().catch(() => undefined)
    }
  }, IDLE_SUSPEND_MS)
}

function ensureGain(ctx: AudioContext): GainNode {
  if (masterGain && masterGain.context === ctx) return masterGain
  const gain = ctx.createGain()
  gain.gain.value = 1
  gain.connect(ctx.destination)
  masterGain = gain
  return gain
}

export function isPcm16Playing(): boolean {
  if (activeSources.length === 0) return false
  if (!context) return false
  return nextStartTime > context.currentTime
}

export function queuedPcm16Ms(): number {
  if (!context || activeSources.length === 0) return 0
  return Math.max(0, Math.round((nextStartTime - context.currentTime) * 1000))
}

export function playPcm16Base64(base64: string, sampleRate: number): void {
  if (typeof window === 'undefined' || typeof AudioContext === 'undefined') return
  try {
    const bytes = decodeBase64(base64)
    const sampleCount = Math.floor(bytes.length / 2)
    if (sampleCount === 0) return
    const view = new DataView(bytes.buffer)
    if (!context) context = new AudioContext()
    const ctx = context
    clearIdleSuspend()
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined)
    }
    const buffer = ctx.createBuffer(1, sampleCount, sampleRate)
    const channel = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i += 1) {
      channel[i] = view.getInt16(i * 2, true) / 0x8000
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const dest = typeof ctx.createGain === 'function' ? ensureGain(ctx) : ctx.destination
    source.connect(dest)
    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTime)
    source.onended = () => {
      activeSources = activeSources.filter((candidate) => candidate !== source)
      if (activeSources.length === 0) scheduleIdleSuspend()
    }
    activeSources.push(source)
    if (activeSources.length > 64) {
      const evicted = activeSources.splice(0, activeSources.length - 64)
      for (const old of evicted) {
        try {
          old.stop()
        } catch {
          // already ended
        }
        try {
          old.disconnect()
        } catch {
          // already disconnected
        }
      }
    }
    source.start(startAt)
    nextStartTime = startAt + buffer.duration
  } catch {
    // Audio playback must never break session state.
  }
}

export function stopPcm16Playback(): void {
  nextStartTime = 0
  const sourcesToStop = activeSources
  activeSources = []
  const ctx = context
  const oldGain = masterGain
  masterGain = undefined

  if (ctx && oldGain && sourcesToStop.length > 0 && typeof oldGain.gain?.linearRampToValueAtTime === 'function') {
    const now = ctx.currentTime
    try {
      oldGain.gain.cancelScheduledValues(now)
      oldGain.gain.setValueAtTime(oldGain.gain.value, now)
      oldGain.gain.linearRampToValueAtTime(0.0001, now + BARGE_IN_FADE_SEC)
    } catch {
      // fall through to immediate stop
    }
    for (const source of sourcesToStop) {
      try {
        source.stop(now + BARGE_IN_FADE_SEC + 0.002)
      } catch {
        try {
          source.stop()
        } catch {
          // already stopped
        }
      }
    }
    setTimeout(() => {
      for (const source of sourcesToStop) {
        try {
          source.disconnect()
        } catch {
          // ignore
        }
      }
      try {
        oldGain.disconnect()
      } catch {
        // ignore
      }
      scheduleIdleSuspend()
    }, 16)
    return
  }

  for (const source of sourcesToStop) {
    try {
      source.stop()
    } catch {
      // already stopped or never started
    }
    try {
      source.disconnect()
    } catch {
      // already disconnected
    }
  }
  if (oldGain) {
    try {
      oldGain.disconnect()
    } catch {
      // ignore
    }
  }
  scheduleIdleSuspend()
}
