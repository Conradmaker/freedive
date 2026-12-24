import { join } from 'node:path'
import type { NextConfig } from 'next'

/** The repository: the page's styles read the app's tokens.css and buddy.css from there. */
const repository = join(import.meta.dirname, '..')

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The repository has its own AGENTS.md.
  agentRules: false,
  turbopack: { root: repository },
  outputFileTracingRoot: repository,
  images: { formats: ['image/avif', 'image/webp'], qualities: [75, 90] },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
      ]
    }
  ],
  experimental: { globalNotFound: true, agentUpgrade: false }
}

export default config
