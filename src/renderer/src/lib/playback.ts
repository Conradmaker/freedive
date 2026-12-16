/**
 * Minimal PCM16 playback queue for OpenAI Realtime audio events. Audio arrives
 * only from the provider the user configured; chunks are scheduled back to
 * back on a single AudioContext.
 */
let context: AudioContext | undefined
let nextStartTime = 0
let activeSources: AudioBufferSourceNode[] = []

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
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
    source.connect(ctx.destination)
    const startAt = Math.max(ctx.currentTime + 0.02, nextStartTime)
    // Track every scheduled source so barge-in / stop silences audio that is
    // already queued (not just future chunks): resetting nextStartTime alone
    // would let already-scheduled buffers keep playing for up to seconds.
    source.onended = () => {
      activeSources = activeSources.filter((candidate) => candidate !== source)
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
  for (const source of activeSources) {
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
  activeSources = []
}
