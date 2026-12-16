import type { SessionPhase } from '@shared/events'
import { useMemo } from 'react'
import { ThinkingLoader as AuiThinkingLoader } from '../ui'
import { useT } from '../../i18n'
import { localizeSessionText } from '../../lib/session-text'
import { PHASE_LABEL_KEY } from '../../lib/format'
import { useAppStore } from '../../store/app-store'
import { VoiceOrb } from '../VoiceOrb'

const ACTIVE_PHASES = new Set(['thinking', 'acting', 'awaiting_approval', 'transcribing', 'speaking'])

export function VoiceStrip(): React.JSX.Element {
  const t = useT()
  const phase = useAppStore((state) => state.phase)
  const windows = useAppStore((state) => state.state?.platform.os === 'windows')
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

  const phaseLabel = t('session', PHASE_LABEL_KEY[phase] as never)
  const title = pendingApproval
    ? t('session', 'awaitingApproval')
    : phase === 'thinking' || phase === 'transcribing'
      ? (thinking?.label ?? phaseLabel)
      : phase === 'done'
        ? (localizeSessionText(lastSummary, (key) => t('session', key as never)) ?? phaseLabel)
        : listening
          ? t('session', 'listening')
          : active
            ? phaseLabel.endsWith('…')
              ? phaseLabel
              : `${phaseLabel}…`
            : phase === 'speaking'
              ? t('session', 'speaking')
              : phaseLabel

  const sub = pendingApproval
    ? t('session', 'approvalWaitBody')
    : listening
      ? settings?.pushToTalk
        ? t('session', 'listenReleaseHint')
        : t('session', 'listenSpeakHint')
      : phase === 'done'
        ? t('session', 'followUpHint')
        : active
          ? windows ? `Esc · ${t('session', 'stopSession')}` : t('session', 'cancelHint')
          : t('session', 'readyHint')

  return (
    <div className="voice-strip" data-testid="voice-strip">
      <div className="voice-strip-orb">
        <VoiceOrb state={phase as SessionPhase} level={listening ? micLevel : 0} size={listening ? 116 : 84} />
      </div>
      <div className="voice-strip-meta">
        {phase === 'thinking' || phase === 'transcribing' ? (
          <AuiThinkingLoader label={thinking?.label ?? phaseLabel} />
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
          <span className="voice-strip-tts">{t('session', 'ttsInterruptHint')}</span>
        )}
      </div>
    </div>
  )
}
