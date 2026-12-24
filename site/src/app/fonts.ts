import localFont from 'next/font/local'

/** The app's own Inter, served from here. Korean, Japanese, Chinese and Hindi use the system's fonts, as the app does. */
export const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-inter',
  weight: '100 900',
  display: 'swap',
  adjustFontFallback: false
})
