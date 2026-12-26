import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { ActionStatus, EngineEvent, SessionPhase } from '@shared/events'
import { RunHistory } from '../../src/main/app/run-history'

let dir = ''
let front = '메일'
let at = 0
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'freedive-runs-'))
  front = '메일'
  at = 1_000_000
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const said = (text: string): EngineEvent => ({ type: 'transcript', sessionId: 's', role: 'user', text, final: true, at: (at += 1000) })
const state = (phase: SessionPhase): EngineEvent => ({ type: 'session.state', sessionId: 's', state: phase, at })
const did = (action: Action, status: ActionStatus = 'done'): EngineEvent => ({ type: 'action', sessionId: 's', actionId: 'a', action, status, mode: 'drive', at: (at += 500) })
const over = (rest: Partial<Extract<EngineEvent, { type: 'session.done' }>> = {}): EngineEvent => ({ type: 'session.done', sessionId: 's', verification: 'verified', at: (at += 500), ...rest })
const failed: EngineEvent = { type: 'error', sessionId: 's', code: 'provider-timeout', message: 'x', recoverable: true, at: 0 }
const click: Action = { type: 'click', x: 1, y: 2, label: '보관' }
const play = (...events: EngineEvent[]): RunHistory => {
  const history = new RunHistory(dir, () => front)
  for (const event of events) history.note(event)
  return history
}

