import { useEffect, useRef, useState } from 'react'

const BARS = 16

/**
 * affectUI Chat Composer dictation trace: the last 16 mic levels as thin blue
 * bars, newest on the right, so you can see Freedive hearing you.
 */
export function VoiceTrace({ level }: { level: number }): React.JSX.Element {
  const [levels, setLevels] = useState<number[]>(() => Array<number>(BARS).fill(0))
  const levelRef = useRef(level)
  levelRef.current = level

  useEffect(() => {
    const timer = setInterval(() => setLevels((prev) => [...prev.slice(1), levelRef.current]), 90)
    return () => clearInterval(timer)
  }, [])

  return (
    <span className="voice-trace" aria-hidden="true" data-testid="voice-trace">
      {levels.map((value, index) => (
        // Square root keeps quiet speech visible; a peak of 1 fills the 16px lane.
        <span key={index} style={{ height: `${2.4 + Math.sqrt(Math.min(1, value)) * 13.6}px` }} />
      ))}
    </span>
  )
}
