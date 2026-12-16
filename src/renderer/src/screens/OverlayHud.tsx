import type { ActionType } from '@shared/actions'
import { IconPlayerStop } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { VoiceOrb } from '../components/VoiceOrb'
import { Badge, IconButton, cx } from '../components/ui'
import { type MessageKey, useT } from '../i18n'
import { localizeSessionText } from '../lib/session-text'
import { describeAction, PHASE_HUD_KEY } from '../lib/format'
import { useAppStore } from '../store/app-store'
import '../styles/session.css'
import '../styles/operation.css'

const operationTitles: Record<ActionType, MessageKey<'hud'>> = {
  click: 'operationClick',
  'double-click': 'operationDoubleClick',
  'right-click': 'operationRightClick',
  move: 'operationMove',
  drag: 'operationDrag',
  scroll: 'operationScroll',
  type: 'operationType',
  key: 'operationKey',
  'open-app': 'operationOpen',
  wait: 'operationWait',
  say: 'speaking',
  annotate: 'operationAnnotate',
  ask: 'operationAsk',
  done: 'phaseDone'
}

export interface HudRect { left: number; top: number; right: number; bottom: number }

/** TASK-18: pointer is over a real HUD hit area (capsule / approval slot),
 *  with a small tolerance margin so the capsule does not flicker at edges. */
export function isPointerOverHud(
  x: number,
  y: number,
  rects: Array<HudRect | null | undefined>,
  margin = 6
): boolean {
  return rects.some((r) => r != null && x >= r.left - margin && x <= r.right + margin && y >= r.top - margin && y <= r.bottom + margin)
}

function rectOf(el: Element | null): HudRect | null {
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
}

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

