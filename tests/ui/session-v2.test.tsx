// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { ErrorCard } from '../../src/renderer/src/components/session/ErrorCard'
import { ModelPicker, buildModelGroups } from '../../src/renderer/src/components/session/ModelPicker'
import { Timeline } from '../../src/renderer/src/components/Timeline'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { applyBridgeEvent, initialSessionState } from '../../src/renderer/src/store/reducer'
import { useAppStore } from '../../src/renderer/src/store/app-store'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  useAppStore.setState({ timeline: [], pendingApproval: undefined, phase: 'idle', screen: 'session', settings: undefined, providerFocusId: undefined })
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
    scopes: ['once', 'session', 'always'],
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

    rerender(wrap(<ApprovalCard request={makeRequest({ id: 'req-kb-4' })} onRespond={onRespond} />))
    fireEvent.keyDown(window, { key: '3' })
    expect(onRespond).toHaveBeenLastCalledWith({ requestId: 'req-kb-4', allow: true, scope: 'always' })
  })

  it('destructive: 2/3 do nothing, always/session buttons hidden', () => {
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
    fireEvent.keyDown(window, { key: '3' })
    expect(onRespond).not.toHaveBeenCalled()
    expect(screen.queryByRole('checkbox', { name: /Always allow/ })).toBeNull()
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-kb', allow: true, scope: 'once' })
  })

  it('shows the effect under the title and target/undo as details', () => {
    render(wrap(<ApprovalCard request={makeRequest()} onRespond={vi.fn()} />))
    expect(screen.getByText('Target')).toBeInTheDocument()
    expect(screen.getByText('Undo')).toBeInTheDocument()
  })

  it('leaves the details out of the compact panel card instead of an empty strip', () => {
    const { container } = render(wrap(<ApprovalCard compact request={makeRequest({ preview: [] })} onRespond={vi.fn()} />))
    expect(screen.queryByText('Target')).toBeNull()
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
    expect(screen.getByTestId('error-card')).toHaveTextContent('The model didn’t answer in time. Try again, or pick a faster model.')
    expect(screen.getByTestId('error-card-raw')).toHaveTextContent('Claude CLI timed out (Claude Code CLI)')
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    // A provider error points at the provider, not at Settings as well.
    expect(screen.getByRole('button', { name: /Open provider settings/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Open settings$/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Run Doctor/ })).toBeInTheDocument()
  })

  it('says plainly when the model cannot read screenshots, and points at Providers', () => {
    render(wrap(<ErrorCard message="HTTP 400: Model does not support images. Please use a model that does. (LM Studio · gemma-3-1b)" code="provider-vision" recoverable />))
    expect(screen.getByTestId('error-card')).toHaveTextContent('This model can’t read screenshots. Pick one that can in Providers.')
    expect(screen.getByRole('button', { name: /Open provider settings/ })).toBeInTheDocument()
  })

  it('says plainly when the model’s answer was not a plan it can run, and keeps the details', () => {
    render(wrap(<ErrorCard message="Model returned an invalid plan: actions[0].type is not allowed" code="invalid-plan" recoverable />))
    expect(screen.getByTestId('error-card')).toHaveTextContent('The model’s answer wasn’t a plan Freedive can run.')
    expect(screen.getByTestId('error-card-raw')).toHaveTextContent('actions[0].type is not allowed')
    expect(screen.getByRole('button', { name: /Open provider settings/ })).toBeInTheDocument()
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

describe('ModelPicker real data', () => {
  const descriptors = [
    {
      id: 'openai',
      label: 'OpenAI',
      kind: 'turn' as const,
      transport: 'http' as const,
      description: '',
      defaultModel: 'gpt-5.4',
      models: ['gpt-5.4', 'gpt-5.4-mini'],
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: true, requiresCli: false }
    },
    {
      id: 'cli-codex',
      label: 'Codex CLI',
      kind: 'cli' as const,
      transport: 'cli' as const,
      description: '',
      defaultModel: '',
      models: [],
      capabilities: { vision: true, streaming: false, voiceInput: false, voiceOutput: false, structuredOutput: true, tools: false, requiresApiKey: false, requiresCli: true }
    }
  ]

  it('builds ready-only groups with CLI default + real catalog and probe models', () => {
    const groups = buildModelGroups(descriptors, {
      openai: {
        health: 'ready',
        models: [
          { id: 'gpt-5.4', label: 'GPT-5.4' },
          { id: 'gpt-5.4-mini', label: 'GPT-5.4 mini' }
        ]
      },
      'cli-codex': {
        health: 'ready',
        models: [{ id: 'gpt-5.4-codex', label: 'GPT-5.4 Codex', tested: true }]
      }
    } as never)
    expect(groups).toHaveLength(2)
    expect(groups[0]).toMatchObject({
      providerId: 'openai',
      kind: 'turn',
      models: [
        { id: 'gpt-5.4', label: 'GPT-5.4' },
        { id: 'gpt-5.4-mini', label: 'GPT-5.4 mini' }
      ]
    })
    expect(groups[1]).toMatchObject({
      providerId: 'cli-codex',
      kind: 'cli',
      models: [
        { id: '', label: '' },
        { id: 'gpt-5.4-codex', label: 'GPT-5.4 Codex', tested: true }
      ]
    })
  })

  it('excludes providers that are not ready when statuses are supplied', () => {
    const groups = buildModelGroups(descriptors, {
      openai: { health: 'needs-login' },
      'cli-codex': { health: 'unverified', models: [{ id: 'gpt-5.4-codex', label: 'Codex' }] }
    } as never)
    expect(groups).toEqual([])
  })

  it('lists only the active provider and leaves switching to the setup link', () => {
    const onOpenProviders = vi.fn()
    render(
      wrap(
        <ModelPicker
          value=""
          activeProviderId="cli-codex"
          onOpenProviders={onOpenProviders}
          groups={[
            {
              providerId: 'cli-codex',
              label: 'Codex CLI',
              kind: 'cli',
              models: [{ id: '', label: '' }]
            },
            {
              providerId: 'openai',
              label: 'OpenAI',
              kind: 'turn',
              models: [{ id: 'gpt-5.4', label: 'gpt-5.4' }]
            }
          ]}
          onChange={vi.fn()}
        />
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /Model:/ }))
    expect(screen.queryByRole('menuitemradio', { name: /gpt-5\.4/ })).toBeNull()
    expect(screen.queryByText('OpenAI')).toBeNull()
    expect(screen.getByRole('menuitemradio', { name: /CLI default/ })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: /Set up or switch provider/ }))
    expect(onOpenProviders).toHaveBeenCalledOnce()
  })

  it('folds untested models behind "Show all" like Paseo', () => {
    render(
      wrap(
        <ModelPicker
          value="gpt-5.4"
          groups={[
            {
              providerId: 'openai',
              label: 'OpenAI',
              kind: 'turn',
              models: [
                { id: 'gpt-5.4', label: 'gpt-5.4' },
                { id: 'gpt-5-mini', label: 'gpt-5-mini', tested: true },
                { id: 'text-embedding-3', label: 'text-embedding-3' }
              ]
            }
          ]}
          onChange={vi.fn()}
        />
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /Model:/ }))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 3 models' }))
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3)
  })

  it('opens on the picked model and moves with the arrow keys', () => {
    render(
      wrap(
        <ModelPicker
          value="b"
          groups={[{ providerId: 'openai', label: 'OpenAI', kind: 'turn', models: ['a', 'b', 'c'].map((id) => ({ id, label: id, tested: true })) }]}
          onChange={vi.fn()}
        />
      )
    )
    fireEvent.click(screen.getByRole('button', { name: /Model:/ }))
    const [a, b, c] = screen.getAllByRole('menuitemradio')
    expect(b).toHaveFocus()
    fireEvent.keyDown(b!, { key: 'ArrowDown' })
    expect(c).toHaveFocus()
    fireEvent.keyDown(c!, { key: 'ArrowDown' })
    expect(a).toHaveFocus()
    fireEvent.keyDown(a!, { key: 'End' })
    expect(c).toHaveFocus()
    fireEvent.keyDown(c!, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getByRole('button', { name: /Model:/ })).toHaveFocus()
  })

  it('custom model can be submitted', () => {
    const onChange = vi.fn()
    render(
      <ModelPicker
        value="gpt-5.4"
        groups={[{ providerId: 'openai', label: 'OpenAI', kind: 'turn', models: [{ id: 'gpt-5.4', label: 'gpt-5.4' }] }]}
        onChange={onChange}
      />
    )
    fireEvent.click(screen.getByRole('button', { name: /Model: gpt-5.4/ }))
    fireEvent.change(screen.getByLabelText('Custom model'), { target: { value: 'my-model-x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Use' }))
    expect(onChange).toHaveBeenCalledWith('my-model-x')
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
