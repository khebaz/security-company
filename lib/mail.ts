import 'server-only'
import nodemailer, { type Transporter } from 'nodemailer'
import { env } from './env'

let transporter: Transporter | null = null

export function mailConfigured(): boolean {
  return !!(env.smtpHost && (env.smtpFrom || env.smtpUser))
}

function getTransporter() {
  if (transporter) return transporter
  if (!mailConfigured()) throw new Error('SMTP is not configured')
  transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    auth: env.smtpUser ? { user: env.smtpUser, pass: env.smtpPass } : undefined,
  })
  return transporter
}

export async function sendMail(opts: { to: string; subject: string; text: string; html: string; replyTo?: string }) {
  const t = getTransporter()
  await t.sendMail({
    from: env.smtpFrom || env.smtpUser,
    to: opts.to,
    replyTo: opts.replyTo,
    subject: opts.subject,
    text: opts.text,
    html: opts.html,
  })
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function quoteEmail(quote: {
  name: string
  company?: string
  town?: string
  phone?: string
  email?: string
  service?: string
  guards?: number | string
  details?: string
}) {
  const rows: Array<[string, string]> = [
    ['Name', String(quote.name || '')],
    ['Company / property', String(quote.company || '')],
    ['Town / area', String(quote.town || '')],
    ['Phone / WhatsApp', String(quote.phone || '')],
    ['Email', String(quote.email || '')],
    ['Service required', String(quote.service || '')],
    ['Guards needed', String(quote.guards ?? '')],
  ]
  const detailRows = rows.filter(([, v]) => v.trim() !== '')
  const text = [
    'Hello Port Sahara Security,',
    '',
    'A new quote request was submitted on the website.',
    '',
    ...detailRows.map(([k, v]) => `${k}: ${v}`),
    '',
    'Site details:',
    String(quote.details || '').trim() || '(Not provided)',
  ].join('\n')

  const table = detailRows.map(([k, v]) => `<tr><td style="padding:7px 14px 7px 0;color:#667482;font-size:13px;white-space:nowrap;vertical-align:top;">${escapeHtml(k)}</td><td style="padding:7px 0;color:#17222d;font-size:14px;font-weight:600;">${escapeHtml(v)}</td></tr>`).join('')
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2ed;font-family:Arial,sans-serif;color:#17222d;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #d9dde2;border-radius:14px;overflow:hidden;">
      <tr><td style="background:#101f2b;padding:22px 28px;color:#eaf0f5;">
        <div style="font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#8fa3b5;">Website inquiry</div>
        <div style="font-size:22px;font-weight:700;margin-top:4px;">New quote request</div>
      </td></tr>
      <tr><td style="padding:26px 28px;">
        <table cellpadding="0" cellspacing="0" style="width:100%;">${table}</table>
        <div style="margin-top:20px;padding-top:18px;border-top:1px solid #e6e9ed;">
          <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#667482;margin-bottom:8px;">Site details</div>
          <div style="white-space:pre-wrap;font-size:14px;line-height:1.65;color:#3d4b55;">${escapeHtml(quote.details || '(Not provided)')}</div>
        </div>
        <p style="margin:22px 0 0;font-size:12.5px;color:#8a96a2;">Reply directly to this email to reach the client${quote.email ? ` at ${escapeHtml(quote.email)}` : ''}.</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`
  return { subject: 'New quote request from the website', text, html }
}

export function passwordResetEmail(resetUrl: string, minutes: number) {
  const subject = 'Reset your Port Sahara portal password'
  const text = [
    'A password reset was requested for your Port Sahara portal account.',
    '',
    `Reset your password: ${resetUrl}`,
    '',
    `This link expires in ${minutes} minutes. If you did not request this, ignore this email.`,
  ].join('\n')
  const html = `<!doctype html><html><body style="margin:0;background:#f4f2ed;font-family:Arial,sans-serif;color:#17222d;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d9dde2;border-radius:14px;overflow:hidden;">
      <tr><td style="background:#101f2b;padding:24px 28px;color:#eaf0f5;font-size:20px;font-weight:700;letter-spacing:.01em;">Port Sahara Security</td></tr>
      <tr><td style="padding:28px;">
        <p style="margin:0 0 12px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#667482;">Portal access</p>
        <h1 style="margin:0 0 14px;font-size:28px;line-height:1.2;color:#17222d;">Reset your password</h1>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#3d4b55;">A password reset was requested for your Port Sahara portal account. Use the button below to choose a new password.</p>
        <p style="margin:0 0 24px;"><a href="${resetUrl}" style="display:inline-block;background:#17222d;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:9px;font-weight:700;font-size:14px;">Reset password</a></p>
        <p style="margin:0 0 10px;font-size:13px;line-height:1.6;color:#667482;">This link expires in ${minutes} minutes. If you did not request this, you can ignore this email.</p>
        <p style="margin:0;font-size:12px;line-height:1.6;color:#8a96a2;word-break:break-all;">If the button does not work, open this link:<br>${resetUrl}</p>
      </td></tr>
    </table>
  </td></tr></table></body></html>`
  return { subject, text, html }
}