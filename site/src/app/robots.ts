import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

// Without a server it is written once, when the page is built.
export const dynamic = 'force-static'

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: '/' }, sitemap: new URL('/sitemap.xml', SITE_URL).href }
}
