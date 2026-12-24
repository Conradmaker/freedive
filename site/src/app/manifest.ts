import type { MetadataRoute } from 'next'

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
