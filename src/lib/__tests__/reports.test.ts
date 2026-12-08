import { describe, expect, it } from "vitest"
import { newData, type Data } from "../model"
import { logShift } from "../shifts"
import { destinationOf, journeyMins, originOf, tripKey, tripsToWorkOut } from "../trip"
import { pharmacyWorth, rateByMonth } from "../reports"

function data(): Data {
  const d = newData("T")
  d.profile.homePostcode = "LS1 4AP"
  d.clients.push({ id: "a", name: "Near Pharmacy", contact: "", email: "", phone: "", address: "LS2 1AA", notes: "", created: "" })
  d.clients.push({ id: "b", name: "Far Pharmacy", contact: "", email: "", phone: "", address: "YO1 7HH", notes: "", created: "" })
  const shift = (id: string, clientId: string, date: string, rate: number, mins: number) => {
    const s = { id, clientId, date, start: "09:00", end: "17:30", breakMins: 30, pay: "hourly" as const, rate, notes: "", created: "" }
    d.shifts.push(s)
    Object.assign(s, { trip: { key: tripKey(originOf(d, s), destinationOf(d, s).query), mins, miles: 10 } })
    logShift(d, id)
  }
  shift("s1", "a", "2026-11-03", 30, 15) // 8 h × £30 = £240, 30 min travel
  shift("s2", "b", "2026-11-04", 34, 75) // 8 h × £34 = £272, 2.5 h travel
  return d
}

describe("reports", () => {
  it("ranks pharmacies by the rate after travel, not the headline rate", () => {
    const d = data()
    const mile = d.services.find((s) => s.unit === "mile")!
    d.entries.push({ id: "m", serviceId: mile.id, date: "2026-11-04", qty: 40, fee: 0.5, desc: "", invoiced: false, clientId: "b" })
    const w = pharmacyWorth(d, "2026-11-01", "2026-11-30")
    const near = w.find((x) => x.clientId === "a")!, far = w.find((x) => x.clientId === "b")!
    expect(near.headline).toBe(30)
    expect(near.trueRate).toBe(28.24) // 240 / 8.5 h
    expect(far.headline).toBe(34)
    // £272 + £20 mileage charged − 40 miles × 55p running costs = £270, over 8 + 2.5 h
    expect(far.travelCost).toBe(22)
    expect(far.trueRate).toBe(25.71)
    expect(w[0].clientId).toBe("a")
  })
  it("averages the hourly rate by month", () => {
    const r = rateByMonth(data(), ["2026-10", "2026-11"])
    expect(r[0].rate).toBeNull()
    expect(r[1]).toMatchObject({ hours: 16, rate: 32 })
  })
  it("keeps a worked shift's drive after the home postcode changes, and uses the usual drive for days without one", () => {
    const d = data()
    d.profile.homePostcode = "M1 1AA"
    expect(journeyMins(d, d.shifts[0], new Date("2026-12-08T12:00:00"))).toBe(15)
    // An hours entry at Near Pharmacy with no shift: counted at the usual 15 minutes each way
    const hours = d.services.find((x) => x.unit === "hour")!
    d.entries.push({ id: "h", serviceId: hours.id, date: "2026-11-10", qty: 8, fee: 30, desc: "", invoiced: false, clientId: "a" })
    const near = pharmacyWorth(d, "2026-11-01", "2026-11-30").find((x) => x.clientId === "a")!
    expect(near.travelKnownDays).toBe(2)
    expect(near.travelEstimatedDays).toBe(1)
    expect(near.travelMins).toBe(60)
  })
  it("works out the drive for recent shifts that never got one", () => {
    const d = data()
    d.shifts.push({ id: "s3", clientId: "a", date: "2026-12-01", start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 30, notes: "", created: "" })
    expect(tripsToWorkOut(d, new Date("2026-12-08T12:00:00")).map((s) => s.id)).toEqual(["s3"])
  })
})
