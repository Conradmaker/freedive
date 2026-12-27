export const REPO = 'https://github.com/Conradmaker/freedive'
export const VERSION = '0.10.0'

/** The address the page is published at: for its canonical links, its sitemap and the pictures shared with it. */
export const SITE_URL = new URL('https://freedive.yhg0337.workers.dev')

export const doc = (path: string): string => `${REPO}/blob/main/${path}`
