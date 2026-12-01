'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Building2, Car, CheckCircle2, Clock, Eye, House, Mail, MapPin, Menu, MessageCircle, Phone, PartyPopper, ShieldCheck, Siren, X, Lock, UserCheck, Users, Radio, Route, Camera, Dog, Briefcase, type LucideIcon } from 'lucide-react'
import { DEFAULT_CONTACTS, DEFAULT_CONTENT, DEFAULT_SERVICES, DEFAULT_SLIDES, DEFAULT_STEPS, DEFAULT_TOWNS, DEFAULT_WHY } from '@/lib/modules'
import { useStore } from '@/lib/store'
import { QUOTE_INBOX, quoteWhatsAppHref, type QuoteInput } from '@/lib/quoteMessage'
import ThemeToggle from '@/components/ThemeToggle'
import GuardsSlideshow from '@/components/site/GuardsSlideshow'
import HeroBackdrop from '@/components/site/HeroBackdrop'
import BrandMark from '@/components/BrandMark'
import StatsBand, { type StatItem } from '@/components/site/StatsBand'

const SERVICE_ICONS: Record<string, LucideIcon> = {
  ShieldCheck, Car, Siren, PartyPopper, House, Building2, MapPin, Eye, UserCheck, Users, Radio, Route, Clock, Lock, Camera, Dog, Phone, Briefcase, MessageCircle, Mail,
}
const iconFor = (name: string) => SERVICE_ICONS[name] || ShieldCheck

