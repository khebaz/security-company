/** Phase 4 placeholder tax (NOT tax advice; no tax provider; not auto-tax). */
export type TaxConfig = { rateBps?: number; jurisdiction?: string; taxId?: string; scheme?: 'vat' | 'gst' | 'sales' | 'none' }
export function calculateTax(amountMinor: number, tax: TaxConfig = {}): { amountMinor: number; taxMinor: number; totalMinor: number } {
  const rateBps = tax.scheme === 'none' ? 0 : (tax.rateBps ?? 0)
  const taxMinor = Math.round((amountMinor * rateBps) / 10_000)
  return { amountMinor, taxMinor, totalMinor: amountMinor + taxMinor }
}
export const TAX_NOTICE = 'Draft placeholder; not tax advice; verify VAT/GST/sales-tax obligations; no tax provider.'
