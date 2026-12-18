// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApprovalRequest } from '@shared/events'
import { __setBridgeForTests } from '../../src/renderer/src/bridge'
import { I18nProvider } from '../../src/renderer/src/i18n'
import { QuickPanel } from '../../src/renderer/src/screens/QuickPanel'
import { useAppStore } from '../../src/renderer/src/store/app-store'

const invoke = vi.fn(async () => undefined)
const sendText = vi.fn(async () => true)
const startListening = vi.fn(async () => undefined)
const stopListening = vi.fn(async () => undefined)
const stopSession = vi.fn(async () => undefined)
const steer = vi.fn(async () => undefined)
const respondApproval = vi.fn(async () => undefined)

const pendingApproval: ApprovalRequest = {
  id: 'req-panel-1',
  sessionId: 's1',
  action: { type: 'type', text: 'Thanks' },
  risk: 'risky',
  reason: 'Typing changes the content of the focused field',
  preview: ['Types 6 characters in Mail'],
  scopes: ['once', 'session'],
  createdAt: Date.now(),
  expiresAt: Date.now() + 20_000,
  countdownMs: 20_000
}

function renderPanel() {
  return render(
    <I18nProvider initialLocale="en">
      <QuickPanel />
    </I18nProvider>
  )
}

beforeEach(() => {
  invoke.mockClear()
  sendText.mockReset().mockResolvedValue(true)
  startListening.mockClear()
  stopListening.mockClear()
  stopSession.mockClear()
  steer.mockClear()
  __setBridgeForTests({
    kind: 'electron',
    invoke,
    onEvent: () => () => undefined
  } as never)
  useAppStore.setState({
    initialized: true,
    phase: 'idle',
    settings: { mode: 'dry-run' } as never,
    pendingApproval: undefined,
    partialTranscript: undefined,
    lastSummary: undefined,
    lastVerification: undefined,
    budget: undefined,
    micOn: false,
    micBlocked: false,
    micIdle: false,
    timeline: [],
    sendText,
    steer,
    respondApproval,
    startListening,
    stopListening,
    stopSession
  })
})

afterEach(() => {
  cleanup()
  __setBridgeForTests(undefined)
  vi.restoreAllMocks()
})

const step = (id: string, status: string, text: string) => ({
  kind: 'action',
  id,
  actionId: id,
  action: { type: 'type', text },
  status,
  mode: 'drive',
  at: Date.now()
})

