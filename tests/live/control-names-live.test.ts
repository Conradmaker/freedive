// Opt-in check of the real on-device helper (macOS 26 with Apple Intelligence on, after `pnpm build:native`):
//   FREEDIVE_LIVE_NAMES=1 pnpm vitest run tests/live/control-names-live.test.ts
import { afterAll, describe, expect, it } from 'vitest'
import { ControlNames, controlNamesBinary } from '../../src/main/platform/control-names'

const live = process.env['FREEDIVE_LIVE_NAMES'] === '1'
const binary = controlNamesBinary()
const names = binary ? new ControlNames(binary) : undefined
afterAll(() => names?.close())

describe.skipIf(!live || !names)('control names on the on-device model (live)', () => {
  it('names common controls in English, well under a second each once warm', async () => {
    await names!.english('마이크', 15_000)
    const timings: number[] = []
    for (const [said, label] of [['보내기', 'send'], ['받은편지함', 'inbox'], ['답장', 'reply'], ['マイク', 'microphone']] as const) {
      const started = Date.now()
      const english = await names!.english(said, 5000)
      timings.push(Date.now() - started)
      expect(english.map((n) => n.toLowerCase())).toContain(label)
    }
    console.log(`control names: ${timings.join(', ')} ms`)
    expect(Math.max(...timings)).toBeLessThan(1500)
  }, 60_000)
})