export function OverlayHud(): React.JSX.Element | null {
  const t = useT()
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const phase = useAppStore((state) => state.phase)
  const windows = useAppStore((state) => state.state?.platform.os === 'windows')
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const micLevel = useAppStore((state) => state.micLevel)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const stopSession = useAppStore((state) => state.stopSession)
  const operation = useAppStore((state) => state.pendingApproval ? undefined : state.operation)
  const annotations = useAppStore((state) => state.annotations)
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
  const seconds = pendingApproval ? Math.max(0, Math.ceil((pendingApproval.expiresAt - now) / 1000)) : 0

  const studio = isStudioBridge()
  const hasAnnotations = annotations.length > 0
  // Electron: render only when there is something to show. Studio preview
  // always renders (existing #overlay preview + e2e expectations).
  const visible = studio || active || pendingApproval != null || hasAnnotations || operation != null

  const capsuleRef = useRef<HTMLDivElement | null>(null)
  const slotRef = useRef<HTMLDivElement | null>(null)
  const interactiveRef = useRef(false)

  // TASK-18: sync window visibility with render state (Electron path only;
  // studio has no window to show/hide). Hidden => force non-interactive.
  useEffect(() => {
    if (studio) return
    void getBridge().invoke('overlay.setVisible', visible).catch(() => undefined)
    if (!visible && interactiveRef.current) {
      interactiveRef.current = false
      void getBridge().invoke('overlay.setInteractive', false).catch(() => undefined)
    }
  }, [studio, visible])

  const operationId = operation?.id
  useEffect(() => {
    if (studio || operationId === undefined) return
    let frame = 0
    let mounted = true
    const acknowledge = (): void => {
      if (document.hidden || !capsuleRef.current?.isConnected) return
      document.removeEventListener('visibilitychange', schedule)
      const bounds = rectOf(capsuleRef.current)
      if (!bounds) return
      void getBridge().invoke('overlay.operationReady', operationId, bounds).then(over => {
        if (mounted) interactiveRef.current = over
      }).catch(() => undefined)
    }
    const schedule = (): void => {
      cancelAnimationFrame(frame)
      if (document.hidden) return
      // The first callback runs before paint. Give the cancel button a frame to appear.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(acknowledge)
      })
    }
    document.addEventListener('visibilitychange', schedule)
    schedule()
    return () => {
      mounted = false
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [studio, operationId])

  // TASK-18: mousemove hit-test (forwarded by Electron when ignoring mouse
  // events). Only capsule/approval-slot rects turn interactivity on, and
  // only transitions send IPC. Studio never toggles (no real window).
  useEffect(() => {
    if (studio || !visible) return
    const apply = (x: number, y: number): void => {
      const over = isPointerOverHud(x, y, [rectOf(capsuleRef.current), rectOf(slotRef.current)])
      if (over === interactiveRef.current) return
      interactiveRef.current = over
      void getBridge().invoke('overlay.setInteractive', over).catch(() => undefined)
    }
    const onMove = (event: MouseEvent): void => apply(event.clientX, event.clientY)
    const onLeave = (): void => {
      if (!interactiveRef.current) return
      interactiveRef.current = false
      void getBridge().invoke('overlay.setInteractive', false).catch(() => undefined)
    }
    const onBlur = (): void => onLeave()
    window.addEventListener('mousemove', onMove)
    document.addEventListener('mouseleave', onLeave)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('blur', onBlur)
      onLeave()
    }
  }, [studio, visible])

  if (!visible) return null

  const cancelButton = (
    <button
      type="button"
      className="operation-cancel"
      data-testid="operation-cancel"
      aria-keyshortcuts="Escape"
      title={t('hud', 'stopSession')}
      onClick={() => void stopSession()}
    >
      <kbd>Esc</kbd>
      <span>{t('hud', 'operationCancel')}</span>
      <span className="operation-stop" aria-hidden="true" />
    </button>
  )

  if (operation) {
    const target = operation.stage === 'target'
    const { point, marker, scroll, waitMs } = operation
    const arrows = { up: '↑', down: '↓', left: '←', right: '→' }
    let title = t('hud', operationTitles[operation.action])
    if (scroll) title = t('session', 'actionScroll', { direction: arrows[scroll.direction], amount: scroll.amount })
    if (waitMs != null) title = waitMs >= 1000 && waitMs % 1000 === 0
      ? t('hud', 'operationWaitSeconds', { seconds: waitMs / 1000 })
      : t('session', 'actionWait', { ms: waitMs })
    if (point && operation.action === 'click') title = t('session', 'actionClick', { x: point.x, y: point.y })
    const live = operation.mode === 'drive'
    const status = target
      ? t('hud', 'operationTarget')
      : live ? t('hud', 'operationLive') : `Freedive · ${t('session', 'dryRun')}`
    return (
      <div className="hud-root">
        {live && <div className="operation-edge" data-testid="operation-edge" aria-hidden="true" />}
        {target && point && (
          <span
            className="operation-target"
            data-testid="operation-target"
            aria-hidden="true"
            style={marker
              ? { left: marker.x, top: marker.y }
              : { left: `${point.x / 10}%`, top: `${point.y / 10}%` }}
          />
        )}
        <div
          ref={capsuleRef}
          data-testid="operation-hud"
          data-source={operation.source}
          data-mode={operation.mode}
          className={cx('hud-capsule operation-hud', point && point.y >= 700 && 'is-top')}
        >
          <span className="operation-icon" aria-hidden="true">
            <svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor">
              <path d="M3.2 4.6a1.1 1.1 0 0 1 1.4-1.4l12.3 4.6c1 .4 1 1.8 0 2.1l-5.2 1.8-1.8 5.2c-.3 1-1.7 1-2.1 0z" />
            </svg>
          </span>
          <span className="hud-text" role="status" aria-atomic="true">
            <span className="hud-headline">{status}</span>
            <span className="operation-detail">
              {target && 'Freedive · '}{title}
              {operation.total > 1 && ` · ${operation.step}/${operation.total}`}
            </span>
          </span>
          {cancelButton}
        </div>
      </div>
    )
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
              ? (localizeSessionText(lastSummary, (key) => t('session', key as never)) ?? t('hud', 'ready'))
              : phase === 'speaking'
                ? t('hud', 'speaking')
                : phase === 'transcribing' ? t('hud', 'phaseTranscribing') : t('hud', 'ready')

  return (
    <div className={cx('hud-root', studio && 'is-studio')}>
      <AnnotationLayer />
      {pendingApproval && (
        <div className="hud-approval-slot" ref={slotRef}>
          <div className="hud-approval-meta">
            <Badge
              tone={pendingApproval.risk === 'destructive' ? 'danger' : pendingApproval.risk === 'risky' ? 'warning' : 'neutral'}
              className={cx('hud-risk', `risk-${pendingApproval.risk}`)}
            >
              {t('hud', pendingApproval.risk === 'destructive' ? 'riskDestructive' : pendingApproval.risk === 'risky' ? 'riskRisky' : 'riskSafe')}
            </Badge>
            <span>{t('hud', 'autoDeniesIn', { seconds })}</span>
          </div>
          {/* Unified approval card: the only Allow/Deny controls (no duplicates). */}
          <ApprovalCard request={pendingApproval} onRespond={(decision) => void respondApproval(decision)} compact />
        </div>
      )}

      <div ref={capsuleRef} className={cx('hud-capsule', active && 'is-active', pendingApproval && 'has-approval', windows && active && 'operation-session')}>
        <span className="hud-orb">
          <VoiceOrb state={phase} level={phase === 'listening' ? micLevel : 0} size={44} />
        </span>
        <span className="hud-text">
          <span className="hud-phase">{pendingApproval ? t('hud', 'approvalNeeded') : t('hud', PHASE_HUD_KEY[phase] as never)}</span>
          <span className="hud-headline">{headline}</span>
        </span>
        <span className="hud-actions">
          {active && (windows && phase !== 'paused' ? cancelButton : (
            <IconButton label={t('hud', 'stopSession')} title={t('hud', 'stopSession')} onClick={() => void stopSession()}>
              <IconPlayerStop size={16} aria-hidden="true" />
            </IconButton>
          ))}
          <IconButton
            label={t('hud', 'openFreedive')}
            title={t('hud', 'openFreedive')}
            onClick={() => void getBridge().invoke('window.showMain').catch(() => undefined)}
          >
            <BrandMark size={16} />
          </IconButton>
        </span>
      </div>
    </div>
  )
}
