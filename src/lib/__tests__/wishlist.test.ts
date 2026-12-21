import { describe, expect, it } from "vitest"
import { repeatDates } from "../repeat"
import { byTaxYear, changes, cleanPayslip, doesntAddUp, otherDeductions, taxYearLabel, taxYearOf, type Payslip } from "../payslips"
import { countBy, inYear, revalYear, type RevalRecord } from "../reval"
import { itemsFor, missingFor, requiredKeys, isReady, blankItem, type Wallet } from "../wallet"
import { directionsLink, reminderText } from "../../../functions/src/reminderText"

describe("repeat shifts", () => {
  it("repeats weekly from each date, within six months, at most 20", () => {
    expect(repeatDates(["2026-12-22"], 1, 4, "2026-12-21")).toEqual(["2026-12-22", "2026-12-29", "2027-01-05", "2027-01-12"])
    expect(repeatDates(["2026-12-22"], 2, 3, "2026-12-21")).toEqual(["2026-12-22", "2027-01-05", "2027-01-19"])
    expect(repeatDates(["2026-12-22", "2026-12-24"], 1, 12, "2026-12-21")).toHaveLength(20)
    // Past six months is dropped
    expect(repeatDates(["2027-06-01"], 4, 6, "2026-12-21")).toEqual(["2027-06-01"])
  })
})

const slip = (o: Partial<Payslip>): Payslip => ({ id: "x", payDate: "2026-11-28", gross: 3000, tax: 400, ni: 150, pension: 150, studentLoan: 0, net: 2300, ...o })
describe("payslips", () => {
  it("puts dates in the right UK tax year (6 April to 5 April)", () => {
    expect(taxYearOf("2026-04-05")).toBe(2025)
    expect(taxYearOf("2026-04-06")).toBe(2026)
    expect(taxYearLabel(2026)).toBe("2026/27")
  })
  it("tidies typed figures and refuses a payslip with no date or pay", () => {
    expect(cleanPayslip({ id: "a", payDate: "2026-11-28", gross: 3000.456, tax: -5, net: 2000, taxCode: " 1257l " })).toMatchObject({ gross: 3000.46, tax: 0, taxCode: "1257L" })
    expect(cleanPayslip({ id: "a", payDate: "", gross: 3000 })).toBeNull()
    expect(cleanPayslip({ id: "a", payDate: "2026-11-28", gross: 0 })).toBeNull()
  })
  it("works out other deductions and spots figures that don't add up", () => {
    expect(otherDeductions(slip({ net: 2250 }))).toBe(50)
    expect(doesntAddUp(slip({ net: 2400 }))).toBe(true)
    expect(doesntAddUp(slip({}))).toBe(false)
  })
  it("totals each tax year and says what changed", () => {
    const list = [slip({ id: "1", payDate: "2026-03-28" }), slip({ id: "2", payDate: "2026-04-28", taxCode: "1257L" }), slip({ id: "3", payDate: "2026-05-28", gross: 3200, net: 2450, taxCode: "1100L" })]
    const y = byTaxYear(list)
    expect(y.map((t) => [t.year, t.count, t.gross])).toEqual([[2026, 2, 6200], [2025, 1, 3000]])
    expect(changes(list, list[2])).toEqual(["Pay up £200.00", "Take-home up £150.00", "Tax code changed from 1257L to 1100L"])
    expect(changes(list, list[0])).toEqual([])
  })
})

describe("revalidation records", () => {
  it("uses the year up to the next renewal date", () => {
    expect(revalYear("2025-06-30", "2026-12-21")).toEqual({ from: "2026-06-30", to: "2027-06-30" })
    expect(revalYear("2020-12-31", "2026-12-21")).toEqual({ from: "2025-12-31", to: "2026-12-31" })
    expect(revalYear(undefined, "2026-12-21")).toBeNull()
  })
  it("counts records in that year by type", () => {
    const r: RevalRecord[] = [
      { id: "a", kind: "planned", date: "2026-07-01", title: "", notes: "" },
      { id: "b", kind: "peer", date: "2026-08-01", title: "", notes: "" },
      { id: "c", kind: "planned", date: "2026-01-01", title: "", notes: "" },
    ]
    const y = revalYear("2026-06-30", "2026-12-21")!
    expect(countBy(inYear(r, y))).toEqual({ planned: 1, unplanned: 0, peer: 1, reflective: 0 })
  })
})

describe("training certificates in the wallet", () => {
  it("dispensers need training certificates instead of a GPhC number", () => {
    expect(requiredKeys("dispenser")).toEqual(["training", "dbs", "smartcard", "passport"])
    expect(requiredKeys("pharmacist")).not.toContain("training")
    expect(itemsFor("dispenser").map((i) => i.key)).not.toContain("gphc")
    expect(itemsFor("technician").map((i) => i.key)).toContain("training")
  })
  it("a training certificate needs the course and a copy", () => {
    expect(missingFor("training", blankItem())).toEqual(["what the course or qualification is", "a copy of the certificate"])
    expect(missingFor("training", { ...blankItem(), course: "Level 2 dispensing", files: [{ id: "f", name: "c.pdf", type: "application/pdf", size: 1, parts: 1, at: "" }] })).toEqual([])
  })
  it("an optional training certificate doesn't stop a pharmacist being ready", () => {
    const ok = { ...blankItem(), status: "verified" as const }
    const w = { gphc: ok, dbs: ok, smartcard: ok, passport: ok, training: blankItem() } as Wallet
    expect(isReady(w, "pharmacist")).toBe(true)
    expect(isReady(w, "dispenser")).toBe(false)
  })
})

describe("evening-before reminder", () => {
  const s = { pharmacyName: "Kemp Pharmacy", address: "1 High St", town: "Brighton", postcode: "BN2 5UT", date: "2026-12-22", start: "09:00", end: "18:00", pmr: "Titan", notes: null }
  it("gives directions to the pharmacy", () => {
    expect(directionsLink(s)).toBe("https://www.google.com/maps/dir/?api=1&destination=Kemp%20Pharmacy%2C%201%20High%20St%2C%20BN2%205UT")
    expect(directionsLink({ ...s, approx: true })).toBeNull()
  })
  it("says where, when and who to follow up with", () => {
    const r = reminderText(s, "Sam, 07700 900123")
    expect(r.title).toBe("Tomorrow: Kemp Pharmacy, 09:00")
    expect(r.body).toBe("09:00 to 18:00 · 1 High St, Brighton, BN2 5UT")
    expect(r.email).toContain("Directions: https://www.google.com/maps/dir/")
    expect(r.email).toContain("Who to follow up with:\nSam, 07700 900123")
    expect(r.email).toContain("PMR: Titan")
    expect(r.email).not.toMatch(/\n{3}/)
  })
})