describe('RunHistory', () => {
  it('keeps what was asked, what was done where, and who let it', () => {
    const history = play(
      said('청구서를 장부에 등록해 줘'), state('thinking'), did(click), did({ type: 'open-app', app: '장부' }), did({ type: 'wait', ms: 200 }),
      { type: 'approval.resolved', requestId: 'r', decision: 'allow', at }, { type: 'approval.resolved', requestId: 'r2', decision: 'deny', at },
      did({ type: 'click', x: 1, y: 1, label: '삭제' }, 'blocked'), did(click, 'skipped'), over({ summary: '등록했습니다.' })
    )
    expect(history.list()).toEqual([
      expect.objectContaining({ request: '청구서를 장부에 등록해 줘', result: '등록했습니다.', end: 'verified', allowed: 1, refused: 1, apps: ['메일', '장부'], ms: 3000 })
    ])
    expect(history.list()[0]!.steps.map((step) => [step.action.type, step.app, step.missed ?? false])).toEqual([['click', '메일', false], ['open-app', '장부', false], ['click', '메일', true]])
  })

  it('keeps when each step began and was over, and how long it waited for you', () => {
    const [run] = play(
      said('보관해 줘'), did(click, 'executing'), did(click),
      { type: 'approval.request', request: { id: 'r' } as never, at: at + 100 }, { type: 'approval.resolved', requestId: 'r', decision: 'allow', at: at + 2100 },
      did(click), over()
    ).list()
    const start = run!.at
    expect(run!.steps.map((step) => [step.from, step.to])).toEqual([[500, 1000], [1500, 1500]])
    expect(run).toMatchObject({ waited: 2000 })
    expect(start).toBeGreaterThan(0)
  })

  it('counts what was done while the words were still being said as the beginning of that request', () => {
    const begun = (phase: 'started' | 'committed' | 'dropped', turnId: string): EngineEvent => ({ type: 'session.earlyStart', sessionId: 's', turnId, phase, at }) as EngineEvent
    const inTurn = (turnId: string, action: Action, known = false): EngineEvent => ({ ...did(action), turnId, ...(known ? { known } : {}) }) as EngineEvent
    const down: Action = { type: 'scroll', x: 1, y: 1, direction: 'down', amount: 3 }
    const history = play(
      // Somebody else's words: nobody asked for anything.
      begun('started', 't1'), inTurn('t1', down), begun('dropped', 't1'),
      begun('started', 't2'), inTurn('t2', click), said('보관하고 계속해 줘'), begun('committed', 't2'),
      inTurn('t2', { type: 'click', x: 1, y: 1, label: '다음' }, true), inTurn('t2', { type: 'click', x: 1, y: 1, label: '확인' }, true), over()
    )
    const [run, ...others] = history.list()
    expect(others).toEqual([])
    expect(run!.steps.map(({ action }) => (action as { label?: string }).label)).toEqual(['보관', '다음', '확인'])
    // A way of three steps was walked, although the first was done by rule.
    expect(run!.way).toBe(3)
    expect(run!.steps.every(({ from, to }) => from! >= 0 && to! >= from!)).toBe(true)
    // What was begun for the next words is no step of the request that is still under way.
    const beside = play(said('보관해 줘'), begun('started', 't3'), inTurn('t3', down), did(click), over()).list()[0]!
    expect(beside.steps.map(({ action }) => action.type)).toEqual(['click'])
  })

  it('keeps typed words only when the request itself has them, for the way to be told again (TASK-89)', () => {
    const [run] = play(said('네이버에서 북한산 후기 찾아 줘'), state('thinking'), did({ type: 'type', text: '북한산 후기', submit: true }), did({ type: 'type', text: '다른 말' }), over()).list()
    expect(run!.steps.map((step) => step.asked)).toEqual(['북한산 후기', undefined])
    expect(readFileSync(join(dir, 'runs.json'), 'utf8')).not.toContain('다른 말')
  })

  it('never keeps what was typed, dictated or secret', () => {
    const key = `sk-${'a1B2'.repeat(12)}`
    play(
      said(`키 ${key} 등록해 줘`), did({ type: 'type', text: '아무도 모르는 말' }), did({ type: 'key', keys: ['x'] }), did({ type: 'key', keys: ['cmd', 's'] }), over(),
      said('받아쓰기 시작'), { type: 'dictation', sessionId: 's', on: true, at }, said('일기에 쓸 말'), did({ type: 'type', text: '일기에 쓸 말' }), over(),
      { type: 'dictation', sessionId: 's', on: false, at }, said('저장해 줘'), over()
    )
    const file = readFileSync(join(dir, 'runs.json'), 'utf8')
    for (const secret of [key, '모르는', '일기', '"x"']) expect(file).not.toContain(secret)
    const [last, first] = new RunHistory(dir).list()
    expect(last!.request).toBe('저장해 줘')
    expect(first!.steps.map((step) => step.chars)).toEqual([9, 1, undefined])
    if (process.platform !== 'win32') expect(statSync(join(dir, 'runs.json')).mode & 0o777).toBe(0o600)
  })

  it('takes a correction as part of the request, and what comes after it as a new one', () => {
    const history = play(
      said('메일 보내 줘'), state('thinking'), said('아니, 내일로'), over(), state('done'),
      // Cleared marks: no turn, no end.
      said('지워 줘'), state('idle'), said('저장해 줘'), state('acting'), did(click), over()
    )
    expect(history.list().map((run) => run.request)).toEqual(['저장해 줘', '메일 보내 줘'])
  })

  it('keeps what a step was done to, how many Freedive took by itself, and whether more was said meanwhile', () => {
    const known = (action: Action, status: ActionStatus = 'done'): EngineEvent => ({ ...(did(action, status) as Extract<EngineEvent, { type: 'action' }>), known: true })
    const onto = (event: EngineEvent, to: object): EngineEvent => ({ ...event, onto: to }) as EngineEvent
    const [later, corrected, plain] = play(
      said('보관함 열어 줘'), state('thinking'), onto(known(click), { role: 'CheckBox', on: false }), known(click, 'blocked'), onto(did({ type: 'type', text: '보관함' }), { field: '검색', role: 'SearchField' }), over(), state('done'),
      said('메일 보내 줘'), state('thinking'), said('아니, 내일로'), did(click), over(), state('done'),
      // The same words once more, as the microphone and the panel both send them, are no correction.
      said('저장해 줘'), state('acting'), said('저장해 줘.'), did(click), over()
    ).list().reverse()
    expect(later!.steps.map(({ role, on, field }) => [role, on, field])).toEqual([['CheckBox', false, undefined], [undefined, undefined, undefined], ['SearchField', undefined, '검색']])
    expect([later!.way, later!.steered, corrected!.steered, plain!.steered, plain!.way]).toEqual([1, undefined, true, undefined, undefined])
  })

  it('keeps each request that was said while another was done by itself (TASK-99)', () => {
    const queue = (rest: Partial<Extract<EngineEvent, { type: 'session.queue' }>>): EngineEvent => ({ type: 'session.queue', sessionId: 's', waiting: [], at, ...rest })
    const by = (turnId: string, action: Action): EngineEvent => ({ ...did(action), turnId }) as EngineEvent
    const [louder, full]: Action[] = [{ type: 'key', keys: ['volume-up'] }, { type: 'key', keys: ['f'] }]
    // One waits, and is taken up; it was no correction of the first.
    const waited = play(said('첫 번째 거 틀어 줘'), state('thinking'), said('전체 화면으로 해 줘'), queue({ waiting: ['전체 화면으로 해 줘'], heard: true }), did(click), over(), queue({ begins: '전체 화면으로 해 줘' }), state('thinking'), did(full!), over()).list()
    expect(waited.map(({ request, steered, steps }) => [request, steered, steps.length])).toEqual([['전체 화면으로 해 줘', undefined, 1], ['첫 번째 거 틀어 줘', undefined, 1]])
    // The sound beside the work of the brain: an entry of its own, and the work is as it was.
    const beside = play(said('이 글 요약해 줘'), state('thinking'), said('소리 키워 줘'), queue({ beside: 'b1' }), by('b1', louder!), by('t1', click), over()).list().slice(0, 2)
    expect(beside.map(({ request, steered, end, steps }) => [request, steered, end, steps.map((step) => step.action.type)])).toEqual([['이 글 요약해 줘', undefined, 'verified', ['click']], ['소리 키워 줘', undefined, 'verified', ['key']]])
    // What was put right before that stays so.
    expect(play(said('메일 보내 줘'), state('thinking'), said('아니, 내일로'), said('소리 키워 줘'), queue({ beside: 'b2' }), by('b2', louder!), did(click), over()).list().slice(0, 2).map(({ steered }) => steered)).toEqual([true, undefined])
  })

  it('says what failed, unless it went on after the error', () => {
    const history = play(said('하나'), state('thinking'), failed, state('error'), said('둘'), state('thinking'), failed, did(click), over())
    expect(history.list().map((run) => [run.request, run.end, run.error])).toEqual([['둘', 'verified', undefined], ['하나', 'failed', 'provider-timeout']])
  })

  it('holds a hundred, forgets one or all, and starts over from a broken file', () => {
    const history = play(...Array.from({ length: 105 }, (_, i) => [said(`요청 ${i}`), over()]).flat())
    expect(history.list()).toHaveLength(100)
    expect(history.list()[0]!.request).toBe('요청 104')
    history.forget(history.list()[0]!.id)
    expect(new RunHistory(dir).list()[0]!.request).toBe('요청 103')
    history.clear()
    expect(existsSync(join(dir, 'runs.json'))).toBe(false)
    writeFileSync(join(dir, 'runs.json'), '[{"id":1},')
    expect(new RunHistory(dir).list()).toEqual([])
    writeFileSync(join(dir, 'runs.json'), '[{"id":1}, null]')
    expect(new RunHistory(dir).list()).toEqual([])
  })
})
