'use client'
import { useEffect } from 'react'

/** Registers the PWA service worker (installability + offline shell). */
export default function PWARegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const t = window.setTimeout(() => { navigator.serviceWorker.register('/sw.js').catch(() => {}) }, 2500)
    return () => window.clearTimeout(t)
  }, [])
  return null
}
