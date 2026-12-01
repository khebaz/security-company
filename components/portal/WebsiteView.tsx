'use client'
import { useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { CONTACT_ICONS, DEFAULT_CONTENT, SERVICE_ICONS, type Field } from '@/lib/modules'
import { useStore } from '@/lib/store'
import { Modal } from './Modal'
import { FormModal } from './ModuleView'
import { Icon } from './icons'

type ListDef = { slug: string; heading: string; blurb: string; noun: string; titleKey: string; fields: Field[] }

const LISTS: ListDef[] = [
  { slug: 'services', heading: 'Service cards', blurb: 'The “What we do” cards on the homepage.', noun: 'service', titleKey: 'title', fields: [
    { key: 'icon', label: 'Icon', type: 'select', options: [...SERVICE_ICONS] },
    { key: 'title', label: 'Title', required: true },
    { key: 'text', label: 'Description', type: 'textarea', full: true, required: true },
  ] },
  { slug: 'why', heading: '“Why clients stay” points', blurb: 'Reasons shown next to “Simple things, done every day”.', noun: 'point', titleKey: 'title', fields: [
    { key: 'title', label: 'Heading', required: true },
    { key: 'text', label: 'Text', type: 'textarea', full: true, required: true },
  ] },
  { slug: 'steps', heading: '“How it works” steps', blurb: 'The numbered steps from first call to first shift.', noun: 'step', titleKey: 'title', fields: [
    { key: 'title', label: 'Step heading', required: true },
    { key: 'text', label: 'Text', type: 'textarea', full: true, required: true },
  ] },
  { slug: 'towns', heading: 'Coverage towns', blurb: 'Towns and areas listed under “Where we work”.', noun: 'town', titleKey: 'name', fields: [
    { key: 'name', label: 'Town / area', required: true },
  ] },
  { slug: 'contacts', heading: 'Contact details', blurb: 'The Call / WhatsApp / Email rows shown in the “Get a quote” section. Leave a value empty to hide the row.', noun: 'contact', titleKey: 'label', fields: [
    { key: 'icon', label: 'Icon', type: 'select', options: [...CONTACT_ICONS] },
    { key: 'label', label: 'Label', required: true, placeholder: 'Call us' },
    { key: 'value', label: 'Value', required: true, placeholder: '{phone} or +267 …' },
    { key: 'link', label: 'Link (optional)', placeholder: 'tel:{phone} / mailto:{email} / https://wa.me/{whatsapp}' },
    { key: 'accent', label: 'Accent', type: 'select', options: ['Default', 'Green'] },
  ] },
  { slug: 'slides', heading: 'Guards slideshow', blurb: 'Photos that rotate in the “Our guards at work” slideshow on the homepage. Upload an image, or paste a link.', noun: 'slide', titleKey: 'title', fields: [
    { key: 'image', label: 'Photo', type: 'image', required: true, full: true },
    { key: 'title', label: 'Caption heading', required: true, placeholder: 'Gate and access control' },
    { key: 'text', label: 'Caption text', type: 'textarea', full: true },
  ] },
]

function ListCard({ def }: { def: ListDef }) {
  const { data, add, update, remove, move, notify } = useStore()
  const rows = data[def.slug] || []
  const [editing, setEditing] = useState<null | 'new' | Record<string, string | number>>(null)
  const [deleting, setDeleting] = useState<null | Record<string, string | number>>(null)
  const iconKey = def.fields.some(f => f.key === 'icon') ? 'icon' : null
  const secondary = def.fields.find(f => f.key !== def.titleKey && f.key !== iconKey && f.key !== 'image')

  return (
    <article className="panel panel-pad" style={{ marginBottom: 18 }}>
      <div className="panel-head"><div><h2>{def.heading}</h2><p className="sub" style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 13.5 }}>{def.blurb}</p></div><button className="btn btn-sm" onClick={() => setEditing('new')}><Plus size={15} /> Add {def.noun}</button></div>
      {rows.length === 0 && <div className="empty">Nothing here yet. Add your first {def.noun}.</div>}
      {rows.map((r, i) => (
        <div className="shift" key={r.id as string}>
          {iconKey
            ? <span className="card" style={{ display: 'grid', placeItems: 'center', width: 38, height: 38, padding: 0, borderRadius: 10, background: 'var(--sand-soft)', color: 'var(--sand-dark)', flex: 'none' }}><Icon name={String(r[iconKey])} size={18} /></span>
            : <b style={{ width: 22, color: 'var(--sand-dark)' }}>{i + 1}</b>}
          <div style={{ flex: 1, minWidth: 0 }}>
            <strong>{String(r[def.titleKey])}</strong>
            {secondary && String(r[secondary.key] ?? '') !== '' && <small className="clip" style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{String(r[secondary.key])}</small>}
          </div>
          <div className="acts">
            <button className="row-btn" onClick={() => move(def.slug, r.id as string, -1)} disabled={i === 0} style={{ opacity: i === 0 ? .35 : 1 }} aria-label="Move up" title="Move up"><ArrowUp size={16} /></button>
            <button className="row-btn" onClick={() => move(def.slug, r.id as string, 1)} disabled={i === rows.length - 1} style={{ opacity: i === rows.length - 1 ? .35 : 1 }} aria-label="Move down" title="Move down"><ArrowDown size={16} /></button>
            <button className="row-btn" onClick={() => setEditing(r)} aria-label="Edit" title="Edit"><Pencil size={16} /></button>
            <button className="row-btn del" onClick={() => setDeleting(r)} aria-label="Delete" title="Delete"><Trash2 size={16} /></button>
          </div>
        </div>
      ))}

      {editing && <FormModal fields={def.fields} title={editing === 'new' ? `Add ${def.noun}` : `Edit ${def.noun}`} submitLabel={editing === 'new' ? `Add ${def.noun}` : 'Save changes'} initial={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSave={rec => {
        if (editing === 'new') { add(def.slug, rec); notify(`${def.noun[0].toUpperCase() + def.noun.slice(1)} added.`) }
        else { update(def.slug, (editing as Record<string, string | number>).id as string, rec); notify('Changes saved.') }
        setEditing(null)
      }} />}
      {deleting && <Modal title={`Delete ${def.noun}?`} width={440} onClose={() => setDeleting(null)} footer={<><button className="btn" onClick={() => setDeleting(null)}>Cancel</button><button className="btn btn-danger" onClick={() => { remove(def.slug, deleting.id as string); notify('Record deleted.'); setDeleting(null) }}>Delete</button></>}>
        <p style={{ padding: '20px 24px', margin: 0 }}>This will permanently remove <b>{String(deleting[def.titleKey])}</b> from the website.</p>
      </Modal>}
    </article>
  )
}

