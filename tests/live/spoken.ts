// The Mac's own voice saying a request, fed to the app's voice path as a microphone would: for the live benches.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AudioController } from '../../src/main/audio/audio-controller'

/** 16 kHz 16-bit mono samples of the Mac's voice saying `text`, with room noise and silence around it. */
export function clip(work: string, text: string, voice: string, name: string): Int16Array {
  const path = join(work, `${name}.wav`)
  execFileSync('/usr/bin/say', ['-v', voice, '-o', path, '--file-format=WAVE', '--data-format=LEI16@16000', text])
  const wav = readFileSync(path)
  let offset = 12
  let data: Buffer | undefined
  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4)
    const size = wav.readUInt32LE(offset + 4)
    if (id === 'data') data = wav.subarray(offset + 8, offset + 8 + size)
    offset += 8 + size + (size % 2)
  }
  if (!data) throw new Error('no audio')
  const lead = 16000 * 0.6
  const tail = 16000 * 2.5
  const out = new Int16Array(lead + data.length / 2 + tail)
  for (let i = 0; i < data.length / 2; i++) out[lead + i] = data.readInt16LE(i * 2)
  // A quiet room (about -60 dBFS), so the end-of-speech detector has a noise floor as with a real microphone.
  let seed = 7
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    out[i] = Math.max(-32768, Math.min(32767, (out[i] ?? 0) + ((seed % 61) - 30)))
  }
  return out
}

export const BLOCK = 320 // 20 ms
/** Index of the last 20 ms block louder than -40 dBFS: the last voiced block. */
export function lastVoicedBlock(pcm: Int16Array): number {
  let last = 0
  for (let b = 0; b * BLOCK < pcm.length; b++) {
    let sum = 0
    const n = Math.min(BLOCK, pcm.length - b * BLOCK)
    for (let i = 0; i < n; i++) sum += (pcm[b * BLOCK + i]! / 32768) ** 2
    if (20 * Math.log10(Math.sqrt(sum / n) + 1e-9) > -40) last = b
  }
  return last
}

/** Plays the clip into the voice path in real time; `until` ends it early. Resolves to when the last voiced block went in. */
export async function speak(audio: AudioController, pcm: Int16Array, until: () => boolean): Promise<number> {
  const lastVoiced = lastVoicedBlock(pcm)
  let lastVoicedAt = 0
  const t0 = Date.now()
  for (let b = 0; b * BLOCK < pcm.length; b++) {
    const wait = t0 + b * 20 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    const block = pcm.subarray(b * BLOCK, (b + 1) * BLOCK)
    await audio.handleChunk(Buffer.from(block.buffer, block.byteOffset, block.byteLength).toString('base64'), 16000)
    if (b === lastVoiced) lastVoicedAt = Date.now()
    if (b >= lastVoiced && until()) break
  }
  return lastVoicedAt
}
