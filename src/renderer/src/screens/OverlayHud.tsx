import { IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { cx } from '../components/ui'
import { useT } from '../i18n'
import { useMotion } from '../lib/theme'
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

/**
 * Full-screen, click-through overlay: only what the agent shows on screen —
 * its cursor and annotations. Status, steps, approvals and Stop live in the
 * top panel (QuickPanel), the single control surface, as in Skydive.
 */
export function OverlayHud(): React.JSX.Element | null {
  const initialized = useAppStore((state) => state.initialized)
  const init = useAppStore((state) => state.init)
  const annotations = useAppStore((state) => state.annotations)
  const pointer = useAppStore((state) => state.pointer)
  useMotion(useAppStore((state) => state.settings?.reducedMotion))
  const annotationNodesRef = useRef<Array<HTMLElement | null>>([])
  const interactiveRef = useRef(false)

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  const studio = isStudioBridge()
  const visible = studio || annotations.length > 0 || pointer != null

  useEffect(() => {
    if (studio) return
    void getBridge().invoke('overlay.setVisible', visible).catch(() => undefined)
  }, [studio, visible])

  // Annotation close buttons are the only hit areas: turn mouse events on
  // only while the pointer is over one.
  useEffect(() => {
    if (studio || !visible) return
    const setInteractive = (over: boolean): void => {
      if (over === interactiveRef.current) return
      interactiveRef.current = over
      void getBridge().invoke('overlay.setInteractive', over).catch(() => undefined)
    }
    const onMove = (event: MouseEvent): void =>
      setInteractive(isPointerOverHud(event.clientX, event.clientY, annotationNodesRef.current.map(rectOf)))
    const onLeave = (): void => setInteractive(false)
    window.addEventListener('mousemove', onMove)
    document.addEventListener('mouseleave', onLeave)
    window.addEventListener('blur', onLeave)
    return () => {
      window.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseleave', onLeave)
      window.removeEventListener('blur', onLeave)
      onLeave()
    }
  }, [studio, visible])

  if (!visible) return null

  return (
    <div className={cx('hud-root', studio && 'is-studio')}>
      <AnnotationLayer onRegisterRects={(nodes) => { annotationNodesRef.current = nodes }} />
      <PointerBeaconLayer />
    </div>
  )
}
