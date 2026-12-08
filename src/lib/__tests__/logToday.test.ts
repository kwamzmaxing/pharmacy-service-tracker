import { describe, expect, it } from "vitest"
import { newData, type Data, type Shift } from "../model"
import { logShift } from "../shifts"
import { destinationOf, originOf, tripKey } from "../trip"
import { addShiftMileage, mileageSuggestion, shiftsToLog, skipShiftMileage } from "../logToday"

function setup(): { d: Data; s: Shift } {
  const d = newData("T")
  d.profile.homePostcode = "LS1 4AP"
  d.clients.push({ id: "c1", name: "Riverside Pharmacy", contact: "", email: "", phone: "", address: "1 River St, Leeds LS6 2AB", notes: "", created: "" })
  const s: Shift = { id: "s1", date: "2026-12-10", start: "09:00", end: "17:30", breakMins: 30, clientId: "c1", pay: "hourly", rate: 32, notes: "", created: "" }
  d.shifts.push(s)
  return { d, s }
}
const withTrip = (d: Data, s: Shift, miles: number) => {
  // the same key the app would store for this route
  s.trip = { key: tripKey(originOf(d, s), destinationOf(d, s).query), miles, mins: 25 }
}

describe("Log today", () => {
  it("lists today's shift and unlogged ones from the last week", () => {
    const { d } = setup()
    d.shifts.push({ id: "old", date: "2026-12-07", start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 30, notes: "", created: "" })
    d.shifts.push({ id: "gone", date: "2026-12-08", start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 30, notes: "", created: "", cancelled: { at: "2026-12-07" } })
    const r = shiftsToLog(d, "2026-12-10", new Date(2026, 11, 10, 12))
    expect(r.todays.map((s) => s.id)).toEqual(["s1"])
    expect(r.earlier.map((s) => s.id)).toEqual(["old"])
  })
  it("suggests the drive there and back once the shift is logged, at your mileage charge", () => {
    const { d, s } = setup()
    withTrip(d, s, 12.3)
    expect(mileageSuggestion(d, s)).toBeNull() // not logged yet
    logShift(d, "s1")
    const m = mileageSuggestion(d, s)!
    expect(m.miles).toBe(24.6)
    expect(m.amount).toBe(12.3) // 24.6 × 50p
    addShiftMileage(d, "s1", m.miles)
    expect(d.entries.filter((e) => e.qty === 24.6 && e.clientId === "c1")).toHaveLength(1)
    expect(mileageSuggestion(d, s)).toBeNull()
  })
  it("doesn't ask again once skipped, or for a pharmacy that doesn't pay mileage", () => {
    const { d, s } = setup()
    withTrip(d, s, 10)
    logShift(d, "s1")
    skipShiftMileage(d, "s1", true)
    expect(mileageSuggestion(d, s)).toBeNull()
    s.mileage = undefined
    expect(mileageSuggestion(d, s)).toBeNull() // Riverside is now "no mileage"
  })
  it("needs a saved route for this trip", () => {
    const { d, s } = setup()
    logShift(d, "s1")
    s.trip = { key: "somewhere else", miles: 10 }
    expect(mileageSuggestion(d, s)).toBeNull()
  })
})
