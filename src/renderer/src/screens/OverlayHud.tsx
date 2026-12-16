import {
  IconArrowsMove,
  IconPlayerStop,
  IconX
} from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { ApprovalCard } from '../components/ApprovalCard'
import { BrandMark } from '../components/brand/BrandMark'
import { VoiceOrb } from '../components/VoiceOrb'
import { IconButton, cx } from '../components/ui'
import { useT } from '../i18n'
import { localizeSessionText } from '../lib/session-text'
import { describeAction, PHASE_HUD_KEY } from '../lib/format'
import { useAppStore } from '../store/app-store'
import '../styles/session.css'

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

function AnnotationLayer({ onRegisterRects }: { onRegisterRects?: (nodes: Array<HTMLElement | null>) => void }): React.JSX.Element | null {
  const t = useT()
  const annotations = useAppStore((state) => state.annotations)
  const dismissAnnotation = useAppStore((state) => state.dismissAnnotation)
  const itemRefs = useRef<Array<HTMLElement | null>>([])
  const [fading, setFading] = useState<Record<number, boolean>>({})
  useEffect(() => {
    itemRefs.current = itemRefs.current.slice(0, annotations.length)
    onRegisterRects?.(itemRefs.current)
  }, [annotations, onRegisterRects])
  useEffect(() => {
    if (annotations.length === 0) return
    const timers = annotations.map((annotation, index) => {
      const ttl = 'ttlMs' in annotation && typeof annotation.ttlMs === 'number' ? annotation.ttlMs : 6000
      return setTimeout(() => setFading((state) => ({ ...state, [index]: true })), Math.max(0, ttl - 800))
    })
    return () => timers.forEach(clearTimeout)
  }, [annotations])
  if (annotations.length === 0) return null
  const dismissBtn = (index: number): React.JSX.Element => (
    <button
      type="button"
      className="hud-annotation-dismiss"
      aria-label={t('hud', 'dismissAnnotation')}
      title={t('hud', 'dismissAnnotation')}
      onClick={(event) => {
        event.stopPropagation()
        dismissAnnotation(index)
      }}
    >
      <IconX size={10} aria-hidden="true" />
    </button>
  )
  return (
    <div className="hud-annotations">
      {annotations.map((annotation, index) => {
        const cls = cx('hud-annotation-item', 'hud-annotation-fade', fading[index] && 'is-fading')
        const setRef = (node: HTMLElement | null): void => {
          itemRefs.current[index] = node
        }
        switch (annotation.kind) {
          case 'circle':
            return (
              <span ref={setRef} key={`${annotation.kind}-${index}`} className={cx('hud-annotation-circle', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: 'clamp(72px, 12vmin, 123px)', height: 'clamp(72px, 12vmin, 123px)' }}>
                {dismissBtn(index)}
              </span>
            )
          case 'box':
            return (
              <span ref={setRef} key={`${annotation.kind}-${index}`} className={cx('hud-annotation-box', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: `${annotation.width / 10}%`, height: `${annotation.height / 10}%` }}>
                {dismissBtn(index)}
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'point':
            return (
              <span ref={setRef} key={`${annotation.kind}-${index}`} className={cx('hud-annotation-point', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                <span className="hud-annotation-dot" aria-hidden="true" />
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
                {dismissBtn(index)}
              </span>
            )
          case 'label':
            return (
              <span ref={setRef} key={`${annotation.kind}-${index}`} className={cx('hud-annotation-label is-standalone', cls)} style={{ left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                {annotation.text}
                {dismissBtn(index)}
              </span>
            )
          case 'arrow': {
            const left = annotation.fromX / 10
            const top = annotation.fromY / 10
            const dx = (annotation.toX - annotation.fromX) / 10
            const dy = (annotation.toY - annotation.fromY) / 10
            const len = Math.max(2, Math.hypot(dx, dy))
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI
            return (
              <span ref={setRef} key={`${annotation.kind}-${index}`} className={cx('hud-annotation-arrow', cls)} style={{ left: `${left}%`, top: `${top}%`, width: `${len}%`, transform: `rotate(${angle}deg)` }}>
                <span className="hud-annotation-arrow-head" aria-hidden="true" />
                {dismissBtn(index)}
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

function PointerBeaconLayer(): React.JSX.Element | null {
  const pointer = useAppStore((state) => state.pointer)
  const [visibleAt, setVisibleAt] = useState<number | null>(null)

  useEffect(() => {
    if (!pointer) return
    setVisibleAt(pointer.at)
    const timer = setTimeout(() => setVisibleAt((current) => (current === pointer.at ? null : current)), 1600)
    return () => clearTimeout(timer)
  }, [pointer])

  if (!pointer || visibleAt !== pointer.at) return null

  return (
    <div className="hud-annotations" aria-hidden="true">
      <span
        className={cx('hud-pointer-beacon', pointer.click && 'is-click')}
        style={{ left: `${pointer.x / 10}%`, top: `${pointer.y / 10}%` }}
      >
        <span key={pointer.at} className="hud-pointer-ring" />
        <svg className="hud-pointer-cursor" width="18" height="22" viewBox="0 0 18 22" fill="none">
          <path d="M2 2L15.5 11.4L9.2 12.6L6.6 18.6L2 2Z" fill="#111112" stroke="#ffffff" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
        <span className="hud-pointer-pill">Freedive</span>
      </span>
    </div>
  )
}

export function OverlayHud(): React.JSX.Element | null {
  const t = useT()
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const phase = useAppStore((state) => state.phase)
  const pendingApproval = useAppStore((state) => state.pendingApproval)
  const lastSummary = useAppStore((state) => state.lastSummary)
  const micLevel = useAppStore((state) => state.micLevel)
  const respondApproval = useAppStore((state) => state.respondApproval)
  const stopSession = useAppStore((state) => state.stopSession)
  const annotations = useAppStore((state) => state.annotations)
  const pointer = useAppStore((state) => state.pointer)

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  const active = !['idle', 'done', 'error'].includes(phase)
  const takeOver = phase === 'paused'

  const toggleTakeOver = async (): Promise<void> => {
    try {
      if (takeOver) await getBridge().invoke('session.resume')
      else await getBridge().invoke('session.pause', { reason: 'user' })
    } catch {
      // A pause/resume rejection (e.g. session already ended) leaves the phase unchanged.
    }
  }

  const statusDot = pendingApproval
    ? 'is-warning'
    : phase === 'error'
      ? 'is-danger'
      : phase === 'listening' || phase === 'thinking' || phase === 'acting' || phase === 'speaking'
        ? 'is-info'
        : phase === 'done'
          ? 'is-muted'
          : phase === 'paused'
            ? 'is-warning'
            : 'is-muted'

  const studio = isStudioBridge()
  const hasAnnotations = annotations.length > 0 || pointer != null
  // Electron: render only when there is something to show. Studio preview
  // always renders (existing #overlay preview + e2e expectations).
  const visible = studio || active || pendingApproval != null || hasAnnotations

  const capsuleRef = useRef<HTMLDivElement | null>(null)
  const slotRef = useRef<HTMLDivElement | null>(null)
  const annotationNodesRef = useRef<Array<HTMLElement | null>>([])
  const interactiveRef = useRef(false)
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; baseX: number; baseY: number } | null>(null)
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)

  const onCapsulePointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.button !== 0) return
    if ((event.target as HTMLElement | null)?.closest('button')) return
    event.currentTarget.setPointerCapture?.(event.pointerId)
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      baseX: dragOffset.x,
      baseY: dragOffset.y
    }
    setDragging(true)
  }

  const onCapsulePointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const maxX = Math.max(120, Math.round(window.innerWidth * 0.42))
    const maxUp = Math.max(120, window.innerHeight - 110)
    const nextX = Math.max(-maxX, Math.min(maxX, drag.baseX + (event.clientX - drag.startX)))
    const nextY = Math.max(-maxUp, Math.min(24, drag.baseY + (event.clientY - drag.startY)))
    setDragOffset({ x: nextX, y: nextY })
  }

  const onCapsulePointerEnd = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (!dragRef.current || dragRef.current.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
  }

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

  // TASK-18: mousemove hit-test (forwarded by Electron when ignoring mouse
  // events). Only capsule/approval-slot rects turn interactivity on, and
  // only transitions send IPC. Studio never toggles (no real window).
  useEffect(() => {
    if (studio || !visible) return
    const apply = (x: number, y: number): void => {
      const over = isPointerOverHud(x, y, [
        rectOf(capsuleRef.current),
        rectOf(slotRef.current),
        ...annotationNodesRef.current.map((node) => rectOf(node))
      ])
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
                : t('hud', 'ready')

  if (!visible) return null

  return (
    <div className={cx('hud-root', studio && 'is-studio', pendingApproval && 'has-approval')}>
      <AnnotationLayer onRegisterRects={(nodes) => { annotationNodesRef.current = nodes }} />
      <PointerBeaconLayer />
      {pendingApproval && (
        <div className="hud-approval-slot" ref={slotRef}>
          {/* Unified approval card: risk badge, countdown and Allow/Deny controls live in one surface. */}
          <ApprovalCard request={pendingApproval} onRespond={(decision) => void respondApproval(decision)} compact />
        </div>
      )}

      <div
        ref={capsuleRef}
        className={cx('hud-capsule', active && 'is-active', pendingApproval && 'has-approval', takeOver && 'is-taken-over', dragging && 'is-dragging')}
        style={
          dragOffset.x !== 0 || dragOffset.y !== 0
            ? { transform: `translate(calc(-50% + ${dragOffset.x}px), ${dragOffset.y}px)` }
            : undefined
        }
        onPointerDown={onCapsulePointerDown}
        onPointerMove={onCapsulePointerMove}
        onPointerUp={onCapsulePointerEnd}
        onPointerCancel={onCapsulePointerEnd}
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement | null)?.closest('button')) return
          setDragOffset({ x: 0, y: 0 })
        }}
      >
        <span className="hud-orb">
          <VoiceOrb state={phase} level={phase === 'listening' ? micLevel : 0} size={28} />
        </span>
        <span className="hud-text">
          <span className="hud-phase-row">
            <span className={cx('hud-status-dot', statusDot)} aria-hidden="true" />
            <span className="hud-phase">{pendingApproval ? t('hud', 'approvalNeeded') : t('hud', PHASE_HUD_KEY[phase] as never)}</span>
          </span>
          <span className="hud-headline">{takeOver ? t('hud', 'takeOverActive') : headline}</span>
        </span>
        <span className="hud-actions">
          <IconButton
            label={takeOver ? t('hud', 'handBack') : t('hud', 'takeOver')}
            title={takeOver ? t('hud', 'handBack') : t('hud', 'takeOver')}
            active={takeOver}
            onClick={() => void toggleTakeOver()}
          >
            <IconArrowsMove size={16} aria-hidden="true" />
          </IconButton>
          {active && (
            <IconButton label={t('hud', 'stopSession')} title={t('hud', 'stopSession')} onClick={() => void stopSession()}>
              <IconPlayerStop size={16} aria-hidden="true" />
            </IconButton>
          )}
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
