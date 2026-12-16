import type { SessionPhase } from '@shared/events'
import { useEffect, useRef } from 'react'

interface OrbPalette {
  core: string
  mid: string
  ring: string
  glow: string
}

const PALETTES: Record<'azure' | 'amber' | 'danger' | 'neutral', OrbPalette> = {
  azure: { core: '#60b8ff', mid: '#0190fe', ring: 'rgba(1, 144, 254, 0.72)', glow: 'rgba(1, 144, 254, 0.34)' },
  amber: { core: '#fbbf24', mid: '#d97706', ring: 'rgba(245, 158, 11, 0.72)', glow: 'rgba(245, 158, 11, 0.28)' },
  danger: { core: '#f87171', mid: '#dc2626', ring: 'rgba(239, 68, 68, 0.72)', glow: 'rgba(239, 68, 68, 0.28)' },
  neutral: { core: '#94a3b8', mid: '#475569', ring: 'rgba(148, 163, 184, 0.55)', glow: 'rgba(100, 116, 139, 0.2)' }
}

function paletteFor(phase: SessionPhase): OrbPalette {
  if (phase === 'error') return PALETTES.danger
  if (phase === 'awaiting_approval' || phase === 'paused') return PALETTES.amber
  if (phase === 'idle' || phase === 'done') return PALETTES.neutral
  return PALETTES.azure
}

function isReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset['motion'] === 'reduced') {
    return true
  }
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function VoiceOrb({
  state,
  level = 0,
  size = 220,
  className
}: {
  state: SessionPhase
  level?: number
  size?: number
  className?: string
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const stateRef = useRef(state)
  const levelRef = useRef(level)
  stateRef.current = state
  levelRef.current = level

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let visible = typeof document === 'undefined' ? true : !document.hidden
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    let frame = 0
    let phaseAngle = 0
    let smoothedLevel = 0
    let lastTime = performance.now()

    const draw = (time: number): void => {
      const reduced = isReducedMotion()
      const dt = Math.min(0.05, Math.max(0, (time - lastTime) / 1000))
      lastTime = time

      const currentState = stateRef.current
      const palette = paletteFor(currentState)
      const targetLevel = Math.max(0, Math.min(1, levelRef.current))
      smoothedLevel += (targetLevel - smoothedLevel) * Math.min(1, dt * 14)

      const spinning = currentState === 'thinking' || currentState === 'acting' || currentState === 'transcribing'
      const listening = currentState === 'listening'
      const speaking = currentState === 'speaking'
      const speed = spinning ? 2.6 : speaking ? 1.5 : listening ? 0.9 : 0.35
      if (!reduced) phaseAngle += dt * speed

      ctx.clearRect(0, 0, size, size)
      const cx = size / 2
      const cy = size / 2
      const baseR = size * 0.31
      const breath = reduced ? 1 : 1 + 0.035 * Math.sin(phaseAngle * 1.4)
      const voiceBoost = listening ? 1 + smoothedLevel * 0.16 : speaking ? 1 + (reduced ? 0 : 0.07 * Math.abs(Math.sin(phaseAngle * 3))) : 1
      const orbR = baseR * breath * voiceBoost

      // Soft ambient halo
      const haloR = size * (0.46 + (listening ? smoothedLevel * 0.05 : 0))
      const halo = ctx.createRadialGradient(cx, cy, orbR * 0.4, cx, cy, haloR)
      halo.addColorStop(0, palette.glow)
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, size, size)

      // Fluid luminous sphere with subtle off-center highlight
      const lightX = cx - orbR * (0.28 * Math.cos(phaseAngle * 0.6))
      const lightY = cy - orbR * (0.28 + 0.14 * Math.sin(phaseAngle * 0.6))
      const grad = ctx.createRadialGradient(lightX, lightY, orbR * 0.08, cx, cy, orbR)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(0.28, palette.core)
      grad.addColorStop(0.82, palette.mid)
      grad.addColorStop(1, 'rgba(0, 0, 0, 0.25)')

      ctx.beginPath()
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2)
      ctx.fillStyle = grad
      ctx.fill()

      // Crisp specular rim
      ctx.beginPath()
      ctx.arc(cx, cy, orbR, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)'
      ctx.lineWidth = Math.max(0.75, size * 0.025)
      ctx.stroke()

      // Active orbital arc (thinking/acting) or audio-reactive ring (listening/speaking)
      if (spinning) {
        const ringR = orbR + Math.max(2.5, size * 0.09)
        ctx.lineCap = 'round'
        ctx.lineWidth = Math.max(1.5, size * 0.055)
        ctx.strokeStyle = palette.ring
        ctx.beginPath()
        ctx.arc(cx, cy, ringR, phaseAngle, phaseAngle + Math.PI * 0.72)
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(cx, cy, ringR, phaseAngle + Math.PI, phaseAngle + Math.PI * 1.45)
        ctx.stroke()
      } else if (listening || speaking) {
        const ringR = orbR + Math.max(2, size * 0.07) + smoothedLevel * (size * 0.07)
        ctx.beginPath()
        ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
        ctx.strokeStyle = palette.ring
        ctx.lineWidth = Math.max(1, size * 0.035)
        ctx.stroke()
      }

      if (!reduced && visible) {
        frame = requestAnimationFrame(draw)
      }
    }

    frame = requestAnimationFrame(draw)
    const onVis = (): void => {
      const hidden = typeof document !== 'undefined' && document.hidden
      if (hidden) {
        visible = false
        cancelAnimationFrame(frame)
      } else if (!visible) {
        visible = true
        lastTime = performance.now()
        frame = requestAnimationFrame(draw)
      }
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
    return () => {
      cancelAnimationFrame(frame)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
    }
  }, [size, state])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}
