import type { SessionPhase } from '@shared/events'
import { useMemo } from 'react'
import { ThinkingLoader as AuiThinkingLoader } from '../ui'
import { PHASE_LABEL } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import { VoiceOrb } from '../VoiceOrb'

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function VoiceStrip(): React.JSX.Element {
  const phase = useAppStore((state) => state.phase)
  const settings = useAppStore((state) => state.settings)
  const micLevel = useAppStore((state) => state.micLevel)
  const thinking = useAppStore((state) => state.thinking)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const partialTranscript = useAppStore((state) => state.partialTranscript)
  const decision = useAppStore((state) => state.decision)
  const ttsStatus = useAppStore((state) => state.ttsStatus)

  const listening = phase === 'listening'
  const active = ACTIVE_PHASES.has(phase)
  const bars = useMemo(
    () =>
      Array.from({ length: 24 }).map((_, index) => {
        const weight = (Math.sin(index * 1.7 + micLevel * 9) * 0.5 + 0.5) * 0.7 + 0.3
        return Math.max(0.15, micLevel * weight * 1.6)
      }),
    [micLevel]
  )

  const title = pendingApproval
    ? 'Waiting for your approval'
    : phase === 'thinking' || phase === 'transcribing'
      ? (thinking?.label ?? PHASE_LABEL[phase])
      : phase === 'done'
        ? (lastSummary ?? PHASE_LABEL[phase])
        : listening
          ? 'Listening…'
          : active
            ? `${PHASE_LABEL[phase]}…`
            : phase === 'speaking'
              ? 'Speaking…'
              : PHASE_LABEL[phase]

  const sub = pendingApproval
    ? 'Review the request and choose once, session or deny. It auto-denies when the countdown ends.'
    : listening
      ? settings?.pushToTalk
        ? 'Release the hotkey or the microphone button to transcribe. Audio stays local.'
        : 'Speak, then stop listening to transcribe. Audio stays local.'
      : phase === 'done'
        ? 'Send a follow-up in the same session, or start a new one.'
        : active
          ? 'Press Stop or Esc Esc to cancel at any time.'
          : 'Ready for the next instruction.'

  return (
    <div className="voice-strip" data-testid="voice-strip">
      <div className="voice-strip-orb">
        <VoiceOrb state={phase as SessionPhase} level={listening ? micLevel : 0} size={listening ? 116 : 84} />
      </div>
      <div className="voice-strip-meta">
        {phase === 'thinking' || phase === 'transcribing' ? (
          <AuiThinkingLoader label={thinking?.label ?? 'Thinking…'} />
        ) : (
          <>
            <span className="voice-strip-title">{title}</span>
            <span className="voice-strip-sub">{sub}</span>
          </>
        )}
        {listening && (
          <div className="voice-level" aria-hidden="true">
            {bars.map((scale, index) => (
              <span key={index} style={{ transform: `scaleY(${scale.toFixed(2)})` }} />
            ))}
          </div>
        )}
        {partialTranscript && (
          <p className="voice-strip-partial" data-testid="partial-transcript" aria-live="polite">
            {partialTranscript.text}
          </p>
        )}
        {decision && (
          <p className="voice-strip-decision" data-verdict={decision.verdict}>
            {decision.reason} · {Math.round(decision.score * 100)}%
          </p>
        )}
        {ttsStatus === 'playing' && phase === 'speaking' && (
          <span className="voice-strip-tts">Speaking — talk over Freedive to interrupt</span>
        )}
      </div>
    </div>
  )
}
