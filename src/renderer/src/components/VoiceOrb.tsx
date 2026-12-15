import type { SessionPhase } from '@shared/events'
import { useEffect, useRef } from 'react'

interface Particle {
  x: number
  y: number
  z: number
  ringAngle: number
  ringRadius: number
  ringZ: number
  phase: number
  size: number
}

function fibonacciSphere(count: number): Particle[] {
  const particles: Particle[] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i += 1) {
    const y = 1 - (i / Math.max(1, count - 1)) * 2
    const radius = Math.sqrt(Math.max(0, 1 - y * y))
    const theta = golden * i
    const ringAngle = (i / count) * Math.PI * 2
    const ringBand = Math.floor(i / 24)
    particles.push({
      x: Math.cos(theta) * radius,
      y,
      z: Math.sin(theta) * radius,
      ringAngle,
      ringRadius: 0.78 + (ringBand % 3) * 0.11,
      ringZ: (ringBand - 3) * 0.1,
      phase: Math.random() * Math.PI * 2,
      size: 0.85 + Math.random() * 0.9
    })
  }
  return particles
}

const PARTICLES = fibonacciSphere(260)

const STATE_SPEED: Record<SessionPhase, number> = {
  idle: 0.12,
  listening: 0.35,
  transcribing: 0.7,
  thinking: 2.4,
  acting: 1.8,
  awaiting_approval: 0.3,
  paused: 0.02,
  speaking: 0.9,
  done: 0.2,
  error: 0.08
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
    const context = canvas.getContext('2d')
    if (!context) return
    // Stop rAF while hidden (tab/window hidden) to save CPU (R2).
    let visible = typeof document === 'undefined' ? true : !document.hidden
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1)
    canvas.width = Math.round(size * dpr)
    canvas.height = Math.round(size * dpr)
    context.scale(dpr, dpr)
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let frame = 0
    let rotation = 0
    let blend = 0
    let lastTime = performance.now()
    let smoothedLevel = 0

    const draw = (time: number): void => {
      const dt = Math.min(0.05, (time - lastTime) / 1000)
      lastTime = time
      const currentState = stateRef.current
      const targetLevel = Math.max(0, Math.min(1, levelRef.current))
      smoothedLevel += (targetLevel - smoothedLevel) * Math.min(1, dt * 12)
      const speed = STATE_SPEED[currentState] ?? 0.2
      if (!reduced) rotation += dt * speed
      const t = reduced ? 0 : time / 1000

      const thinking = currentState === 'thinking' || currentState === 'acting'
      blend += ((thinking ? 1 : 0) - blend) * (reduced ? 1 : Math.min(1, dt * 5))

      context.clearRect(0, 0, size, size)
      const cx = size / 2
      const cy = size / 2
      const unit = size * 0.34

      // Soft azure glow behind the cloud.
      const listening = currentState === 'listening'
      const glowRadius = size * (0.46 + smoothedLevel * 0.08)
      const glow = context.createRadialGradient(cx, cy, size * 0.05, cx, cy, glowRadius)
      const glowAlpha = 0.1 + (listening ? 0.12 + smoothedLevel * 0.14 : 0.02) + (thinking ? 0.08 : 0)
      glow.addColorStop(0, `rgba(1, 144, 254, ${glowAlpha.toFixed(3)})`)
      glow.addColorStop(0.6, `rgba(1, 144, 254, ${(glowAlpha * 0.45).toFixed(3)})`)
      glow.addColorStop(1, 'rgba(1, 144, 254, 0)')
      context.fillStyle = glow
      context.fillRect(0, 0, size, size)

      const breath = 1 + (reduced ? 0 : 0.028 * Math.sin(t * 1.3))
      const expand = listening ? 1 + smoothedLevel * 0.22 : 1
      const speaking = currentState === 'speaking'
      const paused = currentState === 'paused'

      const cosY = Math.cos(rotation)
      const sinY = Math.sin(rotation)
      const cosX = Math.cos(rotation * 0.42)
      const sinX = Math.sin(rotation * 0.42)

      const projected: Array<{ x: number; y: number; z: number; size: number; alpha: number }> = []

      for (const particle of PARTICLES) {
        let px = particle.x
        let py = particle.y
        let pz = particle.z

        if (blend > 0.001) {
          const ringX = Math.cos(particle.ringAngle + rotation * 0.8) * particle.ringRadius
          const ringY = Math.sin(particle.ringAngle + rotation * 0.8) * particle.ringRadius
          const ringZ = particle.ringZ
          px = px * (1 - blend) + ringX * blend
          py = py * (1 - blend) + ringY * blend
          pz = pz * (1 - blend) + ringZ * blend
        }

        // rotate Y then X
        const x1 = px * cosY - pz * sinY
        const z1 = px * sinY + pz * cosY
        const y1 = py * cosX - z1 * sinX
        const z2 = py * sinX + z1 * cosX

        let radiusScale = breath * expand
        if (speaking) {
          radiusScale *= 1 + 0.07 * Math.sin(particle.phase + t * 5)
        }
        if (blend > 0.001) {
          // flatten the ring's vertical footprint
          radiusScale *= 1
          py *= 0
        }
        const sx = cx + x1 * unit * radiusScale
        const sy = cy + y1 * unit * radiusScale
        const depth = (z2 + 1) / 2
        const alphaBase = paused ? 0.28 : 0.22 + depth * 0.72
        const alpha = Math.min(1, alphaBase * (listening ? 0.85 + smoothedLevel * 0.4 : 1))
        projected.push({
          x: sx,
          y: sy,
          z: z2,
          size: particle.size * (0.85 + depth * 0.65) * Math.max(0.85, size / 220),
          alpha
        })
      }

      projected.sort((a, b) => a.z - b.z)
      for (const dot of projected) {
        context.beginPath()
        context.arc(dot.x, dot.y, dot.size, 0, Math.PI * 2)
        context.fillStyle = `rgba(1, 144, 254, ${dot.alpha.toFixed(3)})`
        context.fill()
      }

      // Thinking ring accent
      if (blend > 0.3) {
        context.beginPath()
        context.arc(cx, cy, unit * 0.24, 0, Math.PI * 2)
        context.strokeStyle = `rgba(1, 144, 254, ${(0.18 * blend).toFixed(3)})`
        context.lineWidth = 1.5
        context.stroke()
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
  }, [size])

  return (
    <canvas
      ref={canvasRef}
      className={className}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  )
}
