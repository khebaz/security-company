'use client'
import { useMemo, useState } from 'react'
import { ArrowUpDown, Download, Eye, Inbox, Mail, MessageCircle, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { money, toneOf, type ModuleDef, type Field, type Rec } from '@/lib/modules'
import { useStore } from '@/lib/store'
import { Modal } from './Modal'
import ImageUpload from './ImageUpload'
import { Icon } from './icons'
import { printTable } from '@/lib/printTable'

const PAGE = 8
const label = (m: ModuleDef, key: string) => m.fields.find(f => f.key === key)?.label.replace(/ \(P\)/, '') || key
const fmtDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : v
const waLink = (phone: string) => `https://wa.me/${String(phone).replace(/\D/g, '')}`
const mediaList = (r: Record<string, string | number>) => String(r.media || '').split(',').map(s => s.trim()).filter(Boolean)
const isImage = (url: string) => /\.(jpe?g|png|webp)$/i.test(url) || url.startsWith('data:image')

export function FormModal({ fields, title, submitLabel, initial, onClose, onSave }: { fields: Field[]; title: string; submitLabel: string; initial: Record<string, string | number> | null; onClose: () => void; onSave: (v: Record<string, string | number>) => void }) {
  const { data, add, session } = useStore()
  const optsOf = (f: Field): string[] => {
    const base = f.source === 'staff'
      ? (data.staff || []).map(r => String(r.name ?? '')).filter(Boolean)
      : f.source === 'sites'
      ? (data.sites || []).map(r => String(r.name ?? '')).filter(Boolean)
      : f.source === 'clients'
      ? (data.clients || []).map(r => String(r.name ?? '')).filter(Boolean)
      : (f.options || [])
    return f.prepend ? [f.prepend, ...base] : base
  }
  const sourceRec = (slug: string, name: string): Record<string, string> => {
    if (slug === 'staff') {
      const nums = ((data.staff || []) as Rec[]).map(s => /^PS-(\d+)/.exec(String(s.empNo))?.[1]).filter(Boolean).map(Number)
      return { name, empNo: `PS-${(nums.length ? Math.max(...nums) : 1000) + 1}` }
    }
    return { name }
  }
  const [v, setV] = useState<Record<string, string | number>>(() => {
    if (initial) return { ...initial }
    const o: Record<string, string | number> = {}
    for (const f of fields) o[f.key] = f.type === 'select' ? (optsOf(f)[0] ?? '') : f.type === 'number' ? 0 : f.type === 'date' && ['date', 'received', 'issued'].includes(f.key) ? new Date().toISOString().slice(0, 10) : ''
    return o
  })
  const [errs, setErrs] = useState<Record<string, string>>({})
  const set = (k: string, val: string | number) => { setV(p => ({ ...p, [k]: val })); setErrs(p => ({ ...p, [k]: '' })) }
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const er: Record<string, string> = {}
    for (const f of fields) {
      const val = v[f.key]
      if (f.required && !(f.type === 'password' && initial) && (val === '' || val === undefined)) er[f.key] = `${f.label} is required`
      if (f.type === 'email' && val && !/^\S+@\S+\.\S+$/.test(String(val))) er[f.key] = 'Enter a valid email address'
      if (f.type === 'number' && Number(val) < 0) er[f.key] = 'Cannot be negative'
    }
    setErrs(er)
    if (Object.keys(er).length) return
    const out = { ...v }
    for (const f of fields) if (f.type === 'number') out[f.key] = Number(out[f.key] || 0)
    for (const f of fields) {
      if (!f.source) continue
      const val = String(out[f.key] || '').trim()
      if (!val) continue
      const rows = (data[f.source] || []) as Rec[]
      if (!rows.some(r => String(r.name || '') === val)) add(f.source, sourceRec(f.source, val), session?.name)
    }
    onSave(out)
  }
  const input = (f: Field) => {
    const common = { id: `f-${f.key}`, className: 'input', value: v[f.key] ?? '' }
    if (f.type === 'select') {
      const list = optsOf(f)
      const cur = String(v[f.key] ?? '')
      const all = cur && !list.includes(cur) ? [cur, ...list] : list
      const dl = `dl-${f.key}`
      return (
        <>
          <input {...common} list={dl} onChange={e => set(f.key, e.target.value)} placeholder={f.placeholder || (f.source ? 'Select or type a new one…' : 'Select or type…')} autoComplete="off" />
          <datalist id={dl}>{all.map(o => <option key={o} value={o} />)}</datalist>
        </>
      )
    }
    if (f.type === 'textarea') return <textarea {...common} onChange={e => set(f.key, e.target.value)} placeholder={f.placeholder} />
    return <input {...common} type={f.type || 'text'} onChange={e => set(f.key, e.target.value)} placeholder={f.placeholder} autoComplete="off" />
  }
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="modal-body">
          {fields.map(f => f.type === 'image' ? (
            <div key={f.key} className="field full">
              <span>{f.label}{f.required && <i> *</i>}</span>
              <ImageUpload value={String(v[f.key] ?? '')} onChange={val => set(f.key, val)} />
              {errs[f.key] && <span className="field-error">{errs[f.key]}</span>}
            </div>
          ) : (
            <label key={f.key} className={`field ${f.full || f.type === 'textarea' ? 'full' : ''}`}>
              <span>{f.label}{f.required && <i> *</i>}</span>{input(f)}
              {errs[f.key] && <span className="field-error">{errs[f.key]}</span>}
            </label>
          ))}
        </div>
        <div className="modal-foot"><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary">{submitLabel}</button></div>
      </form>
    </Modal>
  )
}

