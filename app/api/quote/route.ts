import { NextResponse } from 'next/server'
import { readData, writeData } from '@/lib/fileStore'
import { originCheck } from '@/lib/apiGuard.server'
import { rateLimit, clientKey } from '@/lib/rateLimit'
import { mailConfigured, quoteEmail, sendMail } from '@/lib/mail'
import { env } from '@/lib/env'
import { quoteMailtoHref, quoteSubject, quoteText } from '@/lib/quoteMessage'
import type { Rec } from '@/lib/modules'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const str = (v: unknown, max = 2000) => String(v ?? '').trim().slice(0, max)
const uid = () => Math.random().toString(36).slice(2, 10)

/**
 * Public endpoint for the website quote form. It appends one quote record and
 * can notify the office by email. The WhatsApp option is a client-side deep
 * link, but the lead is still saved here so the portal has a copy.
 */
export async function POST(request: Request) {
  const csrf = originCheck(request)
  if (csrf) return new NextResponse(csrf.body, { status: csrf.status })
  if (!rateLimit(clientKey(request, 'quote'), 8, 60 * 60 * 1000)) {
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 })
  }

  let body: Record<string, unknown>
  try {
    body = await request.json()
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('bad')
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 })
  }

  const name = str(body.name, 200)
  const phone = str(body.phone, 60)
  const email = str(body.email, 200)
  const channel = body.channel === 'whatsapp' ? 'whatsapp' : 'email'
  if (!name) return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 })
  const phoneOk = phone.replace(/\D/g, '').length >= 7
  const emailOk = /^\S+@\S+\.\S+$/.test(email)
  if (!phoneOk && !emailOk) return NextResponse.json({ error: 'Add a phone or an email so we can reach you.' }, { status: 400 })

  const quote: Rec = {
    id: `quote-web-${uid()}`,
    name,
    company: str(body.company, 200),
    town: str(body.town, 200),
    phone,
    email,
    service: str(body.service, 120),
    guards: Number(body.guards) >= 0 ? Number(body.guards) : 0,
    received: new Date().toISOString().slice(0, 10),
    status: 'New',
    channel: channel === 'whatsapp' ? 'WhatsApp' : 'Email',
    details: str(body.details, 4000),
  }

  let saved = false
  try {
    const data = await readData()
    await writeData({ ...data, quotes: [quote, ...(data.quotes || [])].slice(0, 2000) })
    saved = true
  } catch {
    return NextResponse.json({ error: 'Could not save your request. Please try again.' }, { status: 500 })
  }

  // WhatsApp is handled by the browser (wa.me). No server-side send here.
  if (channel === 'whatsapp') {
    return NextResponse.json({ ok: true, saved, emailSent: false })
  }

  const mailto = quoteMailtoHref(env.quoteInbox, {
    name, company: String(quote.company || ''), town: String(quote.town || ''), phone, email,
    service: String(quote.service || ''), guards: Number(quote.guards || 0), details: String(quote.details || ''),
  })

  if (!mailConfigured()) {
    // No SMTP on this server: hand the visitor a fully written email draft so
    // the inquiry still reaches portsahara@proton.me from their mail app.
    console.info(`[quote-email] SMTP not configured. Quote saved ${quote.id}. Draft: ${mailto}`)
    return NextResponse.json({
      ok: true,
      saved,
      emailSent: false,
      fallback: 'mailto',
      mailto,
      message: 'Your request is saved. Your email app will open with the full inquiry — press Send to deliver it.',
    })
  }

  try {
    const mail = quoteEmail({
      name, company: String(quote.company || ''), town: String(quote.town || ''), phone, email,
      service: String(quote.service || ''), guards: Number(quote.guards || 0), details: String(quote.details || ''),
    })
    await sendMail({
      to: env.quoteInbox,
      subject: quoteSubject({ name, town: String(quote.town || '') }),
      text: quoteText({ name, company: String(quote.company || ''), town: String(quote.town || ''), phone, email, service: String(quote.service || ''), guards: Number(quote.guards || 0), details: String(quote.details || '') }),
      html: mail.html,
      replyTo: emailOk ? email : undefined,
    })
    return NextResponse.json({ ok: true, saved, emailSent: true, message: 'Your request has been emailed to our office.' })
  } catch (err) {
    console.error('quote email failed', err)
    return NextResponse.json({
      ok: true,
      saved,
      emailSent: false,
      fallback: 'mailto',
      mailto,
      message: 'Your request is saved, but the office email could not be sent automatically. Your email app will open with the full inquiry.',
    })
  }
}