import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { Eyes } from '../../src/main/capture/eyes'

// TASK-96: the other end of native/eyes.swift. A stand-in for the helper: the same lines in and out, a picture behind its line.
const dir = mkdtempSync(join(tmpdir(), 'freedive-eyes-'))
const opened: Eyes[] = []
afterEach(() => { for (const one of opened.splice(0)) one.dispose() })
afterAll(() => rmSync(dir, { recursive: true, force: true }))

let made = 0
/** `answer(ask, say, state)` is what this helper does with a line; `state.n` counts them. Each start of it is a line in `starts`. */
function eyes(answer: string): { eyes: Eyes; starts: () => number } {
  const [script, starts] = [join(dir, `helper-${(made += 1)}.cjs`), join(dir, `starts-${made}`)]
  writeFileSync(starts, '')
  writeFileSync(script, `
require('fs').appendFileSync(${JSON.stringify(starts)}, 'x')
const state = { n: 0 }
const say = (line, picture) => { process.stdout.write(JSON.stringify(line) + '\\n'); if (picture) process.stdout.write(picture) }
const answer = ${answer}
require('readline').createInterface({ input: process.stdin }).on('line', (line) => { state.n += 1; answer(JSON.parse(line), say, state) })
`)
  const one = new Eyes(process.execPath, [script])
  opened.push(one)
  return { eyes: one, starts: () => readFileSync(starts, 'utf8').length }
}
const HERE = { display: 1, width: 4, height: 2, without: [7] }
const WORKS = `(ask, say, state) => {
  if (ask.cmd === 'open') { state.opens = (state.opens || 0) + 1; return setTimeout(() => say({ id: ask.id, ok: true }), ask.display === 3 ? 60 : 0) }
  if (ask.cmd === 'close') return say({ id: ask.id, ok: true })
  if (ask.cmd === 'look') return ask.have === 5 ? say({ id: ask.id, ok: true, seq: 5, age: 90, same: true }) : say({ id: ask.id, ok: true, seq: 5, age: 40, width: 4, height: 2, bytes: 32 }, Buffer.alloc(32, 9))
  say({ id: ask.id, ok: true, seq: ask.since === 5 ? 6 : 5, moved: ask.since !== undefined, done: ask.still !== 999, box: [1, 0, 2, 1] })
}`

