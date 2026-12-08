import { describe, expect, it } from "vitest"
import { newData, type Data, type Shift } from "../model"
import { monthProgress } from "../monthTarget"

const shift = (id: string, date: string, extra: Partial<Shift> = {}): Shift =>
  ({ id, date, start: "09:00", end: "17:30", breakMins: 30, pay: "hourly", rate: 32, notes: "", created: date, ...extra })

function data(): Data {
  const d = newData()
  d.services = [{ id: "pf", name: "Pharmacy First", fee: 15 }, { id: "mi", name: "Mileage", fee: 0.55, unit: "mile" }] as Data["services"]
  return d
}

describe("monthProgress", () => {
  const now = new Date(2026, 11, 10, 12, 0) // 10 Dec 2026, midday
  it("splits done, booked and still to book, and counts shifts like the usual one", () => {
    const d = data()
    d.shifts = [shift("a", "2026-12-02"), shift("b", "2026-12-08"), shift("c", "2026-12-15"), shift("x", "2026-12-20", { cancelled: { at: "2026-12-05" } })]
    d.entries = [
      { id: "e1", serviceId: "pf", date: "2026-12-02", qty: 10, fee: 15, desc: "" },
      { id: "e2", serviceId: "mi", date: "2026-12-02", qty: 20, fee: 0.55, desc: "" },
    ] as Data["entries"]
    const r = monthProgress(d, 2000, "2026-12", now)
    // 8 paid hours × £32 = £256 a shift; two worked + £150 of services done, one booked
    expect(r.completed).toBe(662)
    expect(r.booked).toBe(256)
    expect(r.remaining).toBe(1082)
    expect(r.usual).toMatchObject({ pay: 256, hours: 8, perHour: 32 })
    expect(r.shiftsNeeded).toBe(5) // 1082 / 256 = 4.2
  })
  it("doesn't count a logged shift twice, and needs nothing once it's met", () => {
    const d = data()
    d.shifts = [shift("a", "2026-12-02", { entryId: "e1" })]
    d.entries = [{ id: "e1", serviceId: "pf", date: "2026-12-02", qty: 1, fee: 256, desc: "" }] as Data["entries"]
    const r = monthProgress(d, 200, "2026-12", now)
    expect(r.completed).toBe(256)
    expect(r.remaining).toBe(0)
    expect(r.shiftsNeeded).toBe(0)
    expect(r.reached).toBe(true)
  })
  it("has no shift count without any worked shifts to go on", () => {
    expect(monthProgress(data(), 1000, "2026-12", now).shiftsNeeded).toBeNull()
  })
})

describe("suggestedTarget", () => {
  it("adds bills and goals, and is null when the hub has nothing", async () => {
    const { suggestedTarget } = await import("../monthTarget")
    const { newData } = await import("../model")
    const d = newData("T")
    expect(suggestedTarget(d, "2026-12")).toBeNull()
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 900 }, { id: "c", name: "Car", cat: "transport", amount: 230 }]
    d.budget.goals = [{ id: "g", name: "Holiday", target: 3000, saved: 0, by: "2030-01", monthly: 250 }]
    const s = suggestedTarget(d, "2026-12")!
    expect(s.bills).toBe(1130)
    expect(s.goals).toBe(250)
    expect(s.target % 50).toBe(0)
    expect(s.target).toBeGreaterThanOrEqual(1380)
  })
})
