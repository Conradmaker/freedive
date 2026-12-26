import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EventLog, sanitizeEventForLog } from '../../src/main/core/event-log'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const event = (at: number) => ({ type: 'session.state', sessionId: 's1', state: 'acting', at }) as never

describe('EventLog', () => {
  it('rolls a full log over to .1 so it never grows without bound', () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-log-'))
    dirs.push(dir)
    const file = join(dir, 'logs', 'events.jsonl')
    const log = new EventLog(file, 2_000)
    for (let at = 0; at < 300; at += 1) log.append(event(at))
    expect(existsSync(`${file}.1`)).toBe(true)
    // Checked every 100 appends, so the live file runs at most 100 short lines past the cap.
    expect(statSync(file).size).toBeLessThan(2_000 + 100 * 150)
    // The newest events stay in the live file.
    expect(readFileSync(file, 'utf8')).toContain('"at":299')
    expect(log.readAll().corruptLines).toEqual([])
  })

  it('keeps no picture of the screen, and takes out those an older version left', () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-log-'))
    dirs.push(dir)
    const file = join(dir, 'events.jsonl')
    const targetCrop = { dataUrl: 'data:image/png;base64,SCREEN', width: 240, height: 108 }
    const old = JSON.stringify({ v: 1, type: 'approval.request', request: { id: 'a1', risk: 'high', targetCrop, scopes: ['once'] }, at: 1 })
    writeFileSync(file, `${old}\n`)
    const log = new EventLog(file)
    log.append({ type: 'approval.request', request: { id: 'a2', sessionId: 's1', action: { type: 'click', x: 1, y: 1 }, preview: [], targetCrop: { ...targetCrop, at: { x: 0.5, y: 0.5 } }, scopes: ['once'] }, at: 2 } as never)
    expect(readFileSync(file, 'utf8')).not.toContain('SCREEN')
    const { records, corruptLines } = log.readAll()
    expect(corruptLines).toEqual([])
    expect(records).toMatchObject([{ request: { id: 'a1', risk: 'high', scopes: ['once'] } }, { request: { id: 'a2', scopes: ['once'] } }])
  })

  it('clears the log and its rolled-over copy', () => {
    const dir = mkdtempSync(join(tmpdir(), 'freedive-log-'))
    dirs.push(dir)
    const file = join(dir, 'events.jsonl')
    const log = new EventLog(file, 500)
    for (let at = 0; at < 120; at += 1) log.append(event(at))
    log.clear()
    expect(existsSync(file) || existsSync(`${file}.1`)).toBe(false)
    log.clear()
  })

  it('keeps how much waits, and none of the words (TASK-99)', () => {
    const kept = JSON.stringify(sanitizeEventForLog({ type: 'session.queue', sessionId: 's1', waiting: ['비밀 회의 열어 줘'], begins: '은행 열어 줘', heard: true, at: 1 }))
    expect(kept).not.toMatch(/비밀|은행/)
    expect(kept).toContain('[10 chars]')
  })
})
