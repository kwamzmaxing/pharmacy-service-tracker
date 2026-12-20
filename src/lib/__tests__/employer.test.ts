import { describe, expect, it } from "vitest"
import { setupProblem } from "../../../functions/src/employerParse"
import { shiftProblem } from "../../../functions/src/boardParse"
import { contactLine, waLink } from "../employer"

describe("employer setup", () => {
  const ok = { contactName: "Sam Patel", gphc: "1234567", whatsapp: "07700 900123", rate: 40, rateType: "hourly", start: "09:00", end: "18:00" }
  it("accepts a complete setup", () => expect(setupProblem(ok)).toBeNull())
  it("needs a name, a premises number and a WhatsApp number", () => {
    expect(setupProblem({ ...ok, contactName: " " })).toMatch(/your name/)
    expect(setupProblem({ ...ok, gphc: "12ab" })).toMatch(/premises/)
    expect(setupProblem({ ...ok, whatsapp: "123" })).toMatch(/mobile/)
  })
  it("keeps to the £30 an hour minimum, and allows no rate", () => {
    expect(setupProblem({ ...ok, rate: 25 })).toMatch(/at least £30/)
    expect(setupProblem({ ...ok, rate: 300, rateType: "day" })).toBeNull()
    expect(setupProblem({ ...ok, rate: null })).toBeNull()
    expect(setupProblem({ ...ok, start: "9am" })).toMatch(/times/)
  })
})

describe("shift checks", () => {
  const s = { date: "2026-12-22", start: "09:00", end: "18:00", breakMins: 0, rate: 40, rateType: "hourly" as const, pmr: null, notes: null }
  it("passes a normal shift and refuses bad ones", () => {
    expect(shiftProblem(s, "2026-12-20")).toBeNull()
    expect(shiftProblem({ ...s, date: "2026-12-19" }, "2026-12-20")).toMatch(/date/)
    expect(shiftProblem({ ...s, date: "2027-07-01" }, "2026-12-20")).toMatch(/six months/)
    expect(shiftProblem({ ...s, end: "25:00" }, "2026-12-20")).toMatch(/end time/)
    expect(shiftProblem({ ...s, rate: 20 }, "2026-12-20")).toMatch(/at least £30/)
  })
})

describe("WhatsApp links", () => {
  it("turns UK numbers into wa.me links", () => {
    expect(waLink("07700 900123")).toBe("https://wa.me/447700900123")
    expect(waLink("+44 7700 900123")).toBe("https://wa.me/447700900123")
    expect(waLink("12345")).toBeNull()
    expect(contactLine({ contactName: "Sam", pharmacyName: "Osbon Pharmacy", whatsapp: "07700 900123" })).toBe("Sam, Osbon Pharmacy: 07700 900123 (WhatsApp)")
  })
})
