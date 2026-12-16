import { useId, type SVGProps } from 'react'
import './brand.css'

/**
 * Brand marks derived from the provided Freedive logo SVGs (TASK-29).
 * Geometry lives on a 48×48 grid; see resources/brand/*.svg for the masters.
 */

/** 48-grid symbol: center (24,24), outer R 19, inner r 11, 8u stroke, 180° symmetric caps. */
export const BRAND_SYMBOL_PATHS = [
  'M5 24A19 19 0 0 1 8.508 13H18V14.78A11 11 0 0 0 24 35V43A19 19 0 0 1 5 24Z',
  'M43 24A19 19 0 0 1 39.492 35H30V33.22A11 11 0 0 0 24 13V5A19 19 0 0 1 43 24Z'
] as const

/** Symbol inside the 48-grid app tile: scaled to 79.17% (outer R 15.042, inner r 8.708). */
const TILE_SYMBOL_PATHS = [
  'M8.958 24A15.042 15.042 0 0 1 11.736 15.292H19.25V16.701A8.708 8.708 0 0 0 24 32.708V39.042A15.042 15.042 0 0 1 8.958 24Z',
  'M39.042 24A15.042 15.042 0 0 1 36.264 32.708H28.75V31.299A8.708 8.708 0 0 0 24 15.292V8.958A15.042 15.042 0 0 1 39.042 24Z'
] as const

const WORDMARK_PATH =
  'M59.392 26.932H50.688V36.5H46.592V13.108H61.056V16.884H50.688V23.252H59.392V26.932ZM72.4835 20.628V24.244H71.0435C68.2275 24.244 66.4675 25.748 66.4675 28.82V36.5H62.5635V20.724H66.2435L66.4675 23.028C67.1395 21.46 68.6435 20.404 70.7555 20.404C71.2995 20.404 71.8435 20.468 72.4835 20.628ZM81.0267 36.916C76.3228 36.916 73.0267 33.492 73.0267 28.596C73.0267 23.636 76.2588 20.212 80.8988 20.212C85.6348 20.212 88.6427 23.38 88.6427 28.308V29.492L76.7388 29.524C77.0267 32.308 78.4987 33.716 81.0908 33.716C83.2347 33.716 84.6427 32.884 85.0908 31.38H88.7067C88.0348 34.836 85.1548 36.916 81.0267 36.916ZM80.9307 23.412C78.6268 23.412 77.2188 24.66 76.8348 27.028H84.7708C84.7708 24.852 83.2668 23.412 80.9307 23.412ZM98.1993 36.916C93.4953 36.916 90.1993 33.492 90.1993 28.596C90.1993 23.636 93.4313 20.212 98.0713 20.212C102.807 20.212 105.815 23.38 105.815 28.308V29.492L93.9113 29.524C94.1993 32.308 95.6713 33.716 98.2633 33.716C100.407 33.716 101.815 32.884 102.263 31.38H105.879C105.207 34.836 102.327 36.916 98.1993 36.916ZM98.1033 23.412C95.7993 23.412 94.3913 24.66 94.0073 27.028H101.943C101.943 24.852 100.439 23.412 98.1033 23.412ZM114.796 36.916C110.22 36.916 107.372 33.556 107.372 28.66C107.372 23.732 110.252 20.212 115.02 20.212C117.228 20.212 119.18 21.14 120.172 22.708V12.692H124.044V36.5H120.46L120.204 34.036C119.244 35.86 117.196 36.916 114.796 36.916ZM115.66 33.332C118.38 33.332 120.14 31.38 120.14 28.532C120.14 25.684 118.38 23.7 115.66 23.7C112.94 23.7 111.276 25.716 111.276 28.532C111.276 31.348 112.94 33.332 115.66 33.332ZM129.424 17.524C128.08 17.524 127.024 16.468 127.024 15.156C127.024 13.844 128.08 12.82 129.424 12.82C130.704 12.82 131.76 13.844 131.76 15.156C131.76 16.468 130.704 17.524 129.424 17.524ZM127.472 36.5V20.692H131.376V36.5H127.472ZM139.25 36.5L132.978 20.692H137.138L139.89 27.956C140.562 29.844 141.106 31.476 141.298 32.34C141.522 31.348 142.098 29.684 142.77 27.956L145.65 20.692H149.682L143.09 36.5H139.25ZM157.577 36.916C152.873 36.916 149.577 33.492 149.577 28.596C149.577 23.636 152.809 20.212 157.449 20.212C162.185 20.212 165.193 23.38 165.193 28.308V29.492L153.289 29.524C153.577 32.308 155.049 33.716 157.641 33.716C159.785 33.716 161.193 32.884 161.641 31.38H165.257C164.585 34.836 161.705 36.916 157.577 36.916ZM157.481 23.412C155.177 23.412 153.769 24.66 153.385 27.028H161.321C161.321 24.852 159.817 23.412 157.481 23.412Z'

