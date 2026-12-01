import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { StoreProvider } from '@/lib/store'
import { THEME_SCRIPT } from '@/components/ThemeToggle'
import PWARegister from '@/components/PWARegister'
import './globals.css'

export const metadata: Metadata = {
  title: 'Port Sahara Security | Gaborone, Botswana',
  description: 'Private security company in Gaborone, Botswana. Guarding, mobile patrols, alarm response and event security for homes and businesses.',
  applicationName: 'Port Sahara Security',
  appleWebApp: { capable: true, title: 'Port Sahara', statusBarStyle: 'black-translucent' },
  icons: { icon: '/icon.svg', apple: '/pwa-192.png' },
}

export const viewport: Viewport = { colorScheme: 'light dark', themeColor: '#10202f', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        {/* Applies the saved light/dark theme before first paint. Rendered
            through next/script so the runtime does not treat it as a plain
            React script tag (which is never executed on the client). */}
        <Script id="theme-init" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <StoreProvider>{children}</StoreProvider>
        <PWARegister />
      </body>
    </html>
  )
}
