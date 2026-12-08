// The Log's "Today": the shift(s) to log, in one tap, then the mileage for the drive (when we know the
// route), so the hours and the journey don't each need a form of their own.
import { addDays, uid, unitOf, type Data, type Shift } from "./model"
import { placeName, shiftTimes } from "./shifts"
import { destinationOf, modeOf, originOf, tripKey } from "./trip"

/** Today's shifts, and any from the last week that were worked but not logged yet (oldest last). */
export function shiftsToLog(d: Data, on: string, now = new Date()) {
  const from = addDays(on, -7)
  const todays = d.shifts.filter((s) => s.date === on && !s.cancelled).sort((a, b) => a.start.localeCompare(b.start))
  const earlier = d.shifts.filter((s) => s.date >= from && s.date < on && !s.cancelled && !s.entryId && shiftTimes(s).end <= now)
    .sort((a, b) => b.date.localeCompare(a.date))
  return { todays, earlier }
}

export function mileageServiceOf(d: Data) {
  let s = d.services.find((x) => unitOf(x) === "mile")
  if (!s) d.services.push((s = { id: uid(), name: "Mileage", fee: 0.5, unit: "mile" }))
  return s
}

/** After a shift is logged: the drive there and back from its saved route, to offer as mileage. */
export function mileageSuggestion(d: Data, s: Shift) {
  if (!s.entryId || s.mileage || modeOf(d, s) !== "drive") return null
  if (s.clientId && d.clients.find((c) => c.id === s.clientId)?.noMileage) return null
  const from = originOf(d, s), to = destinationOf(d, s).query
  const t = s.trip
  if (!from || !to || !t || t.failed || !t.miles || t.key !== tripKey(from, to)) return null
  // Already added mileage for this pharmacy that day (e.g. on the Journey form)
  const svc = new Set(d.services.filter((x) => unitOf(x) === "mile").map((x) => x.id))
  if (d.entries.some((e) => svc.has(e.serviceId) && e.date === s.date && (e.clientId || undefined) === (s.clientId || undefined))) return null
  const fee = d.services.find((x) => unitOf(x) === "mile")?.fee ?? 0.5
  const miles = Math.round(t.miles * 2 * 10) / 10
  return { miles, fee, amount: Math.round(miles * fee * 100) / 100, approximate: !!t.approximate, from, to: placeName(d, s) }
}

export function addShiftMileage(d: Data, shiftId: string, miles: number, fee?: number) {
  const s = d.shifts.find((x) => x.id === shiftId)
  if (!s || miles <= 0) return
  const svc = mileageServiceOf(d)
  d.entries.push({
    id: uid(), serviceId: svc.id, date: s.date, qty: Math.round(miles * 10) / 10, fee: fee ?? svc.fee, invoiced: false,
    desc: `${originOf(d, s)} → ${placeName(d, s)} and back`.slice(0, 120), ...(s.clientId ? { clientId: s.clientId } : {}),
  })
  s.mileage = "added"
}
export function skipShiftMileage(d: Data, shiftId: string, forPharmacy = false) {
  const s = d.shifts.find((x) => x.id === shiftId)
  if (!s) return
  s.mileage = "skipped"
  if (forPharmacy && s.clientId) { const c = d.clients.find((x) => x.id === s.clientId); if (c) c.noMileage = true }
}
