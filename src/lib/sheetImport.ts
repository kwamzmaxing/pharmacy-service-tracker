// Import from a spreadsheet: for locums who've kept their shifts or invoices in Excel (or a CSV) for years.
// The file is read on the device; each row is checked, matched to a pharmacy (or a new one is added by
// name), and anything already in KASA.Rx is skipped so nothing is counted twice.
import { dueDate, today, uid, type Data, type Entry } from "./model"
import { csvRows, parseDate, parseMoney } from "./bank"
import { addPastInvoice, pastInvoiceProblem, sameInvoice, type PastInvoice } from "./pastInvoices"

export type Sheet = { name: string; rows: string[][] }
export type ImportKind = "shifts" | "invoices"
export type ShiftField = "date" | "pharmacy" | "start" | "end" | "break" | "hours" | "rate" | "amount" | "notes"
export type InvoiceField = "date" | "pharmacy" | "number" | "total" | "paid" | "status"
export type Field = ShiftField | InvoiceField
export const SHIFT_FIELDS: [ShiftField, string, boolean][] = [
  ["date", "Date worked", true], ["pharmacy", "Pharmacy or agency", false], ["start", "Start time", false], ["end", "Finish time", false],
  ["break", "Unpaid break (minutes)", false], ["hours", "Hours", false], ["rate", "Hourly rate", false], ["amount", "Pay for the shift", false], ["notes", "Notes", false],
]
export const INVOICE_FIELDS: [InvoiceField, string, boolean][] = [
  ["date", "Invoice date", true], ["pharmacy", "Pharmacy or agency", false], ["number", "Invoice number", false], ["total", "Total", true],
  ["paid", "Date paid", false], ["status", "Paid? (yes / no or status)", false],
]
export type Mapping = Partial<Record<Field, number>>

/* ---------- reading the file ---------- */
const pad = (n: number) => String(n).padStart(2, "0")
/** One cell as text: dates as YYYY-MM-DD, times as HH:MM (Excel keeps both as dates). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function cellText(v: any): string {
  if (v === null || v === undefined) return ""
  if (v instanceof Date) {
    if (v.getUTCFullYear() < 1901) return `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  }
  if (typeof v === "object") {
    if ("result" in v) return cellText(v.result)
    if ("richText" in v) return (v.richText as { text: string }[]).map((x) => x.text).join("")
    if ("text" in v) return String(v.text)
    return ""
  }
  return String(v).trim()
}
export async function readSheets(file: File): Promise<Sheet[]> {
  if (/\.(csv|txt)$/i.test(file.name)) return [{ name: file.name, rows: csvRows(await file.text()) }]
  const ExcelJS = (await import("exceljs")).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const out: Sheet[] = []
  wb.eachSheet((ws) => {
    const rows: string[][] = []
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = []
      row.eachCell({ includeEmpty: true }, (c, col) => { cells[col - 1] = cellText(c.value) })
      const r = Array.from(cells, (x) => x ?? "")
      if (r.some((x) => x)) rows.push(r)
    })
    if (rows.length) out.push({ name: ws.name, rows })
  })
  return out
}

/* ---------- working out the columns ---------- */
const TESTS: [Field, RegExp][] = [
  ["paid", /(date )?paid( on| date)?$|date paid|payment date|received( on)?$|paid on/],
  ["status", /status|^paid\??$|settled/],
  ["number", /invoice ?(no|number|#|ref)|^inv(oice)? ?(no|#)?$|^ref|^number$|^no\.?$/],
  ["date", /date|^day$|worked|issued|^when$/],
  ["pharmacy", /pharmacy|client|branch|store|location|employer|agency|customer|company|^where$|site|business|^to$/],
  ["start", /start|^from$|begin|time in|^in$/],
  ["end", /end|finish|^to time$|time out|^out$|^until$/],
  ["break", /break|unpaid/],
  ["hours", /hours|^hrs$|^hrs |duration/],
  ["rate", /rate|per hour|hourly|£ ?\/ ?h/],
  ["total", /total|amount|gross|value|invoiced|£/],
  ["amount", /total|amount|pay|fee|gross|earn|£|value/],
  ["notes", /note|comment|description|details/],
]
/** The header row (one of the first 10 with at least two recognised headings), or -1. */
export function findHeader(rows: string[][]): number {
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const hits = rows[i].filter((h) => TESTS.some(([, re]) => re.test(h.toLowerCase().trim()))).length
    if (hits >= 2 && rows[i].some((h) => /date|day|worked|issued/i.test(h))) return i
  }
  return -1
}
/** Which column holds what, from the headings. */
export function guessMapping(header: string[], kind: ImportKind): Mapping {
  const want = new Set<Field>((kind === "shifts" ? SHIFT_FIELDS : INVOICE_FIELDS).map((x) => x[0]))
  const m: Mapping = {}
  const used = new Set<number>()
  for (const [f, re] of TESTS) {
    if (!want.has(f) || m[f] !== undefined) continue
    const i = header.findIndex((h, k) => !used.has(k) && re.test(h.toLowerCase().trim()))
    if (i >= 0) { m[f] = i; used.add(i) }
  }
  return m
}
/** Shifts or invoices, from the headings. */
export function guessKind(header: string[]): ImportKind {
  const h = header.join(" ").toLowerCase()
  return /invoice|paid|status/.test(h) && !/hours|start|finish|rate/.test(h) ? "invoices" : "shifts"
}

/* ---------- turning rows into shifts or invoices ---------- */
/** "9:00", "09:00", "9am", "17.30", "1730" → "HH:MM", or null. */
export function parseTime(raw: string): string | null {
  const s = raw.trim().toLowerCase().replace(/\s/g, "")
  const m = s.match(/^(\d{1,2})(?:[:.](\d{2}))?(am|pm)?$/) || s.match(/^(\d{2})(\d{2})$/)
  if (!m) return null
  let h = Number(m[1]); const min = Number(m[2] || 0), ap = m[3]
  if (ap === "pm" && h < 12) h += 12
  if (ap === "am" && h === 12) h = 0
  return h <= 23 && min <= 59 ? `${pad(h)}:${pad(min)}` : null
}
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const r2 = (n: number) => Math.round(n * 100) / 100
const clean = (s: string) => s.replace(/\s+/g, " ").trim()

export type Row = { line: number; ok: boolean; problem?: string; duplicate?: boolean; note?: string; date: string; pharmacy: string; amount: number; describe: string }
export type ShiftRow = Row & { hours: number | null; rate: number | null; start?: string; end?: string; notes: string }
export type InvoiceRow = Row & { x: PastInvoice }

const findClient = (d: Data, name: string) => d.clients.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase())
const get = (r: string[], i?: number) => (i === undefined ? "" : clean(r[i] || ""))

