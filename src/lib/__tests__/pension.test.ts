// Personal pension tax relief (relief at source) and the monthly set-aside for uneven earnings.
// Rules: GOV.UK "Tax on your private pension contributions: tax relief" (20% added by the provider, higher
// and additional rate claimed through Self Assessment) and "Income Tax rates and Personal Allowances".
// The figures below are worked out by hand from those rules (2026 to 2027 rates), not taken from GOV.UK.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { incomeTax, newData, pensionGross, yearTax, type Invoice } from "../model"
import { monthlyTax, type MoneyIn } from "../budget"

describe("Pension tax relief", () => {
  it("grosses up what was paid by 20%", () => {
    expect(pensionGross({ pensionPaid: 8000 })).toBeCloseTo(10000, 6)
    expect(pensionGross({})).toBe(0)
  })
  it("£60,000 with £10,000 gross: the £9,730 taxed at 40% gets the extra 20%", () => {
    const without = incomeTax(60000)
    const withP = incomeTax(60000, false, 10000)
    expect(without.tax).toBeCloseTo(11432, 2) // 37,700 × 20% + 9,730 × 40%
    expect(withP.pensionRelief).toBeCloseTo(1946, 2) // 9,730 × 20%
    expect(withP.tax).toBeCloseTo(9486, 2) // the same as a basic-rate band extended by £10,000
  })
  it("no extra relief for a basic-rate taxpayer", () => {
    expect(incomeTax(30000, false, 5000).pensionRelief).toBe(0)
    expect(incomeTax(30000, false, 5000).tax).toBeCloseTo(incomeTax(30000).tax, 6)
  })
  it("brings back a tapered personal allowance (£110,000 income, £10,000 gross)", () => {
    const t = incomeTax(110000, false, 10000)
    expect(t.allowance).toBe(12570) // adjusted net income £100,000
    expect(t.tax).toBeCloseTo(29432, 2)
  })
  it("Scottish rates above 20% get the difference too", () => {
    const t = incomeTax(30000, true, 2000)
    expect(t.pensionRelief).toBeGreaterThan(0)
    expect(t.pensionRelief).toBeLessThanOrEqual(2000 * 0.01 + 1e-9) // intermediate rate 21%: 1% extra
  })
  it("yearTax passes it through to the self-employed bill", () => {
    const a = yearTax({ trading: 60000, property: 0, salary: 0, scotland: false })
    const b = yearTax({ trading: 60000, property: 0, salary: 0, scotland: false, pension: 10000 })
    expect(a.total - b.total).toBeCloseTo(1946, 2)
    expect(b.pensionRelief).toBeCloseTo(1946, 2)
  })
})

const paid = (id: string, total: number, paidDate: string) => ({ id, number: id, issued: paidDate, due: paidDate, total, status: "paid", paidDate, entryIds: [], lines: [], reminders: [] } as unknown as Invoice)
const month = (total: number): MoneyIn => ({ label: "Test", total, invoices: total, other: 0, trading: total, property: 0, extra: 0, business: 0 })

describe("Monthly set-aside with uneven earnings", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-08T12:00:00Z")) })
  afterEach(() => vi.useRealTimers())

  it("uses the tax year so far, so one big month isn't treated as the whole year's pace", () => {
    const d = newData("T")
    d.profile.deductionMethod = "expenses"
    d.invoices = [paid("a", 22000, "2026-08-01"), paid("b", 8000, "2026-11-20")]
    const t = monthlyTax(d, month(8000))
    expect(t.working.basis).toBe("year")
    const elapsed = t.working.elapsed
    expect(t.working.year.trading).toBeCloseTo(30000 / elapsed, 4)
    const y = yearTax({ trading: 30000 / elapsed, property: 0, salary: 0, scotland: false })
    expect(t.rate).toBeCloseTo(y.total / (30000 / elapsed), 6)
    expect(t.amount).toBeCloseTo(t.rate * 8000, 6)
    // £8,000 × 12 = £96,000 would put far more aside
    const naive = yearTax({ trading: 96000, property: 0, salary: 0, scotland: false }).total / 12
    expect(t.amount).toBeLessThan(naive)
  })
  it("with nothing recorded this tax year, it scales the month × 12", () => {
    const t = monthlyTax(newData("T"), month(3000))
    expect(t.working.basis).toBe("month")
    expect(t.working.year.trading).toBe(36000)
  })
})
