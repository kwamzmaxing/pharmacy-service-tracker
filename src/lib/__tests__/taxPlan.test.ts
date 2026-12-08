// Payment deadlines (balancing payments and payments on account) and what a shift is worth after tax.
// Rules: GOV.UK "Payments on account" and "Understanding your Self Assessment tax bill".
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { newData, type Data, type Invoice } from "../model"
import { shiftTakeHome, upcomingPayments, yearBill } from "../taxPlan"

const paid = (id: string, total: number, paidDate: string) => ({ id, number: id, issued: paidDate, due: paidDate, total, status: "paid", paidDate, entryIds: [], lines: [], reminders: [] } as unknown as Invoice)
function locum(byYear: Record<string, number>): Data {
  const d = newData("T")
  d.profile.deductionMethod = "expenses" // no costs: profit = income
  d.invoices = Object.entries(byYear).map(([date, total], i) => paid("i" + i, total, date))
  return d
}
const p2 = (n: number) => Math.round(n * 100) / 100

describe("Self Assessment payments", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T12:00:00Z")) })
  afterEach(() => vi.useRealTimers())

  it("first year: nothing for last year, then the whole bill plus half again in January 2028", () => {
    // £30,000 profit so far in 2026/27 (6 Apr – 8 Dec ≈ 67% of the year) → projected ≈ £44,800
    const d = locum({ "2026-11-01": 30000 })
    const { payments, firstYear, cur } = upcomingPayments(d)
    expect(firstYear).toBe(true)
    expect(cur.projected).toBe(true)
    expect(payments.map((p) => p.date)).toEqual(["2028-01-31", "2028-07-31"]) // nothing in 2027: 2025/26 had no bill
    const jan = payments[0]
    expect(jan.parts.map((p) => p.kind)).toEqual(["balancing", "poa1"])
    expect(p2(jan.parts[1].amount)).toBe(p2(cur.taxNi / 2)) // first payment on account: half the bill
    expect(p2(jan.amount)).toBe(p2(cur.taxNi * 1.5))
    expect(p2(payments[1].amount)).toBe(p2(cur.taxNi / 2))
  })

  it("second year: last year's balance, and payments on account at half last year's bill", () => {
    // 2025/26: £30,000 profit → tax 3,486 + Class 4 1,045.80 = 4,531.80
    const d = locum({ "2025-10-01": 30000, "2026-11-01": 30000 })
    const { payments, prev } = upcomingPayments(d)
    expect(p2(prev.taxNi)).toBe(4531.8)
    expect(payments[0].date).toBe("2027-01-31")
    // Nothing was paid on account for 2025/26 (2024/25 had no bill), so the whole bill + the first half
    expect(p2(payments[0].amount)).toBe(p2(4531.8 + 4531.8 / 2))
    expect(payments[1]).toMatchObject({ date: "2027-07-31" })
    expect(p2(payments[1].amount)).toBe(p2(4531.8 / 2))
  })

  it("no payments on account when the bill is under £1,000", () => {
    const d = locum({ "2025-10-01": 16000 }) // tax 686 + NI 205.80 = 891.80
    const b = yearBill(d, "2025-10-01")
    expect(p2(b.taxNi)).toBe(891.8)
    expect(b.poa).toBe(false)
    const { payments } = upcomingPayments(d)
    expect(payments[0].parts.map((p) => p.kind)).toEqual(["balancing"])
    expect(p2(payments[0].amount)).toBe(891.8)
  })

  it("no payments on account when more than 80% of the tax is taken through a salary", () => {
    const d = locum({ "2025-10-01": 5000 })
    d.profile.otherIncome = 45000
    const b = yearBill(d, "2025-10-01")
    // Salary 45,000 → PAYE ≈ 6,486; locum 5,000 → extra tax 1,000 (20%), Class 4 0 → 6,486 / 7,486 = 86.6%
    expect(b.poa).toBe(false)
  })
})

