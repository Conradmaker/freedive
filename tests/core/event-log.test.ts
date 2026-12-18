import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { EventLog } from '../../src/main/core/event-log'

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
})
