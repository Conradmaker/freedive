import type { SVGProps } from 'react'

/** The masters are in resources/brand/ of this repository; tests/brand.test.ts compares them. */
export const SYMBOL = [
  'M5 24A19 19 0 0 1 8.508 13H18V14.78A11 11 0 0 0 24 35V43A19 19 0 0 1 5 24Z',
  'M43 24A19 19 0 0 1 39.492 35H30V33.22A11 11 0 0 0 24 13V5A19 19 0 0 1 43 24Z'
] as const

export function Mark({ size = 20, ...rest }: Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="currentColor" aria-hidden="true" {...rest}>
      <path d={SYMBOL[0]} />
      <path d={SYMBOL[1]} />
    </svg>
  )
}

export function Logo(): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-2 text-[17px] font-medium tracking-[-0.03em]">
      <Mark size={22} />
      Freedive
    </span>
  )
}
