import { useEffect, useRef, useState } from 'react'

const BARS = 16

/** affectUI Voice Capture's well, at the panel's width: about five seconds. */
export const WIDE_BARS = 58

/**
 * affectUI Chat Composer dictation trace: the last 16 mic levels as thin blue
 * bars, newest on the right, so you can see Freedive hearing you. `wide` is its Voice Capture:
 * ink bars over the whole line, fading out to the left.
 */
export function VoiceTrace({ level, wide = false }: { level: number; wide?: boolean }): React.JSX.Element {
  const [levels, setLevels] = useState<number[]>(() => Array<number>(wide ? WIDE_BARS : BARS).fill(0))
  const levelRef = useRef(level)
  levelRef.current = level

  useEffect(() => {
    const timer = setInterval(() => setLevels((prev) => [...prev.slice(1), levelRef.current]), 90)
    return () => clearInterval(timer)
  }, [])

  return (
    <span className={wide ? 'voice-trace is-wide' : 'voice-trace'} aria-hidden="true" data-testid="voice-trace">
      {levels.map((value, index) => (
        // Square root keeps quiet speech visible; a peak of 1 fills the lane (16px, or 28px over the whole line).
        <span key={index} style={{ height: `${2.4 + Math.sqrt(Math.min(1, value)) * (wide ? 25.6 : 13.6)}px` }} />
      ))}
    </span>
  )
}
