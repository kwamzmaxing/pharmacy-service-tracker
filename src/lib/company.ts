// Company accounts: for the pharmacies and agencies that receive invoices from locums.
// A company keeps the invoice links it has been sent (companies/{uid}/invoices/{token}); each one still reads
// the locum's live copy at invoiceLinks/{token}, so payments and changes show up as the locum makes them.
// Reviews of locums (companies/{uid}/reviews/{locumUid}) are private: only that company can read them.
import { collection, deleteDoc, doc, getDoc, getDocFromCache, getDocs, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore"
import { db } from "./firebase"
import { addLinkEvent, type LinkDoc } from "./invoiceLinks"
import { today } from "./model"
import { call } from "./board"
import { wipeOwnRecords } from "./cloud"
import type { Setup } from "./employer"

export type Company = { name: string; contact: string; email: string; reminders?: boolean; emails?: string[]; /** Shift posting, saved by the server (lib/employer.ts) */ setup?: Setup }
/** One saved invoice: its link token, and whether this company has said it paid it. */
export type Saved = { token: string; addedAt?: string; paidSent?: string; hidden?: boolean }
/** A locum's invoice as the company sees it. `link` is null when the locum has withdrawn it. */
export type CoInvoice = Saved & { link: LinkDoc | null; /** Found because it was sent to this account's email */ byEmail?: boolean }
export type Review = { stars: number; again: "yes" | "maybe" | "no" | ""; note: string; locumName: string; updatedAt?: string; /** Board shifts this rating covers ("rate the locum" after a shift) */ shifts?: string[] }

/** The company account, null if this login isn't one, or "unknown" when offline and it isn't on this device. */
export const getCompany = async (uid: string): Promise<Company | null | "unknown"> => {
  const ref = doc(db, "companies", uid)
  const s = await getDoc(ref).catch(() => getDocFromCache(ref).catch(() => null))
  if (!s) return "unknown"
  return s.exists() ? (s.data() as Company) : null
}
export async function createCompany(uid: string, c: Company) {
  const clean = { name: c.name.trim().slice(0, 120) || "My company", contact: c.contact.trim().slice(0, 120), email: c.email.slice(0, 200) }
  await setDoc(doc(db, "companies", uid), { ...clean, created: serverTimestamp() })
  return clean
}
export const updateCompany = (uid: string, c: Pick<Company, "name" | "contact">) =>
  setDoc(doc(db, "companies", uid), { name: c.name.trim().slice(0, 120), contact: c.contact.trim().slice(0, 120) }, { merge: true })

export const setReminders = (uid: string, on: boolean) => setDoc(doc(db, "companies", uid), { reminders: on }, { merge: true })
/** A second email (e.g. accounts@): a code is emailed to it, and entering the code adds it. */
export const addEmail = (email: string) => call<{ email: string }, { sent: boolean }>("addCompanyEmail", { email })
export const confirmEmail = (code: string) => call<{ code: string }, { email: string; added: number }>("confirmCompanyEmail", { code })
export const removeEmail = (email: string) => call<{ email: string }, { ok: boolean }>("removeCompanyEmail", { email })
/** Brings invoices sent to the extra emails into the list. */
export const syncInvoices = () => call<unknown, { added: number }>("syncCompanyInvoices", {})

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/
/** The token from a pasted invoice link (kasarx.co.uk/i/<token>), or from the bare token. */
export function tokenFromLink(text: string): string | null {
  const t = text.trim()
  const m = t.match(/\/i\/([A-Za-z0-9_-]{20,64})(?:[/?#].*)?$/)
  if (m) return m[1]
  return TOKEN.test(t) ? t : null
}

export const saveInvoice = (uid: string, token: string) =>
  setDoc(doc(db, "companies", uid, "invoices", token), { addedAt: today(), hidden: false }, { merge: true })
/** Take it off the list (it stays hidden even though it was sent to this account's email). */
export const forgetInvoice = (uid: string, token: string) => setDoc(doc(db, "companies", uid, "invoices", token), { hidden: true }, { merge: true })

/** Tell the locum it's been paid (they see it in KASA.Rx), and remember it here. */
export async function markPaid(uid: string, token: string, date: string, by: string) {
  await addLinkEvent(token, { type: "paid", date, name: by })
  await setDoc(doc(db, "companies", uid, "invoices", token), { paidSent: date }, { merge: true })
}
export const askLocum = (token: string, text: string, by: string) => addLinkEvent(token, { type: "query", text, name: by })

export const saveReview = (uid: string, locum: string, r: Review) =>
  setDoc(doc(db, "companies", uid, "reviews", locum), {
    stars: Math.min(5, Math.max(1, Math.round(r.stars))), again: r.again, note: r.note.trim().slice(0, 2000),
    locumName: r.locumName.slice(0, 120), updatedAt: today(), ...(r.shifts?.length ? { shifts: r.shifts.slice(-200) } : {}),
  })
export const removeReview = (uid: string, locum: string) => deleteDoc(doc(db, "companies", uid, "reviews", locum))

/**
 * Live: the company's invoices with each locum's current copy, and its reviews. Invoices come from two places:
 * links the company saved, and (once its email is confirmed) every invoice a locum sent to that email.
 */
export function watchCompany(uid: string, email: string | null, on: (invoices: CoInvoice[], reviews: Record<string, Review>) => void) {
  const saved = new Map<string, { saved: Saved; link: LinkDoc | null | undefined; stop: () => void }>()
  let mailed = new Map<string, LinkDoc>()
  let reviews: Record<string, Review> = {}
  let savedReady = false, mailedReady = !email
  const emit = () => {
    if (!savedReady || !mailedReady) return
    if ([...saved.entries()].some(([k, x]) => x.link === undefined && !mailed.has(k))) return
    const out: CoInvoice[] = []
    for (const [k, l] of mailed) { const sv = saved.get(k)?.saved; if (!sv?.hidden) out.push({ token: k, ...sv, link: l, byEmail: true }) }
    for (const [k, x] of saved) if (!mailed.has(k) && !x.saved.hidden) out.push({ ...x.saved, link: x.link ?? null })
    on(out, reviews)
  }
  const stopSaved = onSnapshot(collection(db, "companies", uid, "invoices"), (s) => {
    const seen = new Set<string>()
    for (const d of s.docs) {
      seen.add(d.id)
      const sv = { token: d.id, ...(d.data() as Omit<Saved, "token">) }
      const had = saved.get(d.id)
      if (had) { had.saved = sv; continue }
      const entry = { saved: sv, link: undefined as LinkDoc | null | undefined, stop: () => {} }
      saved.set(d.id, entry)
      entry.stop = onSnapshot(doc(db, "invoiceLinks", d.id),
        (l) => { entry.link = l.exists() ? (l.data() as LinkDoc) : null; emit() },
        () => { entry.link = null; emit() })
    }
    for (const [k, v] of saved) if (!seen.has(k)) { v.stop(); saved.delete(k) }
    savedReady = true
    emit()
  }, () => { savedReady = true; emit() })
  const stopMailed = email
    ? onSnapshot(query(collection(db, "invoiceLinks"), where("toEmails", "array-contains", email.toLowerCase())),
      (s) => { mailed = new Map(s.docs.map((d) => [d.id, d.data() as LinkDoc])); mailedReady = true; emit() },
      () => { mailedReady = true; emit() })
    : () => {}
  const stopReviews = onSnapshot(collection(db, "companies", uid, "reviews"), (s) => {
    reviews = Object.fromEntries(s.docs.map((d) => [d.id, d.data() as Review]))
    emit()
  })
  return () => { stopSaved(); stopMailed(); stopReviews(); for (const v of saved.values()) v.stop() }
}

/** Deletes everything this company has stored (not the locums' invoices, which are theirs). */
export async function deleteCompanyData(uid: string) {
  for (const c of ["invoices", "reviews"]) {
    const s = await getDocs(collection(db, "companies", uid, c))
    await Promise.all(s.docs.map((d) => deleteDoc(d.ref).catch(() => {})))
  }
  // Shift posting: held and posted shifts, and the pharmacy's verification
  await wipeOwnRecords(uid).catch(() => {})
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
