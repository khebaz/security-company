'use client'
import { useEffect, useState } from 'react'

const FALLBACK = '/placeholder.jpg'

export default function HeroBackdrop({ images }: { images: string[] }) {
  const [i, setI] = useState(0)
  const n = images.length
  useEffect(() => {
    if (n < 2) return
    const t = window.setInterval(() => setI(v => (v + 1) % n), 6000)
    return () => window.clearInterval(t)
  }, [n])
  if (n === 0) return null
  return (
    <div className="hero-bg" aria-hidden="true">
      {images.map((src, k) => (
        // eslint-disable-next-line
        <img
          key={src + k}
          src={src}
          alt=""
          className={k === i ? 'is-active' : ''}
          onError={e => { const el = e.currentTarget; if (el.src.indexOf(FALLBACK) === -1) el.src = FALLBACK }}
        />
      ))}
    </div>
  )
}
