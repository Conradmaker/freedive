import { describe, expect, it } from 'vitest'
import type { Action } from '@shared/actions'
import type { BridgeEvent } from '@shared/bridge'
import type { ApprovalRequest } from '@shared/events'
import {
  applyBridgeEvent,
  initialSessionState,
  resetForNewSession,
  type SessionViewState
} from '../../src/renderer/src/store/reducer'

const clickAction: Action = { type: 'click', x: 100, y: 200 }

function approval(id: string): ApprovalRequest {
  return {
    id,
    sessionId: 's1',
    action: clickAction,
    risk: 'risky',
    reason: 'Submits the form',
    preview: ['Click 100,200'],
    scopes: ['once', 'session'],
    createdAt: 1000,
    expiresAt: 21000,
    countdownMs: 20000
  }
}

function reduce(state: SessionViewState, events: BridgeEvent[]): SessionViewState {
  return events.reduce(applyBridgeEvent, state)
}

describe('applyBridgeEvent', () => {
  it('tracks session phase and clears transient thinking state', () => {
    let state = reduce(initialSessionState, [
      { type: 'session.state', sessionId: 's1', state: 'thinking', at: 1 },
      { type: 'thinking', sessionId: 's1', phase: 'Reading the screen', active: true, at: 2 }
    ])
    expect(state.phase).toBe('thinking')
    expect(state.sessionId).toBe('s1')
    expect(state.thinking).toEqual({ label: 'Reading the screen', active: true })

    state = applyBridgeEvent(state, { type: 'session.state', sessionId: 's1', state: 'acting', at: 3 })
    expect(state.phase).toBe('acting')
    expect(state.thinking).toBeUndefined()
  })

  it('puts the words above what was done while they were being said', () => {
    const step = (turnId: string, actionId: string): BridgeEvent => ({ type: 'action', sessionId: 's1', turnId, actionId, action: clickAction, status: 'done', mode: 'drive', at: 5 })
    const words = (text: string, at: number): BridgeEvent => ({ type: 'transcript', sessionId: 's1', role: 'user', text, final: true, at })
    const phase = (what: 'started' | 'committed' | 'dropped', turnId: string): BridgeEvent => ({ type: 'session.earlyStart', sessionId: 's1', turnId, phase: what, at: 4 }) as BridgeEvent
    const shown = (state: SessionViewState): string[] => state.timeline.map((entry) => (entry.kind === 'action' ? entry.actionId : entry.kind === 'user' ? entry.text : entry.kind))
    const before = reduce(initialSessionState, [words('메모 열어 줘', 1), step('t1', 'a1')])
    const taken = reduce(before, [phase('started', 't2'), step('t2', 'a2'), step('t2', 'a3'), words('소리 줄이고 자막 켜 줘', 9), phase('committed', 't2'), step('t2', 'a4')])
    expect(shown(taken)).toEqual(['메모 열어 줘', 'a1', '소리 줄이고 자막 켜 줘', 'a2', 'a3', 'a4'])
    // The next request stands at the end again.
    expect(shown(reduce(taken, [words('위로', 12)])).at(-1)).toBe('위로')
    // Not theirs: a request after it has nothing to do with it.
    expect(shown(reduce(before, [phase('started', 't2'), step('t2', 'a2'), phase('dropped', 't2'), words('위로', 9)]))).toEqual(['메모 열어 줘', 'a1', 'a2', '위로'])
  })

  it('shows what was said meanwhile where it belongs: waiting, taken up, or done beside the work (TASK-99)', () => {
    const step = (turnId: string, actionId: string): BridgeEvent => ({ type: 'action', sessionId: 's1', turnId, actionId, action: clickAction, status: 'done', mode: 'drive', at: 5 })
    const words = (text: string, at: number): BridgeEvent => ({ type: 'transcript', sessionId: 's1', role: 'user', text, final: true, at })
    const queue = (rest: object, at = 6): BridgeEvent => ({ type: 'session.queue', sessionId: 's1', waiting: [], at, ...rest })
    const phase = (state: 'thinking' | 'idle' | 'done'): BridgeEvent => ({ type: 'session.state', sessionId: 's1', state, at: 7 })
    const shown = (state: SessionViewState): string[] => state.timeline.map((entry) => (entry.kind === 'action' ? entry.actionId : entry.kind === 'user' ? entry.text : entry.kind))

    const running = reduce(initialSessionState, [words('이 글 요약해 줘', 1), phase('thinking'), step('t1', 'a1'), { type: 'progress', sessionId: 's1', left: '요약 쓰기', at: 2 } as BridgeEvent])
    // It waits: not in the list yet, and what the work has left still shows.
    const waits = reduce(running, [words('자막 켜 줘', 5), queue({ waiting: ['자막 켜 줘'], heard: true })])
    expect([shown(waits), waits.waiting, waits.left]).toEqual([['이 글 요약해 줘', 'a1'], ['자막 켜 줘'], '요약 쓰기'])
    // The mark that was drawn for the work is still about it, too.
    const drawn = reduce(running, [{ type: 'annotation', sessionId: 's1', annotation: { kind: 'point', x: 10, y: 20 }, at: 4 } as BridgeEvent])
    expect(reduce(drawn, [words('자막 켜 줘', 5), queue({ waiting: ['자막 켜 줘'], heard: true })]).annotations).toEqual(drawn.annotations)
    // Its turn comes.
    const taken = reduce(waits, [step('t1', 'a2'), phase('done'), queue({ begins: '자막 켜 줘' }, 9), step('t2', 'a3')])
    expect([shown(taken), taken.waiting]).toEqual([['이 글 요약해 줘', 'a1', 'a2', '자막 켜 줘', 'a3'], undefined])
    // Done beside it: above the work, whose steps go on below its own request.
    const beside = reduce(running, [words('소리 줄여 줘', 5), queue({ beside: 'b1' }), step('b1', 'b'), step('t1', 'a2')])
    expect([shown(beside), beside.left]).toEqual([['소리 줄여 줘', 'b', '이 글 요약해 줘', 'a1', 'a2'], '요약 쓰기'])
    // A word on the work under way is one still, and a stop ends all that waits.
    expect(shown(reduce(running, [words('아니 짧게', 5)]))).toEqual(['이 글 요약해 줘', 'a1', '아니 짧게'])
    expect(reduce(waits, [phase('idle')]).waiting).toBeUndefined()
  })

  it('replaces interim assistant text with the final transcript and keeps user messages', () => {
    let state = reduce(initialSessionState, [
      { type: 'transcript', sessionId: 's1', role: 'user', text: 'open the email', final: true, at: 10 },
      { type: 'transcript', sessionId: 's1', role: 'assistant', text: 'Looking', final: false, at: 20 }
    ])
    expect(state.timeline.map((entry) => entry.kind)).toEqual(['user', 'assistant'])
    const interim = state.timeline[1]
    expect(interim?.kind === 'assistant' && interim.id).toBe('assistant-interim')

    state = applyBridgeEvent(state, {
      type: 'transcript',
      sessionId: 's1',
      role: 'assistant',
      text: 'Looking at the inbox now.',
      final: true,
      at: 30
    })
    expect(state.timeline).toHaveLength(2)
    const final = state.timeline[1]
    expect(final?.kind).toBe('assistant')
    expect(final?.kind === 'assistant' && final.text).toBe('Looking at the inbox now.')
    expect(final?.id).not.toBe('assistant-interim')
  })

  it('drops the last session\'s steps and summary when a new session starts (every window)', () => {
    const old = reduce(initialSessionState, [
      { type: 'session.state', sessionId: 's1', state: 'acting', at: 1 },
      { type: 'action', sessionId: 's1', turnId: 't1', actionId: 'a1', action: clickAction, status: 'done', mode: 'drive', at: 2 },
      { type: 'session.done', sessionId: 's1', summary: 'Opened YouTube', at: 3 }
    ])
    expect(old.timeline.length).toBeGreaterThan(0)
    const next = applyBridgeEvent(old, { type: 'session.state', sessionId: 's2', state: 'idle', at: 4 })
    expect(next.sessionId).toBe('s2')
    expect(next.timeline).toEqual([])
    expect(next.lastSummary).toBeUndefined()
    // The same session keeps its steps.
    expect(applyBridgeEvent(old, { type: 'session.state', sessionId: 's1', state: 'thinking', at: 5 }).timeline).toEqual(old.timeline)
  })

  it('upserts action cards by actionId as their status changes', () => {
    let state = applyBridgeEvent(initialSessionState, {
      type: 'action',
      sessionId: 's1',
      turnId: 't1',
      actionId: 'a1',
      action: clickAction,
      status: 'planned',
      mode: 'dry-run',
      at: 10
    })
    state = applyBridgeEvent(state, {
      type: 'action',
      sessionId: 's1',
      turnId: 't1',
      actionId: 'a1',
      action: clickAction,
      status: 'done',
      mode: 'dry-run',
      risk: 'safe',
      at: 20
    })
    expect(state.timeline).toHaveLength(1)
    const card = state.timeline[0]
    expect(card?.kind === 'action' && card.status).toBe('done')
    expect(card?.kind === 'action' && card.risk).toBe('safe')

    state = applyBridgeEvent(state, {
      type: 'action',
      sessionId: 's1',
      turnId: 't1',
      actionId: 'a2',
      action: { type: 'key', keys: ['cmd', 'enter'] },
      status: 'executing',
      mode: 'drive',
      at: 30
    })
    expect(state.timeline).toHaveLength(2)
  })

  it('tracks annotations with a bounded history and clears on request', () => {
    let state = initialSessionState
    for (let i = 0; i < 25; i += 1) {
      state = applyBridgeEvent(state, {
        type: 'annotation',
        sessionId: 's1',
        clear: false,
        annotation: { kind: 'point', x: 10 + i, y: 20, label: `p${i}` },
        at: i
      })
    }
    expect(state.annotations).toHaveLength(20)
    const first = state.annotations[0]
    expect(first?.kind === 'point' && first.label).toBe('p5')
    expect(state.timeline.filter((entry) => entry.kind === 'annotation')).toHaveLength(25)

    state = applyBridgeEvent(state, {
      type: 'annotation',
      sessionId: 's1',
      annotation: { kind: 'point', x: 0, y: 0 },
      clear: true,
      at: 99
    })
    expect(state.annotations).toEqual([])
  })

  it('a new request or Stop clears the marks; a finished answer keeps them (Opensky MARK-2)', () => {
    const mark = { type: 'annotation' as const, sessionId: 's1', annotation: { kind: 'point' as const, x: 1, y: 1 }, at: 1 }
    let state = applyBridgeEvent(initialSessionState, mark)
    state = applyBridgeEvent(state, { type: 'session.done', sessionId: 's1', summary: 'Here it is', verification: 'verified', at: 2 })
    expect(state.annotations).toHaveLength(1)
    // Its own words streaming in are not a new request yet.
    state = applyBridgeEvent(state, { type: 'transcript', sessionId: 's1', role: 'user', text: 'and the', final: false, at: 3 })
    expect(state.annotations).toHaveLength(1)
    state = applyBridgeEvent(state, { type: 'transcript', sessionId: 's1', role: 'user', text: 'and the other one', final: true, at: 4 })
    expect(state.annotations).toEqual([])

    state = applyBridgeEvent(applyBridgeEvent(state, mark), { type: 'session.state', sessionId: 's1', state: 'idle', at: 5 })
    expect(state.annotations).toEqual([])
  })

  it('shows an approval request and clears it only for the matching resolution', () => {
    let state = applyBridgeEvent(initialSessionState, {
      type: 'approval.request',
      request: approval('req-1'),
      at: 10
    })
    expect(state.phase).toBe('awaiting_approval')
    expect(state.pendingApproval?.id).toBe('req-1')

    const unrelated = applyBridgeEvent(state, {
      type: 'approval.resolved',
      requestId: 'req-other',
      decision: 'allow',
      scope: 'once',
      at: 20
    })
    expect(unrelated).toBe(state)
    expect(unrelated.pendingApproval?.id).toBe('req-1')

    state = applyBridgeEvent(state, {
      type: 'approval.resolved',
      requestId: 'req-1',
      decision: 'allow',
      scope: 'session',
      at: 30
    })
    expect(state.pendingApproval).toBeUndefined()
    // No longer waiting: the run is back to its actions until the core says otherwise.
    expect(state.phase).toBe('acting')
  })

  it('keeps your approval on the step that asked, through its later updates', () => {
    const step = (status: 'awaiting-approval' | 'done', at: number): BridgeEvent => ({
      type: 'action',
      sessionId: 's1',
      turnId: 't1',
      actionId: 'a1',
      action: { type: 'key', keys: ['enter'] },
      status,
      mode: 'drive',
      at
    })
    let state = applyBridgeEvent(initialSessionState, step('awaiting-approval', 1))
    state = applyBridgeEvent(state, { type: 'approval.request', request: approval('req-1'), at: 2 })
    // Answering clears the card before the core confirms.
    state = { ...state, pendingApproval: undefined }
    state = applyBridgeEvent(state, { type: 'approval.resolved', requestId: 'req-1', decision: 'allow', scope: 'session', at: 3 })
    state = applyBridgeEvent(state, step('done', 4))
    const action = state.timeline.find((entry) => entry.kind === 'action')
    expect(action?.kind === 'action' && action.status).toBe('done')
    expect(action?.kind === 'action' && action.approval).toEqual({ allow: true, scope: 'session' })
  })

  it('keeps at most 50 latency records and stores budget and egress summaries', () => {
    let state = initialSessionState
    for (let i = 0; i < 60; i += 1) {
      state = applyBridgeEvent(state, {
        type: 'latency',
        sessionId: 's1',
        turnId: `t${i}`,
        clocks: { inferenceMs: i, feedbackMs: 1 },
        at: i
      })
    }
    expect(state.latencyHistory).toHaveLength(50)
    expect(state.latencyHistory[0]?.clocks.inferenceMs).toBe(10)
    expect(state.latencyHistory[49]?.clocks.inferenceMs).toBe(59)

    state = reduce(state, [
      {
        type: 'budget',
        sessionId: 's1',
        level: 'warn',
        reason: '80% of the budget used',
        stats: { elapsedMs: 8000, frames: 4, requests: 2 },
        at: 70
      },
      {
        type: 'egress',
        sessionId: 's1',
        summary: {
          sessionId: 's1',
          framesByProvider: { demo: 3 },
          audioSecondsByProvider: { demo: 1.5 },
          textTurnsByProvider: { demo: 2 },
          domains: ['example.com'],
          totalFrames: 3,
          totalAudioSeconds: 1.5,
          totalTextTurns: 2,
          totalTokens: 0,
          startedAt: 1
        },
        at: 80
      }
    ])
    expect(state.budget?.level).toBe('warn')
    expect(state.budget?.stats?.requests).toBe(2)
    expect(state.egress?.totalFrames).toBe(3)
    expect(state.egress?.domains).toEqual(['example.com'])
  })

  it('settles session.done with a summary note and clears approval state', () => {
    const state = reduce(initialSessionState, [
      { type: 'approval.request', request: approval('req-1'), at: 10 },
      { type: 'session.state', sessionId: 's1', state: 'done', at: 30 },
      { type: 'session.done', sessionId: 's1', summary: 'Draft is saved.', at: 40 }
    ])
    expect(state.phase).toBe('done')
    expect(state.pendingApproval).toBeUndefined()
    expect(state.lastSummary).toBe('Draft is saved.')
    const summary = state.timeline.find((entry) => entry.kind === 'note')
    expect(summary?.kind === 'note' && summary.id.startsWith('summary-')).toBe(true)
    expect(summary?.kind === 'note' && summary.text).toBe('Draft is saved.')
  })

  it('keeps an empty note when session.done has no summary (UI supplies the localized fallback)', () => {
    const state = applyBridgeEvent(initialSessionState, {
      type: 'session.done',
      sessionId: 's1',
      at: 1
    })
    const note = state.timeline[0]
    expect(note?.kind === 'note' && note.text).toBe('')
    expect(state.lastSummary).toBeUndefined()
  })

  it('appends recoverable errors and instruction-guard notes', () => {
    const state = reduce(initialSessionState, [
      {
        type: 'error',
        sessionId: 's1',
        code: 'invalid-plan',
        message: 'Model returned an invalid plan',
        recoverable: true,
        at: 10
      },
      {
        type: 'provenance',
        sessionId: 's1',
        turnId: 't1',
        actionId: 'a1',
        reason: 'On-screen text cannot grant new scope',
        decision: 'requires-approval',
        at: 20
      },
      {
        type: 'provenance',
        sessionId: 's1',
        turnId: 't1',
        actionId: 'a1',
        reason: 'Password field detected',
        decision: 'blocked',
        at: 30
      }
    ])
    const error = state.timeline.find((entry) => entry.kind === 'error')
    expect(error?.kind === 'error' && error.code).toBe('invalid-plan')
    expect(error?.kind === 'error' && error.recoverable).toBe(true)
    // The approval card says why in the user's language; no English 'Instruction guard' line in the steps.
    expect(state.timeline.filter((entry) => entry.kind === 'note')).toHaveLength(0)
  })

  it('leaves a takeover pause to the paused notice instead of adding an error card', () => {
    const state = reduce(initialSessionState, [
      { type: 'session.state', sessionId: 's1', state: 'paused', at: 0 },
      { type: 'error', sessionId: 's1', code: 'session-paused', message: 'Pointer moved by user', recoverable: true, at: 1 }
    ])
    expect(state.phase).toBe('paused')
    expect(state.timeline).toEqual([])
  })

  it('ignores events that do not change session view state', () => {
    const state = reduce(initialSessionState, [
      { type: 'tts', action: 'play', text: 'hello' },
      { type: 'tool_call', sessionId: 's1', turnId: 't1', callId: 'c1', name: 'provider:demo', status: 'running', startedAt: 1 },
      { type: 'provider.status', providerId: 'demo', status: 'ready', at: 1 }
    ])
    expect(state).toBe(initialSessionState)
  })
})

