// The Quick Service Log: taps saved as log entries, invoiced work left alone, and the patient-details check.
import { describe, expect, it } from "vitest"
import { newData, type Data } from "../model"
import { identifierWarnings, tallyAdd, tallyCount, tallyFee, tallyRemove, tallyServices, tallyByFee, servicePrices, addPrice, removePrice } from "../quickLog"

function setup() {
  const d: Data = newData("T")
  d.services = [{ id: "pf", name: "Pharmacy First", fee: 2 }, { id: "flu", name: "Flu vaccination", fee: 2 }, { id: "h", name: "Hours", fee: 40, unit: "hour" }, { id: "m", name: "Mileage", fee: 0.45, unit: "mile" }]
  d.entries = []
  return d
}
const k = { date: "2026-12-08", serviceId: "flu", clientId: "osbon" }

describe("Quick Service Log", () => {
  it("only offers counted services, not hours or miles", () => {
    expect(tallyServices(setup()).map((s) => s.id)).toEqual(["pf", "flu"])
  })
  it("25 taps make one entry of 25, at the service's fee", () => {
    const d = setup()
    for (let i = 0; i < 25; i++) tallyAdd(d, { ...k, fee: tallyFee(d, k) })
    expect(d.entries).toHaveLength(1)
    expect(d.entries[0]).toMatchObject({ serviceId: "flu", qty: 25, fee: 2, clientId: "osbon", invoiced: false, desc: "" })
    expect(tallyCount(d, k)).toBe(25)
  })
  it("minus takes one off, and removes the entry at zero", () => {
    const d = setup()
    tallyAdd(d, { ...k, fee: 2 }); tallyAdd(d, { ...k, fee: 2 })
    expect(tallyRemove(d, k)).toBe(true)
    expect(d.entries[0].qty).toBe(1)
    tallyRemove(d, k)
    expect(d.entries).toHaveLength(0)
    expect(tallyRemove(d, k)).toBe(false)
  })
  it("different prices on the same day stay separate, and earlier taps keep their price", () => {
    const d = setup()
    tallyAdd(d, { ...k, fee: 6 }); tallyAdd(d, { ...k, fee: 6 }); tallyAdd(d, { ...k, fee: 13 })
    expect(d.entries).toHaveLength(2)
    expect(tallyByFee(d, k)).toEqual([{ fee: 6, qty: 2 }, { fee: 13, qty: 1 }])
    expect(tallyCount(d, k)).toBe(3)
    tallyRemove(d, k, 6)
    expect(tallyByFee(d, k)).toEqual([{ fee: 6, qty: 1 }, { fee: 13, qty: 1 }])
  })
  it("saves extra prices for a service", () => {
    const d = setup()
    addPrice(d, "flu", 13); addPrice(d, "flu", 6); addPrice(d, "flu", 2)
    expect(servicePrices(d, "flu")).toEqual([2, 6, 13])
    removePrice(d, "flu", 6)
    expect(servicePrices(d, "flu")).toEqual([2, 13])
  })
  it("never changes an invoiced entry: new taps start a new one, minus can't take from it", () => {
    const d = setup()
    tallyAdd(d, { ...k, fee: 2 }); d.entries[0].invoiced = true
    expect(tallyRemove(d, k)).toBe(false)
    tallyAdd(d, { ...k, fee: 2 })
    expect(d.entries).toHaveLength(2)
    expect(d.entries[0].qty).toBe(1)
    expect(tallyCount(d, k)).toBe(2)
  })
  it("keeps each pharmacy and day separate, and leaves entries with a description alone", () => {
    const d = setup()
    tallyAdd(d, { ...k, fee: 2 }); tallyAdd(d, { ...k, clientId: "boots", fee: 2 }); tallyAdd(d, { ...k, date: "2026-12-09", fee: 2 })
    d.entries.push({ id: "x", serviceId: "flu", date: k.date, qty: 3, fee: 2, desc: "Clinic session", invoiced: false, clientId: "osbon" })
    tallyAdd(d, { ...k, fee: 2 })
    expect(d.entries.find((e) => e.id === "x")!.qty).toBe(3)
    expect(tallyCount(d, k)).toBe(5)
  })
})

describe("Patient details check", () => {
  it("flags things that could identify a patient", () => {
    expect(identifierWarnings("NHS 943 476 5919")).toContain("an NHS number")
    expect(identifierWarnings("dob 03/04/1958")).toContain("a date of birth")
    expect(identifierWarnings("Mrs Patel UTI")).toContain("a name")
    expect(identifierWarnings("lives BR5 4AD")).toContain("a postcode")
    expect(identifierWarnings("call 07700 900123")).toContain("a phone number")
    expect(identifierWarnings("x@example.com")).toContain("an email address")
  })
  it("leaves ordinary work descriptions alone", () => {
    for (const s of ["Walk-in", "UTI consultation, morning clinic", "Flu clinic 2 hours", "Booked appointment", "25 jabs"]) expect(identifierWarnings(s)).toEqual([])
  })
})