function DetailsModal({ m, rec, onClose }: { m: ModuleDef; rec: Record<string, string | number>; onClose: () => void }) {
  const { settings } = useStore()
  const phone = String(rec.phone || '').replace(/\D/g, '')
  const email = String(rec.email || '').trim()
  const first = String(rec.name || '').split(' ')[0] || 'there'
  const about = rec.service ? ` about ${rec.service}` : rec.subject ? ` about ${rec.subject}` : ''
  const subject = `${settings.companyName} — your ${m.noun}`
  const body = `Hi ${first},\n\nThank you for contacting ${settings.companyName}${about}.\n\n`
  const waHref = `https://wa.me/${phone}?text=${encodeURIComponent(`Hi ${first}, thank you for contacting ${settings.companyName}${about}. `)}`
  const mailHref = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const gmailHref = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  const fields = m.fields.filter(f => f.type !== 'password')
  const primaryKey = m.columns[0]
  const primaryVal = rec[primaryKey]
  const statusVal = m.statusKey ? rec[m.statusKey] : ''
  const rows = fields.filter(f => f.key !== primaryKey && f.key !== m.statusKey && f.type !== 'textarea')
  const notes = fields.filter(f => f.type === 'textarea')
  const showReplyNote = m.whatsapp && !phone && !email
  return (
    <Modal title={`${m.label} details`} width={620} onClose={onClose} footer={<>
      <button type="button" className="btn" onClick={onClose}>Close</button>
      {m.whatsapp && email && <a className="btn" href={gmailHref} target="_blank" rel="noreferrer" title={`Compose an email to ${email}`}><Mail size={16} /> Reply by email</a>}
      {m.whatsapp && phone && <a className="btn btn-primary" href={waHref} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Reply on WhatsApp</a>}
    </>}>
      <div className="detail">
        <div className="detail-hero">
          <span className="detail-avatar"><Icon name={m.icon} size={20} /></span>
          <div className="detail-hero-main">
            <h3>{primaryVal === '' || primaryVal === undefined ? '—' : String(primaryVal)}</h3>
            <p>{m.group} · {m.noun}</p>
          </div>
          {statusVal ? <span className={`pill ${toneOf(String(statusVal))}`}>{String(statusVal)}</span> : null}
        </div>
        {rows.length > 0 && <div className="detail-list">
          {rows.map(f => {
            const val = rec[f.key]
            const empty = val === '' || val === undefined
            return (
              <div className="detail-row" key={f.key}>
                <span className="detail-label">{f.label}</span>
                <span className="detail-val">{empty ? '—'
                  : m.money?.includes(f.key) ? money(val as number)
                  : f.type === 'email' ? <a href={mailHref}>{String(val)}</a>
                  : f.type === 'date' ? fmtDate(String(val))
                  : String(val)}</span>
              </div>
            )
          })}
        </div>}
        {notes.map(f => {
          const val = rec[f.key]
          const empty = val === '' || val === undefined
          return (
            <div className="detail-note-block" key={f.key}>
              <span className="detail-label">{f.label}</span>
              <p>{empty ? '—' : String(val)}</p>
            </div>
          )
        })}
        {mediaList(rec).length > 0 && (
          <div className="detail-note-block">
            <span className="detail-label">Photos / video</span>
            <div className="detail-media">
              {mediaList(rec).map(url => isImage(url)
                ? <a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Attachment" /></a>
                : <a key={url} className="btn btn-sm" href={url} target="_blank" rel="noreferrer">Open video</a>)}
            </div>
          </div>
        )}
        {showReplyNote ? <p className="detail-note">No phone or email on this request, so there is nothing to reply to.</p> : null}
      </div>
    </Modal>
  )
}