describe("A shift after tax", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T12:00:00Z")) })
  afterEach(() => vi.useRealTimers())
  it("basic rate locum keeps 74p in the pound (20% tax + 6% Class 4)", () => {
    const d = locum({ "2026-11-01": 20000 }) // ≈ £29,900 a year: basic rate band
    const s = shiftTakeHome(d, 350)
    expect(p2(s.tax)).toBe(91)
    expect(p2(s.keep)).toBe(259)
  })
  it("adds student loan where a plan is set (Plan 2: 9% over £29,385)", () => {
    const d = locum({ "2026-11-01": 25000 }) // ≈ £37,300 a year, above the Plan 2 threshold
    d.profile.studentLoans = ["plan2"]
    expect(p2(shiftTakeHome(d, 400).tax)).toBe(p2(400 * 0.35))
  })
  it("nothing to pay while still under the personal allowance", () => {
    const d = locum({ "2026-11-01": 3000 })
    expect(shiftTakeHome(d, 350).tax).toBe(0)
  })
})

describe("The 80% test (an external audit's example)", () => {
  // Salary £46,800 (PAYE ≈ £6,846), locum profit projected to add £1,948.94 of income tax, no Class 4:
  // 6,846 / 8,794.94 = 77.8%, under 80%, so payments on account DO apply.
  function audit() {
    const d = locum({ "2025-10-01": 7607.35 }) // less the £1,000 trading allowance → £6,607.35 profit → £1,948.94 extra tax
    d.profile.otherIncome = 46800
    d.profile.deductionMethod = "allowance"
    return d
  }
  it("estimates PAYE from the salary and finds 77.8% at source: payments on account apply", () => {
    const b = yearBill(audit(), "2025-10-01")
    expect(p2(b.atSource)).toBe(6846)
    expect(p2(b.taxNi)).toBe(1948.94)
    expect(b.payeEntered).toBe(false)
    expect(Math.round(b.atSourceShare * 1000) / 10).toBe(77.8)
    expect(b.poa).toBe(true)
  })
  it("uses the PAYE tax from a P60 when entered: over 80% at source means no payments on account", () => {
    const d = audit()
    d.profile.payeTax = { "2025/26": 8000 } // e.g. a tax code taking more than the estimate
    const b = yearBill(d, "2025-10-01")
    expect(b.payeEntered).toBe(true)
    expect(b.atSourceShare).toBeGreaterThan(0.8)
    expect(b.poa).toBe(false)
  })
})

describe("The tax pot", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T12:00:00Z")) })
  afterEach(() => vi.useRealTimers())
  it("balance is what went in, less what was paid or taken out", async () => {
    const { taxPotBalance } = await import("../taxPlan")
    const d = locum({})
    d.budget.taxPot = [
      { id: "1", date: "2026-10-01", amount: 500, kind: "in" }, { id: "2", date: "2026-11-01", amount: 300, kind: "in" },
      { id: "3", date: "2026-11-20", amount: -100, kind: "out" },
    ]
    expect(taxPotBalance(d)).toBe(700)
  })
  it("target: last year's bill (not due until 31 January) plus this year's tax so far", async () => {
    const { taxPotTarget } = await import("../taxPlan")
    const d = locum({ "2025-10-01": 30000, "2026-11-01": 20000 })
    const t = taxPotTarget(d)
    expect(p2(t.lastYear)).toBe(4531.8) // 2025/26 bill, nothing paid on account towards it
    expect(p2(t.thisYear)).toBe(p2((20000 - 12570) * 0.26)) // 20% tax + 6% Class 4 on this year so far
    expect(p2(t.total)).toBe(p2(t.lastYear + t.thisYear))
  })
  it("after 31 January, last year is paid and this year's first payment on account comes off", async () => {
    vi.setSystemTime(new Date("2027-02-10T12:00:00Z"))
    const { taxPotTarget } = await import("../taxPlan")
    const d = locum({ "2025-10-01": 30000, "2026-11-01": 20000 })
    const t = taxPotTarget(d)
    expect(t.lastYear).toBe(0)
    expect(p2(t.paidOnAccount)).toBe(p2(4531.8 / 2))
  })
})
