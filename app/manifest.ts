import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Security Services Management Suite',
    short_name: 'SSMS',
    description: 'Security Services Management Suite (SSMS) — guard portal, site monitoring, rosters, payroll and invoicing for security companies.',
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
      { name: 'Subscription Portal', url: '/subscribe' },
    ],
  }
}
