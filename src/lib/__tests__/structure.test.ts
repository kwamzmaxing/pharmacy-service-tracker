// Sole trader vs limited company: each piece checked against GOV.UK's rules and worked examples.
import { describe, expect, it } from "vitest"
import { compareStructures, corporationTax, incomeTaxWithDividends } from "../structure"

describe("Sole trader or limited company", () => {
  it("dividend tax matches GOV.UK's example (£29,570 wages, £3,000 dividends)", () => {
    // 20% on £17,000 of wages, nothing on £500 of dividends, 10.75% on £2,500
    expect(incomeTaxWithDividends(29570, 3000)).toBeCloseTo(3400 + 268.75)
  })
  it("Corporation Tax: 19% to £50,000, 25% from £250,000, Marginal Relief between", () => {
    expect(corporationTax(40000)).toBeCloseTo(7600)
    expect(corporationTax(300000)).toBeCloseTo(75000)
    expect(corporationTax(100000)).toBeCloseTo(25000 - 150000 * 0.015) // £22,750
  })
  it("compares the same profit both ways and picks the cheaper director salary", () => {
    const c = compareStructures({ profit: 60000 })
    expect(c.soleTrader.total).toBeCloseTo(11432 + 2262 + 194.6) // income tax + Class 4: 6% of £37,700 and 2% of £9,730
    expect([0, 5000, 6708, 12570]).toContain(Math.round(c.company.salary))
    expect(c.company.takeHome + c.company.total + c.company.costs).toBeCloseTo(60000)
    expect(c.difference).toBeCloseTo(c.company.takeHome - c.soleTrader.takeHome)
  })
  it("running costs you enter come off the company side", () => {
    const a = compareStructures({ profit: 60000 }), b = compareStructures({ profit: 60000, companyCosts: 2000 })
    expect(b.company.takeHome).toBeLessThan(a.company.takeHome)
  })
  it("caps the salary at what the company can afford, with employer's NI only above £5,000", () => {
    // £6,607 to spend: S + 15% × (S − £5,000) = £6,607 → S = (6,607 + 750) / 1.15 = £6,397.39
    // (an earlier version divided the whole £6,607 by 1.15, giving £5,745.22)
    const c = compareStructures({ profit: 6607 })
    expect(c.company.tried).toBe(6708)
    expect(c.company.capped).toBe(true)
    expect(c.company.salary).toBeCloseTo(6397.39, 2)
    expect(c.company.salary + c.company.employerNi).toBeCloseTo(6607, 2)
    expect(c.company.takeHome + c.company.total + c.company.costs).toBeCloseTo(6607)
  })
  it("student loans: sole trader on profit; director on salary, plus dividends only when over £2,000", () => {
    const plans = ["plan2" as const]
    const c = compareStructures({ profit: 60000, plans })
    expect(c.soleTrader.studentLoan).toBeCloseTo((60000 - 29385) * 0.09)
    expect(c.soleTrader.total).toBeCloseTo(11432 + 2262 + 194.6 + (60000 - 29385) * 0.09)
    const co = c.company
    expect(co.dividends).toBeGreaterThan(2000)
    expect(co.studentLoan).toBeCloseTo(Math.max(0, co.salary + co.dividends - 29385) * 0.09, 2)
    // Small dividends (£2,000 or less) don't count
    const small = compareStructures({ profit: 9000, plans: ["plan5"] })
    expect(small.company.dividends).toBeLessThanOrEqual(2000)
    expect(small.company.studentLoan).toBeCloseTo(Math.max(0, small.company.salary - 25000) * 0.09, 2)
  })
})
