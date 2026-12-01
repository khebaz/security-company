'use client'
import { useEffect, useRef, useState } from 'react'
import { ShieldCheck } from 'lucide-react'

export type StatItem = { value: string; label: string }

/** "24/7 | Control room on the phones" — numbers count up when scrolled into view.
 *  The final values are what renders by default, so the band is correct even
 *  without JS (server render) or when rAF is throttled; animation is pure bonus. */
export default function StatsBand({ items }: { items: StatItem[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  const [done, setDone] = useState(false)
  const [ticks, setTicks] = useState(items.map(() => 0))

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(es => { if (es[0]?.isIntersecting) { setShown(true); io.disconnect() } }, { threshold: 0.35 })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!shown) return
    const start = performance.now()
    const DUR = 1100
    let raf = 0
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / DUR)
      const ease = 1 - Math.pow(1 - p, 3)
      setTicks(items.map(it => {
        const m = it.value.match(/^[\d.]+/)
        return m ? Number(m[0]) * ease : 0
      }))
      if (p < 1) raf = requestAnimationFrame(step)
      else setDone(true)
    }
    raf = requestAnimationFrame(step)
    // rAF is throttled or absent in some environments — snap to the real figure.
    const fallback = window.setTimeout(() => setDone(true), DUR + 600)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(fallback) }
  }, [shown, items])

  const render = (it: StatItem, i: number) => {
    let shownVal = it.value
    if (shown && !done) {
      const m = it.value.match(/^([\d.]+)(.*)$/)
      if (m) {
        const decimals = m[1].includes('.') ? m[1].split('.')[1]?.length || 0 : 0
        shownVal = ticks[i].toFixed(decimals) + m[2]
      }
    }
    return (
      <div className="stats-item" key={it.label + i}>
        <b>{shownVal}</b>
        <span>{it.label}</span>
      </div>
    )
  }

  if (items.length === 0) return null
  return (
    <div className="stats-strip" ref={ref}>
      <div className="wrap stats-band" aria-label="Company facts">
        {items.map(render)}
        <div className="stats-cred"><ShieldCheck size={20} /><span>Registered &amp; licensed in Botswana · vetted, uniformed officers</span></div>
      </div>
    </div>
  )
}
