'use client'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

export type Slide = { id?: string; image: string; title: string; text?: string }

const FALLBACK = '/placeholder.jpg'

export default function GuardsSlideshow({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = slides.length
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => { setI(v => (v >= count ? 0 : v)) }, [count])

  useEffect(() => {
    if (paused || count < 2) return
    timer.current = window.setInterval(() => setI(v => (v + 1) % count), 5000)
    return () => window.clearInterval(timer.current)
  }, [paused, count])

  if (count === 0) return null

  const go = (d: number) => setI(v => (v + d + count) % count)

  return (
    <div
      className="slideshow"
      role="region"
      aria-roledescription="carousel"
      aria-label="Photos of our guards at work"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={e => { if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1) }}
      tabIndex={0}
    >
      <div className="ss-track">
        {slides.map((s, n) => (
          <figure className={`ss-slide ${n === i ? 'is-active' : ''}`} key={s.id ?? n} aria-hidden={n !== i}>
            {/* eslint-disable-next-line */}
            <img src={s.image} alt={s.title} loading={n === 0 ? 'eager' : 'lazy'} onError={e => { const el = e.currentTarget; if (el.src.indexOf(FALLBACK) === -1) el.src = FALLBACK }} />
            <figcaption>
              <strong>{s.title}</strong>
              {s.text ? <span>{s.text}</span> : null}
            </figcaption>
          </figure>
        ))}
      </div>

      {count > 1 && (
        <>
          <button type="button" className="ss-arrow prev" onClick={() => go(-1)} aria-label="Previous photo"><ChevronLeft size={22} /></button>
          <button type="button" className="ss-arrow next" onClick={() => go(1)} aria-label="Next photo"><ChevronRight size={22} /></button>
          <div className="ss-dots" role="tablist" aria-label="Choose photo">
            {slides.map((s, n) => (
              <button type="button" key={s.id ?? n} className={`ss-dot ${n === i ? 'is-active' : ''}`} onClick={() => setI(n)} role="tab" aria-selected={n === i} aria-label={`Photo ${n + 1} of ${count}`} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
