// The Quick Service Log: one tap per service done during a shift. Each tap is saved straight away as a
// normal log entry (so it's never lost if the phone locks), by adding to or taking from that day's
// not-yet-invoiced entry for the same service, pharmacy and fee. Invoiced entries are never changed.
// A service can have more than one price (e.g. £6 and £13 consultations): each price is its own entry.
// Also: preset descriptions, and a check that flags text that might identify a patient, because KASA.Rx
// is a record of work and pay, not a patient record.
import { uid, unitOf, type Data, type Entry } from "./model"

export type TallyKey = { date: string; serviceId: string; clientId?: string; fee: number }
const same = (e: Entry, k: TallyKey) =>
  e.date === k.date && e.serviceId === k.serviceId && (e.clientId || "") === (k.clientId || "") && !e.hours && !e.journeyId

/** Services that suit a tally: counted ones, not hours or miles. */
export const tallyServices = (d: Data) => d.services.filter((s) => unitOf(s) === "each")

/** How many of a service were logged that day for that pharmacy (any fee, invoiced or not). */
export const tallyCount = (d: Data, k: Omit<TallyKey, "fee">) =>
  d.entries.filter((e) => same(e, { ...k, fee: 0 })).reduce((a, e) => a + (Number(e.qty) || 0), 0)

/** The fee a tap uses: the fee of that day's open entry if there is one, otherwise the service's fee. */
export function tallyFee(d: Data, k: Omit<TallyKey, "fee">) {
  const open = d.entries.filter((e) => same(e, { ...k, fee: 0 }) && !e.invoiced && !e.desc)
  if (open.length) return Number(open[open.length - 1].fee) || 0
  return Number(d.services.find((s) => s.id === k.serviceId)?.fee) || 0
}

/** One more: adds to that day's open entry at this fee, or starts one. Changes `d`. */
export function tallyAdd(d: Data, k: TallyKey) {
  const e = d.entries.find((x) => same(x, k) && !x.invoiced && !x.desc && Number(x.fee) === k.fee)
  if (e) e.qty = (Number(e.qty) || 0) + 1
  else d.entries.push({ id: uid(), serviceId: k.serviceId, date: k.date, qty: 1, fee: k.fee, desc: "", invoiced: false, ...(k.clientId ? { clientId: k.clientId } : {}) })
}

/**
 * One fewer: takes from that day's open entry at `fee` if given (otherwise the most recent open entry);
 * never an invoiced one. False if there's none.
 */
export function tallyRemove(d: Data, k: Omit<TallyKey, "fee">, fee?: number) {
  const open = d.entries.filter((x) => same(x, { ...k, fee: 0 }) && !x.invoiced && !x.desc)
  const atFee = fee === undefined ? [] : open.filter((x) => Number(x.fee) === fee)
  const e = (atFee.length ? atFee : open)[(atFee.length ? atFee : open).length - 1]
  if (!e) return false
  e.qty = (Number(e.qty) || 0) - 1
  if (e.qty <= 0) d.entries = d.entries.filter((x) => x.id !== e.id)
  return true
}

/** That day's count at each fee, lowest fee first (any entry, invoiced or not). */
export function tallyByFee(d: Data, k: Omit<TallyKey, "fee">) {
  const m = new Map<number, number>()
  for (const e of d.entries) if (same(e, { ...k, fee: 0 })) m.set(Number(e.fee) || 0, (m.get(Number(e.fee) || 0) || 0) + (Number(e.qty) || 0))
  return [...m.entries()].filter(([, q]) => q > 0).sort((a, b) => a[0] - b[0]).map(([fee, qty]) => ({ fee, qty }))
}

const pennies = (n: number) => Math.round(Math.max(0, Number(n) || 0) * 100) / 100
/** The prices offered for a service: its usual fee and any others saved, lowest first. */
export function servicePrices(d: Data, serviceId: string) {
  const s = d.services.find((x) => x.id === serviceId)
  if (!s) return []
  return [...new Set([pennies(s.fee), ...(s.prices || []).map(pennies)])].sort((a, b) => a - b)
}
/** Save another price for a service (up to 6). Changes `d`. */
export function addPrice(d: Data, serviceId: string, fee: number) {
  const s = d.services.find((x) => x.id === serviceId)
  const v = pennies(fee)
  if (!s || servicePrices(d, serviceId).includes(v)) return
  s.prices = [...(s.prices || []), v].slice(-6)
}
/** Remove a saved price. The usual fee stays (change that on Services). Changes `d`. */
export function removePrice(d: Data, serviceId: string, fee: number) {
  const s = d.services.find((x) => x.id === serviceId)
  if (!s) return
  s.prices = (s.prices || []).filter((p) => pennies(p) !== pennies(fee))
  if (!s.prices.length) delete s.prices
}

/** Descriptions that say what kind of work it was without saying anything about the patient. */
export const PRESET_DESCRIPTIONS = [
  "Walk-in", "Booked appointment", "Follow-up", "Phone or video consultation", "Referred by GP or NHS 111", "Clinic session", "Home visit",
]

/**
 * Things in a description that could identify a patient: an NHS number (10 digits), a date that could be a
 * date of birth, a title and name, "DOB", a UK postcode, a phone number or an email address. It can't
 * catch everything (for example a name on its own), so the warning about not adding patient details stays.
 */
export function identifierWarnings(text: string): string[] {
  const t = text || ""
  const out: string[] = []
  if (/\b\d{3}[\s-]?\d{3}[\s-]?\d{4}\b/.test(t) && !/\b0\d{9,10}\b/.test(t.replace(/[\s-]/g, ""))) out.push("an NHS number")
  if (/\b\d{1,2}[/.-]\d{1,2}[/.-](\d{2}|\d{4})\b/.test(t) || /\bd\.?o\.?b\.?\b|\bdate of birth\b|\bborn\b/i.test(t)) out.push("a date of birth")
  if (/\b(mr|mrs|ms|miss|mx|master)\.?\s+[a-z]/i.test(t)) out.push("a name")
  if (/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(t)) out.push("a postcode")
  if (/(\+44\s?7\d{3}|\b07\d{3})[\s-]?\d{3}[\s-]?\d{3}\b/.test(t)) out.push("a phone number")
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) out.push("an email address")
  return out
}
