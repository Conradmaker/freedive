// Opt-in, on this Mac only (no key, nothing is sent): spoken requests mixed with music, through the app's own
// end-of-speech detection and Apple's recognizer. After each request the music goes on alone, so a request that ends only
// when it gets quiet never ends. The clips are not in the repository: a folder of 16 kHz mono WAVs named <kind>-NN.wav,
// and ref.json with the words of each NN beside it.
//   FREEDIVE_LIVE_MUSIC=/path/to/mix pnpm vitest run tests/live/voice-music-live.test.ts
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { AudioController, MISHEARD_BELOW } from '../../src/main/audio/audio-controller'
import { AppleSpeech, appleSpeechBinary } from '../../src/main/audio/apple-speech'
import { LocalStt } from '../../src/main/audio/stt'
import { DEFAULT_SETTINGS } from '../../src/main/core/settings'

const folder = process.env['FREEDIVE_LIVE_MUSIC'] ?? ''
const binary = appleSpeechBinary()
const live = folder !== '' && existsSync(folder) && binary !== undefined
const RATE = 16000
const plain = (text: string): string => text.toLowerCase().replace(/youtube/g, '유튜브').replace(/[^\p{L}\p{N}]/gu, '')

function samples(path: string): Int16Array {
  const file = readFileSync(path)
  const at = file.indexOf('data') + 8
  return new Int16Array(file.buffer.slice(file.byteOffset + at, file.byteOffset + at + Math.floor((file.length - at) / 2) * 2))
}

describe.skipIf(!live)('requests spoken over music', () => {
  const speech = new AppleSpeech(binary ?? '')
  afterAll(() => speech.close())

  it('hears them and ends them', async () => {
    const words = JSON.parse(readFileSync(join(dirname(folder), 'ref.json'), 'utf8')) as string[]
    const files = readdirSync(folder).filter((name) => name.endsWith('.wav')).sort()
    const kinds = new Map<string, { right: number; ended: number; n: number; waits: number[]; dropped: number }>()
    await speech.hear(new Int16Array(RATE), 'ko')
    // Each file by itself is its music plus the voice; its start, before the voice, is played again after it.
    await Promise.all(
      [0, 1, 2, 3].map(async (lane) => {
        for (let f = lane; f < files.length; f += 4) {
          const name = files[f]!
          const [kind, number] = [name.replace(/-\d+\.wav$/, ''), Number(/-(\d+)\.wav$/.exec(name)?.[1])]
          const clip = samples(join(folder, name))
          let at = 0
          const heard: Array<{ text: string; sure?: number; at: number }> = []
          const stt = new LocalStt({ language: 'ko', onDevice: speech, engine: 'auto' })
          const controller = new AudioController({
            stt,
            getSettings: () => ({ ...DEFAULT_SETTINGS, autoListen: true, pushToTalk: false }),
            onTranscript: (text, sure) => void heard.push({ text, ...(sure === undefined ? {} : { sure }), at }),
            onPartialTranscript: () => undefined,
            onError: (message) => console.log("   ", name, "error", message.slice(0, 160)),
            previewIntervalMs: () => 350,
            onPreviewTranscript: (text) => process.env["SHOW"] && console.log("   ", name, (at / RATE).toFixed(1), text)
          })
          controller.startListening()
          const tail = RATE * 5
          const step = RATE / 50
          for (const start = Date.now(); at < clip.length + tail && heard.length === 0; at += step) {
            const chunk = new Int16Array(step)
            for (let i = 0; i < step; i += 1) chunk[i] = clip[(at + i) % clip.length] ?? 0
            if (at + step > clip.length) for (let i = 0; i < step; i += 1) chunk[i] = kind === 'clean' ? 0 : clip[(at + i) % (RATE / 2)] ?? 0
            await controller.handleChunk(Buffer.from(chunk.buffer).toString('base64'), RATE)
            const ahead = start + (at / RATE) * 1000 - Date.now()
            if (ahead > 0) await new Promise((done) => setTimeout(done, ahead))
          }
          await new Promise((done) => setTimeout(done, 400))
          controller.stopListening(true)
          const row = kinds.get(kind) ?? { right: 0, ended: 0, n: 0, waits: [], dropped: 0 }
          kinds.set(kind, row)
          const first = heard[0]
          row.n += 1
          if (first) {
            row.ended += 1
            row.waits.push((first.at - clip.length) / RATE)
            if ((first.sure ?? 1) < MISHEARD_BELOW) row.dropped += 1
            if (plain(first.text) === plain(words[number] ?? '')) row.right += 1
          }
          console.log(name, clip.length / RATE, first ? `${(first.at / RATE).toFixed(1)}s ${first.sure?.toFixed(2)} ${first.text}` : '-')
        }
      })
    )
    for (const [kind, row] of kinds) {
      const waits = row.waits.sort((a, b) => a - b)
      console.log(`${kind}: ended ${row.ended}/${row.n}, exact ${row.right}, too unsure ${row.dropped}, ended after the clip p50 ${waits[Math.floor(waits.length / 2)]?.toFixed(2)} s`)
    }
    expect(kinds.size).toBeGreaterThan(0)
  }, 900_000)
})