export default function Home() {
  const { settings, content, data, submitQuote, notify } = useStore()
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  const [newTown, setNewTown] = useState('')
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [f, setF] = useState({ name: '', company: '', town: '', phone: '', email: '', service: 'Static guarding', guards: '', details: '' })
  const [sending, setSending] = useState<'email' | 'whatsapp' | ''>('')
  const [sentVia, setSentVia] = useState<'email' | 'whatsapp' | 'mailto'>('email')
  const set = (k: string, v: string) => { setF(p => ({ ...p, [k]: v })); setErrs(p => ({ ...p, [k]: '' })) }
  const inquiry: QuoteInput = {
    name: f.name.trim(), company: f.company.trim(), town: f.town.trim(), phone: f.phone.trim(),
    email: f.email.trim(), service: f.service, guards: Number(f.guards || 0), details: f.details.trim(),
  }
  const wa = `https://wa.me/${String(settings.whatsapp || '26776712536').replace(/\D/g, '')}?text=${encodeURIComponent(
    'Hello Port Sahara Security, I would like to inquire about your security services. Please contact me to discuss my requirements.',
  )}`
  const tel = `tel:${settings.phone.replace(/[^\d+]/g, '')}`

  const services = (data.services ?? DEFAULT_SERVICES)
  const towns = (data.towns ?? DEFAULT_TOWNS)
  const whyPoints = (data.why ?? DEFAULT_WHY)
  const steps = (data.steps ?? DEFAULT_STEPS)
  const contacts = (data.contacts ?? DEFAULT_CONTACTS)
  const slides = (data.slides ?? DEFAULT_SLIDES).map(s => ({ id: String(s.id ?? ''), image: String(s.image ?? ''), title: String(s.title ?? ''), text: s.text ? String(s.text) : '' })).filter(s => s.image.trim() !== '')
  const slideImages = slides.map(s => s.image)
  // Content keys that arrived after the first save fall back to the defaults,
  // so older cached copies still show the new sections.
  const c = (k: string) => String((content as Record<string, unknown>)[k] ?? (DEFAULT_CONTENT as Record<string, unknown>)[k] ?? '').trim()
  const tk = (s: string) => s
    .replace(/\{phone\}/g, settings.phone).replace(/\{whatsapp\}/g, settings.whatsapp)
    .replace(/\{email\}/g, settings.email).replace(/\{hours\}/g, settings.hours)
    .replace(/\{company\}/g, settings.companyName).replace(/\{address\}/g, settings.address)
  const parsePair = (band: string) => band.split('\n').map(l => l.split('|')).filter(p => p[0]?.trim()).map(p => [p[0].trim(), (p.slice(1).join('|') || '').trim()] as const)
  const parseTriple = (band: string) => band.split('\n').map(l => l.split('|')).filter(p => p[0]?.trim() && p[1]?.trim()).map(p => [p[0].trim(), p[1].trim(), (p[2] ?? '').trim()] as const)
  const stats: StatItem[] = parsePair(c('statsBand')).map(([value, label]) => ({ value, label }))
  const updates = parseTriple(c('updatesBand'))
  const faqs = c('faqBand').split('\n').map(l => l.split('|')).filter(p => p[0]?.trim() && p[1]?.trim()).map(p => ({ q: p[0].trim(), a: p[1].trim() }))
  const heroChips = services.slice(0, 3).map(s => tk(String(s.title)))
  const expect = content.heroExpect.split('\n').map(s => s.trim()).filter(Boolean)
  const titleParts = content.heroTitle.split(/\*(.+?)\*/g)

  const validateQuote = () => {
    const er: Record<string, string> = {}
    if (!f.name.trim()) er.name = 'Please enter your name'
    const phoneOk = f.phone.replace(/\D/g, '').length >= 7
    const emailOk = /^\S+@\S+\.\S+$/.test(f.email.trim())
    if (!phoneOk && !emailOk) { er.phone = 'Add a phone or an email so we can reach you'; er.email = 'Add a phone or an email so we can reach you' }
    else {
      if (f.phone.trim() && !phoneOk) er.phone = 'Enter a phone or WhatsApp number we can reach you on'
      if (f.email.trim() && !emailOk) er.email = 'That email does not look right'
    }
    setErrs(er)
    return Object.keys(er).length === 0
  }

  const sendByEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!validateQuote()) return
    setSending('email')
    const r = await submitQuote({ ...inquiry, channel: 'email' })
    setSending('')
    if (!r.ok) { notify(r.error || 'Could not send your request. Please try again, or call us.'); return }
    setSentVia(r.emailSent ? 'email' : 'mailto')
    setSent(true)
    if (!r.emailSent && r.mailto) window.location.assign(r.mailto)
    notify(r.message || 'Your request has been sent.')
  }

  const sendOnWhatsApp = () => {
    if (!validateQuote()) return
    const href = quoteWhatsAppHref(settings.whatsapp || '26776712536', inquiry)
    // Open WhatsApp inside the click (not after an await) so popup blockers
    // leave it alone.
    const win = window.open(href, '_blank')
    if (win) { try { win.opener = null } catch {} }
    else window.location.assign(href)
    setSentVia('whatsapp')
    setSent(true)
    submitQuote({ ...inquiry, channel: 'whatsapp' }).then(r => {
      if (!r.ok) notify('WhatsApp opened, but we could not save a copy here. Please continue in WhatsApp.')
    })
  }

  const addTown = (e: React.FormEvent) => {
    e.preventDefault()
    const name = newTown.trim()
    if (!name) return
    set('town', name)
    setNewTown('')
    document.getElementById('quote')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <>
      <header className="site-nav">
        <div className="wrap">
          <Link href="/" className="site-brand" onClick={() => setOpen(false)}><BrandMark /><span className="brand-name">{settings.companyName}</span></Link>
          <nav className={`site-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
            <a href="#services">Services</a><a href="#gallery">Our guards</a><a href="#why">Why us</a><a href="#coverage">Where we work</a><a href="#how">How it works</a><a href="#updates">Updates</a><a href="#faq">FAQ</a><a href="#quote">Get a quote</a>
            <div className="menu-actions"><a href={tel} className="btn btn-sm btn-gold"><Phone size={16} /> Call us</a><a href={wa} target="_blank" rel="noreferrer" className="btn btn-sm"><MessageCircle size={16} /> WhatsApp</a></div>
          </nav>
          <div className="site-cta">
            <a href={tel} className="btn btn-gold call-btn" aria-label="Call us" title="Call us"><Phone size={18} /></a>
          </div>
          <ThemeToggle className="theme-btn" />
          <button type="button" className="nav-toggle" onClick={() => setOpen(o => !o)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>{open ? <X size={26} /> : <Menu size={26} />}</button>
        </div>
      </header>
      {open && <div className="nav-scrim" onClick={() => setOpen(false)} />}

      <section className="hero">
        <HeroBackdrop images={slideImages} />
        <div className="wrap">
          <div>
            <p className="eyebrow" style={{ color: '#cfd8df' }}>{settings.address}</p>
            <h1>{titleParts.map((p, i) => i % 2 ? <em key={i}>{p}</em> : <span key={i}>{p}</span>)}</h1>
            <p className="lead">{settings.tagline}. {tk(content.heroLead)}</p>
            {heroChips.length > 0 && (
              <ul className="hero-chips" aria-label="Core services">
                {heroChips.map(h => <li key={h}>{tk(h)}</li>)}
              </ul>
            )}
            <div className="hero-actions">
              <a href="#quote" className="btn btn-gold btn-lg">{content.heroCta} <ArrowRight size={18} /></a>
              <a href={wa} target="_blank" rel="noreferrer" className="btn btn-lg" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.3)' }}><MessageCircle size={18} /> Chat on WhatsApp</a>
            </div>
          </div>
          <aside className="hero-card">
            <h3>What you can expect</h3>
            <ul>
              {expect.map(t => <li key={t}><CheckCircle2 size={18} />{tk(t)}</li>)}
            </ul>
          </aside>
        </div>
      </section>

      <StatsBand items={stats} />

      {slides.length > 0 && (
        <section className="section gallery" id="gallery">
          <div className="wrap">
            <div className="section-head"><p className="eyebrow">{content.galleryEyebrow}</p><h2>{content.galleryTitle}</h2><p>{content.galleryIntro}</p></div>
            <GuardsSlideshow slides={slides} />
          </div>
        </section>
      )}

      <section className="section" id="services">
        <div className="wrap">
          <div className="section-head"><p className="eyebrow">{content.servicesEyebrow}</p><h2>{content.servicesTitle}</h2><p>{content.servicesIntro}</p></div>
          <div className="cards">{services.map(s => { const Ico = iconFor(String(s.icon)); return <article className="card" key={String(s.id ?? s.title)}><div className="ico"><Ico size={22} /></div><h3>{tk(String(s.title))}</h3><p>{tk(String(s.text))}</p></article> })}</div>
        </div>
      </section>

      <section className="section alt" id="why">
        <div className="wrap split">
          <div className="section-head" style={{ marginBottom: 0 }}><p className="eyebrow">{content.whyEyebrow}</p><h2>{content.whyTitle}</h2><p>{content.whyIntro}</p></div>
          <ul className="checks">
            {whyPoints.map(p => <li key={String(p.id ?? p.title)}><CheckCircle2 size={22} /><div><strong>{tk(String(p.title))}</strong><span>{tk(String(p.text))}</span></div></li>)}
          </ul>
        </div>
      </section>

      <section className="section" id="coverage">
        <div className="wrap split">
          <div className="section-head" style={{ marginBottom: 0 }}><p className="eyebrow">{content.coverageEyebrow}</p><h2>{content.coverageTitle}</h2><p>{content.coverageIntro}</p></div>
          <div>
            <div className="towns">
              {towns.map(t => { const name = String(t.name); return (
                <button type="button" key={String(t.id ?? name)} className="town-chip" onClick={() => { set('town', name); document.getElementById('quote')?.scrollIntoView({ behavior: 'smooth' }) }}>
                  <MapPin size={14} style={{ marginRight: 6, verticalAlign: -2, color: 'var(--sand-dark)' }} />{name}
                </button>
              )})}
            </div>
            <form className="town-add" onSubmit={addTown}>
              <input className="input" value={newTown} onChange={e => setNewTown(e.target.value)} placeholder="Town not listed? Add it here" aria-label="Add an unlisted town" />
              <button className="btn btn-sm btn-gold" type="submit">Add</button>
            </form>
          </div>
        </div>
      </section>

      <section className="section alt" id="how">
        <div className="wrap">
          <div className="section-head"><p className="eyebrow">{content.howEyebrow}</p><h2>{content.howTitle}</h2></div>
          <div className="steps">
            {steps.map(s => <div className="step" key={String(s.id ?? s.title)}><h3>{tk(String(s.title))}</h3><p>{tk(String(s.text))}</p></div>)}
          </div>
        </div>
      </section>

      <section className="section" id="updates">
        <div className="wrap">
          <div className="section-head"><p className="eyebrow">{c('updatesEyebrow')}</p><h2>{c('updatesTitle')}</h2><p>{tk(c('updatesIntro'))}</p></div>
          {updates.length > 0 && (
            <div className="news-grid">
              {updates.slice(0, 3).map((u, i) => (
                <article className="news-card" key={u[0] + i}>
                  <time>{u[0]}</time>
                  <h3>{tk(u[1])}</h3>
                  <p>{tk(u[2])}</p>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {faqs.length > 0 && (
        <section className="section alt" id="faq">
          <div className="wrap">
            <div className="section-head"><p className="eyebrow">{c('faqEyebrow')}</p><h2>{c('faqTitle')}</h2><p>{tk(c('faqIntro'))}</p></div>
            <div className="faq-list">
              {faqs.map((q, i) => (
                <details className="faq" key={i} open={i === 0}>
                  <summary><span>{tk(q.q)}</span><i aria-hidden="true" /></summary>
                  <p>{tk(q.a)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="section" id="quote">
        <div className="wrap">
          <div className="pricing-strip" role="note">
            <strong>{tk(c('pricingHotline'))}</strong>
            <span>{tk(c('pricingHint'))}</span>
          </div>
        </div>
        <div className="wrap split" style={{ marginTop: 34 }}>
          <div>
            <div className="section-head" style={{ marginBottom: 0 }}><p className="eyebrow">{content.quoteEyebrow}</p><h2>{content.quoteTitle}</h2><p>{content.quoteIntro}</p></div>
            <div className="contact-list">
              {contacts.map((c, i) => {
                const Ico = iconFor(String(c.icon))
                const value = tk(String(c.value ?? '')).trim()
                if (!value) return null
                const href = tk(String(c.link ?? '')).trim()
                const body = <><span className="ci" style={String(c.accent) === 'Green' ? { background: '#128c4a' } : undefined}><Ico size={20} /></span><span><small>{tk(String(c.label))}</small><b>{value}</b></span></>
                return href
                  ? <a key={String(c.id ?? i)} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noreferrer' : undefined}>{body}</a>
                  : <div key={String(c.id ?? i)}>{body}</div>
              })}
            </div>
          </div>
          <div className="quote-box">
            {sent ? (
              <div className="success-box"><CheckCircle2 size={40} /><h3 style={{ margin: '10px 0 6px', fontSize: 22 }}>Thank you, {f.name.split(' ')[0]}.</h3>
                <p style={{ margin: '0 0 18px' }}>
                  {sentVia === 'whatsapp'
                    ? 'WhatsApp has opened with your full inquiry — press Send there. We also have a copy in the office inbox.'
                    : sentVia === 'mailto'
                      ? `Your email app has opened with the full inquiry addressed to ${QUOTE_INBOX}. Press Send to deliver it.`
                      : `Your request has been emailed to ${QUOTE_INBOX}. We will ${f.phone.trim() ? `contact you on ${f.phone}` : `reply to you at ${f.email}`}.`}
                </p>
                <button className="btn" onClick={() => { setSent(false); setF({ name: '', company: '', town: '', phone: '', email: '', service: 'Static guarding', guards: '', details: '' }) }}>Send another request</button></div>
            ) : (
              <form onSubmit={sendByEmail} noValidate style={{ display: 'grid', gap: 16 }}>
                <div className="form-grid">
                  <label className="field"><span>Your name <i>*</i></span><input className="input" value={f.name} onChange={e => set('name', e.target.value)} autoComplete="name" />{errs.name && <span className="field-error">{errs.name}</span>}</label>
                  <label className="field"><span>Phone / WhatsApp</span><input className="input" type="tel" value={f.phone} onChange={e => set('phone', e.target.value)} autoComplete="tel" placeholder="+267 …" />{errs.phone && <span className="field-error">{errs.phone}</span>}</label>
                  <label className="field"><span>Company or property</span><input className="input" value={f.company} onChange={e => set('company', e.target.value)} /></label>
                  <label className="field"><span>Town / area</span><input className="input" list="town-options" value={f.town} onChange={e => set('town', e.target.value)} placeholder="e.g. Gaborone" /><datalist id="town-options">{towns.map(t => <option key={String(t.id ?? t.name)} value={String(t.name)} />)}</datalist></label>
                  <label className="field"><span>Email</span><input className="input" type="email" value={f.email} onChange={e => set('email', e.target.value)} autoComplete="email" placeholder="you@company.co.bw" />{errs.email && <span className="field-error">{errs.email}</span>}</label>
                  <label className="field"><span>Service</span><select className="input" value={f.service} onChange={e => set('service', e.target.value)}>{['Static guarding', 'Mobile patrol', 'Alarm response', 'Event security', 'Cash-in-transit escort', 'Other'].map(o => <option key={o}>{o}</option>)}</select></label>
                  <label className="field"><span>Guards needed (if known)</span><input className="input" type="number" min={0} value={f.guards} onChange={e => set('guards', e.target.value)} /></label>
                </div>
                <p className="form-hint">Leave a phone/WhatsApp number, an email, or both — whichever suits you. We reply the same way.</p>
                <label className="field"><span>Tell us about the site</span><textarea className="input" value={f.details} onChange={e => set('details', e.target.value)} placeholder="Location, hours you need cover, anything we should know" /></label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button className="btn btn-primary btn-lg" style={{ flex: '1 1 190px' }} type="submit" disabled={sending !== ''}>
                    {sending === 'email' ? 'Sending…' : <>Send by email <Mail size={18} /></>}
                  </button>
                  <button className="btn btn-lg" style={{ flex: '1 1 190px' }} type="button" onClick={sendOnWhatsApp} disabled={sending !== ''}>
                    Send on WhatsApp <MessageCircle size={18} />
                  </button>
                </div>
                <small style={{ color: 'var(--muted)' }}>Email sends your full inquiry to {QUOTE_INBOX}. WhatsApp opens with the same full inquiry ready to send. We only use your details to reply to this request.</small>
              </form>
            )}
          </div>
        </div>
      </section>

      <footer className="site-foot">
        <div className="wrap foot-grid">
          <div className="foot-brand">
            <div className="site-brand" style={{ marginBottom: 10 }}><BrandMark />{settings.companyName}</div>
            <p>{settings.tagline}. Based in {settings.address}, serving clients across Botswana.</p>
            <p className="foot-hours">{tk(settings.hours)}</p>
          </div>
          <div className="foot-col">
            <h4>Explore</h4>
            <a href="#services">Services</a><a href="#gallery">Our guards</a><a href="#why">Why us</a><a href="#coverage">Where we work</a><a href="#updates">Updates</a><a href="#faq">FAQ</a><a href="#quote">Get a quote</a>
          </div>
          <div className="foot-col foot-reach">
            <h4>Reach us</h4>
            {contacts.map((ct, i) => {
              const Ico = iconFor(String(ct.icon))
              const value = tk(String(ct.value ?? '')).trim()
              if (!value) return null
              const href = tk(String(ct.link ?? '')).trim()
              return href
                ? <a key={String(ct.id ?? i)} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel={href.startsWith('http') ? 'noreferrer' : undefined}><Ico size={16} /> {value}</a>
                : <div key={String(ct.id ?? i)}><Ico size={16} /> {value}</div>
            })}
          </div>
        </div>
        <div className="wrap foot-bottom" style={{ marginTop: 28, fontSize: 13 }}>© {new Date().getFullYear()} {settings.companyName}. All rights reserved.</div>
      </footer>

      <a className="wa-float" href={wa} target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp"><MessageCircle size={24} /><span>WhatsApp us</span></a>

      <nav className="mobile-bar" aria-label="Quick contact">
        <a href={tel}><Phone size={18} /> Call</a>
        <a href={wa} target="_blank" rel="noreferrer"><MessageCircle size={18} /> WhatsApp</a>
        <a href="#quote" className="mb-quote"><ArrowRight size={18} /> Get a quote</a>
      </nav>
    </>
  )
}
