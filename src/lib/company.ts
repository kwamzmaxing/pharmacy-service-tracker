// Company accounts: for the pharmacies and agencies that receive invoices from locums.
// A company keeps the invoice links it has been sent (companies/{uid}/invoices/{token}); each one still reads
// the locum's live copy at invoiceLinks/{token}, so payments and changes show up as the locum makes them.
// Reviews of locums (companies/{uid}/reviews/{locumUid}) are private: only that company can read them.
import { collection, deleteDoc, doc, getDoc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore"
import { db } from "./firebase"
import { addLinkEvent, type LinkDoc } from "./invoiceLinks"
import { today } from "./model"

export type Company = { name: string; contact: string; email: string }
/** One saved invoice: its link token, and whether this company has said it paid it. */
export type Saved = { token: string; addedAt: string; paidSent?: string }
/** A locum's invoice as the company sees it. `link` is null when the locum has withdrawn it. */
export type CoInvoice = Saved & { link: LinkDoc | null }
export type Review = { stars: number; again: "yes" | "maybe" | "no" | ""; note: string; locumName: string; updatedAt?: string }

export const getCompany = async (uid: string): Promise<Company | null> => {
  const s = await getDoc(doc(db, "companies", uid))
  return s.exists() ? (s.data() as Company) : null
}
export async function createCompany(uid: string, c: Company) {
  const clean = { name: c.name.trim().slice(0, 120) || "My company", contact: c.contact.trim().slice(0, 120), email: c.email.slice(0, 200) }
  await setDoc(doc(db, "companies", uid), { ...clean, created: serverTimestamp() })
  return clean
}
export const updateCompany = (uid: string, c: Pick<Company, "name" | "contact">) =>
  setDoc(doc(db, "companies", uid), { name: c.name.trim().slice(0, 120), contact: c.contact.trim().slice(0, 120) }, { merge: true })

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/
/** The token from a pasted invoice link (kasarx.co.uk/i/<token>), or from the bare token. */
export function tokenFromLink(text: string): string | null {
  const t = text.trim()
  const m = t.match(/\/i\/([A-Za-z0-9_-]{20,64})(?:[/?#].*)?$/)
  if (m) return m[1]
  return TOKEN.test(t) ? t : null
}

export const saveInvoice = (uid: string, token: string) =>
  setDoc(doc(db, "companies", uid, "invoices", token), { addedAt: today() }, { merge: true })
export const forgetInvoice = (uid: string, token: string) => deleteDoc(doc(db, "companies", uid, "invoices", token))

/** Tell the locum it's been paid (they see it in KASA.Rx), and remember it here. */
export async function markPaid(uid: string, token: string, date: string, by: string) {
  await addLinkEvent(token, { type: "paid", date, name: by })
  await setDoc(doc(db, "companies", uid, "invoices", token), { paidSent: date }, { merge: true })
}
export const askLocum = (token: string, text: string, by: string) => addLinkEvent(token, { type: "query", text, name: by })

export const saveReview = (uid: string, locum: string, r: Review) =>
  setDoc(doc(db, "companies", uid, "reviews", locum), {
    stars: Math.min(5, Math.max(1, Math.round(r.stars))), again: r.again, note: r.note.trim().slice(0, 2000),
    locumName: r.locumName.slice(0, 120), updatedAt: today(),
  })
export const removeReview = (uid: string, locum: string) => deleteDoc(doc(db, "companies", uid, "reviews", locum))

/** Live: the company's saved invoices with each locum's current copy, and its reviews. */
export function watchCompany(uid: string, on: (invoices: CoInvoice[], reviews: Record<string, Review>) => void) {
  const links = new Map<string, { saved: Saved; link: LinkDoc | null | undefined; stop: () => void }>()
  let reviews: Record<string, Review> = {}
  let savedReady = false
  const emit = () => {
    if (!savedReady || [...links.values()].some((x) => x.link === undefined)) return
    on([...links.values()].map((x) => ({ ...x.saved, link: x.link ?? null })), reviews)
  }
  const stopSaved = onSnapshot(collection(db, "companies", uid, "invoices"), (s) => {
    const seen = new Set<string>()
    for (const d of s.docs) {
      seen.add(d.id)
      const saved = { token: d.id, ...(d.data() as Omit<Saved, "token">) }
      const had = links.get(d.id)
      if (had) { had.saved = saved; continue }
      const entry = { saved, link: undefined as LinkDoc | null | undefined, stop: () => {} }
      links.set(d.id, entry)
      entry.stop = onSnapshot(doc(db, "invoiceLinks", d.id),
        (l) => { entry.link = l.exists() ? (l.data() as LinkDoc) : null; emit() },
        () => { entry.link = null; emit() })
    }
    for (const [k, v] of links) if (!seen.has(k)) { v.stop(); links.delete(k) }
    savedReady = true
    emit()
  })
  const stopReviews = onSnapshot(collection(db, "companies", uid, "reviews"), (s) => {
    reviews = Object.fromEntries(s.docs.map((d) => [d.id, d.data() as Review]))
    emit()
  })
  return () => { stopSaved(); stopReviews(); for (const v of links.values()) v.stop() }
}

/** Deletes everything this company has stored (not the locums' invoices, which are theirs). */
export async function deleteCompanyData(uid: string, invoices: CoInvoice[], reviews: Record<string, Review>) {
  await Promise.all([
    ...invoices.map((i) => forgetInvoice(uid, i.token).catch(() => {})),
    ...Object.keys(reviews).map((k) => removeReview(uid, k).catch(() => {})),
  ])
  await deleteDoc(doc(db, "companies", uid))
}

// ---- Working out the figures (no database calls, so they can be tested) ----

export type Standing = "paid" | "sent" | "overdue" | "due" | "withdrawn"
/** Where an invoice stands for the company paying it. */
export function standing(i: CoInvoice, on = today()): Standing {
  if (!i.link) return "withdrawn"
  if (i.link.snap.status === "paid") return "paid"
  if (i.paidSent) return "sent"
  return i.link.snap.due && i.link.snap.due < on ? "overdue" : "due"
}
const daysFrom = (a: string, b: string) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86_400_000)

export function totals(list: CoInvoice[], on = today()) {
  let toPay = 0, toPayN = 0, overdue = 0, overdueN = 0, sent = 0, sentN = 0, paidYear = 0
  const yearAgo = new Date(Date.parse(on + "T12:00:00Z") - 365 * 86_400_000).toISOString().slice(0, 10)
  for (const i of list) {
    const s = standing(i, on)
    const t = i.link?.snap.total || 0
    if (s === "due" || s === "overdue") { toPay += t; toPayN++ }
    if (s === "overdue") { overdue += t; overdueN++ }
    if (s === "sent") { sent += t; sentN++ }
    if (s === "paid" && (i.link?.snap.paidDate || "") >= yearAgo) paidYear += t
  }
  return { toPay, toPayN, overdue, overdueN, sent, sentN, paidYear }
}

export type LocumStats = {
  id: string; name: string; trading: string; email: string; phone: string; gphc: string
  invoices: number; invoiced: number; outstanding: number; first: string; last: string
  /** Average days from the invoice date to the locum marking it paid: how quickly this company pays them. */
  avgDaysToPay: number | null
}
/** One row per locum, newest work first. */
export function locumStats(list: CoInvoice[], on = today()): LocumStats[] {
  const by = new Map<string, LocumStats & { payDays: number[] }>()
  for (const i of list) {
    if (!i.link) continue
    const s = i.link.snap
    const id = i.link.owner
    const r = by.get(id) || { id, name: s.from.name || s.from.trading || "Locum", trading: s.from.trading || "", email: s.from.email || "", phone: s.from.phone || "", gphc: s.from.gphc || "", invoices: 0, invoiced: 0, outstanding: 0, first: "", last: "", avgDaysToPay: null, payDays: [] }
    r.invoices++
    r.invoiced += s.total || 0
    const st = standing(i, on)
    if (st === "due" || st === "overdue") r.outstanding += s.total || 0
    if (s.issued && (!r.first || s.issued < r.first)) r.first = s.issued
    if (s.issued && s.issued > r.last) { r.last = s.issued; r.name = s.from.name || r.name; r.email = s.from.email || r.email; r.phone = s.from.phone || r.phone }
    if (st === "paid" && s.paidDate && s.issued) r.payDays.push(Math.max(0, daysFrom(s.issued, s.paidDate)))
    by.set(id, r)
  }
  return [...by.values()]
    .map(({ payDays, ...r }) => ({ ...r, avgDaysToPay: payDays.length ? Math.round(payDays.reduce((a, b) => a + b, 0) / payDays.length) : null }))
    .sort((a, b) => b.last.localeCompare(a.last))
}

const cell = (v: string | number) => {
  const s = String(v)
  return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s
}
const STANDING_TEXT: Record<Standing, string> = { paid: "Paid", sent: "Payment sent, not yet confirmed", overdue: "Overdue", due: "Due", withdrawn: "Withdrawn by the locum" }
/** A spreadsheet of every invoice, for the accounts team. */
export function invoicesCsv(list: CoInvoice[], on = today()) {
  const rows = [["Invoice", "Locum", "GPhC", "Billed to", "Invoice date", "Due", "Period", "Total (£)", "Status", "Paid on"]]
  for (const i of list) {
    if (!i.link) continue
    const s = i.link.snap
    rows.push([s.number, s.from.name, s.from.gphc || "", s.to.name, s.issued, s.due, s.period || "", (s.total || 0).toFixed(2), STANDING_TEXT[standing(i, on)], s.paidDate || i.paidSent || ""])
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n"
}
