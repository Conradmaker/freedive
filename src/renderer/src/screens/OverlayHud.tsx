import {
  IconArrowUpRight,
  IconPlayerStop
} from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { VoiceOrb } from '../components/VoiceOrb'
import { cx } from '../components/ui'
import { useT } from '../i18n'
import { describeAction, PHASE_HUD_KEY } from '../lib/format'
import { useAppStore } from '../store/app-store'
import '../styles/session.css'

function AnnotationLayer(): React.JSX.Element | null {
  const annotations = useAppStore((state) => state.annotations)
  const [fading, setFading] = useState<Record<number, boolean>>({})
  useEffect(() => {
    if (annotations.length === 0) return
    const timers = annotations.map((annotation, index) => {
      const ttl = 'ttlMs' in annotation && typeof annotation.ttlMs === 'number' ? annotation.ttlMs : 6000
      return setTimeout(() => setFading((state) => ({ ...state, [index]: true })), Math.max(0, ttl - 800))
    })
    return () => timers.forEach(clearTimeout)
  }, [annotations])
  if (annotations.length === 0) return null
  return (
    <div className="hud-annotations" aria-hidden="true">
      {annotations.map((annotation, index) => {
        const cls = cx('hud-annotation-fade', fading[index] && 'is-fading')
        switch (annotation.kind) {
          case 'circle':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-circle', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: `${(annotation.radius * 2) / 10}%` }} />
            )
          case 'box':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-box', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: `${annotation.width / 10}%`, height: `${annotation.height / 10}%` }}>
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'point':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-point', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                <span className="hud-annotation-dot" />
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'label':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-label is-standalone', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                {annotation.text}
              </span>
            )
          case 'arrow': {
            const left = Math.min(annotation.fromX, annotation.toX) / 10
            const top = Math.min(annotation.fromY, annotation.toY) / 10
            const dx = (annotation.toX - annotation.fromX) / 10
            const dy = (annotation.toY - annotation.fromY) / 10
            const len = Math.max(2, Math.hypot(dx, dy))
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-arrow', cls)} style={{ left: `${left}%`, top: `${top}%`, width: `${len}%`, transform: `rotate(${angle}deg)` }}>
                <span className="hud-annotation-arrow-head" />
              </span>
            )
          }
          default:
            return null
        }
      })}
    </div>
  )
}

export function OverlayHud(): React.JSX.Element {
  const t = useT()
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const micLevel = useAppStore((state) => state.micLevel)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const stopSession = useAppStore((state) => state.stopSession)
  const [now, setNow] = useState(() => Date.now())
  const [takeOver, setTakeOver] = useState(false)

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
  const seconds = pendingApproval ? Math.max(0, Math.ceil((pendingApproval.expiresAt - now) / 1000)) : 0

  const setInteractive = (interactive: boolean): void => {
    void getBridge().invoke('overlay.setInteractive', interactive).catch(() => undefined)
  }

  const headline = pendingApproval
    ? describeAction(pendingApproval.action, t as never)
    : phase === 'listening'
      ? t('hud', 'listening')
      : phase === 'thinking'
        ? t('hud', 'thinking')
        : phase === 'acting'
          ? t('hud', 'acting')
          : phase === 'paused'
            ? t('hud', 'paused')
            : phase === 'done'
              ? (lastSummary ?? t('hud', 'ready'))
              : phase === 'speaking'
                ? t('hud', 'speaking')
                : t('hud', 'ready')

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
            <span className={cx('hud-risk', `risk-${pendingApproval.risk}`)}>{t('hud', pendingApproval.risk === 'destructive' ? 'riskDestructive' : pendingApproval.risk === 'risky' ? 'riskRisky' : 'riskSafe')}</span>
            <span>{t('hud', 'autoDeniesIn', { seconds })}</span>
          </div>
          {/* Unified approval card: the only Allow/Deny controls (no duplicates). */}
          <ApprovalCard request={pendingApproval} onRespond={(decision) => void respondApproval(decision)} compact />
        </div>
      )}

      <div className={cx('hud-capsule', active && 'is-active', pendingApproval && 'has-approval', takeOver && 'is-taken-over')}>
        <span className="hud-orb">
          <VoiceOrb state={phase} level={phase === 'listening' ? micLevel : 0} size={44} />
        </span>
        <span className="hud-text">
          <span className="hud-phase">{pendingApproval ? t('hud', 'approvalNeeded') : t('hud', PHASE_HUD_KEY[phase] as never)}</span>
          <span className="hud-headline">{takeOver ? t('hud', 'takeOver') : headline}</span>
        </span>
        <span className="hud-actions">
          <button
            type="button"
            className={cx('hud-btn', takeOver && 'is-active')}
            title={takeOver ? t('hud', 'handBack') : t('hud', 'takeOver')}
            aria-label={takeOver ? t('hud', 'handBack') : t('hud', 'takeOver')}
            aria-pressed={takeOver}
            onClick={() => setTakeOver((v) => !v)}
          >
            <span aria-hidden="true">✥</span>
          </button>
          {active && (
            <button type="button" className="hud-btn" title={t('hud', 'stopSession')} aria-label={t('hud', 'stopSession')} onClick={() => void stopSession()}>
              <IconPlayerStop size={15} stroke={2} aria-hidden="true" />
            </button>
          )}
          <button type="button" className="hud-btn" title={t('hud', 'openFreedive')} aria-label={t('hud', 'openFreedive')} onClick={() => void getBridge().invoke('window.showMain').catch(() => undefined)}>
            <IconArrowUpRight size={15} stroke={2} aria-hidden="true" />
          </button>
        </span>
      </div>
    </div>
  )
}
