import {
  IconArrowRight,
  IconCircleDot,
  IconEye,
  IconMail,
  IconPlus,
  IconSparkles,
  IconSquare,
  IconTerminal2
} from '@tabler/icons-react'
import { useEffect, useRef } from 'react'
import { ApprovalCard } from '../components/ApprovalCard'
import { Composer } from '../components/Composer'
import { Inspector } from '../components/Inspector'
import { Timeline } from '../components/Timeline'
import { VoiceOrb } from '../components/VoiceOrb'
import { Badge, InlineNotice, Segmented, ThinkingLoader } from '../components/ui'
import { PHASE_LABEL } from '../lib/format'
import { useAppStore } from '../store/app-store'

const SUGGESTIONS = [
  {
    text: 'Send the email',
    icon: <IconMail size={15} stroke={1.8} aria-hidden="true" />,
    hint: 'shows the approval flow'
  },
  {
    text: 'Circle the main button',
    icon: <IconCircleDot size={15} stroke={1.8} aria-hidden="true" />,
    hint: 'annotation overlay'
  },
  {
    text: 'Open Calculator',
    icon: <IconSquare size={15} stroke={1.8} aria-hidden="true" />,
    hint: 'scope change asks once'
  },
  {
    text: 'Summarize this page',
    icon: <IconEye size={15} stroke={1.8} aria-hidden="true" />,
    hint: 'dry run'
  },
  {
    text: 'scroll down',
    icon: <IconTerminal2 size={15} stroke={1.8} aria-hidden="true" />,
    hint: 'local, zero model calls'
  }
]

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function SessionScreen(): React.JSX.Element {
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const thinking = useAppStore((state) => state.thinking)
  const settings = useAppStore((state) => state.settings)
  const micLevel = useAppStore((state) => state.micLevel)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const sendText = useAppStore((state) => state.sendText)
  const setMode = useAppStore((state) => state.setMode)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const newSession = useAppStore((state) => state.newSession)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' })
  }, [timeline.length, pendingApproval?.id, phase])

  const empty = timeline.length === 0 && !pendingApproval
  const active = ACTIVE_PHASES.has(phase)
  const listening = phase === 'listening'
  const mode = settings?.mode ?? 'dry-run'

  return (
    <div className="session">
      <div className="session-main">
        <header className="session-header">
          <div className="session-title-group">
            <h1 className="screen-title">Session</h1>
            <Badge
              tone={
                phase === 'awaiting_approval'
                  ? 'warning'
                  : phase === 'error'
                    ? 'danger'
                    : phase === 'acting' || phase === 'thinking' || phase === 'speaking'
                      ? 'azure'
                      : phase === 'done'
                        ? 'success'
                        : 'neutral'
              }
              dot
            >
              {PHASE_LABEL[phase]}
            </Badge>
          </div>
          <div className="session-header-actions">
            <Segmented
              size="sm"
              ariaLabel="Execution mode"
              value={mode}
              onChange={(value) => void setMode(value)}
              options={[
                { value: 'dry-run', label: 'Dry run', title: 'Preview every action without injecting input' },
                { value: 'drive', label: 'Drive', title: 'Inject real mouse and keyboard input' }
              ]}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void newSession()}
              title="Clear the timeline and start fresh"
            >
              <IconPlus size={14} stroke={2} aria-hidden="true" />
              New
            </button>
          </div>
        </header>
        <div className="sr-only" role="status" aria-live="polite">
          {PHASE_LABEL[phase]}
        </div>

        <div className="session-body" ref={scrollRef}>
          {mode === 'drive' && (
            <div className="session-notice-row">
              <InlineNotice tone="warning" title="Drive mode is on">
                Freedive can move the real pointer and type into the focused app. Risky actions still ask according to
                your approval mode.
              </InlineNotice>
            </div>
          )}

          {empty ? (
            <div className="hero">
              <div className="hero-orb">
                <VoiceOrb state={phase} level={listening ? micLevel : 0} size={216} />
              </div>
              <p className="hero-eyebrow">
                <IconSparkles size={13} stroke={1.9} aria-hidden="true" />
                Cross-platform computer-use copilot
              </p>
              <h2 className="hero-title">Tell Freedive what to do on your screen.</h2>
              <p className="hero-subtitle">
                It observes only the active display, asks before risky actions, and shows every byte that leaves your
                device. Start with a suggestion or type your own task.
              </p>
              <div className="suggestion-grid" role="group" aria-label="Example requests">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion.text}
                    type="button"
                    className="suggestion"
                    onClick={() => void sendText(suggestion.text)}
                  >
                    <span className="suggestion-icon">{suggestion.icon}</span>
                    <span className="suggestion-text">
                      <span className="suggestion-title">{suggestion.text}</span>
                      <span className="suggestion-hint">{suggestion.hint}</span>
                    </span>
                    <IconArrowRight size={14} stroke={1.8} className="suggestion-arrow" aria-hidden="true" />
                  </button>
                ))}
              </div>
              <div className="hero-hints">
                <span>
                  <strong>Dry run</strong> is the default. Nothing is clicked until you switch to Drive.
                </span>
                <span>
                  <strong>Push to talk</strong> is the default. Freedive never listens while idle.
                </span>
              </div>
            </div>
          ) : (
            <div className="session-canvas">
              <div className="voice-strip">
                <div className="voice-strip-orb">
                  <VoiceOrb
                    state={phase}
                    level={listening ? micLevel : 0}
                    size={listening ? 116 : 84}
                  />
                </div>
                <div className="voice-strip-meta">
                  {listening ? (
                    <>
                      <span className="voice-strip-title">Listening…</span>
                      <span className="voice-strip-sub">
                        {settings?.pushToTalk
                          ? 'Release the hotkey or the microphone button to transcribe. Audio stays local.'
                          : 'Speak, then stop listening to transcribe. Audio stays local.'}
                      </span>
                      <div className="voice-level" aria-hidden="true">
                        {Array.from({ length: 24 }).map((_, index) => {
                          const weight =
                            (Math.sin(index * 1.7 + micLevel * 9) * 0.5 + 0.5) * 0.7 + 0.3
                          return (
                            <span
                              key={index}
                              style={{
                                transform: `scaleY(${Math.max(0.15, micLevel * weight * 1.6).toFixed(2)})`
                              }}
                            />
                          )
                        })}
                      </div>
                    </>
                  ) : phase === 'thinking' || phase === 'transcribing' ? (
                    <ThinkingLoader label={thinking?.label ?? 'Thinking…'} />
                  ) : pendingApproval ? (
                    <>
                      <span className="voice-strip-title">Waiting for your approval</span>
                      <span className="voice-strip-sub">
                        Review the request and choose once, session or deny. It auto-denies when the countdown ends.
                      </span>
                    </>
                  ) : active ? (
                    <>
                      <span className="voice-strip-title">{PHASE_LABEL[phase]}…</span>
                      <span className="voice-strip-sub">Press Stop or Esc Esc to cancel at any time.</span>
                    </>
                  ) : (
                    <>
                      <span className="voice-strip-title">
                        {phase === 'done' ? lastSummary ?? 'Task finished' : PHASE_LABEL[phase]}
                      </span>
                      <span className="voice-strip-sub">
                        {phase === 'done'
                          ? 'Send a follow-up in the same session, or start a new one.'
                          : 'Ready for the next instruction.'}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <Timeline entries={timeline} />

              {phase === 'paused' && (
                <InlineNotice tone="warning" title="Paused for your input">
                  You moved the pointer or pressed keys. Freedive stopped and will not resume until you give the next
                  instruction.
                </InlineNotice>
              )}

              {pendingApproval && (
                <div className="approval-slot">
                  <ApprovalCard request={pendingApproval} onRespond={(decision) => void respondApproval(decision)} />
                </div>
              )}
            </div>
          )}
        </div>

        <Composer />
      </div>
      <Inspector />
    </div>
  )
}
