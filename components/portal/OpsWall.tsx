'use client'
import { useMemo } from 'react'
import Link from 'next/link'
import { useStore } from '@/lib/store'

const ini = (n: string) => n.split(' ').filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase()

function shortDate(v: string) {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return String(v)
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
}

export default function OpsWall() {
  const { data, session } = useStore()

  const m = useMemo(() => {
    const staff = (data.staff || []) as Record<string, string | number>[]
    const dep = (data.deployment || []) as Record<string, string | number>[]
    const sites = (data.sites || []) as Record<string, string | number>[]
    const inc = (data.incidents || []) as Record<string, string | number>[]
    const att = (data.attendance || []) as Record<string, string | number>[]
    const audit = (data.audit || []) as Record<string, string | number>[]
    const leave = (data.leave || []) as Record<string, string | number>[]

    const onPost = dep.filter(d => d.status === 'Deployed')
    const relief = dep.filter(d => d.status === 'Standby')
    const deployedNames = new Set(dep.map(d => String(d.guard)))
    const off = staff.filter(s => !deployedNames.has(String(s.name)))

    // coverage by site (relative to busiest site)
    const bySite = new Map<string, number>()
    for (const d of dep) {
      const s = String(d.site || '').trim()
      if (!s) continue
      bySite.set(s, (bySite.get(s) || 0) + 1)
    }
    const coverage = [...bySite.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n)
    const maxCov = coverage.length ? Math.max(...coverage.map(c => c.n)) : 1

    // incidents, newest first
    const incidents = [...inc]
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, 4)

    // attendance — most recent date that has records
    const attDate = att.map(a => String(a.date)).sort().reverse()[0] || ''
    const today = att.filter(a => String(a.date) === attDate)
    const present = today.filter(a => a.status === 'Present').length
    const late = today.filter(a => a.status === 'Late').length
    const absent = today.filter(a => a.status === 'Absent').length
    const attTotal = present + late + absent
    const pct = attTotal ? Math.round((present / attTotal) * 100) : 0

    const coveredSites = new Set<string>()
    for (const d of dep) if (d.site) coveredSites.add(String(d.site))
    for (const s of sites) if (s.name) coveredSites.add(String(s.name))

    const activeStaff = staff.filter(s => s.status === 'Active').length
    const openIncidents = inc.filter(i => i.status === 'Open' || i.status === 'Investigating').length
    const pendingLeave = leave.filter(l => l.status === 'Pending').length
    const pendingConfirms = att.filter(a => a.state === 'Confirmed').length

    // combined operational activity feed (what used to sit in the ribbon)
    const activity: { title: string; sub: string; date: string; cls: string }[] = []
    for (const i of inc) activity.push({
      title: `${i.ref} ${i.title}`,
      sub: `${i.site || '—'}${i.reportedBy ? ` · ${i.reportedBy}` : ''} · ${i.status}`,
      date: String(i.date || ''),
      cls: i.severity === 'Critical' || i.severity === 'High' ? 'hi' : i.severity === 'Medium' ? 'mid' : 'lo',
    })
    for (const d of dep) activity.push({
      title: String(d.guard),
      sub: `${d.status}${d.site ? ` at ${d.site}` : ''}${d.shiftPattern ? ` · ${d.shiftPattern}` : ''}`,
      date: String(d.from || ''),
      cls: 'dep',
    })
    for (const l of leave.filter(x => x.status === 'Pending')) activity.push({
      title: String(l.guard),
      sub: `${l.type} leave · pending`,
      date: String(l.from || ''),
      cls: 'lea',
    })
    activity.sort((a, b) => b.date.localeCompare(a.date))
    const feed = activity.slice(0, 6)

    return {
      staff, onPost, relief, off, coverage, maxCov, incidents, present, late, absent, attTotal, pct,
      coveredSites: coveredSites.size, activeStaff, openIncidents, pendingLeave, pendingConfirms, audit, feed, hasAtt: attTotal > 0,
    }
  }, [data])

  const date = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const deployed = m.onPost.length
  const strength = m.staff.length
  const coveragePct = strength ? Math.round((deployed / strength) * 100) : 0

  return (
    <div className="ow-wrap">
      <div className="ow-stack">
        <section className="ow-panel ow-hero">
          <svg className="ow-dune" width="250" height="66" viewBox="0 0 260 70" fill="none">
            <circle cx="212" cy="26" r="15" fill="#9fb0ba" opacity=".6" />
            <path d="M0 62 C 50 40 96 62 140 50 S 220 34 260 52" stroke="#5d707c" strokeWidth="2" opacity=".5" />
            <path d="M0 68 C 60 52 110 70 160 60 S 230 48 260 62" stroke="#3d4b55" strokeWidth="1.5" opacity=".4" />
          </svg>
          <div className="ow-hd">
            <div>
              <h2 className="slab">{session?.role === 'Control Room' ? 'Control Room · Live Ops' : `${session?.name || 'Operations'}`}</h2>
              <div className="sub">{date} · {session?.role || 'Operations'} · {m.coveredSites} sites on the board</div>
            </div>
            <div className="badge">
              <div className="big mono">{deployed}<span style={{ color: 'var(--muted)', fontSize: 22 }}>/{strength}</span></div>
              <div className="cap">officers deployed</div>
            </div>
          </div>
          <div className="ow-gauge"><i style={{ width: `${coveragePct}%` }} /></div>
          <div className="ow-gauge-x">
            <span>{coveragePct}% of staff on post</span>
            <span>{m.relief.length} on standby · {m.off.length} not deployed</span>
          </div>

          <div className="ow-board">
            <div className="ow-col on">
              <div className="ow-ch"><span className="t">On post</span><span className="n mono">{m.onPost.length}</span></div>
              <div className="ow-chips">
                {m.onPost.slice(0, 11).map((d, i) => <span className="ow-chip" key={i}>{ini(String(d.guard))}</span>)}
                {m.onPost.length > 11 && <span className="ow-chip more">+{m.onPost.length - 11}</span>}
                {m.onPost.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>No deployments recorded.</span>}
              </div>
            </div>
            <div className="ow-col rel">
              <div className="ow-ch"><span className="t">Standby</span><span className="n mono">{m.relief.length}</span></div>
              <div className="ow-chips">
                {m.relief.slice(0, 11).map((d, i) => <span className="ow-chip" key={i}>{ini(String(d.guard))}</span>)}
                {m.relief.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>None.</span>}
              </div>
            </div>
            <div className="ow-col off">
              <div className="ow-ch"><span className="t">Not deployed</span><span className="n mono">{m.off.length}</span></div>
              <div className="ow-chips">
                {m.off.slice(0, 11).map((s, i) => <span className="ow-chip" key={i}>{ini(String(s.name))}</span>)}
                {m.off.length > 11 && <span className="ow-chip more">+{m.off.length - 11}</span>}
                {m.off.length === 0 && <span className="ow-empty" style={{ padding: 0 }}>All staff deployed.</span>}
              </div>
            </div>
          </div>
        </section>

        <section className="ow-panel">
          <div className="ow-ph"><h3 className="slab">Coverage by site</h3><Link className="r" href="/portal/sites">All sites →</Link></div>
          <div className="ow-rule" />
          <div className="ow-cov">
            {m.coverage.length === 0 && <div className="ow-empty">No guards assigned to sites yet.</div>}
            {m.coverage.map(c => (
              <div className="ow-crow" key={c.name}>
                <span className="nm">{c.name}</span>
                <div className="track"><i style={{ width: `${Math.round((c.n / m.maxCov) * 100)}%` }} /></div>
                <span className="pc">{c.n} {c.n === 1 ? 'guard' : 'guards'}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="ow-stack">
        <section className="ow-panel">
          <div className="ow-ph"><h3 className="slab">Latest activity</h3><Link className="r" href="/portal/incidents">{m.openIncidents} open →</Link></div>
          <div className="ow-rule" />
          <div className="ow-feed">
            {m.feed.length === 0 && <div className="ow-empty">No activity yet.</div>}
            {m.feed.map((a, idx) => (
              <div className={`ow-fi ${a.cls}`} key={idx}>
                <div>
                  <div className="ti">{a.title}</div>
                  <div className="su">{a.sub}</div>
                </div>
                <div className="tm">{a.date ? shortDate(a.date) : ''}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="ow-panel">
          <div className="ow-ph"><h3 className="slab">Attendance</h3><span className="r">{m.hasAtt ? 'Latest day' : 'No records'}</span></div>
          <div className="ow-rule" />
          <div className="ow-att">
            <div className="ow-ring" style={{ ['--pct' as string]: `${m.pct}%` }}>
              <div className="in"><div className="v mono">{m.pct}%</div><div className="c">present</div></div>
            </div>
            <div className="ro">
              <div className="k">Present <b>{m.present}</b></div>
              <div className="k">Late <b>{m.late}</b></div>
              <div className="k">Absent <b>{m.absent}</b></div>
              <div className="k">Auto-confirmed <b>{m.pendingConfirms}</b></div>
            </div>
          </div>
        </section>
      </div>

      <div className="ow-band">
        <div className="ow-st"><span className="accent" style={{ background: 'var(--green)' }} /><div className="l">Active staff</div><div className="v mono">{m.activeStaff}</div><div className="d">{m.staff.length} on the register</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--gold)' }} /><div className="l">Sites covered</div><div className="v mono">{m.coveredSites}</div><div className="d">Posts with guards assigned</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--terra)' }} /><div className="l">Open incidents</div><div className="v mono">{m.openIncidents}</div><div className="d">Open or investigating</div></div>
        <div className="ow-st"><span className="accent" style={{ background: 'var(--ink)' }} /><div className="l">Pending leave</div><div className="v mono">{m.pendingLeave}</div><div className="d">Awaiting approval</div></div>
      </div>
    </div>
  )
}
