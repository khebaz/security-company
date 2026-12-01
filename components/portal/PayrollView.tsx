'use client'
import { useMemo, useState } from 'react'
import { Download, Play, Printer, Wallet } from 'lucide-react'
import { useStore, today } from '@/lib/store'
import { calcNet, money2, payConfig, periodLabel, recentPeriods, runPayroll, r2, PAY_SITES } from '@/lib/payroll'
import { toneOf, type Rec } from '@/lib/modules'

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function printPayroll(rows: Rec[], period: string, company: string, staff: Rec[]) {
  const bankOf = (name: string) => String(staff.find(s => String(s.name) === name)?.bankAccount || '—')
  const order = (site: string) => {
    const i = PAY_SITES.indexOf(site)
    return i < 0 ? 99 : i
  }
  const sorted = [...rows].sort((a, b) => order(String(a.site)) - order(String(b.site)) || String(a.employee).localeCompare(String(b.employee)))
  const groups = new Map<string, Rec[]>()
  for (const r of sorted) {
    const k = String(r.site || 'Unassigned')
    groups.set(k, [...(groups.get(k) || []), r])
  }
  let n = 0
  let grand = 0
  let body = ''
  for (const [site, list] of groups) {
    let sub = 0
    for (const r of list) {
      n += 1
      sub += Number(r.net || 0)
      body += `<tr><td>${n}</td><td>${esc(r.employee)}</td><td>${esc(bankOf(String(r.employee)))}</td><td class="n">${Number(r.days || 0)}</td><td class="n">${Number(r.hours || 0).toFixed(1)}</td><td class="n">${money2(Number(r.rate || 0))}</td><td class="n">${money2(Number(r.ph || 0))}</td><td class="n">${money2(Number(r.rest || 0))}</td><td class="n">${money2(Number(r.sick || 0))}</td><td class="n">${money2(Number(r.annual || 0))}</td><td class="n">${money2(Number(r.hourlyDeduction || 0))}</td><td class="n">${money2(Number(r.deductions || 0))}</td><td class="n b">${money2(Number(r.net || 0))}</td></tr>`
    }
    grand += sub
    body += `<tr class="sub"><td colspan="12">${esc(site)} subtotal</td><td class="n">${money2(sub)}</td></tr>`
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Payroll ${esc(periodLabel(period))}</title>
  <style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#1b1b1b;margin:0}
  h1{font-size:20px;margin:0 0 2px}h2{font-size:12px;font-weight:400;margin:0 0 14px;color:#555}
  table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #bbb;padding:5px 6px;text-align:left}
  th{background:#eee;text-transform:uppercase;font-size:9px;letter-spacing:.05em}.n{text-align:right;white-space:nowrap}.b{font-weight:700}
  .sub td{background:#f5f5f5;font-weight:700;text-align:right}.grand td{background:#1b1b1b;color:#fff;font-weight:700;text-align:right}
  .head{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:10px}</style></head><body>
  <div class="head"><div><h1>${esc(company)} — Payroll</h1><h2>${esc(periodLabel(period))} · ${rows.length} employees · generated ${esc(new Date().toLocaleString('en-GB'))}</h2></div></div>
  <table><thead><tr><th>No.</th><th>Name</th><th>Account no.</th><th class="n">Days</th><th class="n">Hours</th><th class="n">Rate</th><th class="n">P/H-day</th><th class="n">Rest day</th><th class="n">S/leave</th><th class="n">A/leave</th><th class="n">Hr short</th><th class="n">Deductions</th><th class="n">Amount</th></tr></thead>
  <tbody>${body}<tr class="grand"><td colspan="12">Grand total</td><td class="n">${money2(grand)}</td></tr></tbody></table></body></html>`
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc) { frame.remove(); return }
  doc.open(); doc.write(html); doc.close()
  window.setTimeout(() => { try { frame.contentWindow?.focus(); frame.contentWindow?.print() } catch {} window.setTimeout(() => frame.remove(), 60000) }, 300)
}

export default function PayrollView() {
  const { data, add, update, notify, settings, session } = useStore()
  const [period, setPeriod] = useState(today().slice(0, 7))
  const periods = useMemo(() => recentPeriods(18), [])
  const cfg = payConfig(data.settings?.[0])
  const staff = data.staff || []

  const rows = useMemo(() => {
    return (data.payroll || [])
      .filter(r => String(r.period) === period)
      .sort((a, b) => {
        const i = PAY_SITES.indexOf(String(a.site)); const j = PAY_SITES.indexOf(String(b.site))
        return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || String(a.employee).localeCompare(String(b.employee))
      })
  }, [data.payroll, period])

  const totals = useMemo(() => {
    const sum = (k: string) => r2(rows.reduce((n, r) => n + Number(r[k] || 0), 0))
    return { days: sum('days'), hours: sum('hours'), hourlyDeduction: sum('hourlyDeduction'), ph: sum('ph'), rest: sum('rest'), sick: sum('sick'), annual: sum('annual'), deductions: sum('deductions'), net: sum('net') }
  }, [rows])

  const siteSummary = useMemo(() => {
    const att = (data.attendance || []).filter(a => String(a.date || '').slice(0, 7) === period && (a.state === 'Confirmed' || (!a.state && a.status === 'Present' && a.clockOut)))
    return PAY_SITES.map(site => {
      const list = att.filter(a => String(a.site) === site)
      const dates = new Set(list.map(a => String(a.date)))
      return { site, days: dates.size, hours: r2(list.reduce((n, a) => n + Number(a.hours || 0), 0)) }
    })
  }, [data.attendance, period])

  const run = () => {
    const lines = runPayroll(data, period, rows)
    const existing = new Map(rows.filter(r => r.source !== 'import').map(r => [String(r.employee), r]))
    const imported = new Set(rows.filter(r => r.source === 'import').map(r => String(r.employee)))
    let created = 0, updated = 0
    for (const line of lines) {
      if (imported.has(String(line.employee))) continue
      const cur = existing.get(String(line.employee))
      if (cur) {
        if (cur.status === 'Paid') continue
        update('payroll', String(cur.id), line)
        updated += 1
      } else {
        add('payroll', line, session?.name)
        created += 1
      }
    }
    notify(`Payroll ${periodLabel(period)}: ${created} created, ${updated} recalculated from confirmed shifts and hourly reports.`)
  }

  const approveAll = () => {
    const list = rows.filter(r => r.status === 'Draft')
    list.forEach(r => update('payroll', String(r.id), { status: 'Approved' }))
    notify(`${list.length} record${list.length === 1 ? '' : 's'} approved.`)
  }

  const payAll = () => {
    const list = rows.filter(r => r.status === 'Approved')
    list.forEach(r => update('payroll', String(r.id), { status: 'Paid' }))
    notify(`${list.length} record${list.length === 1 ? '' : 's'} marked paid.`)
  }

  const setDeduction = (r: Rec, val: string) => {
    const deductions = Number(val || 0)
    update('payroll', String(r.id), { deductions, net: calcNet({ ...r, deductions }) })
  }

  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Finance</p><h1>Payroll</h1><p className="sub">Confirmed shifts become paid days, and each missed hourly on-post report is deducted as one hour off duty. Control room confirms check-outs before they count.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={run}><Play size={16} /> Run payroll</button>
          <button className="btn" onClick={() => printPayroll(rows, period, String(settings.companyName || 'Port Sahara'), staff)} disabled={!rows.length}><Printer size={16} /> Export PDF</button>
        </div>
      </div>

      <div className="toolbar">
        <select className="input select" value={period} onChange={e => setPeriod(e.target.value)} aria-label="Pay period">
          {periods.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
        <span className="pill info">Rate P {cfg.dailyRate.toFixed(2)} / day</span>
        <span className="pill muted">P/H {Math.round(cfg.phFactor * 100)}% · sick {Math.round(cfg.sickFactor * 100)}% · annual {Math.round(cfg.annualFactor * 100)}%</span>
        <span style={{ flex: 1 }} />
        <button className="btn btn-sm" onClick={approveAll} disabled={!rows.some(r => r.status === 'Draft')}>Approve drafts</button>
        <button className="btn btn-sm" onClick={payAll} disabled={!rows.some(r => r.status === 'Approved')}>Mark paid</button>
      </div>

      <section className="stats">
        {siteSummary.map(s => (
          <div className="panel stat" key={s.site}>
            <div className="stat-top">{s.site}<span className="stat-ico tone-info"><Wallet size={17} /></span></div>
            <div className="stat-val">{s.days}<small> days</small></div>
            <div className="stat-note">{s.hours.toFixed(1)} confirmed hours</div>
          </div>
        ))}
        <div className="panel stat">
          <div className="stat-top">Net payroll<span className="stat-ico tone-good"><Download size={17} /></span></div>
          <div className="stat-val" style={{ fontSize: 22 }}>{money2(totals.net)}</div>
          <div className="stat-note">{rows.length} guards · {totals.days} days</div>
        </div>
      </section>

      <div className="panel">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr>
              <th>No.</th><th>Name</th><th>Account no.</th><th>Site</th><th>Days</th><th>Hours</th><th>Rate</th><th>P/H</th><th>Rest</th><th>S/Leave</th><th>A/Leave</th><th>Hr short</th><th>Deductions</th><th>Net</th><th>Status</th><th>Actions</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id as string}>
                  <td className="first">{i + 1}</td>
                  <td>{String(r.employee)}</td>
                  <td className="mono">{String(staff.find(s => String(s.name) === String(r.employee))?.bankAccount || '—')}</td>
                  <td>{String(r.site || '—')}</td>
                  <td>{Number(r.days || 0)}</td>
                  <td>{Number(r.hours || 0).toFixed(1)}</td>
                  <td>{money2(Number(r.rate || 0))}</td>
                  <td>{money2(Number(r.ph || 0))}</td>
                  <td>{money2(Number(r.rest || 0))}</td>
                  <td>{money2(Number(r.sick || 0))}</td>
                  <td>{money2(Number(r.annual || 0))}</td>
                  <td>{money2(Number(r.hourlyDeduction || 0))}</td>
                  <td>
                    <input className="input" style={{ width: 96, padding: '5px 8px' }} type="number" min={0} value={Number(r.deductions || 0)} disabled={r.status === 'Paid'} onChange={e => setDeduction(r, e.target.value)} aria-label={`Deductions for ${String(r.employee)}`} />
                  </td>
                  <td><b>{money2(Number(r.net || 0))}</b></td>
                  <td><span className={`pill ${toneOf(String(r.status))}`}>{String(r.status)}</span></td>
                  <td>
                    <div className="acts">
                      {r.status === 'Draft' && <button className="btn btn-sm btn-primary" onClick={() => { update('payroll', String(r.id), { status: 'Approved' }); notify('Pay record approved.') }}>Approve</button>}
                      {r.status === 'Approved' && <button className="btn btn-sm btn-primary" onClick={() => { update('payroll', String(r.id), { status: 'Paid' }); notify('Marked paid.') }}>Mark paid</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            {rows.length > 0 && <tfoot>
              <tr><td colSpan={4}><b>Totals</b></td><td><b>{totals.days}</b></td><td><b>{totals.hours.toFixed(1)}</b></td><td colSpan={3} /><td>{money2(totals.sick)}</td><td>{money2(totals.annual)}</td><td>{money2(totals.hourlyDeduction)}</td><td>{money2(totals.deductions)}</td><td><b>{money2(totals.net)}</b></td><td colSpan={2} /></tr>
            </tfoot>}
          </table>
          {rows.length === 0 && <div className="empty"><Wallet size={34} /><div>No payroll for {periodLabel(period)} yet. Run payroll to calculate it from confirmed shifts.</div></div>}
        </div>
      </div>

      <p className="sub" style={{ marginTop: 12 }}>
        Formula per guard: clocked-in days × daily rate, minus one hourly share (daily rate ÷ shift hours) for every missed hourly report, plus public-holiday pay + rest-day pay + paid sick leave + paid annual leave − manual deductions. A night shift that runs past midnight stays one paid day. Days with no hourly data at all are paid as normal. {rows.some(r => r.status === 'Draft') ? ' Draft records are not final until approved.' : ''}
      </p>
    </>
  )
}
