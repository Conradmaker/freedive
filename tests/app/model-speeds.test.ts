import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ModelSpeeds } from '../../src/main/app/model-speeds'

let dir = ''
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'freedive-speeds-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('ModelSpeeds', () => {
  it('gives the middle time per model, once there are three', () => {
    const speeds = new ModelSpeeds(dir)
    speeds.answered('plan-step', 'step-5', 900)
    speeds.answered('plan-step', 'step-5', 5000)
    expect(speeds.medians()).toEqual({})
    speeds.answered('plan-step', 'step-5', 1200)
    for (const ms of [2000, 2100, 2200]) speeds.answered('cli-codex', undefined, ms)
    expect(speeds.medians()).toEqual({ 'plan-step/step-5': 1200, 'cli-codex/': 2100 })
  })

  it('keeps the last nine over a restart, and nothing but names and times', () => {
    const speeds = new ModelSpeeds(dir)
    for (let at = 0; at < 20; at += 1) speeds.answered('plan-step', 'step-5', at < 11 ? 9000 : 1000)
    expect(new ModelSpeeds(dir).medians()).toEqual({ 'plan-step/step-5': 1000 })
    expect(JSON.parse(readFileSync(join(dir, 'model-speeds.json'), 'utf8'))).toEqual({ 'plan-step/step-5': Array(9).fill(1000) })
  })

  it('starts over from a broken file and ignores what is no time', () => {
    writeFileSync(join(dir, 'model-speeds.json'), '{"a/b": [1, "x", -2, null], "c": 5')
    expect(new ModelSpeeds(dir).medians()).toEqual({})
    writeFileSync(join(dir, 'model-speeds.json'), '{"a/b": [10, "x", -2, 20, 30], "c": 5}')
    const speeds = new ModelSpeeds(dir)
    speeds.answered('a', 'b', Number.NaN)
    expect(speeds.medians()).toEqual({ 'a/b': 20 })
  })
})
