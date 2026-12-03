import { describe, expect, it } from "vitest"
import { cleanParse, hourlyRate, paidHours, rateProblem } from "../../functions/src/boardParse"
import { nameScore, tidyPostcode, districtOf } from "../../functions/src/pharmacies"

describe("cleanParse", () => {
  it("keeps good fields and drops bad ones", () => {
    const r = cleanParse({ shifts: [
      { date: "2026-12-12", start: "09:00", end: "18:00", break_mins: 30, rate: 42, rate_type: "hourly", pharmacy_name: "Silversands", address: null, postcode: "BR5 4AD", pmr: "Titan", notes: "x" },
      { date: "2026-02-30", start: "9am", end: "25:00", break_mins: 999, rate: -1, rate_type: "weird", pharmacy_name: 5, postcode: null, pmr: "Made up" },
    ], contact: "Sam 07700 900123" })
    expect(r.contact).toBe("Sam 07700 900123")
    expect(r.shifts[0]).toMatchObject({ date: "2026-12-12", start: "09:00", end: "18:00", breakMins: 30, rate: 42, pmr: "Titan", postcode: "BR5 4AD" })
    expect(r.shifts[1]).toMatchObject({ date: null, start: null, end: null, breakMins: 0, rate: null, rateType: "hourly", pharmacyName: null, pmr: null })
  })
  it("survives junk", () => {
    expect(cleanParse(null)).toEqual({ shifts: [], contact: null })
    expect(cleanParse({ shifts: "no" }).shifts).toEqual([])
  })
})

describe("pharmacy matching", () => {
  it("scores names ignoring pharmacy/ltd", () => {
    expect(nameScore("Osbon Pharmacy", "OSBON PHARMACY LTD")).toBe(1)
    expect(nameScore("Silversands Pharmacy", "Osbon Pharmacy")).toBe(0)
  })
  it("tidies postcodes", () => {
    expect(tidyPostcode("br54ad")).toBe("BR5 4AD")
    expect(districtOf("BR5 4AD")).toBe("BR5")
  })
})

describe("minimum rate", () => {
  it("accepts £30/hour and up, rejects below or missing", () => {
    expect(rateProblem({ start: "09:00", end: "17:00", rate: 30, rateType: "hourly" })).toBeNull()
    expect(rateProblem({ start: "09:00", end: "17:00", rate: 29.99, rateType: "hourly" })).toMatch(/£30 an hour/)
    expect(rateProblem({ start: "09:00", end: "17:00", rate: null })).toMatch(/Add the pay/)
  })
  it("works out day rates per paid hour, less the break, overnight too", () => {
    expect(hourlyRate({ start: "09:00", end: "18:00", breakMins: 60, rate: 240, rateType: "day" })).toBe(30)
    expect(rateProblem({ start: "09:00", end: "18:00", breakMins: 0, rate: 240, rateType: "day" })).toMatch(/£26.67/)
    expect(paidHours({ start: "22:00", end: "06:00" })).toBe(8)
  })
})