const WORDMARK_VIEWBOX = '46.592 12.692 118.665 24.224'
const WORDMARK_ASPECT = 118.665 / 24.224

type BrandSvgProps = Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'children'> & { size?: number }

function brandClass(base: string, className?: string): string {
  return className ? `${base} ${className}` : base
}

/** Monochrome symbol; inherits currentColor. Use at 14–24px in UI, any size on brand surfaces. */
export function BrandMark({ size = 16, className, ...rest }: BrandSvgProps): React.JSX.Element {
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="currentColor"
      focusable="false"
      aria-hidden="true"
      className={brandClass('fd-brand-mark', className)}
      {...rest}
    >
      <path d={BRAND_SYMBOL_PATHS[0]} />
      <path d={BRAND_SYMBOL_PATHS[1]} />
    </svg>
  )
}

/** Rounded-square app tile: ink #0A0D12 surface, sheen, 1u rim, white gradient symbol. */
export function BrandTile({ size = 24, className, ...rest }: BrandSvgProps): React.JSX.Element {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const sheen = `fd-tile-sheen-${uid}`
  const rim = `fd-tile-rim-${uid}`
  const mark = `fd-tile-mark-${uid}`
  return (
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={brandClass('fd-brand-tile', className)}
      {...rest}
    >
      <defs>
        <linearGradient id={sheen} x1="24" y1="0" x2="26" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.12" />
        </linearGradient>
        <linearGradient id={rim} x1="24" y1="0" x2="24" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.18" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={mark} x1="24" y1="8.958" x2="24" y2="39.042" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.8" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0.5" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill="#0A0D12" />
      <rect width="48" height="48" rx="12" fill={`url(#${sheen})`} />
      <rect x="0.5" y="0.5" width="47" height="47" rx="11.5" stroke={`url(#${rim})`} strokeWidth="1" />
      <path d={TILE_SYMBOL_PATHS[0]} fill={`url(#${mark})`} />
      <path d={TILE_SYMBOL_PATHS[1]} fill={`url(#${mark})`} />
    </svg>
  )
}

/** Original "Freedive" wordmark paths, tight viewBox; inherits currentColor. */
export function BrandWordmark({
  height = 16,
  className,
  ...rest
}: Omit<SVGProps<SVGSVGElement>, 'viewBox' | 'children'> & { height?: number }): React.JSX.Element {
  const width = Math.round(height * WORDMARK_ASPECT * 100) / 100
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      width={width}
      height={height}
      role="img"
      aria-label="Freedive"
      fill="currentColor"
      focusable="false"
      className={brandClass('fd-brand-wordmark', className)}
      {...rest}
    >
      <path d={WORDMARK_PATH} />
    </svg>
  )
}

/** Tile + wordmark lockup, with optional trailing content (e.g. version badge). */
export function BrandLockup({
  tileSize = 26,
  wordmarkHeight = 16,
  className,
  children
}: {
  tileSize?: number
  wordmarkHeight?: number
  className?: string
  children?: React.ReactNode
}): React.JSX.Element {
  return (
    <span className={brandClass('fd-brand-lockup', className)}>
      <BrandTile size={tileSize} />
      <BrandWordmark height={wordmarkHeight} />
      {children}
    </span>
  )
}
