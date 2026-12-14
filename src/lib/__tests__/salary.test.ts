// A PAYE salary as money in: payday dates, and where it's counted.
import { describe, expect, it } from "vitest"
import { payDate, salaryIncome } from "../salary"
import { flowItems } from "../cashflow"
import { monthPlan, moneyIn } from "../budget"
import { newData } from "../model"

describe("salary", () => {
  it("lands on payday, moved back to Friday at a weekend; 0 is the last working day", () => {
    expect(payDate("2026-12", 25)).toBe("2026-12-25") // Friday
    expect(payDate("2027-04", 25)).toBe("2027-04-23") // 25 Apr 2027 is a Sunday
    expect(payDate("2027-02", 31)).toBe("2027-02-26") // capped at 28 Feb (Sunday), back to Friday
    expect(payDate("2027-01", 0)).toBe("2027-01-29") // 31 Jan 2027 is a Sunday
  })
  it("counts in the cash flow forecast each payday, unless that month's salary was recorded", () => {
    const d = newData("T")
    d.profile.salaryPay = { takeHome: 2400, payday: 25 }
    d.budget.incomes.push({ id: "j", date: "2027-01-28", amount: 2500, kind: "employment", desc: "Pay", setAsideTax: false })
    const { items } = flowItems(d, "2026-12-14", "2027-03-14")
    expect(items.filter((x) => x.kind === "salary").map((x) => x.date)).toEqual(["2026-12-25", "2027-02-25"])
    expect(items.find((x) => x.kind === "income")).toMatchObject({ amount: 2500 })
  })
  it("adds a salary line to month plans and to money in for past months", () => {
    const d = newData("T")
    d.profile.salaryPay = { takeHome: 2000, payday: 0 }
    const v = monthPlan(d, "2027-01", "2026-12-14")
    expect(v.incomes.find((x) => x.inc.desc === "Your salary")).toMatchObject({ on: true, arrived: false })
    expect(v.expected).toBe(2000)
    expect(moneyIn(d, "last", "2026-12-14")).toMatchObject({ total: 2000, other: 2000, trading: 0 })
    // This month's only counts once payday has passed
    expect(moneyIn(d, "month", "2026-12-14").other).toBe(0)
    expect(salaryIncome(newData("T"), "2027-01")).toBeNull()
  })
})
