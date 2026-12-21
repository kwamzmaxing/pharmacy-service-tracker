import { describe, expect, it } from "vitest"
import { ukMobile, setupProblem } from "../../../functions/src/employerParse"
import { canWork, minRate, rateProblem, shiftProblem, staffOf } from "../../../functions/src/boardParse"
import { serverMessage } from "../serverError"
import { exampleFee, STD_SERVICES } from "../model"

describe("WhatsApp numbers", () => {
  it("accepts a UK mobile however it's typed", () => {
    for (const v of ["07700 900123", "7700900123", "+44 7700 900123", "+447700900123", "447700900123", "0044 7700 900123", "07700-900-123", "(07700) 900123"]) expect(ukMobile(v)).toBe("07700 900123")
  })
  it("refuses landlines and short numbers", () => {
    for (const v of ["020 7946 0018", "0770090012", "12345", "", "abc"]) expect(ukMobile(v)).toBeNull()
  })
  it("setup accepts a number without the leading 0", () => {
    expect(setupProblem({ contactName: "Sam", gphc: "1234567", whatsapp: "7700900123", rate: 42, rateType: "hourly" })).toBeNull()
  })
})

describe("who a shift is for", () => {
  it("older shifts are pharmacist shifts", () => { expect(staffOf(undefined)).toBe("pharmacist"); expect(staffOf("nonsense")).toBe("pharmacist") })
  it("technicians can take dispensing shifts, not the other way round", () => {
    expect(canWork("technician", "dispenser")).toBe(true)
    expect(canWork("technician", "technician")).toBe(true)
    expect(canWork("dispenser", "technician")).toBe(false)
    expect(canWork("dispenser", undefined)).toBe(false)
    expect(canWork("pharmacist", undefined)).toBe(true)
    expect(canWork("pharmacist", "dispenser")).toBe(false)
    expect(canWork("pharmacy", "pharmacist")).toBe(false)
  })
  it("minimums: £30 for pharmacists, the National Living Wage (GOV.UK) for others by date", () => {
    expect(minRate("pharmacist", "2026-12-21")).toBe(30)
    expect(minRate("dispenser", "2026-12-21")).toBe(12.71)
    expect(minRate("technician", "2027-04-01")).toBe(13.21)
    expect(rateProblem({ start: "09:00", end: "17:00", rate: 13, rateType: "hourly", staff: "dispenser", date: "2026-12-21" })).toBeNull()
    expect(rateProblem({ start: "09:00", end: "17:00", rate: 13, rateType: "hourly", staff: "dispenser", date: "2027-05-01" })).toMatch(/National Living Wage, £13.21/)
    expect(rateProblem({ start: "09:00", end: "17:00", rate: 13, rateType: "hourly", date: "2026-12-21" })).toMatch(/Pharmacist shifts .* £30/)
    expect(shiftProblem({ date: "2026-12-23", start: "09:00", end: "17:00", breakMins: 0, rate: 14, rateType: "hourly", pmr: null, notes: null, staff: "dispenser" }, "2026-12-21")).toBeNull()
  })
})

describe("server messages", () => {
  it("drops the status code the Firebase library adds", () => {
    expect(serverMessage(new Error("Add a UK mobile number for WhatsApp, like 07700 900123. [400]"))).toBe("Add a UK mobile number for WhatsApp, like 07700 900123.")
    expect(serverMessage(new Error("Nothing to post."))).toBe("Nothing to post.")
    expect(serverMessage("x")).toBeUndefined()
  })
})

describe("example prices", () => {
  it("starting prices are examples until changed", () => {
    const [first] = STD_SERVICES()
    expect(exampleFee(first)).toBe(true)
    expect(exampleFee({ ...first, fee: first.fee + 1 })).toBe(false)
    expect(exampleFee({ name: "My own service", fee: 2 })).toBe(false)
  })
})
