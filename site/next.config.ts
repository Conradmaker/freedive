import { join } from 'node:path'
import type { NextConfig } from 'next'
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants'
import { SMALL, WIDE } from './src/lib/picture.ts'
import { REPO } from './src/lib/site.ts'

/** The repository: the page's styles read the app's tokens.css and buddy.css from there. */
const repository = join(import.meta.dirname, '..')

const config: NextConfig = {
  reactStrictMode: true,
  // The repository has its own AGENTS.md.
  agentRules: false,
  turbopack: { root: repository },
  images: { loader: 'custom', loaderFile: './src/lib/picture.ts', deviceSizes: [SMALL, WIDE] },
  experimental: { globalNotFound: true, agentUpgrade: false }
}

/** Built, the page is files only (out/), and worker/index.ts answers what is no file. While developing there is no Worker. */
const withoutWorker: NextConfig = {
  rewrites: async () => [{ source: '/', destination: '/en' }],
  redirects: async () => [{ source: '/download/:system', destination: `${REPO}/releases/latest`, permanent: false }]
}

export default (phase: string): NextConfig => ({ ...config, ...(phase === PHASE_DEVELOPMENT_SERVER ? withoutWorker : { output: 'export' }) })
