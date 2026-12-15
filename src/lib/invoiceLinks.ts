// Invoice links: a private web address for each invoice (kasarx.co.uk/i/<token>) that the pharmacy can open
// without an account to view or download it, tell the locum it's paid, or ask a question.
// The link holds a copy of the invoice; the pharmacy's actions are stored as "events" only the locum can read.
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore"
import { db } from "./firebase"
import { siteUrl } from "@/config"
import { depositOf, shownLines, type Invoice } from "./model"

export type LinkSnapshot = Pick<Invoice, "number" | "issued" | "due" | "terms" | "period" | "from" | "to" | "pay" | "lines" | "total" | "status" | "paidDate" | "deposit">
export type LinkDoc = { owner: string; invoiceId: string; snap: LinkSnapshot; toEmails?: string[]; logo?: string; updatedAt?: unknown }
export type LinkEvent = { id: string; type: "viewed" | "paid" | "query"; at: Date | null; date?: string; text?: string; name?: string }

/** 24 random bytes: impossible to guess, so only people sent the link can open it. */
export function newToken() {
  const b = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
export const linkUrl = (token: string) => `${siteUrl}i/${token}`

/** What the pharmacy sees: the invoice as it is now (rows with the same name combined). */
export function snapshotOf(inv: Invoice): LinkSnapshot {
  return {
    number: inv.number, issued: inv.issued, due: inv.due, terms: inv.terms, period: inv.period,
    from: inv.from, to: inv.to, pay: inv.pay, lines: shownLines(inv), total: inv.total, status: inv.status, paidDate: inv.paidDate,
    ...(depositOf(inv) ? { deposit: inv.deposit } : {}),
  }
}
/** Who the invoice is for (its bill-to email and any address it was emailed to), in lower case:
 * a company account logged in with one of these emails sees the invoice without needing the link. */
export function toEmailsOf(inv: Invoice): string[] {
  const all = [inv.to?.email || "", ...(inv.sentTo || [])].map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x) && x.length <= 200)
  return [...new Set(all)].slice(0, 5)
}
const small = (logo?: string) => (logo && logo.length < 300_000 ? logo : undefined)

/** Create or refresh the link's copy of the invoice. */
export async function saveLink(owner: string, token: string, inv: Invoice, logo?: string) {
  const l = small(logo)
  const data: Record<string, unknown> = { owner, invoiceId: inv.id, snap: JSON.parse(JSON.stringify(snapshotOf(inv))), toEmails: toEmailsOf(inv), updatedAt: serverTimestamp() }
  if (l) data.logo = l
  await setDoc(doc(db, "invoiceLinks", token), data)
}
export const removeLink = (token: string) => deleteDoc(doc(db, "invoiceLinks", token))

/** The public page: read one link by its token. */
export async function readLink(token: string): Promise<LinkDoc | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const s = await getDoc(doc(db, "invoiceLinks", token))
  return s.exists() ? (s.data() as LinkDoc) : null
}

/** The pharmacy's actions on the public page. */
export async function addLinkEvent(token: string, e: { type: "viewed" } | { type: "paid"; date: string; name?: string } | { type: "query"; text: string; name?: string }) {
  const clean: Record<string, unknown> = { type: e.type, at: serverTimestamp() }
  if (e.type === "paid") clean.date = e.date
  if (e.type === "query") clean.text = e.text.trim().slice(0, 1000)
  if ("name" in e && e.name?.trim()) clean.name = e.name.trim().slice(0, 80)
  await addDoc(collection(db, "invoiceLinks", token, "events"), clean)
}

/**
 * For the locum: everything pharmacies have done on their links, by invoice id. Only invoices in `active`
 * (unpaid, or paid recently) are checked, so the reads don't grow with every invoice ever sent.
 */
export async function myLinkEvents(owner: string, active?: Set<string>, keep: Record<string, LinkEvent[]> = {}): Promise<Record<string, LinkEvent[]>> {
  const links = await getDocs(query(collection(db, "invoiceLinks"), where("owner", "==", owner)))
  const out: Record<string, LinkEvent[]> = {}
  await Promise.all(links.docs.map(async (l) => {
    const invoiceId = (l.data() as LinkDoc).invoiceId
    if (active && !active.has(invoiceId)) { if (keep[invoiceId]) out[invoiceId] = keep[invoiceId]; return }
    const ev = await getDocs(collection(db, "invoiceLinks", l.id, "events"))
    out[(l.data() as LinkDoc).invoiceId] = ev.docs
      .map((d) => { const x = d.data() as { type: LinkEvent["type"]; at?: { toDate?: () => Date }; date?: string; text?: string; name?: string }; return { id: d.id, type: x.type, at: x.at?.toDate?.() ?? null, date: x.date, text: x.text, name: x.name } })
      .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0))
  }))
  return out
}
