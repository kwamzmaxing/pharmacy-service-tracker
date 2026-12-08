// Reports on Invoices: questions the rest of the app doesn't answer. Worked out from the log (what was
// actually done and charged), the shifts behind it (for travel time) and the invoices (for payment times).
import { daysToPay, entryAmt, mileageRates, unitOf, type Data } from "./model"
import { shiftHours } from "./shifts"
import { journeyMins } from "./trip"

const r2 = (n: number) => Math.round(n * 100) / 100
const taxYearOf = (date: string) => { const y = Number(date.slice(0, 4)); return date.slice(5) >= "04-06" ? y : y - 1 }

export type PharmacyWorth = {
  clientId: string; name: string; days: number
  /** What they paid for the time: hours or fixed shifts only. */
  paid: number; hours: number; headline: number | null
  /** Everything charged on those days: shift pay, services and mileage. */
  takings: number
  travelMins: number; travelKnownDays: number
  /** Days whose drive wasn't known, counted at the usual drive to that pharmacy from other shifts there. */
  travelEstimatedDays: number
  /** Running costs of the miles driven, at HMRC's approved mileage rate (an estimate). */
  travelCost: number
  trueRate: number | null
  payDays: number | null; invoicesPaid: number
}

/** Per pharmacy, over the days worked there (a day with hours or a logged shift): the true rate after travel. */
export function pharmacyWorth(d: Data, from: string, to: string): PharmacyWorth[] {
  const svc = new Map(d.services.map((s) => [s.id, s]))
  const shiftByEntry = new Map(d.shifts.filter((s) => s.entryId).map((s) => [s.entryId!, s]))
  const shiftOn = (clientId: string, date: string) => d.shifts.find((s) => s.clientId === clientId && s.date === date && !s.cancelled)
  const days = new Map<string, { clientId: string; date: string }>()
  for (const e of d.entries) {
    if (!e.clientId || e.date < from || e.date > to) continue
    const isTime = unitOf(svc.get(e.serviceId)) === "hour" || shiftByEntry.has(e.id)
    if (isTime) days.set(`${e.clientId}|${e.date}`, { clientId: e.clientId, date: e.date })
  }
  // The usual one-way drive to each pharmacy (the middle of its shifts' known journeys), for days without one
  const known = new Map<string, number[]>()
  for (const s of d.shifts) { if (!s.clientId || s.cancelled) continue; const m = journeyMins(d, s); if (m) known.set(s.clientId, [...(known.get(s.clientId) || []), m]) }
  const usual = (clientId: string) => { const xs = (known.get(clientId) || []).sort((a, b) => a - b); return xs.length ? xs[Math.floor((xs.length - 1) / 2)] : null }
  const out = new Map<string, PharmacyWorth>()
  for (const { clientId, date } of days.values()) {
    const c = d.clients.find((x) => x.id === clientId)
    if (!c) continue
    const w = out.get(clientId) ?? { clientId, name: c.name, days: 0, paid: 0, hours: 0, headline: null, takings: 0, travelMins: 0, travelKnownDays: 0, travelEstimatedDays: 0, travelCost: 0, trueRate: null, payDays: null, invoicesPaid: 0 }
    w.days++
    for (const e of d.entries.filter((x) => x.clientId === clientId && x.date === date)) {
      const s = svc.get(e.serviceId), amt = entryAmt(e)
      w.takings += amt
      const shift = shiftByEntry.get(e.id)
      if (unitOf(s) === "hour") { w.paid += amt; w.hours += Number(e.qty) || 0 }
      else if (shift) { w.paid += amt; w.hours += shiftHours(shift) }
      else if (unitOf(s) === "mile") w.travelCost += (Number(e.qty) || 0) * mileageRates(d.profile.vehicle || "car", taxYearOf(date)).first
    }
    const sh = shiftOn(clientId, date)
    const m = sh ? journeyMins(d, sh) : null
    if (m) { w.travelMins += m * 2; w.travelKnownDays++ }
    else { const u = usual(clientId); if (u) { w.travelMins += u * 2; w.travelKnownDays++; w.travelEstimatedDays++ } }
    out.set(clientId, w)
  }
  // How fast they pay: invoices to them marked paid, by the date paid in the period
  for (const i of d.invoices) {
    if (i.status !== "paid" || !i.clientId || !i.paidDate || i.paidDate < from || i.paidDate > to) continue
    const w = out.get(i.clientId)
    const n = daysToPay(i)
    if (!w || n === null) continue
    w.payDays = (w.payDays ?? 0) + n; w.invoicesPaid++
  }
  return [...out.values()].map((w) => {
    const time = w.hours + w.travelMins / 60
    return {
      ...w, paid: r2(w.paid), takings: r2(w.takings), travelCost: r2(w.travelCost), hours: Math.round(w.hours * 100) / 100,
      headline: w.hours > 0 ? r2(w.paid / w.hours) : null,
      trueRate: time > 0 ? r2((w.takings - w.travelCost) / time) : null,
      payDays: w.invoicesPaid ? Math.round(w.payDays! / w.invoicesPaid) : null,
    }
  }).sort((a, b) => (b.trueRate ?? -1) - (a.trueRate ?? -1))
}

/** Average hourly rate each month: pay for hours and shifts divided by the hours, and with services counted too. */
export function rateByMonth(d: Data, months: string[]) {
  const svc = new Map(d.services.map((s) => [s.id, s]))
  const shiftByEntry = new Map(d.shifts.filter((s) => s.entryId).map((s) => [s.entryId!, s]))
  return months.map((ym) => {
    let pay = 0, hours = 0
    const timeDays = new Set<string>()
    for (const e of d.entries) {
      if (!e.date.startsWith(ym)) continue
      const s = svc.get(e.serviceId), shift = shiftByEntry.get(e.id)
      if (unitOf(s) === "hour") { pay += entryAmt(e); hours += Number(e.qty) || 0; timeDays.add(`${e.clientId}|${e.date}`) }
      else if (shift) { pay += entryAmt(e); hours += shiftHours(shift); timeDays.add(`${e.clientId}|${e.date}`) }
    }
    // Services done on those same days, at those pharmacies (not mileage)
    const extra = d.entries.filter((e) => e.date.startsWith(ym) && timeDays.has(`${e.clientId}|${e.date}`) && unitOf(svc.get(e.serviceId)) === "each" && !shiftByEntry.has(e.id))
      .reduce((a, e) => a + entryAmt(e), 0)
    return { ym, hours: Math.round(hours * 100) / 100, rate: hours > 0 ? r2(pay / hours) : null, withServices: hours > 0 ? r2((pay + extra) / hours) : null }
  })
}
