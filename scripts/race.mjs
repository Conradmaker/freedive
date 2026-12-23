// Times any computer-use app on the requests Freedive is measured on, so two of them can be compared on one Mac:
//   pnpm race Skydive          eight requests with new data, and the number to give for the same ones again
//   pnpm race Freedive 4213    the same eight for another app
//   pnpm race Skydive --short  only the five short errands (a calculator, files, a form, a table, a bill); --long for the other three
// It opens one or two small practice apps, shows what to ask, and watches them until the request is met. It reads nothing else and sends nothing.
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const flags = process.argv.slice(2).filter((one) => one.startsWith('--'))
const [label = 'App', given] = process.argv.slice(2).filter((one) => !one.startsWith('--'))
const seed = Number(given) || 1000 + Math.floor(Math.random() * 9000)
const LIMIT_MS = Number(process.env.FREEDIVE_RACE_LIMIT_MS) || 180_000
const [LEFT, TOP] = (process.env.FREEDIVE_LIVE_WINDOW_AT ?? '60,90').split(',').map(Number)
const LONG = { bill: [['연습 메일', 'bill-mail'], ['연습 장부', 'bill-books']], meet: [['연습 메일', 'meet-mail'], ['연습 일정', 'meet-calendar']], orders: [['연습 메일', 'orders-mail'], ['연습 주문', 'orders-list']] }
/** The same kinds of errand as in a published, timed review of Skydive (docs/research/skydive-alternatives.md). */
const SHORT = {
  vat: [['연습 계산기', 'vat-calc']],
  files: [['연습 파일', 'files-window']],
  six: [['연습 주문서', 'order-form']],
  growth: [['연습 표', 'sales-table'], ['연습 메모', 'sales-note']],
  total: [['연습 청구서', 'total-bill'], ['연습 메모', 'total-note']]
}
const DESKS = { ...(flags.includes('--long') ? {} : SHORT), ...(flags.includes('--short') ? {} : LONG) }
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (process.platform !== 'darwin') {
  console.error('This runs on macOS only.')
  process.exit(1)
}
const source = join(import.meta.dirname, '../tests/live')
const work = mkdtempSync(join(tmpdir(), 'freedive-race-'))
copyFileSync(join(source, 'lab-window.swift'), join(work, 'main.swift'))
console.log('Building the practice apps…')
const built = spawnSync('/usr/bin/swiftc', ['-O', '-swift-version', '5', '-o', join(work, 'lab'), join(work, 'main.swift'), join(source, 'lab-desk.swift'), join(source, 'lab-review.swift')], { stdio: ['ignore', 'ignore', 'inherit'] })
if (built.status !== 0) process.exit(1)

function start([name, kind], index) {
  const binary = join(work, `${kind}-${seed}`, name)
  spawnSync('/bin/mkdir', ['-p', join(work, `${kind}-${seed}`)])
  copyFileSync(join(work, 'lab'), binary)
  const child = spawn(binary, [LEFT + index * 420, TOP + index * 150, 860, 610, kind, seed].map(String), { stdio: ['pipe', 'pipe', 'ignore'] })
  const waiting = new Map()
  let last = 0
  createInterface({ input: child.stdout }).on('line', (line) => {
    const reply = JSON.parse(line)
    waiting.get(reply.id)?.(reply.value)
    waiting.delete(reply.id)
  })
  const ready = new Promise((resolve) => waiting.set(0, resolve))
  const ask = (cmd) =>
    new Promise((resolve) => {
      waiting.set((last += 1), resolve)
      child.stdin.write(`${JSON.stringify({ id: last, cmd, said: '' })}\n`)
      setTimeout(resolve, 2000)
    })
  return { child, ready, ask }
}

const keys = createInterface({ input: process.stdin, output: process.stdout })
const enter = (said) => new Promise((resolve) => keys.question(said, resolve))
const rows = []
let labs = []
process.on('exit', () => {
  for (const { child } of labs) child.kill()
  rmSync(work, { recursive: true, force: true })
})
for (const [task, desk] of Object.entries(DESKS)) {
  labs = desk.map(start)
  await Promise.all(labs.map((lab) => lab.ready))
  const request = await labs[0].ask('brief')
  await labs[0].ask('front')
  console.log(`\n── ${task} ──\nAsk ${label} for this, by voice or by typing:\n\n  ${request}\n`)
  await enter('Press Enter here at the moment the request is sent. ')
  const began = Date.now()
  let met = false
  while (!met && Date.now() - began < LIMIT_MS) {
    await pause(100)
    met = (await Promise.all(labs.map((lab) => lab.ask('eval')))).every((value) => value === true)
  }
  rows.push({ app: label, request: task, result: met ? 'done' : `not done in ${LIMIT_MS / 1000} s`, seconds: met ? Number(((Date.now() - began) / 1000).toFixed(1)) : null })
  console.log(met ? `Done after ${rows.at(-1).seconds} s.` : `Not done in ${LIMIT_MS / 1000} s.`)
  for (const { child } of labs) child.stdin.end()
  await pause(500)
}
console.table(rows)
console.log(`The same requests for another app:  pnpm race <name> ${seed}${flags.map((one) => ` ${one}`).join('')}`)
keys.close()
process.exit(0)
