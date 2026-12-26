import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { clickByLabels, clickTargetName } from '../../src/main/core/local-commands'
import { ControlNames } from '../../src/main/platform/control-names'

// A stand-in for the Swift helper: the same lines in and out.
function fakeHelper(script: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'freedive-names-'))
  const path = join(dir, 'helper.cjs')
  writeFileSync(path, script)
  return path
}

const ANSWERS = fakeHelper(`
const table = { '마이크': ['Microphone'], '보내기': ['Send'] }
let asked = 0
const said = []
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, name, said: words, scene } = JSON.parse(line)
  asked += 1
  if (words !== undefined) {
    if (words === 'ok') return process.stdout.write(JSON.stringify({ id, short: '' }) + '\\n')
    said.push(words)
    if (words === '아무 말') return process.stdout.write(JSON.stringify({ id, short: '' }) + '\\n')
    const short = words === 'list' ? said.join('|') : 'Stop video on ' + scene
    return setTimeout(() => process.stdout.write(JSON.stringify({ id, short }) + '\\n'), 20)
  }
  if (name === 'slow') return
  if (name === 'count') return process.stdout.write(JSON.stringify({ id, english: [String(asked)] }) + '\\n')
  process.stdout.write(JSON.stringify({ id, english: table[name] ?? [] }) + '\\n')
})
`)
const NOT_READY = fakeHelper(`process.stdout.write(JSON.stringify({ ready: false }) + '\\n')`)

const opened: ControlNames[] = []
function names(script: string): ControlNames {
  const helper = new ControlNames(script, (path) => spawn(process.execPath, [path], { stdio: 'pipe' }))
  opened.push(helper)
  return helper
}
afterEach(() => {
  for (const helper of opened.splice(0)) helper.close()
})

describe('control names from the on-device model', () => {
  it('gives the English label for a spoken name, asking once per name', async () => {
    const helper = names(ANSWERS)
    // Warming asks one question of each kind to load the model; only once.
    helper.warm()
    helper.warm()
    expect(await helper.english('마이크')).toEqual(['Microphone'])
    expect(await helper.english('count')).toEqual(['4'])
    // Same name again: answered from memory, the helper is not asked.
    expect(await helper.english('Count')).toEqual(['4'])
    expect(await helper.english('없는 이름')).toEqual([])
  })

  it('says in a few words what is asked for, once per sentence and screen (TASK-92)', async () => {
    const helper = names(ANSWERS)
    expect(helper.shortReady('이거 세워줘', 'a web page')).toBeUndefined()
    expect(await helper.short('이거 세워줘', 'a web page')).toBe('Stop video on a web page')
    // Known now, however it is written; on another screen it may mean something else.
    expect(helper.shortReady(' 이거  세워줘. ', 'a web page')).toBe('Stop video on a web page')
    expect(helper.shortReady('이거 세워줘', 'a note')).toBeUndefined()
    // Nothing said is not remembered, and what is too long is not asked.
    expect(await helper.short('아무 말', 'a web page')).toBe('')
    expect(helper.shortReady('아무 말', 'a web page')).toBeUndefined()
    expect(await helper.short('가'.repeat(200), 'a web page')).toBe('')
  })

  it('asks one sentence at a time, and of those that come meanwhile only the newest', async () => {
    const helper = names(ANSWERS)
    const answers = ['소리', '소리 좀', '소리 좀 줄여', '소리 좀 줄여줘'].map((said) => helper.short(said, 'a web page'))
    expect(await Promise.all(answers)).toEqual(['Stop video on a web page', '', '', 'Stop video on a web page'])
    expect(await helper.short('list', 'a web page')).toBe('소리|소리 좀 줄여줘|list')
  })

  it('answers nothing when the model is off or too slow, and never hangs', async () => {
    expect(await names(NOT_READY).english('마이크')).toEqual([])
    expect(await names(NOT_READY).short('이거 세워줘', 'a web page')).toBe('')
    expect(await names(ANSWERS).english('slow', 100)).toEqual([])
    expect(await names('/nonexistent/freedive-names').english('마이크')).toEqual([])
  })

  it('takes the name out of a click request, and clicks only a label on screen', () => {
    const elements = [
      { role: 'Button', label: 'Microphone', x: 812, y: 40 },
      { role: 'Button', label: '보내기', x: 900, y: 950 }
    ]
    expect(clickTargetName('화면에서 마이크 버튼 눌러줘', { elements })).toBe('마이크')
    expect(clickTargetName('click the record button', { elements })).toBe('record')
    // Already the exact label: the plain local command clicks it, no model needed.
    expect(clickTargetName('보내기 눌러줘', { elements })).toBeUndefined()
    // A sentence, not a name.
    expect(clickTargetName('어제 온 견적서 메일 찾아서 첫 번째 거 눌러줘', { elements })).toBeUndefined()
    expect(clickTargetName('오늘 날씨 어때?', { elements })).toBeUndefined()

    expect(clickByLabels(['Mic', 'Microphone'], { elements })?.actions).toEqual([{ type: 'click', x: 812, y: 40, label: 'Microphone' }])
    expect(clickByLabels(['Print'], { elements })).toBeNull()
  })
})
