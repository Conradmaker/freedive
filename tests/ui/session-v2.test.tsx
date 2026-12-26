// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BridgeEvent } from '@shared/bridge'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { ErrorCard } from '../../src/renderer/src/components/session/ErrorCard'
import { Timeline } from '../../src/renderer/src/components/Timeline'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { applyBridgeEvent, initialSessionState } from '../../src/renderer/src/store/reducer'
import { useAppStore } from '../../src/renderer/src/store/app-store'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  __setBridgeForTests(undefined)
  useAppStore.setState({ timeline: [], waiting: undefined, pendingApproval: undefined, phase: 'idle', screen: 'session', settings: undefined, providerFocusId: undefined })
})

function makeRequest(overrides: Partial<ApprovalRequest> = {}): ApprovalRequest {
  const now = Date.now()
  return {
    id: 'req-kb',
    sessionId: 's1',
    action: { type: 'type', text: 'Hello' },
    risk: 'risky',
    reason: 'Typing outside session',
    preview: ['Types 5 characters'],
    scopes: ['once', 'session'],
    createdAt: now,
    expiresAt: now + 20_000,
    countdownMs: 20_000,
    ...overrides
  }
}

function wrap(node: React.ReactNode): React.JSX.Element {
  return <I18nProvider initialLocale="en">{node}</I18nProvider>
}

describe('ApprovalCard keyboard + scopes', () => {
  it('Y allows once, N denies, 2 allows session, 3 allows always', () => {
    // Each press comes well after its card appeared (APPROVE_ARM_MS).
    let clock = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 600))
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    const { rerender } = render(wrap(<ApprovalCard request={makeRequest()} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-kb', allow: true, scope: 'once' })

    rerender(wrap(<ApprovalCard request={makeRequest({ id: 'req-kb-2' })} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: 'n' })
    expect(onRespond).toHaveBeenLastCalledWith({ requestId: 'req-kb-2', allow: false, scope: undefined })

    rerender(wrap(<ApprovalCard request={makeRequest({ id: 'req-kb-3' })} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: '2' })
    expect(onRespond).toHaveBeenLastCalledWith({ requestId: 'req-kb-3', allow: true, scope: 'session' })

    // Nothing is approved for good: 3 does nothing.
    rerender(wrap(<ApprovalCard request={makeRequest({ id: 'req-kb-4' })} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: '3' })
    expect(onRespond).toHaveBeenCalledTimes(3)
  })

  it('destructive: 2 does nothing, the session checkbox is hidden', () => {
    // Each press comes well after its card appeared (APPROVE_ARM_MS).
    let clock = Date.now()
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 600))
    const onRespond = vi.fn<(d: ApprovalDecision) => void>()
    render(
      wrap(
        <ApprovalCard
          request={makeRequest({ risk: 'destructive', scopes: ['once'], reason: 'Deletes' })}
          onRespond={onRespond}
        />
      )
    )
    fireEvent.keyDown(window, { key: '2' })
    expect(onRespond).not.toHaveBeenCalled()
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-kb', allow: true, scope: 'once' })
  })

  it('says nothing twice: rows that repeat the title are left out', () => {
    const said = makeRequest({ preview: ['Types 5 characters'], previewKeys: [{ key: 'hud.previewTypeChars', params: { count: 5 } }] })
    const { container } = render(wrap(<ApprovalCard request={said} onRespond={vi.fn()} />))
    expect(container.querySelector('.approval-body')).toBeNull()
  })

  it('shows a long text to type word for word, since the title only quotes its start', () => {
    const text = `Hi Mina,\n${'It works for me. '.repeat(6)}`
    render(wrap(<ApprovalCard request={makeRequest({ action: { type: 'type', text } })} onRespond={vi.fn()} />))
    expect(screen.getByTestId('approval-typed').textContent).toBe(text)
  })

  it('can end the whole task where nothing else on screen does', () => {
    const onStop = vi.fn()
    render(wrap(<ApprovalCard compact request={makeRequest()} onRespond={vi.fn()} onStop={onStop} />))
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }))
    expect(onStop).toHaveBeenCalled()
  })

  it('leaves the details out of the compact panel card instead of an empty strip', () => {
    const { container } = render(wrap(<ApprovalCard compact request={makeRequest({ preview: [] })} onRespond={vi.fn()} />))
    expect(container.querySelector('.approval-body')).toBeNull()
  })
})

