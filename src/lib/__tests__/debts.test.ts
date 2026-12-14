// Debt payoff forecasts and goals at the pace actually saved.
import { describe, expect, it } from "vitest"
import { debtPayoff, debtPlan, goalPace } from "../budget"

describe("debts", () => {
  it("pays off month by month with interest", () => {
    expect(debtPayoff({ balance: 1000, apr: 0, payment: 100 }, 0, "2026-12")).toMatchObject({ months: 10, interest: 0, done: "2027-10" })
    const p = debtPayoff({ balance: 1000, apr: 12, payment: 100 }, 0, "2026-12")
    expect(p.months).toBe(11) // -ln(1 - 0.01 × 10) / ln(1.01) = 10.6
    expect(p.interest).toBeGreaterThan(55)
    expect(p.interest).toBeLessThan(62)
  })
  it("never, when the payment doesn't cover the interest", () => {
    expect(debtPayoff({ balance: 5000, apr: 24, payment: 100 }).never).toBe(true)
  })
  it("paying more on the highest rate first: sooner and less interest", () => {
    const plan = debtPlan([
      { id: "a", name: "Card", balance: 2000, apr: 22.9, payment: 80 },
      { id: "b", name: "Loan", balance: 3000, apr: 6, payment: 150 },
    ], 50, "2026-12")
    expect(plan.total).toBe(5000)
    expect(plan.monthly).toBe(230)
    expect(plan.saving!.debt.id).toBe("a")
    expect(plan.saving!.sooner).toBeGreaterThan(0)
    expect(plan.saving!.interest).toBeGreaterThan(0)
  })
})

describe("goal at the pace actually saved", () => {
  it("averages what was put in and says when that reaches it", () => {
    const g = { id: "g", name: "Car", target: 6000, saved: 1200, by: "2027-12", monthly: 400,
      history: [{ id: "1", ym: "2026-09", amount: 400 }, { id: "2", ym: "2026-10", amount: 400 }, { id: "3", ym: "2026-11", amount: 400 }] }
    // Dec not paid yet: Sep–Nov, £400 a month; 4,800 left = 12 months from Dec = Dec 2027
    expect(goalPace(g, "2026-12")).toMatchObject({ perMonth: 400, months: 3, reach: "2027-12", late: 0 })
    // A missed month brings the pace down
    const gap = { ...g, history: [g.history[0], g.history[2]], saved: 800 }
    const p = goalPace(gap, "2026-12")!
    expect(p.perMonth).toBeCloseTo(266.67, 2)
    expect(p.late).toBeGreaterThan(0)
  })
  it("needs two months to say anything", () => {
    expect(goalPace({ id: "g", name: "", target: 100, saved: 10, by: "2027-12", history: [{ id: "1", ym: "2026-12", amount: 10 }] }, "2026-12")).toBeNull()
  })
})