describe('resetForNewSession', () => {
  it('clears the timeline, transcripts and budget level but keeps egress', () => {
    const state = reduce(initialSessionState, [
      { type: 'session.state', sessionId: 's1', state: 'done', at: 0 },
      { type: 'transcript', sessionId: 's1', role: 'user', text: 'hello', final: true, at: 1 },
      {
        type: 'egress',
        sessionId: 's1',
        summary: {
          sessionId: 's1',
          framesByProvider: { demo: 3 },
          audioSecondsByProvider: { demo: 1.5 },
          textTurnsByProvider: { demo: 2 },
          domains: [],
          totalFrames: 3,
          totalAudioSeconds: 1.5,
          totalTextTurns: 2,
          totalTokens: 0,
          startedAt: 1
        },
        at: 2
      },
      {
        type: 'budget',
        sessionId: 's1',
        level: 'ok',
        stats: { elapsedMs: 1000, frames: 3, requests: 2 },
        at: 3
      }
    ])
    const reset = resetForNewSession(state)
    expect(reset.timeline).toEqual([])
    expect(reset.annotations).toEqual([])
    expect(reset.latencyHistory).toEqual([])
    expect(reset.phase).toBe('done')
    expect(reset.sessionId).toBe('s1')
    expect(reset.egress?.totalFrames).toBe(3)
    // The core starts every session at ok without an event, so an old warning must not carry over.
    expect(reset.budget).toBeUndefined()
  })

  it('drops the last session budget when a new session id arrives', () => {
    const state = reduce(initialSessionState, [
      { type: 'session.state', sessionId: 's1', state: 'acting', at: 0 },
      { type: 'budget', sessionId: 's1', level: 'warn', stats: { elapsedMs: 1, frames: 1, requests: 1 }, at: 1 },
      { type: 'session.state', sessionId: 's1', state: 'thinking', at: 2 }
    ])
    expect(state.budget?.level).toBe('warn')
    const next = applyBridgeEvent(state, { type: 'session.state', sessionId: 's2', state: 'thinking', at: 3 } as BridgeEvent)
    expect(next.budget).toBeUndefined()
  })

  it('keeps what a long request still has to do only while it runs', () => {
    const progress = (left: string): BridgeEvent => ({ type: 'progress', sessionId: 's1', left, at: 1 })
    const running = reduce(initialSessionState, [progress('save, archive the mail')])
    expect(running.left).toBe('save, archive the mail')
    expect(reduce(running, [progress('')]).left).toBeUndefined()
    expect(reduce(running, [{ type: 'session.done', sessionId: 's1', summary: 'Done', verification: 'verified', at: 2 }]).left).toBeUndefined()
    expect(reduce(running, [{ type: 'transcript', sessionId: 's1', role: 'user', text: 'open Notes', final: true, at: 2 }]).left).toBeUndefined()
    expect(resetForNewSession(running).left).toBeUndefined()
  })

  it('tracks dictation mode, and keeps it when the timeline is cleared', () => {
    const on = reduce(initialSessionState, [{ type: 'dictation', sessionId: 's1', on: true, at: 1 }])
    expect(on.dictating).toBe(true)
    expect(resetForNewSession(on).dictating).toBe(true)
    expect(reduce(on, [{ type: 'dictation', sessionId: 's1', on: false, at: 2 }]).dictating).toBe(false)
  })
})