export function shiftRows(d: Data, rows: string[][], start: number, m: Mapping, t = today()): ShiftRow[] {
  return rows.slice(start).map((r, k) => {
    const line = start + k + 1
    const date = parseDate(get(r, m.date)) || ""
    const pharmacy = get(r, m.pharmacy).slice(0, 80)
    const st = parseTime(get(r, m.start)) || undefined, en = parseTime(get(r, m.end)) || undefined
    const brk = Math.max(0, Number(get(r, m.break).replace(/[^\d.]/g, "")) || 0)
    let hours = parseMoney(get(r, m.hours))
    if (hours === null && st && en) { let span = mins(en) - mins(st); if (span <= 0) span += 24 * 60; hours = r2((span - brk) / 60) }
    const rate = parseMoney(get(r, m.rate))
    const given = parseMoney(get(r, m.amount))
    const amount = given !== null ? Math.abs(given) : hours !== null && rate !== null ? r2(hours * rate) : 0
    const base = { line, date, pharmacy, amount, hours, rate, start: st, end: en, notes: get(r, m.notes).slice(0, 120), describe: "" }
    base.describe = [pharmacy || "No pharmacy", hours ? `${hours} hrs` : "", rate ? `£${rate}/hr` : ""].filter(Boolean).join(" · ")
    if (!date) return { ...base, ok: false, problem: "No date we can read" }
    if (date > t) return { ...base, ok: false, problem: "In the future: add booked shifts in My shifts" }
    if (!(amount > 0)) return { ...base, ok: false, problem: "No pay: needs hours and a rate, or the pay for the shift" }
    if (amount >= 100_000) return { ...base, ok: false, problem: "The pay looks too big" }
    const c = pharmacy ? findClient(d, pharmacy) : undefined
    const duplicate = d.entries.some((e) => e.date === date && Math.abs(e.qty * e.fee - amount) < 0.01 && (!c || !e.clientId || e.clientId === c.id))
    return { ...base, ok: !duplicate, duplicate, ...(duplicate ? { problem: "Already in your log" } : {}) }
  })
}

