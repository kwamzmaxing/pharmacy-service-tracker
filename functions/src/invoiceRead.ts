// What KASA.Rx asks Claude for when reading a past invoice (a PDF or a photo), and how the answer is
// checked before it reaches the app. The person confirms every figure before anything is saved.
export type InvoiceReading = {
  isInvoice: boolean
  number: string | null
  issued: string | null
  billedTo: string | null
  issuedBy: string | null
  total: number | null
  workFrom: string | null
  workTo: string | null
  paidDate: string | null
}

export const SYSTEM = `You read invoices that UK self-employed locum pharmacists sent to pharmacies or agencies for their work, so they can add earlier invoices to their records.
Read only what is printed on the document. Never guess a figure or date that isn't visible: use null instead.
- is_invoice: false if the document isn't an invoice (a receipt for something the pharmacist bought, a payslip or a letter are not).
- invoice_number: the invoice number or reference as printed.
- issued: the invoice date as YYYY-MM-DD. UK documents write dates day first (03/04/2026 is 3 April 2026).
- billed_to: the pharmacy, company or agency the invoice is addressed to, briefly.
- issued_by: the person or business who sent the invoice, briefly.
- total: the total amount due in pounds sterling (after any VAT, not a subtotal), as a number such as 1250.5. null if not in pounds or unreadable.
- work_from, work_to: the first and last dates of the work the invoice covers, as YYYY-MM-DD, from the line items or a stated period. null if not shown.
- paid_date: only if the document itself says it was paid (for example "Paid 12/05/2026" or a paid stamp with a date), that date as YYYY-MM-DD; otherwise null.`

const day = { anyOf: [{ type: "string", format: "date" }, { type: "null" }] }
const text = { anyOf: [{ type: "string" }, { type: "null" }] }
export const SCHEMA = {
  type: "object",
  properties: {
    is_invoice: { type: "boolean" },
    invoice_number: text, issued: day, billed_to: text, issued_by: text,
    total: { anyOf: [{ type: "number" }, { type: "null" }] },
    work_from: day, work_to: day, paid_date: day,
  },
  required: ["is_invoice", "invoice_number", "issued", "billed_to", "issued_by", "total", "work_from", "work_to", "paid_date"],
  additionalProperties: false,
} as const

const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().replace(/\s+/g, " ").slice(0, n) : null)
const realDate = (s: unknown, today: string) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + "T12:00:00Z")
  return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s || s > today || s < "2015-01-01" ? null : s
}
/** Turn Claude's JSON into a reading the app can trust: real past dates, a sensible amount, short text. */
export function cleanInvoice(raw: unknown, today: string): InvoiceReading {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const total = typeof r.total === "number" && Number.isFinite(r.total) && r.total > 0 && r.total < 1_000_000 ? Math.round(r.total * 100) / 100 : null
  let workFrom = realDate(r.work_from, today), workTo = realDate(r.work_to, today)
  if (workFrom && workTo && workTo < workFrom) [workFrom, workTo] = [workTo, workFrom]
  return {
    isInvoice: r.is_invoice !== false, number: clip(r.invoice_number, 40), issued: realDate(r.issued, today),
    billedTo: clip(r.billed_to, 80), issuedBy: clip(r.issued_by, 80), total, workFrom, workTo, paidDate: realDate(r.paid_date, today),
  }
}
