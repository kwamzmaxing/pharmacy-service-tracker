// Keeps each invoice link's copy up to date when the invoice changes (edited, paid, deleted), and
// loads what pharmacies have done on the links ("opened", "says it's paid", questions).
import { useEffect, useRef, useSyncExternalStore } from "react"
import { myLinkEvents, removeLink, saveLink, snapshotOf, toEmailsOf, type LinkEvent } from "@/lib/invoiceLinks"
import type { Data, Invoice } from "@/lib/model"

/* ---------- what pharmacies have done, shared by every screen ---------- */
let events: Record<string, LinkEvent[]> = {}
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
/** Invoices still worth checking: unpaid, or paid in the last 30 days. Set by the hook below. */
let active: Set<string> | undefined
export function activeInvoices(d: Data, on = new Date()) {
  const cutoff = new Date(on.getTime() - 30 * 86_400_000).toISOString().slice(0, 10)
  return new Set(d.invoices.filter((i) => i.shareId && (i.status !== "paid" || (i.paidDate || "") >= cutoff)).map((i) => i.id))
}
export async function refreshLinkEvents(owner: string) {
  try { events = await myLinkEvents(owner, active, events); emit() } catch { /* offline or not signed in: try again later */ }
}
export function useLinkEvents() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => events)
}

/** The latest of each kind of event, for one invoice. */
export function linkStatus(ev: LinkEvent[] | undefined) {
  const last = (t: LinkEvent["type"]) => [...(ev || [])].reverse().find((e) => e.type === t)
  return { viewed: last("viewed"), paid: last("paid"), query: last("query"), queries: (ev || []).filter((e) => e.type === "query") }
}

/** Mounted once the tracker is open: sync link copies, and load events now and every few minutes. */
export function useInvoiceLinks(owner: string | undefined, data: Data | null, logo?: string) {
  const synced = useRef<Record<string, string>>({})
  const known = useRef<Record<string, string>>({})
  const first = useRef(true)
  const backfillRef = useRef<boolean | null>(null)
  // Before the first check, so it only looks at invoices that still matter
  if (data) active = activeInvoices(data)
  useEffect(() => {
    if (!owner) return
    refreshLinkEvents(owner)
    const t = setInterval(() => refreshLinkEvents(owner), 5 * 60_000)
    // Back in the app (or the tab): check again straight away
    const onShow = () => { if (document.visibilityState === "visible") refreshLinkEvents(owner) }
    document.addEventListener("visibilitychange", onShow)
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onShow) }
  }, [owner])
  useEffect(() => {
    if (!owner || !data) return
    if (backfillRef.current === null) { try { backfillRef.current = localStorage.getItem(`pst_links_v2_${owner}`) !== "1"; localStorage.setItem(`pst_links_v2_${owner}`, "1") } catch { backfillRef.current = false } }
    const backfill = backfillRef.current
    const t = setTimeout(() => {
      const now: Record<string, string> = {}
      for (const inv of data.invoices as Invoice[]) {
        if (!inv.shareId) continue
        now[inv.shareId] = inv.id
        const key = JSON.stringify(snapshotOf(inv)) + toEmailsOf(inv).join() + (logo ? logo.length : 0)
        // On opening, links are taken as up to date (except, once per device, unpaid ones made before company
        // accounts, which get the pharmacy's email added); after that, any change or a link restored by Undo is saved
        if (first.current && !(backfill && inv.status === "unpaid")) { synced.current[inv.shareId] = key; continue }
        if (synced.current[inv.shareId] !== key) {
          synced.current[inv.shareId] = key
          saveLink(owner, inv.shareId, inv, logo).catch(() => { delete synced.current[inv.shareId!] })
        }
      }
      // An invoice that was deleted: take its link down too
      for (const token of Object.keys(known.current)) if (!now[token]) { delete synced.current[token]; removeLink(token).catch(() => {}) }
      known.current = now
      first.current = false
    }, 1500)
    return () => clearTimeout(t)
  }, [owner, data, logo])
}