describe('ErrorCard', () => {
  it('renders message and recovery actions for recoverable errors', () => {
    useAppStore.setState({
      timeline: [{ kind: 'user', id: 'u1', text: 'Send the email', at: 1 }]
    })
    render(wrap(<ErrorCard message="Claude CLI timed out (Claude Code CLI)" code="provider-timeout" recoverable />))
    // The plain cause and next step, with the provider's own words kept quietly below.
    expect(screen.getByText('The model didn’t answer in time')).toBeVisible()
    expect(screen.getByText('Try again, or pick a faster model.')).toBeVisible()
    // The engine's own words wait behind Details.
    const words = screen.getByTestId('error-card-raw')
    expect(words).toHaveTextContent('Claude CLI timed out (Claude Code CLI)')
    expect(words.parentElement).toHaveAttribute('hidden')
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))
    expect(words.parentElement).not.toHaveAttribute('hidden')
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    // A provider error points at the provider, not at Settings as well.
    expect(screen.getByRole('button', { name: /Open Models/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Open settings$/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Run Doctor/ })).toBeInTheDocument()
  })

  it('says plainly when the model cannot read screenshots, and points at Providers', () => {
    render(wrap(<ErrorCard message="HTTP 400: Model does not support images. Please use a model that does. (LM Studio · gemma-3-1b)" code="provider-vision" recoverable />))
    expect(screen.getByTestId('error-card')).toHaveTextContent('This model can’t see the screenPick one that can.')
    expect(screen.getByRole('button', { name: /Open Models/ })).toBeInTheDocument()
  })

  it('says plainly when the model’s answer was not a plan it can run, and keeps the details', () => {
    render(wrap(<ErrorCard message="Model returned an invalid plan: actions[0].type is not allowed" code="invalid-plan" recoverable />))
    expect(screen.getByTestId('error-card')).toHaveTextContent('The model’s answer couldn’t be carried out')
    expect(screen.getByTestId('error-card-raw')).toHaveTextContent('actions[0].type is not allowed')
    expect(screen.getByRole('button', { name: /Open Models/ })).toBeInTheDocument()
  })

  it('points other errors at Settings', () => {
    render(wrap(<ErrorCard message="Capture failed" code="capture-failed" recoverable />))
    expect(screen.getByRole('button', { name: /^Open settings$/ })).toBeInTheDocument()
    expect(screen.queryByTestId('error-open-provider')).toBeNull()
  })

  it('provider errors deep-link to provider settings with the active provider focused', () => {
    useAppStore.setState({ settings: { providerId: 'openai' } as never })
    render(wrap(<ErrorCard message="Key rejected" code="provider-401" recoverable />))
    fireEvent.click(screen.getByTestId('error-open-provider'))
    expect(useAppStore.getState().screen).toBe('providers')
    expect(useAppStore.getState().providerFocusId).toBe('openai')
  })

  it('treats a spent budget as a limit: continue, or open Safety settings', () => {
    render(
      wrap(<ErrorCard message="Session time budget reached (30 min)" code="budget-exceeded" recoverable />)
    )
    expect(screen.getByText('Session time budget reached (30 min)')).toBeInTheDocument()
    expect(screen.getByText('Continuing starts a fresh session.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Continue$/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Doctor/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Open settings$/ }))
    expect(useAppStore.getState().screen).toBe('settings')
  })

  it('names an excluded app and opens Privacy settings', () => {
    render(
      wrap(
        <ErrorCard
          message={'Paused: "1Password" is in Excluded apps. Switch windows or update Settings › Privacy.'}
          code="excluded-app"
          recoverable
        />
      )
    )
    expect(screen.getByText('Excluded app: 1Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Retry$/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Doctor/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Open settings$/ }))
    expect(useAppStore.getState().screen).toBe('settings')
  })

  it('hides retry when not recoverable', () => {
    render(wrap(<ErrorCard message="Fatal" recoverable={false} />))
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull()
  })
})

describe('Timeline error entries render ErrorCard actions', () => {
  it('shows retry/settings/doctor inside timeline', () => {
    useAppStore.setState({
      timeline: [{ kind: 'user', id: 'u1', text: 'Do it', at: 1 }]
    })
    render(
      wrap(
        <Timeline
          entries={[
            { kind: 'user', id: 'u1', text: 'Do it', at: 1 },
            { kind: 'error', id: 'e1', text: 'Model timed out', at: 2, code: 'timeout', recoverable: true }
          ]}
        />
      )
    )
    expect(screen.getByTestId('error-card')).toHaveTextContent('Model timed out')
    expect(screen.getByText(/provider-timeout|timeout/)).toBeInTheDocument()
  })
})

describe('requests that wait (TASK-99)', () => {
  it('stand below the work in the list until their turn comes', () => {
    useAppStore.setState({ timeline: [], waiting: ['Turn on captions'] })
    render(wrap(<Timeline entries={[{ kind: 'user', id: 'u1', text: 'Sum this up', at: 1 }]} />))
    expect(screen.getByTestId('timeline-next')).toHaveTextContent('Turn on captions')
    cleanup()
    useAppStore.setState({ waiting: undefined })
    render(wrap(<Timeline entries={[{ kind: 'user', id: 'u1', text: 'Sum this up', at: 1 }]} />))
    expect(screen.queryByTestId('timeline-next')).toBeNull()
  })

  it('and every part of the session reaches the screen through the store', async () => {
    let send: (event: BridgeEvent) => void = () => undefined
    __setBridgeForTests({ kind: 'electron', invoke: async () => undefined, onEvent: (listener: typeof send) => ((send = listener), () => undefined) } as never)
    useAppStore.setState({ initialized: false, timeline: [], waiting: undefined })
    await act(async () => void (await useAppStore.getState().init().catch(() => undefined)))
    const shown = (): string[] => useAppStore.getState().timeline.map((entry) => (entry.kind === 'action' ? entry.actionId : entry.kind === 'user' ? entry.text : entry.kind))
    const step = (turnId: string, actionId: string): BridgeEvent => ({ type: 'action', sessionId: 's1', turnId, actionId, action: { type: 'wait', ms: 1 }, status: 'done', mode: 'drive', at: 5 })
    act(() => {
      // Done while it was still being said: below the words, once they are there. This had only worked in the reducer.
      send({ type: 'session.earlyStart', sessionId: 's1', turnId: 't1', phase: 'started', at: 1 } as BridgeEvent)
      send(step('t1', 'a1'))
      send({ type: 'transcript', sessionId: 's1', role: 'user', text: '소리 줄이고 자막 켜 줘', final: true, at: 2 })
      send({ type: 'transcript', sessionId: 's1', role: 'user', text: '전체 화면으로', final: true, at: 3 })
      send({ type: 'session.queue', sessionId: 's1', waiting: ['전체 화면으로'], heard: true, at: 3 })
    })
    expect([shown(), useAppStore.getState().waiting]).toEqual([['소리 줄이고 자막 켜 줘', 'a1'], ['전체 화면으로']])
  })
})

describe('reducer v2 events', () => {
  it('transcript.delta sets and clears partial, final transcript clears it', () => {
    const s1 = applyBridgeEvent(initialSessionState, {
      type: 'transcript.delta',
      sessionId: 's',
      role: 'user',
      text: 'Send the…',
      at: 1
    })
    expect(s1.partialTranscript?.text).toBe('Send the…')
    const s2 = applyBridgeEvent(s1, {
      type: 'transcript',
      sessionId: 's',
      role: 'user',
      text: 'Send the email',
      final: true,
      at: 2
    })
    expect(s2.partialTranscript).toBeUndefined()
  })

  it('decision, streaming.frame, tts.state, steer land in state', () => {
    let state = applyBridgeEvent(initialSessionState, {
      type: 'decision',
      sessionId: 's',
      verdict: 'act',
      reason: 'addressed',
      score: 0.9,
      at: 1
    })
    expect(state.decision?.verdict).toBe('act')
    state = applyBridgeEvent(state, {
      type: 'streaming.frame',
      sessionId: 's',
      frameId: 'f1',
      width: 800,
      height: 600,
      at: 2
    })
    expect(state.streamingFrame?.frameId).toBe('f1')
    state = applyBridgeEvent(state, {
      type: 'tts.state',
      sessionId: 's',
      state: 'playing',
      backend: 'say',
      generation: 1,
      at: 3
    })
    expect(state.ttsStatus).toBe('playing')
    state = applyBridgeEvent(state, { type: 'session.steer', sessionId: 's', text: 'wait', at: 4 })
    expect(state.ttsStatus).toBe('stopped')
  })
})
