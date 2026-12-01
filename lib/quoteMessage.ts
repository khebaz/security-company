/**
 * One source of truth for a website quote request.
 *
 * The same text is used in the notification email, the WhatsApp deep link and
 * the fallback mailto draft, so the office always receives the full inquiry
 * instead of a one-line "I would like a quote".
 */

export const QUOTE_INBOX = 'portsahara@proton.me'

export type QuoteInput = {
  name: string
  company?: string
  town?: string
  phone?: string
  email?: string
  service?: string
  guards?: number | string
  details?: string
}

const line = (label: string, value: unknown) => {
  const text = String(value ?? '').trim()
  return text ? `${label}: ${text}` : ''
}

/** Plain-text inquiry. WhatsApp renders the line breaks; mail clients do too. */
export function quoteText(q: QuoteInput): string {
  const rows = [
    'Hello Port Sahara Security,',
    '',
    'I would like a security service quote. Please find my inquiry below.',
    '',
    line('Name', q.name),
    line('Company / property', q.company),
    line('Town / area', q.town),
    line('Phone / WhatsApp', q.phone),
    line('Email', q.email),
    line('Service required', q.service),
    line('Guards needed', q.guards),
    '',
    'Site details:',
    String(q.details ?? '').trim() || '(Not provided)',
    '',
    'Please contact me to discuss the next step.',
  ].filter((v, i, all) => v !== '' || (i > 0 && all[i - 1] !== ''))
  return rows.join('\n').trim()
}

/** Compact single-line subject for email. */
export function quoteSubject(q: QuoteInput): string {
  const who = String(q.name || 'Website visitor').trim()
  const where = String(q.town || q.company || '').trim()
  return `New quote request — ${who}${where ? ` (${where})` : ''}`
}

export function quoteWhatsAppHref(number: string, q: QuoteInput): string {
  const digits = String(number || '').replace(/\D/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(quoteText(q))}`
}

export function quoteMailtoHref(address: string, q: QuoteInput): string {
  return `mailto:${address}?subject=${encodeURIComponent(quoteSubject(q))}&body=${encodeURIComponent(quoteText(q))}`
}