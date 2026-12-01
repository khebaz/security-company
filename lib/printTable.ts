/** Shared PDF export via a hidden iframe + the browser print dialog.
 *  Used by every module export; payroll has its own (landscape) printer. */

export type PrintCol = { key: string; label: string; align?: 'left' | 'right'; width?: string }
export type PrintRow = Record<string, string | number>

export function printTable(opts: {
  company: string
  title: string
  subtitle?: string
  cols: PrintCol[]
  rows: PrintRow[]
  totals?: Record<string, string | number> | null
  filename?: string
}) {
  if (typeof document === 'undefined') return
  const esc = (s: unknown) => String(s ?? '')
    .replace(/&/g, AMP)
    .replace(/</g, LT)
    .replace(/>/g, GT)
  const { company, title, subtitle, cols, rows, totals } = opts
  const landscape = cols.length >= 5
  let body = ''
  for (const r of rows) {
    body += `<tr>${cols.map(c => `<td class="${c.align === 'right' ? 'n' : ''}">${esc(r[c.key])}</td>`).join('')}</tr>`
  }
  let foot = ''
  if (totals) {
    const firstIdx = cols.findIndex(c => c.key in totals)
    if (firstIdx >= 0) {
      const span = Math.max(1, firstIdx)
      foot = `<tr class="grand"><td colspan="${span}">Totals</td>${cols.map((c, i) =>
        i < span ? '' : `<td class="n">${esc(totals[c.key] ?? '')}</td>`).join('')}</tr>`
    }
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:12mm}*{box-sizing:border-box}
  body{font-family:Arial,Helvetica,sans-serif;color:#1b1b1b;margin:0}
  h1{font-size:18px;margin:0 0 2px}h2{font-size:12px;font-weight:400;margin:0 0 12px;color:#555}
  table{width:100%;border-collapse:collapse;font-size:11px}
  th,td{border:1px solid #bbb;padding:5px 6px;text-align:left;vertical-align:top}
  th{background:#eee;text-transform:uppercase;font-size:9px;letter-spacing:.05em;white-space:nowrap}
  tr:nth-child(even) td{background:#f7f7f7}
  .n{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
  .grand td{background:#1b1b1b;color:#fff;font-weight:700;text-align:right}
  .head{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:10px}
  .foot{font-size:10px;color:#777;margin-top:8px}</style></head><body>
  <div class="head"><div><h1>${esc(company)} — ${esc(title)}</h1><h2>${esc(subtitle || new Date().toLocaleDateString('en-GB'))} · ${rows.length} record${rows.length === 1 ? '' : 's'} · generated ${new Date().toLocaleString('en-GB')}</h2></div></div>
  <table><thead><tr>${cols.map(c => `<th${c.width ? ` style="width:${c.width}"` : ''}>${esc(c.label)}</th>`).join('')}</tr></thead>
  <tbody>${body}${foot}</tbody></table>
  <div class="foot">Exported from the ${esc(company)} system.</div>
  </body></html>`
  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(frame)
  const doc = frame.contentDocument
  if (!doc) { frame.remove(); return }
  doc.open(); doc.write(html); doc.close()
  window.setTimeout(() => {
    try { frame.contentWindow?.focus(); frame.contentWindow?.print() } catch {}
    window.setTimeout(() => frame.remove(), 60000)
  }, 300)
}

// HTML entity strings built from codes so source editors cannot mangle them.
const AMP = '&' + 'amp;'
const LT = '&' + 'lt;'
const GT = '&' + 'gt;'
