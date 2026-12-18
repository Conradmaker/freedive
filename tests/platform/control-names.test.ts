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
process.stdout.write(JSON.stringify({ ready: true }) + '\\n')
require('readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, name } = JSON.parse(line)
  asked += 1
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
    // Warming asks one question to load the model; only once.
    helper.warm()
    helper.warm()
    expect(await helper.english('마이크')).toEqual(['Microphone'])
    expect(await helper.english('count')).toEqual(['3'])
    // Same name again: answered from memory, the helper is not asked.
    expect(await helper.english('Count')).toEqual(['3'])
    expect(await helper.english('없는 이름')).toEqual([])
  })

  it('answers nothing when the model is off or too slow, and never hangs', async () => {
    expect(await names(NOT_READY).english('마이크')).toEqual([])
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