describe('Skydive panel', () => {
  it('idle: sends on Enter, clears the input, hides on Escape', async () => {
    renderPanel()
    expect(screen.getByTestId('quick-panel-status')).not.toBeVisible()
    expect(screen.queryByRole('button', { name: /Stop/ })).toBeNull()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'Send the email' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(sendText).toHaveBeenCalledWith('Send the email'))
    expect(input).toHaveValue('')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(invoke).toHaveBeenCalledWith('panel.hide')
  })

  it('a failed send shows an alert and Retry restores the draft', async () => {
    sendText.mockResolvedValueOnce(false)
    renderPanel()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'Open Mail' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not send — try again')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(input).toHaveValue('Open Mail')
  })

  it('mirrors the settings theme on the document root', () => {
    useAppStore.setState({ settings: { mode: 'dry-run', theme: 'dark' } as never })
    renderPanel()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('shows the speech model coming in, file by file, then the load step (Model Pull)', () => {
    const file = (name: string, loaded: number, total: number, done = false) => ({ name, loaded, total, done })
    useAppStore.setState({
      phase: 'listening',
      sttDownload: { startedAt: Date.now() - 2000, files: [file('config.json', 2000, 2000, true), file('onnx/encoder_model.onnx', 20_000_000, 80_000_000)] }
    })
    renderPanel()
    const pull = screen.getByTestId('model-pull')
    expect(pull).toHaveTextContent('Downloading 25%')
    expect(pull).toHaveTextContent('20 MB / 80 MB')
    expect(pull).toHaveTextContent(/left/)
    act(() => {
      useAppStore.setState({ sttDownload: { startedAt: Date.now(), files: [file('config.json', 2000, 2000, true), file('onnx/encoder_model.onnx', 80_000_000, 80_000_000, true)] } })
    })
    expect(pull).toHaveTextContent('Loading')
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('Load')
    act(() => useAppStore.setState({ sttDownload: null }))
    expect(screen.queryByTestId('model-pull')).toBeNull()
  })

  it('mic toggles listening; the island shows it is listening', () => {
    useAppStore.setState({ phase: 'listening' })
    renderPanel()
    const mic = screen.getByRole('button', { name: 'Mute mic' })
    expect(mic).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Listening')
    fireEvent.click(mic)
    expect(stopListening).toHaveBeenCalled()
  })

  it('while only talking, offers Discard (and Esc) instead of Stop', () => {
    useAppStore.setState({ phase: 'listening', partialTranscript: { role: 'user', text: 'open the', at: 1 } })
    renderPanel()
    expect(screen.queryByRole('button', { name: /Stop/ })).toBeNull()
    fireEvent.click(screen.getByTestId('panel-discard'))
    expect(stopListening).toHaveBeenLastCalledWith(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(stopListening).toHaveBeenCalledTimes(2)
    expect(invoke).not.toHaveBeenCalledWith('panel.hide')
  })

  it('invites talking only while the mic is open', () => {
    const { unmount } = renderPanel()
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ask Freedive to do something…')
    unmount()
    useAppStore.setState({ phase: 'listening' })
    renderPanel()
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Ask, or just start talking')
  })

  it('names the step running now, not the last one queued', () => {
    useAppStore.setState({
      phase: 'acting',
      timeline: [step('a', 'done', 'One'), step('b', 'executing', 'Two'), step('c', 'planned', 'Three')] as never
    })
    renderPanel()
    expect(document.querySelector('.isl-now')).toHaveTextContent('Two')
  })

  it('while you have the controls, says so instead of showing the step as still running', () => {
    useAppStore.setState({
      phase: 'paused',
      timeline: [
        { kind: 'action', id: 'a1', actionId: 'x1', mode: 'drive', action: { type: 'type', text: 'Thanks!' }, status: 'executing', at: 1 }
      ] as never
    })
    renderPanel()
    const now = screen.getByText("You have the controls. Hand back when you're done.")
    expect(now).not.toHaveClass('shimmer')
    expect(screen.getByRole('button', { name: /Hand back/ })).toBeInTheDocument()
  })

  it('says when the OS blocked the mic and opens the pane that allows it', () => {
    useAppStore.setState({ micBlocked: true })
    renderPanel()
    expect(screen.getByPlaceholderText('Mic is blocked. Type here, or click the mic to allow it…')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Microphone blocked. Open system settings' }))
    expect(invoke).toHaveBeenCalledWith('permissions.openSettings', 'microphone')
    expect(startListening).not.toHaveBeenCalled()
  })

  it('says the mic closed itself after a quiet while, so it does not look broken', () => {
    useAppStore.setState({ micIdle: true })
    renderPanel()
    expect(screen.getByPlaceholderText('Mic off after 2 quiet minutes. Type here, or turn it back on…')).toBeInTheDocument()
  })

  it('follows the reduced-motion setting like the main window', () => {
    useAppStore.setState({ settings: { mode: 'dry-run', reducedMotion: 'full' } as never })
    renderPanel()
    expect(document.documentElement.dataset['motion']).toBe('reduced')
  })

  it('says how much of the time budget is used once past the warn line', () => {
    useAppStore.setState({
      phase: 'acting',
      settings: { mode: 'drive', sessionBudgetMinutes: 30 } as never,
      budget: { level: 'warn', stats: { elapsedMs: 24 * 60_000, frames: 0, requests: 0 }, at: Date.now() } as never
    })
    renderPanel()
    expect(screen.getByTestId('panel-brain')).toHaveClass('is-warn')
    expect(screen.getByTestId('panel-brain')).toHaveTextContent('80% of 30 min used')
  })

  it('idle: names the brain and model, and says when it only rehearses', () => {
    useAppStore.setState({
      settings: { mode: 'dry-run', providerId: 'cli-codex', model: 'gpt-5.4-codex' } as never,
      providers: [{ id: 'cli-codex', label: 'Codex CLI', kind: 'cli', transport: 'cli' }] as never
    })
    renderPanel()
    expect(screen.getByTestId('panel-brain')).toHaveTextContent('Codex CLI · gpt-5.4-codex · Rehearsal')
  })

  it('shows the mic as on while a task runs and the engine is listening', () => {
    useAppStore.setState({ phase: 'acting', micOn: true, settings: { mode: 'drive' } as never })
    renderPanel()
    expect(screen.getByRole('button', { name: 'Mute mic' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('says how many screens this session sent, and ignores an older session', () => {
    useAppStore.setState({
      phase: 'acting',
      sessionId: 's2',
      settings: { mode: 'drive' } as never,
      egress: { sessionId: 's1', totalFrames: 9 } as never
    })
    renderPanel()
    expect(screen.queryByTestId('panel-brain')).toBeNull()
    act(() => useAppStore.setState({ egress: { sessionId: 's2', totalFrames: 3 } as never }))
    expect(screen.getByTestId('panel-brain')).toHaveTextContent('Screens sent: 3')
  })

  it('while it thinks, the island names the task as it was heard; the footer says Thinking', () => {
    useAppStore.setState({
      phase: 'thinking',
      settings: { mode: 'drive' } as never,
      timeline: [{ kind: 'user', id: 'u1', text: 'reply to Anna saying thanks', at: 1 }] as never
    })
    renderPanel()
    expect(screen.getByTestId('panel-partial')).toHaveTextContent('reply to Anna saying thanks')
    expect(screen.getByTestId('panel-partial')).not.toHaveTextContent('Thinking')
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Thinking')
  })

  it("says on the right what each finished step did to the screen (Agent Island's step result)", () => {
    useAppStore.setState({
      phase: 'acting',
      settings: { mode: 'drive' } as never,
      timeline: [
        { ...step('a', 'done', 'one'), postCheck: 'verified' },
        { ...step('b', 'done', 'two'), postCheck: 'unverified' },
        { ...step('c', 'skipped', 'three'), detail: 'cut-short' },
        step('d', 'executing', 'four')
      ] as never
    })
    renderPanel()
    const results = [...document.querySelectorAll('.isl-step')].map((row) => row.querySelector('.isl-detail')?.textContent)
    expect(results).toEqual(['Screen changed', 'No change on screen', 'Not run'])
  })

  it('running: shows the current step and finished steps, typing steers, Stop ends', () => {
    useAppStore.setState({
      phase: 'acting',
      settings: { mode: 'drive' } as never,
      timeline: [step('a', 'done', 'hello'), step('b', 'executing', 'world')] as never
    })
    renderPanel()
    expect(screen.getByTestId('panel-partial')).toHaveTextContent('world')
    // Agent Island: a ring half full (one of two steps done), the finished step under it.
    expect(document.querySelector('.isl-arc')).toHaveAttribute('stroke-dasharray', expect.stringMatching(/^18\.8/))
    expect(document.querySelectorAll('.isl-step')).toHaveLength(1)
    expect(screen.queryByText('Rehearsal')).toBeNull()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'use the other account' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(steer).toHaveBeenCalledWith('use the other account')
    expect(sendText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Stop/ }))
    expect(stopSession).toHaveBeenCalled()
  })

  it('times each turn from its own request, like the main window', () => {
    useAppStore.setState({
      phase: 'done',
      lastSummary: 'Starred the thread.',
      timeline: [
        { kind: 'user', id: 'u1', text: 'Archive it', at: 1_000 },
        { kind: 'note', id: 'summary-8000', text: 'Archived the thread.', at: 8_000 },
        { kind: 'user', id: 'u2', text: 'Star it', at: 20_000 },
        { kind: 'note', id: 'summary-22000', text: 'Starred the thread.', at: 22_000 }
      ]
    })
    const view = renderPanel()
    // The second turn's 2 s, not the 21 s since the first request.
    expect(view.container.querySelector('.isl-time')).toHaveTextContent('0:02')
    act(() =>
      useAppStore.setState({
        phase: 'acting',
        timeline: [{ kind: 'user', id: 'u3', text: 'Open it', at: Date.now() - 5_000 }]
      })
    )
    expect(view.container.querySelector('.isl-time')).toHaveTextContent('0:05')
  })

  it('approval morphs the panel into the review card', () => {
    useAppStore.setState({ phase: 'awaiting_approval', pendingApproval })
    renderPanel()
    const pill = screen.getByTestId('quick-panel-status')
    expect(pill).toHaveTextContent('Approval needed')
    expect(pill).toHaveClass('is-warning')
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(document.querySelector('.sp .approval-card')).not.toBeNull()
    // Answered: the card leaves with focus, which goes back to the input for the next words.
    act(() => useAppStore.setState({ phase: 'acting', pendingApproval: undefined }))
    expect(screen.getByRole('textbox')).toHaveFocus()
  })

  it('running offers Take over, which pauses without stopping', () => {
    useAppStore.setState({ phase: 'acting' })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }))
    expect(invoke).toHaveBeenCalledWith('session.pause')
    expect(invoke).not.toHaveBeenCalledWith('session.stop', expect.anything())
  })

  it('paused (user took over) offers Hand back', () => {
    useAppStore.setState({ phase: 'paused' })
    renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Hand back' }))
    expect(invoke).toHaveBeenCalledWith('session.resume')
  })

  it('asks for an answer when the run ended on a question', () => {
    useAppStore.setState({ phase: 'done', lastSummary: 'Which account?', lastVerification: 'asked' })
    renderPanel()
    expect(screen.getByRole('textbox')).toHaveAttribute('placeholder', 'Answer Freedive…')
  })

  it('shows why a run failed when it ended without a summary', () => {
    useAppStore.setState({
      phase: 'error',
      timeline: [{ kind: 'error', id: 'e1', text: 'HTTP 429: Rate limit reached (OpenAI (API key))', at: 1, code: 'provider-rate', recoverable: true }] as never
    })
    renderPanel()
    // The plain cause and what to do, not the provider's own words.
    expect(screen.getByTestId('panel-result')).toHaveTextContent('You’ve hit a rate or usage limit. Wait a moment, or check your plan.')
  })

  it('shows engine errors in the interface language, like the session screen', () => {
    useAppStore.setState({
      phase: 'error',
      timeline: [{ kind: 'error', id: 'e1', text: 'Stopped after 3 failed steps in a row.', at: 1, code: 'stuck', recoverable: true }] as never
    })
    renderPanel()
    expect(screen.getByTestId('panel-result')).toHaveTextContent('Its steps weren’t getting anywhere, so it stopped.')
  })

  it('shows a microphone, not a spinner, while it hears you', () => {
    useAppStore.setState({ phase: 'listening', partialTranscript: { text: 'Send the email', final: false } } as never)
    const { container } = renderPanel()
    expect(screen.getByTestId('panel-partial')).toHaveTextContent('Send the email')
    expect(container.querySelector('.isl-head .tabler-icon-microphone')).not.toBeNull()
  })

  it('turns the progress ring into a check once the run is finished', () => {
    useAppStore.setState({
      phase: 'done',
      lastSummary: 'Scrolled down.',
      timeline: [{ kind: 'action', id: 'a1', at: 1, action: { type: 'scroll', direction: 'down', amount: 4 }, status: 'done' }] as never
    })
    const { container } = renderPanel()
    expect(container.querySelector('.isl-arc')).toBeNull()
    expect(container.querySelector('.isl-state.is-done')).not.toBeNull()
    expect(screen.getByTestId('quick-panel-status')).toHaveClass('is-success')
  })

  it('says a rehearsal did nothing on screen and keeps the check mark for checked results', () => {
    useAppStore.setState({ phase: 'done', lastSummary: 'Reply drafted and sent.', lastVerification: 'rehearsed' } as never)
    const { container } = renderPanel()
    expect(screen.getByTestId('panel-result')).toHaveTextContent('Rehearsed. Nothing was done on screen.')
    expect(screen.getByTestId('panel-result')).not.toHaveTextContent('sent')
    expect(container.querySelector('.isl-state.is-done')).toBeNull()
    // Done, but not in the green a checked result gets.
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Done')
    expect(screen.getByTestId('quick-panel-status')).not.toHaveClass('is-success')
  })

  it('marks a run that stopped before finishing as stopped, not done', () => {
    useAppStore.setState({ phase: 'done', lastSummary: 'Stopped after 3 failed steps in a row.', lastVerification: 'stopped' } as never)
    const { container } = renderPanel()
    expect(screen.getByTestId('panel-result')).toHaveTextContent('Three steps in a row failed.')
    expect(screen.getByTestId('quick-panel-status')).toBeVisible()
    expect(screen.getByTestId('quick-panel-status')).toHaveTextContent('Stopped')
    expect(screen.queryByText('Done')).toBeNull()
    expect(container.querySelector('.isl-state.is-done')).toBeNull()
  })

  it('brings back the last request with the up arrow', async () => {
    localStorage.clear()
    renderPanel()
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'open Calculator' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(sendText).toHaveBeenCalledWith('open Calculator'))
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(input).toHaveValue('open Calculator')
  })
})