export function invoiceRows(d: Data, rows: string[][], start: number, m: Mapping, t = today()): InvoiceRow[] {
  return rows.slice(start).map((r, k) => {
    const line = start + k + 1
    const date = parseDate(get(r, m.date)) || ""
    const pharmacy = get(r, m.pharmacy).slice(0, 80)
    const total = Math.abs(parseMoney(get(r, m.total)) ?? 0)
    const paidRaw = get(r, m.paid), status = get(r, m.status).toLowerCase()
    let paidDate = parseDate(paidRaw)
    let note: string | undefined
    const saysPaid = /^(yes|y|paid|settled|true|✓|x)$/.test(status) || (!!paidRaw && !paidDate && /^(yes|y|paid|✓)$/i.test(paidRaw))
    if (!paidDate && saysPaid && date) { paidDate = dueDate(date, d.profile.terms); if (paidDate > t) paidDate = t; note = "Paid, date not given: we’ve used the due date. Change it on the Invoices tab if you know it." }
    const c = pharmacy ? findClient(d, pharmacy) : undefined
    const x: PastInvoice = { ...(c ? { clientId: c.id } : { newClient: pharmacy }), number: get(r, m.number).slice(0, 40), issued: date, total, paidDate: paidDate || null }
    const describe = [pharmacy || "No pharmacy", x.number && `No. ${x.number}`, paidDate ? "paid" : "unpaid"].filter(Boolean).join(" · ")
    const base = { line, date, pharmacy, amount: total, describe, x, ...(note ? { note } : {}) }
    const problem = !date ? "No date we can read" : pastInvoiceProblem(x, t)
    if (problem) return { ...base, ok: false, problem }
    const duplicate = !!sameInvoice(d, x)
    return { ...base, ok: !duplicate, duplicate, ...(duplicate ? { problem: "Already in KASA.Rx" } : {}) }
  })
}

/** New pharmacies the import would add (names not already saved). */
export const newPharmacies = (d: Data, rows: Row[]) =>
  [...new Set(rows.filter((r) => r.ok && r.pharmacy && !findClient(d, r.pharmacy)).map((r) => r.pharmacy))]

/** Add the shifts to the log. `invoiced`: already invoiced elsewhere (kept as a record of the work). */
export function addShifts(d: Data, rows: ShiftRow[], invoiced: boolean) {
  let n = 0
  for (const r of rows.filter((x) => x.ok)) {
    let client = r.pharmacy ? findClient(d, r.pharmacy) : undefined
    if (!client && r.pharmacy) d.clients.push((client = { id: uid(), name: r.pharmacy, contact: "", email: "", phone: "", address: "", notes: "", created: new Date().toISOString() }))
    const hourly = r.hours !== null && r.hours > 0 && r.rate !== null && r.rate > 0 && Math.abs(r.hours * r.rate - r.amount) < 0.02
    let svc = hourly ? d.services.find((x) => /hour/i.test(x.name)) : d.services.find((x) => /shift|day rate/i.test(x.name) && (x.unit ?? "each") === "each")
    if (!svc) d.services.push((svc = hourly ? { id: uid(), name: "Hours Worked", fee: r.rate!, unit: "hour" } : { id: uid(), name: "Shift (fixed pay)", fee: r.amount, unit: "each" }))
    const desc = [r.start && r.end ? `Shift ${r.start}–${r.end}` : "Shift", r.notes].filter(Boolean).join(" · ").slice(0, 120)
    const e: Entry = { id: uid(), serviceId: svc.id, date: r.date, qty: hourly ? r.hours! : 1, fee: hourly ? r.rate! : r.amount, desc: desc + " (imported)", invoiced, ...(client ? { clientId: client.id } : {}) }
    d.entries.push(e)
    n++
  }
  return n
}
export function addInvoices(d: Data, rows: InvoiceRow[]) {
  let n = 0
  for (const r of rows.filter((x) => x.ok)) { if (!sameInvoice(d, r.x)) { addPastInvoice(d, r.x); n++ } }
  return n
}
