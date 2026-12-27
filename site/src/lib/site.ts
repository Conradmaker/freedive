export const REPO = 'https://github.com/Conradmaker/freedive'
export const VERSION = '0.10.0'

/** Set NEXT_PUBLIC_SITE_URL to the address the page is published at; Vercel's own is used without it. */
export const SITE_URL = new URL(
  process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:4180')
)

export const doc = (path: string): string => `${REPO}/blob/main/${path}`
