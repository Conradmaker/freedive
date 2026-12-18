import { useEffect, useState } from 'react'
import { useAppStore } from '../store/app-store'

/**
 * Session time for the header and the Inspector: from the start to now while it runs, to the last event once it
 * ends. It re-renders when the shown second changes, so every clock on screen reads the same.
 */
export function useElapsedMs(): number | undefined {
  const phase = useAppStore((state) => state.phase)
  const timeline = useAppStore((state) => state.timeline)
  const egress = useAppStore((state) => state.egress)
  const [, tick] = useState(0)
  const active = phase !== 'idle' && phase !== 'done' && phase !== 'error'
  const first = timeline.find((entry) => entry.kind !== 'annotation')
  const last = timeline[timeline.length - 1]
  const startAt = egress?.startedAt ?? first?.at
  const endAt = !active && last && 'at' in last ? last.at : Date.now()
  const elapsed = startAt === undefined ? undefined : Math.max(0, endAt - startAt)

  useEffect(() => {
    if (!active || elapsed === undefined) return
    const timer = setTimeout(() => tick((count) => count + 1), 1000 - (elapsed % 1000))
    return () => clearTimeout(timer)
  })

  return elapsed
}
