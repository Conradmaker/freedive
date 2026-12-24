import type { CSSProperties } from 'react'

/** One period of a swell, 600 wide, so that two copies side by side have no seam. */
const CREST = 'C60 10 120 8 180 18S300 40 390 34 540 38 600 24'

/** Thin lines of light moving over the water. */
export function Swell(): React.JSX.Element {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <svg key={i} className="swell" style={{ '--n': i } as CSSProperties} viewBox="0 0 2400 48" preserveAspectRatio="none">
          {[0, 600, 1200, 1800].map((x) => (
            <path key={x} d={`M0 24${CREST}`} transform={`translate(${x} 0)`} />
          ))}
        </svg>
      ))}
    </>
  )
}

/** The surface itself: filled, moving at two paces. */
export function Surface(): React.JSX.Element {
  return (
    <>
      {[0, 1].map((i) => (
        <svg key={i} className="surface" data-back={i === 0 ? '' : undefined} viewBox="0 0 2400 60" preserveAspectRatio="none">
          {[0, 600, 1200, 1800].map((x) => (
            <path key={x} d={`M0 24${CREST}L601 24V61H0Z`} transform={`translate(${x} 0)`} />
          ))}
        </svg>
      ))}
    </>
  )
}

export function Bubbles({ count = 12 }: { count?: number }): React.JSX.Element {
  return (
    <span className="bubbles">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          className="bubble"
          style={
            {
              '--x': `${(i * 37 + 7) % 97}%`,
              '--s': `${5 + ((i * 29) % 14)}px`,
              '--t': `${11 + ((i * 17) % 12)}s`,
              '--w': `${-((i * 23) % 19)}s`,
              '--sway': `${((i * 31) % 40) - 20}px`
            } as CSSProperties
          }
        />
      ))}
    </span>
  )
}