export default function ModuleView({ m }: { m: ModuleDef }) {
  const { data, add, update, remove, notify, settings } = useStore()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('All')
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(1)
  const [editing, setEditing] = useState<null | 'new' | Record<string, string | number>>(null)
  const [deleting, setDeleting] = useState<null | Record<string, string | number>>(null)
  const [viewing, setViewing] = useState<null | Record<string, string | number>>(null)

  const all = data[m.slug] || []
  const statuses = useMemo(() => m.statusKey ? m.fields.find(f => f.key === m.statusKey)?.options || [] : [], [m])

  const rows = useMemo(() => {
    let r = all.filter(x => (status === 'All' || x[m.statusKey!] === status) && (!q || m.fields.map(f => String(x[f.key] ?? '')).join(' ').toLowerCase().includes(q.toLowerCase())))
    if (sort) r = [...r].sort((a, b) => { const A = a[sort.key], B = b[sort.key]; return (typeof A === 'number' && typeof B === 'number' ? A - B : String(A ?? '').localeCompare(String(B ?? ''), undefined, { numeric: true })) * sort.dir })
    return r
  }, [all, q, status, sort, m])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const cur = Math.min(page, pages)
  const view = rows.slice((cur - 1) * PAGE, cur * PAGE)

  const exportPdf = () => {
    const cols = m.fields.filter(f => f.type !== 'password' && f.type !== 'image' && f.type !== 'textarea')
      .map(f => ({ key: f.key, label: label(m, f.key), align: ((m.money?.includes(f.key) || f.type === 'number') ? 'right' : 'left') as 'right' | 'left' }))
    const rowsOut = rows.map(r => {
      const o: Record<string, string | number> = {}
      for (const c of cols) {
        let v: string | number = r[c.key] ?? ''
        if (m.money?.includes(c.key)) v = money(Number(v) || 0)
        o[c.key] = v
      }
      return o
    })
    let totals: Record<string, string | number> | null = null
    if (m.money && m.money.length) {
      const t: Record<string, string | number> = {}
      for (const c of cols) if (m.money.includes(c.key)) t[c.key] = money(Math.round(rows.reduce((n, r) => n + Number(r[c.key] || 0), 0) * 100) / 100)
      totals = t
    }
    printTable({
      company: String(settings.companyName || 'Port Sahara'),
      title: m.label,
      subtitle: `${m.group || 'Operations'}${status !== 'All' ? ` · status ${status}` : ''}${q ? ' · matching your search' : ''}`,
      cols, rows: rowsOut, totals,
    })
    notify(`Exported ${rows.length} ${rows.length === 1 ? 'record' : 'records'} to PDF.`)
  }

  const cell = (r: Record<string, string | number>, k: string, i: number) => {
    const val = r[k]
    if (k === m.statusKey) return <span className={`pill ${toneOf(String(val))}`}>{String(val)}</span>
    if (m.money?.includes(k)) return money(val as number)
    if (k === 'severity') return <span className={`pill ${toneOf(String(val))}`}>{String(val)}</span>
    if (val === '' || val === undefined) return <span style={{ color: 'var(--faint)' }}>—</span>
    return fmtDate(String(val))
  }

  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">{m.group}</p><h1>{m.label}</h1><p className="sub">{m.blurb}</p></div>
        <button className="btn btn-gold" onClick={() => setEditing('new')}><Plus size={17} /> Add {m.noun}</button>
      </div>

      <div className="toolbar">
        <div className="search"><Search size={16} /><input className="input" placeholder={`Search ${m.label.toLowerCase()}…`} value={q} onChange={e => { setQ(e.target.value); setPage(1) }} aria-label={`Search ${m.label}`} /></div>
        {statuses.length > 0 && <select className="input select" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }} aria-label="Filter by status"><option>All</option>{statuses.map(s => <option key={s}>{s}</option>)}</select>}
        <button className="btn" onClick={exportPdf} disabled={!rows.length}><Download size={16} /> Export PDF</button>
      </div>

      <div className="panel">
        <div className="table-wrap">
          <table className="tbl">
            <thead><tr>
              {m.columns.map(k => <th key={k}><button onClick={() => setSort(s => s?.key === k ? (s.dir === 1 ? { key: k, dir: -1 } : null) : { key: k, dir: 1 })}>{label(m, k)}<ArrowUpDown size={12} opacity={sort?.key === k ? 1 : .35} /></button></th>)}
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr></thead>
            <tbody>
              {view.map(r => {
                const q2 = m.quick && r[m.statusKey!] === m.quick.when ? m.quick.actions : []
                return (
                  <tr key={r.id as string}>
                    {m.columns.map((k, i) => <td key={k} className={`${i === 0 ? 'first' : ''} ${['entry', 'message', 'details'].includes(k) ? 'clip' : ''}`}>{cell(r, k, i)}</td>)}
                    <td><div className="acts">
                      {q2.map(a => <button key={a.label} className={`btn btn-sm ${a.tone === 'bad' ? '' : 'btn-primary'}`} onClick={() => { update(m.slug, r.id as string, { [m.statusKey!]: a.value }); notify(`Marked ${a.value.toLowerCase()}.`) }}>{a.label}</button>)}
                      {m.statusKey && !m.quick && statuses.length > 0 && (
                        <select className="row-status" value={String(r[m.statusKey])} onChange={e => { update(m.slug, r.id as string, { [m.statusKey!]: e.target.value }); notify(`Status set to ${e.target.value}.`) }} aria-label="Update status" title="Update status">
                          {statuses.map(s => <option key={s}>{s}</option>)}
                        </select>
                      )}
                      {m.viewer !== false && <button className="row-btn" onClick={() => setViewing(r)} aria-label="View details" title="View details"><Eye size={16} /></button>}
                      {m.whatsapp && r.phone && <a className="row-btn" href={waLink(String(r.phone))} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${r.name}`} title="Reply on WhatsApp"><MessageCircle size={17} /></a>}
                      <button className="row-btn" onClick={() => setEditing(r)} aria-label="Edit" title="Edit"><Pencil size={16} /></button>
                      <button className="row-btn del" onClick={() => setDeleting(r)} aria-label="Delete" title="Delete"><Trash2 size={16} /></button>
                    </div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {view.length === 0 && <div className="empty"><Inbox size={34} /><div>{all.length ? 'No records match your search.' : `No ${m.label.toLowerCase()} yet.`}</div></div>}
        </div>
        <div className="pager"><span>{rows.length} {rows.length === 1 ? 'record' : 'records'}</span>
          <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}><button className="btn btn-sm" disabled={cur === 1} onClick={() => setPage(cur - 1)}>Previous</button>Page {cur} of {pages}<button className="btn btn-sm" disabled={cur === pages} onClick={() => setPage(cur + 1)}>Next</button></span></div>
      </div>

      {editing && <FormModal fields={m.fields} title={editing === 'new' ? `Add ${m.noun}` : `Edit ${m.noun}`} submitLabel={editing === 'new' ? `Add ${m.noun}` : 'Save changes'} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSave={v => {
        if (editing === 'new') { add(m.slug, v); notify(`${m.noun[0].toUpperCase() + m.noun.slice(1)} added.`) }
        else { update(m.slug, editing.id as string, v); notify('Changes saved.') }
        setEditing(null)
      }} />}
      {deleting && <Modal title={`Delete ${m.noun}?`} width={440} onClose={() => setDeleting(null)} footer={<><button className="btn" onClick={() => setDeleting(null)}>Cancel</button><button className="btn btn-danger" onClick={() => { remove(m.slug, deleting.id as string); notify('Record deleted.'); setDeleting(null) }}>Delete</button></>}>
        <p style={{ padding: '20px 24px', margin: 0 }}>This will permanently remove <b>{String(deleting[m.columns[0]])}</b>. This cannot be undone.</p>
      </Modal>}
      {viewing && <DetailsModal m={m} rec={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
