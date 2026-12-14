// Avalanche and snowball, deal rates ending, and net worth by month. Worked out by hand, not from a lender.
import { describe, expect, it } from "vitest"
import { comparePlans, promoWarnings, simulate } from "../debtSim"
import { newData, type Debt } from "../model"
import { netWorth, recordWorth, worthChanges } from "../worth"

const debt = (id: string, balance: number, apr: number, payment: number, more: Partial<Debt> = {}): Debt => ({ id, name: id, balance, apr, payment, ...more })

describe("Debt plans", () => {
  it("rolls a cleared debt's payment on to the next (0% so the sums are exact)", () => {
    const ds = [debt("A", 1000, 0, 100), debt("B", 500, 0, 50)]
    const snow = simulate(ds, "snowball", 50, 0, "2027-01")
    // £200 a month: B gets 50 + 50 extra = 100 → cleared in month 5; A has had 500, then 200 a month → 2.5 more
    expect(snow.cleared.map((c) => [c.id, c.months])).toEqual([["B", 5], ["A", 8]])
    expect(snow.months).toBe(8)
    expect(snow.done).toBe("2027-08")
    expect(simulate(ds, "asnow", 0, 0, "2027-01").months).toBe(10)
  })
  it("avalanche pays less interest than snowball when the small debt has the low rate", () => {
    const ds = [debt("Card", 3000, 24.9, 90), debt("Loan", 800, 5, 40)]
    const c = comparePlans(ds, 100, 0, "2027-01")
    expect(c.avalanche.cleared[0].id).toBe("Card")
    expect(c.snowball.cleared[0].id).toBe("Loan")
    expect(c.avalanche.interest).toBeLessThan(c.snowball.interest)
    expect(c.saved.avalanche!.interest).toBeGreaterThan(0)
    expect(c.saved.avalanche!.months).toBeGreaterThan(0)
  })
  it("a one-off payment clears debt sooner", () => {
    const ds = [debt("Card", 2000, 20, 100)]
    expect(simulate(ds, "avalanche", 0, 500, "2027-01").months).toBeLessThan(simulate(ds, "avalanche", 0, 0, "2027-01").months)
  })
  it("never, when payments don't cover the interest", () => {
    expect(simulate([debt("X", 10000, 30, 100)], "avalanche", 0, 0, "2027-01").never).toBe(true)
  })
  it("a deal rate switches to the rate after it in the month it ends", () => {
    const ds = [debt("Card", 1200, 0, 100, { promoEnds: "2027-04", afterApr: 24 })]
    const w = promoWarnings(ds, 6, "2027-01")
    expect(w).toHaveLength(1)
    expect(w[0].monthsLeft).toBe(3)
    expect(w[0].balanceThen).toBe(900) // three £100 payments at 0%
    expect(w[0].interestAfter).toBe(18) // 900 × 24% ÷ 12
    const s = simulate(ds, "asnow", 0, 0, "2027-01")
    expect(s.interest).toBeGreaterThan(0)
  })
})

describe("Net worth", () => {
  it("assets less debts, recorded once a month, with the change between months", () => {
    const d = newData("T")
    d.budget.assets = [
      { id: "1", name: "Current", kind: "current", value: 3500 }, { id: "2", name: "ISA", kind: "savings", value: 12500 },
      { id: "3", name: "Shares", kind: "investments", value: 8000 }, { id: "4", name: "SIPP", kind: "pension", value: 25000 },
    ]
    d.budget.debts = [debt("Card", 6500, 20, 200)]
    const w = netWorth(d)
    expect(w.assets).toBe(49000)
    expect(w.debts).toBe(6500)
    expect(w.net).toBe(42500)
    recordWorth(d, "2027-01-10")
    d.budget.assets[0].value = 4000
    recordWorth(d, "2027-01-20") // same month: replaced, not added
    d.budget.debts[0].balance = 6000
    recordWorth(d, "2027-03-02")
    expect(d.budget.worth!.map((x) => x.ym)).toEqual(["2027-01", "2027-03"])
    const ch = worthChanges(d.budget.worth!)
    expect(ch[0].net).toBe(43000)
    expect(ch[1].change).toBe(500)
    expect(ch[1].gap).toBe(2)
  })
})
