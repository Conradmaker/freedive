import type { Annotation } from '@shared/actions'
import { IconX } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getBridge, isStudioBridge } from '../bridge'
import { cx } from '../components/ui'
import { useT } from '../i18n'
import { arrived, glideStep, type Glide } from '../lib/spring'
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

/** This near the spot the arrow gives with the press, as affectUI's does (300 ms, down to 0.8). */
const PRESS_WITHIN = 6
const PRESS = [{ transform: 'scale(1)' }, { transform: 'scale(0.8)', offset: 0.4 }, { transform: 'scale(1)' }]
/** Room its name needs to the right of the point and below it; where there is less, it hangs on the other side. */
const NAME_ROOM = { x: 92, y: 46 }
/** After the task: long enough to see where it ended. */
const LEAVE_MS = 700

/**
 * Freedive's own pointer. It is there from the first step to the end of the task: it glides from spot to spot on a
 * spring (however fast the steps come, a new target bends the way), rests in between, and goes when the task is over.
 */
function AgentPointer({ pointer, leaving }: { pointer: PointerBeacon; leaving: boolean }): React.JSX.Element {
  const t = useT()
  const ref = useRef<HTMLSpanElement | null>(null)
  const arrow = useRef<HTMLSpanElement | null>(null)
  const glide = useRef<Glide | null>(null)
  const drawn = useRef<SVGSVGElement | null>(null)
  const atRight = (1 - pointer.x / 1000) * window.innerWidth < NAME_ROOM.x
  const atBottom = (1 - pointer.y / 1000) * window.innerHeight < NAME_ROOM.y

  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const target = (): { x: number; y: number } => ({ x: (pointer.x / 1000) * window.innerWidth, y: (pointer.y / 1000) * window.innerHeight })
    const place = (now: Glide): void => {
      root.style.transform = `translate3d(${now.at.x.toFixed(2)}px, ${now.at.y.toFixed(2)}px, 0)`
      // It leans into a fast move, like a hand's.
      if (arrow.current) arrow.current.style.transform = `rotate(${Math.max(-14, Math.min(14, now.speed.x / 130)).toFixed(1)}deg)`
    }
    const still = document.documentElement.dataset.motion === 'reduced' || (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
    if (still || typeof requestAnimationFrame !== 'function') {
      glide.current = { at: target(), speed: { x: 0, y: 0 } }
      place(glide.current)
      return
    }
    // The first one comes out of the cloud at the top of the screen.
    glide.current ??= { at: { x: window.innerWidth / 2, y: 64 }, speed: { x: 0, y: 0 } }
    place(glide.current)
    let frame = 0
    let last = performance.now()
    let pressed = !pointer.click
    const tick = (at: number): void => {
      const to = target()
      const now = glideStep(glide.current!, to, Math.max(0, at - last) / 1000)
      last = at
      glide.current = arrived(now, to) ? { at: to, speed: { x: 0, y: 0 } } : now
      place(glide.current)
      if (!pressed && Math.hypot(to.x - now.at.x, to.y - now.at.y) < PRESS_WITHIN) {
        pressed = true
        drawn.current?.animate?.(PRESS, { duration: 300, easing: 'ease' })
      }
      if (glide.current !== now) return
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [pointer.at, pointer.x, pointer.y, pointer.click])

  return (
    <div className="hud-annotations" aria-hidden="true">
      {/* The ring marks the spot itself, the moment it is pressed. */}
      <span
        key={pointer.at}
        className={cx('hud-pointer-ring', pointer.click && 'is-click')}
        style={{ left: `${pointer.x / 10}%`, top: `${pointer.y / 10}%` }}
      />
      <span
        ref={ref}
        className={cx('hud-pointer', leaving && 'is-leaving', pointer.rehearsal && 'is-rehearsal')}
        data-testid="agent-pointer"
      >
        <span ref={arrow} className="hud-pointer-lean">
          {/* affectUI Computer Use pointer: a rounded arrow turned 21.37°, its tip on the point. */}
          <svg ref={drawn} className="hud-pointer-cursor" width="18" height="22" viewBox="-2.186 -0.256 18.514 22.277">
            <path
              transform="rotate(21.37)"
              d="M13.92 4.07c1.69.66 3.03 1.18 3.94 1.68.46.25.87.53 1.16.86.31.35.51.79.48 1.29-.03.51-.27.92-.62 1.23-.33.3-.77.53-1.25.74-.96.4-2.36.78-4.12 1.26-.56.15-.98.27-1.26.37-.26.1-.38.18-.47.27-.09.09-.17.21-.27.47-.1.28-.22.7-.37 1.26-.48 1.76-.86 3.16-1.26 4.12-.2.49-.44.93-.74 1.25-.32.35-.72.6-1.23.62-.51.03-.94-.17-1.29-.48-.33-.29-.61-.7-.86-1.16-.5-.91-1.02-2.25-1.68-3.94L1.66 7.76C.96 5.99.41 4.59.16 3.51-.09 2.44-.12 1.39.63.63 1.39-.12 2.44-.09 3.51.16c1.08.25 2.48.8 4.25 1.5l6.16 2.41Z"
              fill="#111112"
              stroke="#ffffff"
              strokeWidth="1.4"
            />
          </svg>
        </span>
        <span className={cx('hud-pointer-pill', atRight && 'is-left', atBottom && 'is-above')}>{pointer.rehearsal ? t('session', 'dryRun') : 'Freedive'}</span>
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
  const phase = useAppStore((state) => state.phase)
  // A task's pointer stays until the task is over, or you take the mouse yourself.
  const working = !['idle', 'done', 'error', 'listening', 'paused'].includes(phase)
  const [shown, setShown] = useState<PointerBeacon | null>(null)
  const [leaving, setLeaving] = useState(false)
  useMotion(useAppStore((state) => state.settings?.reducedMotion))
  const annotationNodesRef = useRef<Array<HTMLElement | null>>([])
  const interactiveRef = useRef(false)

  useEffect(() => {
    if (!initialized) void init()
  }, [initialized, init])

  // Which pointer was already there when the last task ended: the next one starts without it.
  const spent = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (pointer && pointer.at !== spent.current) {
      setShown(pointer)
      setLeaving(false)
    }
  }, [pointer])
  useEffect(() => {
    if (!shown) return
    if (working) {
      setLeaving(false)
      return
    }
    // The last step may still be on its way to the spot.
    const fade = setTimeout(() => setLeaving(true), LEAVE_MS)
    const gone = setTimeout(() => {
      spent.current = shown.at
      setShown(null)
    }, LEAVE_MS + 300)
    return () => {
      clearTimeout(fade)
      clearTimeout(gone)
    }
  }, [working, shown])

  const studio = isStudioBridge()
  const visible = studio || annotations.length > 0 || shown !== null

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
      {shown && <AgentPointer pointer={shown} leaving={leaving} />}
    </div>
  )
}
