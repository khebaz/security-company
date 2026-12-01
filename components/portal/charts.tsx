'use client'
import type { ReactNode } from 'react'

export type Seg = { label: string; value: number; color: string }

const V = 100

export function Donut({ segments, thickness = 13, center, sub, gap = 1.4, ariaLabel }: {
  segments: Seg[]
  thickness?: number
  center?: ReactNode
  sub?: ReactNode
  gap?: number
  ariaLabel?: string
}) {
  const r = (V - thickness) / 2
  const c = 2 * Math.PI * r
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0)
  let acc = 0
  return (
    <div className="donut">
      <svg viewBox={`0 0 ${V} ${V}`} role="img" aria-label={ariaLabel || segments.map(s => `${s.label} ${s.value}`).join(', ')}>
        <circle cx={V / 2} cy={V / 2} r={r} fill="none" stroke="var(--muted-bg)" strokeWidth={thickness} />
        {total > 0 && segments.map((seg, i) => {
          const frac = Math.max(0, seg.value) / total
          const len = Math.max(0.001, frac * c - gap)
          const el = (
            <circle key={i} cx={V / 2} cy={V / 2} r={r} fill="none" stroke={seg.color} strokeWidth={thickness}
              strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-acc} strokeLinecap="butt"
              transform={`rotate(-90 ${V / 2} ${V / 2})`}>
              <title>{`${seg.label}: ${seg.value}`}</title>
            </circle>
          )
          acc += frac * c
          return el
        })}
      </svg>
      {(center != null || sub != null) && (
        <div className="donut-center">{center != null && <b>{center}</b>}{sub != null && <small>{sub}</small>}</div>
      )}
    </div>
  )
}

export function StatRing({ value, label, note, pct, color, icon, href }: {
  value: string | number
  label: string
  note: string
  pct: number
  color: string
  icon: ReactNode
  href: string
}) {
  const p = Math.max(0, Math.min(100, Math.round((Number.isFinite(pct) ? pct : 0) * 100)))
  return (
    <a href={href} className="stat-ring" style={{ borderTopColor: color }}>
      <div className="stat-ring-top">
        <strong>{label}</strong>
        <span className="stat-ring-ico" style={{ color }}>{icon}</span>
      </div>
      <b>{value}</b>
      <i className="stat-ring-bar"><i style={{ width: `${p}%`, background: color }} /></i>
      <small>{note}</small>
    </a>
  )
}
