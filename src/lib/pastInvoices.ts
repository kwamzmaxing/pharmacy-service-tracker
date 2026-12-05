// Past invoices: for people who start using KASA.Rx partway through the tax year. Each invoice they
// upload and confirm is saved like one made here (so tax, charts and MTD records include it) with one
// matching log entry for the work, marked as invoiced, so nothing is counted twice.
import { dueDate, fmtDate, today, uid, type Data, type Entry, type Invoice } from "./model"

export type PastInvoice = {
  /** An existing pharmacy, or a new one to add by name. */
  clientId?: string
  newClient?: string
  number: string
  issued: string
  /** The dates of the work (default: the invoice date). */
  workFrom?: string | null
  workTo?: string | null
  total: number
  paidDate: string | null
}
const SERVICE = "Earlier invoices (added from your files)"
const pence = (n: number) => Math.round(n * 100) / 100

/** Problems that stop it being saved, in plain words; empty when it's fine. */
export function pastInvoiceProblem(x: PastInvoice, t = today()) {
  if (!x.clientId && !x.newClient?.trim()) return "Choose the pharmacy or agency it was for."
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.issued) || x.issued > t) return "Enter the invoice date (not in the future)."
  if (!(x.total > 0) || x.total >= 1_000_000) return "Enter the invoice total."
  if (x.paidDate !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(x.paidDate) || x.paidDate > t)) return "Enter the date it was paid (not in the future)."
  if (x.paidDate && x.paidDate < x.issued) return "The paid date is before the invoice date. Check both."
  return ""
}
/** An invoice already in KASA.Rx that looks like the same one (same pharmacy and number, or same date and total). */
export function sameInvoice(d: Data, x: PastInvoice) {
  return d.invoices.find((i) =>
    (x.clientId && i.clientId === x.clientId && x.number && i.number.trim().toLowerCase() === x.number.trim().toLowerCase()) ||
    (i.issued === x.issued && Math.abs(i.total - x.total) < 0.005))
}

export function addPastInvoice(d: Data, x: PastInvoice): Invoice {
  const p = d.profile
  let client = x.clientId ? d.clients.find((c) => c.id === x.clientId) : undefined
  if (!client && x.newClient?.trim()) {
    const name = x.newClient.trim().slice(0, 80)
    client = d.clients.find((c) => c.name.toLowerCase() === name.toLowerCase())
    if (!client) d.clients.push((client = { id: uid(), name, contact: "", email: "", phone: "", address: "", notes: "", created: new Date().toISOString() }))
  }
  let svc = d.services.find((s) => s.name === SERVICE)
  if (!svc) d.services.push((svc = { id: uid(), name: SERVICE, fee: 0, unit: "each" }))
  const total = pence(x.total)
  const workDate = x.workTo || x.issued
  const inv: Invoice = {
    id: uid(), number: x.number.trim().slice(0, 40) || "Earlier invoice", issued: x.issued, due: dueDate(x.issued, p.terms), terms: p.terms,
    period: x.workFrom && x.workTo && x.workFrom !== x.workTo ? `${fmtDate(x.workFrom)} – ${fmtDate(x.workTo)}` : fmtDate(workDate),
    from: { name: p.fullName, trading: p.tradingName, address: p.address, phone: p.phone, email: p.email, gphc: p.gphc },
    to: { name: client?.name || "", address: client?.address || "", email: client?.email || "" },
    clientId: client?.id,
    pay: { accountName: p.accountName, bankName: p.bankName, sortCode: p.sortCode, accountNumber: p.accountNumber },
    lines: [{ name: "Work invoiced (added from your files)", fee: total, qty: 1, amt: total }],
    total, entryIds: [], status: x.paidDate ? "paid" : "unpaid", paidDate: x.paidDate, reminders: [],
    created: new Date().toISOString(), imported: true,
  }
  const e: Entry = { id: uid(), serviceId: svc.id, date: workDate, qty: 1, fee: total, desc: `Invoice ${inv.number}`, invoiced: true, invoiceId: inv.id, ...(client ? { clientId: client.id } : {}) }
  inv.entryIds = [e.id]
  d.entries.push(e)
  d.invoices.push(inv)
  return inv
}
