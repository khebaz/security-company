import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Port Sahara Security',
    short_name: 'Port Sahara',
    description: 'Port Sahara Security — website, guard portal and admin portal.',
    id: '/',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: '#182b24',
    background_color: '#182b24',
    icons: [
      { src: '/pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Guard Portal', url: '/guard/login' },
      { name: 'Admin Portal', url: '/portal/login' },
    ],
  }
}
