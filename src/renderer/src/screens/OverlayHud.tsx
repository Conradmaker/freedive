import {
  IconArrowUpRight,
  IconCheck,
  IconPlayerStop,
  IconX
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { VoiceOrb } from '../components/VoiceOrb'
import { cx } from '../components/ui'
import { describeAction, PHASE_LABEL } from '../lib/format'
import { useAppStore } from '../store/app-store'

function AnnotationLayer(): React.JSX.Element | null {
  const annotations = useAppStore((state) => state.annotations)
  if (annotations.length === 0) return null
  return (
    <div className="hud-annotations" aria-hidden="true">
      {annotations.map((annotation, index) => {
        switch (annotation.kind) {
          case 'circle':
            return (
              <span
                key={`${annotation.kind}-${index}`}
                className="hud-annotation-circle"
                style={{
                  left: `${annotation.x / 10}%`,
                  top: `${annotation.y / 10}%`,
                  width: `${(annotation.radius * 2) / 10}%`
                }}
              />
            )
          case 'box':
            return (
              <span
                key={`${annotation.kind}-${index}`}
                className="hud-annotation-box"
                style={{
                  left: `${annotation.x / 10}%`,
                  top: `${annotation.y / 10}%`,
                  width: `${annotation.width / 10}%`,
                  height: `${annotation.height / 10}%`
                }}
              >
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'point':
            return (
              <span
                key={`${annotation.kind}-${index}`}
                className="hud-annotation-point"
                style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}
              >
                <span className="hud-annotation-dot" />
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'label':
            return (
              <span
                key={`${annotation.kind}-${index}`}
                className="hud-annotation-label is-standalone"
                style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}
              >
                {annotation.text}
              </span>
            )
          default:
            return null
        }
      })}
    </div>
  )
}

export function OverlayHud(): React.JSX.Element {
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const micLevel = useAppStore((state) => state.micLevel)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const stopSession = useAppStore((state) => state.stopSession)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  useEffect(() => {
    if (!pendingApproval) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(timer)
  }, [pendingApproval])

  const active = !['idle', 'done', 'error'].includes(phase)
  const seconds = pendingApproval
    ? Math.max(0, Math.ceil((pendingApproval.expiresAt - now) / 1000))
    : 0

  const setInteractive = (interactive: boolean): void => {
    void getBridge().invoke('overlay.setInteractive', interactive).catch(() => undefined)
  }

  const headline = pendingApproval
    ? describeAction(pendingApproval.action)
    : phase === 'listening'
      ? 'Listening…'
      : phase === 'thinking'
        ? 'Thinking…'
        : phase === 'acting'
          ? 'Acting…'
          : phase === 'paused'
            ? 'Paused for your input'
            : phase === 'done'
              ? lastSummary ?? 'Done'
              : phase === 'speaking'
                ? 'Speaking…'
                : 'Freedive is ready'

  return (
    <div
      className={cx('hud-root', isStudioBridge() && 'is-studio')}
      onMouseEnter={() => setInteractive(true)}
      onMouseLeave={() => {
        if (!pendingApproval) setInteractive(false)
      }}
    >
      <AnnotationLayer />
      {pendingApproval && (
        <div className="hud-approval-slot">
          <div className="hud-approval-meta">
            <span className={cx('hud-risk', `risk-${pendingApproval.risk}`)}>{pendingApproval.risk}</span>
            <span>auto-denies in {seconds}s</span>
          </div>
          <ApprovalCard
            request={pendingApproval}
            onRespond={(decision) => void respondApproval(decision)}
            compact
          />
          <div className="hud-approval-quick">
            <button type="button" className="hud-quick-btn deny" onClick={() => void respondApproval({ requestId: pendingApproval.id, allow: false })}>
              <IconX size={14} stroke={2.2} aria-hidden="true" /> Deny
            </button>
            <button
              type="button"
              className="hud-quick-btn allow"
              onClick={() => void respondApproval({ requestId: pendingApproval.id, allow: true, scope: 'once' })}
            >
              <IconCheck size={14} stroke={2.2} aria-hidden="true" /> Allow once
            </button>
          </div>
        </div>
      )}

      <div className={cx('hud-capsule', active && 'is-active', pendingApproval && 'has-approval')}>
        <span className="hud-orb">
          <VoiceOrb state={phase} level={phase === 'listening' ? micLevel : 0} size={44} />
        </span>
        <span className="hud-text">
          <span className="hud-phase">{pendingApproval ? 'Approval needed' : PHASE_LABEL[phase]}</span>
          <span className="hud-headline">{headline}</span>
        </span>
        <span className="hud-actions">
          {active && (
            <button
              type="button"
              className="hud-btn"
              title="Stop session"
              aria-label="Stop session"
              onClick={() => void stopSession()}
            >
              <IconPlayerStop size={15} stroke={2} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="hud-btn"
            title="Open Freedive"
            aria-label="Open Freedive"
            onClick={() => void getBridge().invoke('window.showMain').catch(() => undefined)}
          >
            <IconArrowUpRight size={15} stroke={2} aria-hidden="true" />
          </button>
        </span>
      </div>
    </div>
  )
}
