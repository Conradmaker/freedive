import type { MetadataRoute } from 'next'

// Without a server it is written once, when the page is built.
export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Freedive',
    short_name: 'Freedive',
    start_url: '/',
    display: 'browser',
    background_color: '#ffffff',
    theme_color: '#9fd3ff',
    icons: [
      { src: '/icon.svg', type: 'image/svg+xml', sizes: 'any' },
      { src: '/apple-icon.png', type: 'image/png', sizes: '180x180' }
    ]
  }
}
