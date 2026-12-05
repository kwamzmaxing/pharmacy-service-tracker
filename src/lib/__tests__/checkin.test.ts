// Sella's after-shift check-in: which shift she asks about, and what "cancelled by the pharmacy" does.
import { describe, expect, it } from "vitest"
import { newData, type Shift } from "../model"
import { cancelShift, logShift, toLog, totals } from "../shifts"
import { shiftToConfirm } from "../sella"

const shift = (id: string, date: string, start = "09:00", end = "18:00"): Shift =>
  ({ id, date, start, end, breakMins: 60, pay: "hourly", rate: 45, notes: "", place: "Example Pharmacy", created: "2026-12-01" })

describe("Did you work it?", () => {
  const now = new Date("2026-12-05T18:20:00")
  it("asks about the shift that has just finished", () => {
    const d = newData("T")
    d.shifts.push(shift("a", "2026-12-05"), shift("b", "2026-12-06"))
    expect(shiftToConfirm(d, now)).toMatchObject({ shift: { id: "a" }, place: "Example Pharmacy", today: true })
  })
  it("not before it ends, not once answered, and not after 3 days", () => {
    const d = newData("T")
    d.shifts.push(shift("a", "2026-12-05", "09:00", "19:00"), shift("old", "2026-12-01"))
    expect(shiftToConfirm(d, now)).toBeNull()
    d.shifts.push(shift("y", "2026-12-04"))
    expect(shiftToConfirm(d, now)?.shift.id).toBe("y")
    logShift(d, "y")
    expect(shiftToConfirm(d, now)).toBeNull()
  })
  it("cancelled by the pharmacy: kept, not to log, not counted, with an optional fee in the log", () => {
    const d = newData("T")
    d.shifts.push(shift("a", "2026-12-05"), shift("b", "2026-12-04"))
    cancelShift(d, "a", 0)
    cancelShift(d, "b", 90)
    expect(d.shifts.map((s) => !!s.cancelled)).toEqual([true, true])
    expect(shiftToConfirm(d, now)).toBeNull()
    expect(toLog(d, now)).toEqual([])
    expect(totals(d, "2026-12-01", "2026-12-31").pay).toBe(0)
    const fee = d.entries.find((e) => e.id === d.shifts[1].cancelled?.entryId)
    expect(fee).toMatchObject({ date: "2026-12-04", qty: 1, fee: 90 })
    expect(d.services.find((s) => s.id === fee?.serviceId)?.name).toBe("Cancellation fee")
  })
})
