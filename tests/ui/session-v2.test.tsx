// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalDecision, ApprovalRequest } from '@shared/events'
import { getBridge } from '../../src/renderer/src/bridge'
import { ApprovalCard } from '../../src/renderer/src/components/ApprovalCard'
import { ErrorCard } from '../../src/renderer/src/components/session/ErrorCard'
import { ModelPicker, buildModelGroups } from '../../src/renderer/src/components/session/ModelPicker'
import { Timeline } from '../../src/renderer/src/components/Timeline'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { applyBridgeEvent, initialSessionState } from '../../src/renderer/src/store/reducer'
import { useAppStore } from '../../src/renderer/src/store/app-store'

afterEach(() => {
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
  it('keeps a replacement card visible when the old response arrives late', async () => {
    const invoke = vi.spyOn(getBridge(), 'invoke').mockResolvedValue(undefined)
    try {
      const first = makeRequest({ id: 'first' })
      const next = makeRequest({ id: 'next', mcpProposal: true })
      useAppStore.setState({ pendingApproval: first })
      const respond = useAppStore.getState().respondApproval
      useAppStore.setState({ pendingApproval: next })
      await respond({ requestId: first.id, allow: true, scope: 'once' })
      expect(useAppStore.getState().pendingApproval).toBe(next)
      expect(invoke).not.toHaveBeenCalled()
      const deny = { requestId: next.id, allow: false }
      await respond(deny)
      expect(useAppStore.getState().pendingApproval).toBeUndefined()
      expect(invoke).toHaveBeenCalledExactlyOnceWith('approval.respond', deny)
    } finally {
      invoke.mockRestore()
    }
  })

  it('Y allows once, N denies, 2 allows session, 3 allows always', () => {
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
    expect(screen.queryByRole('button', { name: /Always allow/ })).toBeNull()
    fireEvent.keyDown(window, { key: 'y' })
    expect(onRespond).toHaveBeenCalledWith({ requestId: 'req-kb', allow: true, scope: 'once' })
  })

  it('shows target/effect/undo meta', () => {
    render(wrap(<ApprovalCard request={makeRequest()} onRespond={vi.fn()} />))
    expect(screen.getByText('Target')).toBeInTheDocument()
    expect(screen.getByText('Effect')).toBeInTheDocument()
    expect(screen.getByText('Undo')).toBeInTheDocument()
  })
})

describe('ErrorCard', () => {
  it('renders message and recovery actions for recoverable errors', () => {
    useAppStore.setState({
      timeline: [{ kind: 'user', id: 'u1', text: 'Send the email', at: 1 }]
    })
    render(wrap(<ErrorCard message="Provider timed out" code="provider-timeout" recoverable />))
    expect(screen.getByTestId('error-card')).toHaveTextContent('Provider timed out')
    expect(screen.getByRole('button', { name: /Retry/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open settings/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Run Doctor/ })).toBeInTheDocument()
  })

  it('provider errors deep-link to provider settings with the active provider focused', () => {
    useAppStore.setState({ settings: { providerId: 'openai' } as never })
    render(wrap(<ErrorCard message="Key rejected" code="provider-401" recoverable />))
    fireEvent.click(screen.getByTestId('error-open-provider'))
    expect(useAppStore.getState().screen).toBe('providers')
    expect(useAppStore.getState().providerFocusId).toBe('openai')
  })

  it('does not route a local MCP draft through the ordinary retry action', () => {
    const next = applyBridgeEvent(initialSessionState, {
      type: 'transcript', sessionId: 's', role: 'user', text: 'type example', final: true, localOnly: true, at: 3
    })
    useAppStore.setState({ timeline: next.timeline })
    render(wrap(<ErrorCard message="Stopped" code="budget-exceeded" recoverable />))
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Open settings/ })).toBeInTheDocument()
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

  it('disables other-provider rows and exposes a setup link when activeProviderId is set', () => {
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
    expect(screen.getByRole('menuitemradio', { name: /gpt-5\.4/ })).toBeDisabled()
    expect(screen.getByText(/Use this provider in Providers first/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Set up or switch provider/ }))
    expect(onOpenProviders).toHaveBeenCalledOnce()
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
