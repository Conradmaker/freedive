/** The app's pictures come as wide as they were taken, and smaller (scripts/pictures.mjs makes those when the page is built). */
export const WIDE = 2160
/** Enough for the widest phone: 92% of 440 px, at three dots a pixel. */
export const SMALL = 1240

export const small = (src: string): string => src.replace(/\.webp$/, `-${SMALL}.webp`)

/** next/image asks this for each width (next.config.ts). */
export default function picture({ src, width }: { src: string; width: number }): string {
  if (process.env.NODE_ENV === 'development') return `${src}?w=${width}`
  return width > SMALL ? src : small(src)
}
