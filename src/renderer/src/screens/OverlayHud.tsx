import type { Annotation } from '@shared/actions'
import { IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { cx } from '../components/ui'
import { useT } from '../i18n'
import { useMotion } from '../lib/theme'
import { useAppStore } from '../store/app-store'
import type { PointerBeacon } from '../store/reducer'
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
  const [fading, setFading] = useState<ReadonlySet<Annotation>>(new Set())
  // When each mark first showed: dismissing one must not restart the others' clocks.
  const shownAt = useRef(new WeakMap<Annotation, number>())
  useEffect(() => {
    itemRefs.current = itemRefs.current.slice(0, annotations.length)
    onRegisterRects?.(itemRefs.current)
  }, [annotations, onRegisterRects])
  useEffect(() => {
    if (annotations.length === 0) return
    const now = Date.now()
    // A mark fades, then goes (Opensky MARK-2); a new request or Stop clears them all (reducer).
    const timers = annotations.flatMap((annotation) => {
      const ttl = 'ttlMs' in annotation && typeof annotation.ttlMs === 'number' ? annotation.ttlMs : 6000
      const first = shownAt.current.get(annotation) ?? now
      shownAt.current.set(annotation, first)
      const left = first + ttl - now
      return [
        setTimeout(() => setFading((state) => new Set(state).add(annotation)), Math.max(0, left - 800)),
        setTimeout(() => dismissAnnotation(annotation), Math.max(0, left))
      ]
    })
    return () => timers.forEach(clearTimeout)
  }, [annotations, dismissAnnotation])
  if (annotations.length === 0) return null
  // The close button is the only hit area: a click anywhere else on a mark goes through to what it
  // points at (Opensky MARK-1), so "where is Search?" can be followed by clicking Search.
  const dismissBtn = (annotation: Annotation, index: number): React.JSX.Element => (
    <button
      ref={(node) => {
        itemRefs.current[index] = node
      }}
      type="button"
      className="hud-annotation-dismiss"
      aria-label={t('hud', 'dismissAnnotation')}
      title={t('hud', 'dismissAnnotation')}
      onClick={(event) => {
        event.stopPropagation()
        dismissAnnotation(annotation)
      }}
    >
      <IconX size={10} aria-hidden="true" />
    </button>
  )
  // The color the user asked for ("make it red") recolors the line and the label behind the text.
  const paint = (annotation: Annotation): React.CSSProperties =>
    ({
      ...(annotation.color ? { '--fd-hud-annotation': annotation.color } : {}),
      ...(annotation.background ? { '--fd-mark-bg': annotation.background } : {})
    }) as React.CSSProperties
  return (
    <div className="hud-annotations">
      {annotations.map((annotation, index) => {
        const cls = cx('hud-annotation-item', 'hud-annotation-fade', fading.has(annotation) && 'is-fading')
        switch (annotation.kind) {
          case 'circle':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-circle', cls)} style={{ ...paint(annotation), left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: 'clamp(72px, 12vmin, 123px)', height: 'clamp(72px, 12vmin, 123px)' }}>
                {dismissBtn(annotation, index)}
              </span>
            )
          case 'box':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-box', cls)} style={{ ...paint(annotation), left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%`, width: `${annotation.width / 10}%`, height: `${annotation.height / 10}%` }}>
                {dismissBtn(annotation, index)}
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
              </span>
            )
          case 'point':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-point', cls)} style={{ ...paint(annotation), left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                <span className="hud-annotation-dot" aria-hidden="true" />
                {annotation.label && <span className="hud-annotation-label">{annotation.label}</span>}
                {dismissBtn(annotation, index)}
              </span>
            )
          case 'label':
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-label is-standalone', cls)} style={{ ...paint(annotation), left: `${annotation.x / 10}%`, top: `${annotation.y / 10}%` }}>
                {annotation.text}
                {dismissBtn(annotation, index)}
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
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-arrow', cls)} style={{ ...paint(annotation), left: `${left}%`, top: `${top}%`, width: `${len}%`, transform: `rotate(${angle}deg)` }}>
                <span className="hud-annotation-arrow-head" aria-hidden="true" />
                {dismissBtn(annotation, index)}
              </span>
            )
          }
          case 'path': {
            const end = annotation.points[annotation.points.length - 1]!
            return (
              <span key={`${annotation.kind}-${index}`} className={cx('hud-annotation-path', cls)} style={paint(annotation)}>
                <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">
                  <polyline points={annotation.points.map((p) => `${p.x},${p.y}`).join(' ')} />
                </svg>
                <span className="hud-annotation-path-end" style={{ left: `${end.x / 10}%`, top: `${end.y / 10}%` }}>
                  {dismissBtn(annotation, index)}
                </span>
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

function PointerBeaconLayer({ pointer }: { pointer: PointerBeacon }): React.JSX.Element {
  const t = useT()
  return (
    <div className="hud-annotations" aria-hidden="true">
      <span
        className={cx('hud-pointer-beacon', pointer.click && 'is-click', pointer.rehearsal && 'is-rehearsal')}
        style={{
          left: `${pointer.x / 10}%`,
          top: `${pointer.y / 10}%`,
          ...(pointer.glideMs !== undefined ? { transitionDuration: `${pointer.glideMs}ms` } : {})
        }}
      >
        <span key={pointer.at} className="hud-pointer-ring" />
        {/* affectUI Computer Use pointer: a rounded arrow turned 21.37°, its tip on the point. */}
        <svg className="hud-pointer-cursor" width="18" height="22" viewBox="-2.186 -0.256 18.514 22.277">
          <path
            transform="rotate(21.37)"
            d="M13.92 4.07c1.69.66 3.03 1.18 3.94 1.68.46.25.87.53 1.16.86.31.35.51.79.48 1.29-.03.51-.27.92-.62 1.23-.33.3-.77.53-1.25.74-.96.4-2.36.78-4.12 1.26-.56.15-.98.27-1.26.37-.26.1-.38.18-.47.27-.09.09-.17.21-.27.47-.1.28-.22.7-.37 1.26-.48 1.76-.86 3.16-1.26 4.12-.2.49-.44.93-.74 1.25-.32.35-.72.6-1.23.62-.51.03-.94-.17-1.29-.48-.33-.29-.61-.7-.86-1.16-.5-.91-1.02-2.25-1.68-3.94L1.66 7.76C.96 5.99.41 4.59.16 3.51-.09 2.44-.12 1.39.63.63 1.39-.12 2.44-.09 3.51.16c1.08.25 2.48.8 4.25 1.5l6.16 2.41Z"
            fill="#111112"
            stroke="#ffffff"
            strokeWidth="1.4"
          />
        </svg>
        <span className="hud-pointer-pill">{pointer.rehearsal ? t('session', 'dryRun') : 'Freedive'}</span>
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
  // The pointer shows for 1.6 s after each move; the window hides with it.
  const [pointerAt, setPointerAt] = useState<number | null>(null)
  useMotion(useAppStore((state) => state.settings?.reducedMotion))
  const annotationNodesRef = useRef<Array<HTMLElement | null>>([])
  const interactiveRef = useRef(false)

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  useEffect(() => {
    if (!pointer) return
    setPointerAt(pointer.at)
    const timer = setTimeout(() => setPointerAt((current) => (current === pointer.at ? null : current)), 1600)
    return () => clearTimeout(timer)
  }, [pointer])

  const studio = isStudioBridge()
  const shownPointer = pointer && pointerAt === pointer.at ? pointer : undefined
  const visible = studio || annotations.length > 0 || shownPointer != null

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
      {shownPointer && <PointerBeaconLayer pointer={shownPointer} />}
    </div>
  )
}
