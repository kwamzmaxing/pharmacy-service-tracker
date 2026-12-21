import { describe, expect, it } from "vitest"
import { goalBalance, goalInterest, goalMonthly, goalReachedBy, monthlyGrowth } from "../budget"
import type { SavingsGoal } from "../model"

const g = (x: Partial<SavingsGoal>): SavingsGoal => ({ id: "g", name: "Car", target: 10000, saved: 0, by: "2027-12", ...x })

describe("savings goals with interest", () => {
  it("turns an AER into a monthly rate that compounds back to the AER", () => {
    expect(Math.pow(1 + monthlyGrowth(8), 12) - 1).toBeCloseTo(0.08, 10)
    expect(monthlyGrowth(0)).toBe(0)
    expect(monthlyGrowth(undefined)).toBe(0)
  })
  it("without a rate, works as before", () => {
    expect(goalMonthly(g({}), "2026-12")).toBe(833.34)
    expect(goalInterest(g({}), 500, "2026-12")).toBeNull()
  })
  it("at 8% needs less each month, and the payments plus interest reach the goal on time", () => {
    const x = g({ rate: 8 })
    const m = goalMonthly(x, "2026-12")
    expect(m).toBeLessThan(833.34)
    expect(goalBalance(x, m, 12)).toBeGreaterThanOrEqual(10000)
    expect(goalBalance(x, m - 0.05, 12)).toBeLessThan(10000)
    const i = goalInterest(x, m, "2026-12")!
    expect(i.months).toBe(12)
    expect(i.interest).toBeCloseTo(i.balance - m * 12, 2)
    expect(i.interest).toBeGreaterThan(0)
  })
  it("grows what's already saved too, and needs nothing if interest alone gets there", () => {
    expect(goalBalance(g({ saved: 1000, rate: 8 }), 0, 12)).toBeCloseTo(1080, 2)
    expect(goalMonthly(g({ saved: 9500, rate: 8 }), "2026-12")).toBe(0)
  })
  it("says when a monthly amount reaches it, sooner with interest", () => {
    expect(goalReachedBy(g({}), 1000, "2026-12")).toBe("2027-10")
    const withRate = goalReachedBy(g({ rate: 8 }), 1000, "2026-12")!
    expect(withRate <= "2027-10").toBe(true)
    // £9,500 × 1.08^(8/12) ≈ £10,014: 8 months
    expect(goalReachedBy(g({ saved: 9500, rate: 8 }), 0, "2026-12")).toBe("2027-08")
    expect(goalReachedBy(g({ rate: 8 }), 0, "2026-12")).toBeNull()
  })
})