describe('the stream of the screen', () => {
  it('is asked nothing before it is open, and is open for the display it was opened for', async () => {
    const { eyes: one } = eyes(WORKS)
    expect([one.ready(HERE), await one.look(), await one.wait({ ms: 1_000 })]).toEqual([false, null, null])
    const [first, second] = [one.open(HERE), one.open(HERE)]
    expect(one.ready(HERE)).toBe(false)
    expect(await one.look()).toBeNull()
    expect([await first, await second, one.ready(HERE), one.ready({ ...HERE, display: 2 })]).toEqual([true, true, true, false])
    await one.close()
    expect([one.ready(HERE), await one.look()]).toEqual([false, null])
  })

  it('gives the picture, and the same one again while nothing moves', async () => {
    const { eyes: one } = eyes(WORKS)
    await one.open(HERE)
    const first = await one.look()
    expect(first).toMatchObject({ seq: 5, age: 40, width: 4, height: 2 })
    expect(first!.bytes.equals(Buffer.alloc(32, 9))).toBe(true)
    const again = await one.look()
    expect(again).toBe(first)
    expect(again!.age).toBe(90)
  })

  it('puts a picture together that comes in pieces, with the next line right behind it', async () => {
    const { eyes: one } = eyes(`(ask, say, state) => {
      if (ask.cmd === 'open') return say({ id: ask.id, ok: true })
      if (ask.cmd === 'wait') return void (state.wait = ask.id)
      // The answer to the wait comes behind the picture, and a line of its own is cut in two.
      const [head, tail] = [JSON.stringify({ id: ask.id, ok: true, seq: 1, age: 0, width: 4, height: 2, bytes: 32 }) + '\\n', JSON.stringify({ id: state.wait, ok: true, seq: 1, moved: true, done: true }) + '\\n']
      const all = Buffer.concat([Buffer.from(head), Buffer.from(Array.from({ length: 32 }, (_, at) => (at === 3 ? 10 : at))), Buffer.from(tail)])
      const cuts = [0, 7, head.length + 5, head.length + 30, head.length + 40, all.length]
      cuts.slice(1).forEach((end, at) => setTimeout(() => process.stdout.write(all.subarray(cuts[at], end)), at * 15))
    }`)
    await one.open(HERE)
    const [moved, look] = await Promise.all([one.wait({ ms: 500 }), one.look()])
    expect([...look!.bytes]).toEqual(Array.from({ length: 32 }, (_, at) => (at === 3 ? 10 : at)))
    expect(moved).toEqual({ seq: 1, moved: true, done: true })
  })

  it('tells what moved and whether it stands still', async () => {
    const { eyes: one } = eyes(WORKS)
    await one.open(HERE)
    expect(await one.wait({ since: 5, ms: 100 })).toEqual({ seq: 6, moved: true, done: true, box: [1, 0, 2, 1] })
    expect(await one.wait({ ms: 100, still: 999, area: [0, 0, 2, 2] })).toMatchObject({ moved: false, done: false })
  })

  it('opened for another display, what the first one still answers is dropped', async () => {
    const { eyes: one } = eyes(WORKS.replace("if (ask.cmd === 'look')", "if (ask.cmd === 'look' && !state.slow && (state.slow = true)) return setTimeout(() => say({ id: ask.id, ok: true, seq: 1, age: 0, width: 1, height: 1, bytes: 4 }, Buffer.alloc(4)), 40)\n  if (ask.cmd === 'look')"))
    await one.open(HERE)
    const [late, waited] = [one.look(), one.wait({ ms: 10 })]
    const next = one.open({ ...HERE, display: 2 })
    expect([await late, await waited, await next]).toEqual([null, null, true])
    expect(one.ready({ ...HERE, display: 2 })).toBe(true)
    // Closed while it was opening: it is not taken for open when the answer comes.
    const slow = one.open({ ...HERE, display: 3 })
    await one.close()
    expect([await slow, one.ready({ ...HERE, display: 3 })]).toEqual([false, false])
  })

  it('without the permission is not asked again, and never prompts', async () => {
    const { eyes: one, starts } = eyes(`(ask, say, state) => say({ id: ask.id, ok: state.n > 1, error: 'not-allowed' })`)
    expect([await one.open(HERE), await one.open({ ...HERE, display: 2 }), await one.look(), starts()]).toEqual([false, false, null, 1])
    // Another reason may pass: it is tried again.
    let asks = 0
    const { eyes: other } = eyes(`(ask, say, state) => say({ id: ask.id, ok: state.n > 1, error: 'no-display' })`)
    for (; asks < 2 && !(await other.open(HERE)); asks += 1);
    expect(asks).toBe(1)
  })

  it('that has died is started again, three times and no more', async () => {
    const { eyes: one, starts } = eyes(`(ask, say) => { if (ask.cmd === 'open') return say({ id: ask.id, ok: true }); process.exit(1) }`)
    for (const times of [1, 2, 3]) {
      expect(await one.open(HERE)).toBe(true)
      expect(await one.look()).toBeNull()
      expect([one.ready(HERE), starts()]).toEqual([false, times])
    }
    expect([await one.open(HERE), starts()]).toEqual([false, 3])
  })

  it('that does not answer is closed, so that the next picture is taken the old way', async () => {
    const { eyes: one } = eyes(`(ask, say, state) => { if (ask.cmd === 'open') say({ id: ask.id, ok: true }) }`)
    await one.open(HERE)
    const from = Date.now()
    expect(await one.look()).toBeNull()
    expect(Date.now() - from).toBeLessThan(1_000)
    expect(one.ready(HERE)).toBe(false)
  })

  it('that was stopped by macOS is opened anew by whoever asks next', async () => {
    const { eyes: one } = eyes(`(ask, say, state) => {
      if (ask.cmd === 'open') return say({ id: ask.id, ok: true })
      if (!state.stopped && (state.stopped = true)) return say({ id: ask.id, ok: false, error: 'closed' })
      say({ id: ask.id, ok: true, seq: 1, moved: true, done: true })
    }`)
    await one.open(HERE)
    expect(await one.wait({ ms: 10 })).toBeNull()
    expect(one.ready(HERE)).toBe(false)
    expect([await one.open(HERE), (await one.wait({ ms: 10 }))?.moved]).toEqual([true, true])
  })

  it('where there is no helper nobody waits for it', async () => {
    const one = new Eyes(join(dir, 'not-there'))
    opened.push(one)
    const from = Date.now()
    expect(await one.open(HERE)).toBe(false)
    expect(await one.look()).toBeNull()
    expect(Date.now() - from).toBeLessThan(1_000)
  })
})