export default function WebsiteView() {
  const { content, saveContent, notify } = useStore()
  const [v, setV] = useState<Record<string, string>>(() => ({ ...DEFAULT_CONTENT, ...content }))
  const set = (k: string, val: string) => setV(p => ({ ...p, [k]: val }))
  const T = (k: string, label: string, full = false) => (
    <label className="field" style={full ? { gridColumn: '1 / -1' } : undefined} key={k}>
      <span>{label}</span>
      <input className="input" value={v[k] || ''} onChange={e => set(k, e.target.value)} />
    </label>
  )
  const TA = (k: string, label: string, rows = 4) => (
    <label className="field" style={{ gridColumn: '1 / -1' }} key={k}>
      <span>{label}</span>
      <textarea className="input" rows={rows} value={v[k] || ''} onChange={e => set(k, e.target.value)} />
    </label>
  )

  return (
    <>
      <div className="page-head">
        <div><p className="eyebrow">Admin</p><h1>Website Content</h1><p className="sub">Edit the public homepage. Changes appear on the site straight away.</p></div>
        <a className="btn" href="/" target="_blank" rel="noreferrer">View website</a>
      </div>

      <form className="panel panel-pad" style={{ marginBottom: 18 }} onSubmit={e => { e.preventDefault(); saveContent(v); notify('Website content saved.') }}>
        <div className="panel-head"><h2>Hero</h2></div>
        <div className="form-grid">
          {T('heroTitle', 'Headline (wrap words in *asterisks* for gold emphasis)', true)}
          {T('heroLead', 'Intro line')}
          {T('heroCta', 'Button label')}
          {TA('heroExpect', '“What you can expect” list — one point per line', 5)}
        </div>

        <div className="panel-head" style={{ marginTop: 26 }}><h2>Section headings &amp; intros</h2></div>
        <div className="form-grid">
          {T('servicesEyebrow', 'Services — small label')}{T('servicesTitle', 'Services — heading')}
          {TA('servicesIntro', 'Services — intro', 2)}
          {T('whyEyebrow', 'Why us — small label')}{T('whyTitle', 'Why us — heading')}
          {TA('whyIntro', 'Why us — intro', 2)}
          {T('coverageEyebrow', 'Coverage — small label')}{T('coverageTitle', 'Coverage — heading')}
          {TA('coverageIntro', 'Coverage — intro', 2)}
          {T('howEyebrow', 'How it works — small label')}{T('howTitle', 'How it works — heading')}
          {T('quoteEyebrow', 'Quote — small label')}{T('quoteTitle', 'Quote — heading')}
          {TA('quoteIntro', 'Quote — intro', 2)}
          {T('galleryEyebrow', 'Slideshow — small label')}{T('galleryTitle', 'Slideshow — heading')}
          {TA('galleryIntro', 'Slideshow — intro', 2)}
        </div>

        <div className="panel-head" style={{ marginTop: 26 }}><h2>Stats band &amp; pricing note</h2></div>
        <div className="form-grid">
          {TA('statsBand', 'Stats band under the hero — one per line, “Number|Label” (e.g. 24/7|Control room on the phones). Lines without a number stay static.', 4)}
          {T('pricingHotline', 'Pricing strip — bold line', true)}
          {TA('pricingHint', 'Pricing strip — supporting line', 2)}
        </div>

        <div className="panel-head" style={{ marginTop: 26 }}><h2>Updates feed</h2></div>
        <div className="form-grid">
          {T('updatesEyebrow', 'Updates — small label')}{T('updatesTitle', 'Updates — heading')}
          {TA('updatesIntro', 'Updates — intro', 2)}
          {TA('updatesBand', 'Updates — newest first, one per line, “Date|Heading|Text”. Only the first three show.', 5)}
        </div>

        <div className="panel-head" style={{ marginTop: 26 }}><h2>FAQ</h2></div>
        <div className="form-grid">
          {T('faqEyebrow', 'FAQ — small label')}{T('faqTitle', 'FAQ — heading')}
          {TA('faqIntro', 'FAQ — intro', 2)}
          {TA('faqBand', 'FAQ items — one per line, “Question|Answer”', 6)}
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 22 }}>
          <button className="btn btn-primary" type="submit">Save website content</button>
          <button type="button" className="btn" onClick={() => { setV({ ...DEFAULT_CONTENT }); saveContent({ ...DEFAULT_CONTENT }); notify('Content reset to defaults.') }}>Reset text to defaults</button>
        </div>
        <small style={{ display: 'block', marginTop: 12, color: 'var(--muted)' }}>Tip: in any text field, <code>{'{phone}'}</code>, <code>{'{hours}'}</code>, <code>{'{company}'}</code> and <code>{'{address}'}</code> are replaced with your details from System Settings.</small>
      </form>

      {LISTS.map(def => <ListCard key={def.slug} def={def} />)}
    </>
  )
}
