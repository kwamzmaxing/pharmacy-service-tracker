// The monthly report and the health score.
import { describe, expect, it } from "vitest"
import { moneyInCheck, monthChanges, monthFigures } from "../monthReport"
import { healthScore, type MoneyCheckItem } from "../moneyCheck"
import { newData, type Invoice } from "../model"

const inv = (id: string, total: number, issued: string, due: string, paidDate: string | null): Invoice => ({
  id, number: id, issued, due, terms: "14th", period: "", total, entryIds: [], status: paidDate ? "paid" : "unpaid", paidDate, reminders: [], created: "",
  from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name: "A", address: "", email: "" },
  pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [],
})

describe("monthly report", () => {
  it("explains money into the bank with invoices, salary and other income", () => {
    const d = newData("T")
    d.invoices.push(inv("a", 840, "2026-10-20", "2026-11-03", "2026-11-04"))
    d.profile.salaryPay = { takeHome: 2770, payday: 28 }
    d.budget.incomes.push({ id: "o", date: "2026-11-12", amount: 600, kind: "selfemployed", desc: "Vaccine clinic", setAsideTax: true })
    d.budget.bank = { remind: "monthly", seen: [], rules: {}, months: { "2026-11": { in: 5718.53, out: 3892.28, cats: {} } } }
    const m = moneyInCheck(monthFigures(d, "2026-11"))!
    expect(m).toMatchObject({ bank: 5718.53, invoices: 840, salary: 2770, other: 600, recorded: 4210, diff: 1508.53 })
    expect(moneyInCheck(monthFigures(d, "2026-10"))).toBeNull()
  })
  it("adds up a month from their records", () => {
    const d = newData("T")
    d.entries.push({ id: "e1", serviceId: "x", date: "2026-11-03", qty: 1, fee: 300, desc: "", invoiced: true }, { id: "e2", serviceId: "x", date: "2026-10-03", qty: 1, fee: 200, desc: "", invoiced: true })
    d.invoices.push(inv("A", 300, "2026-11-05", "2026-11-19", "2026-11-25"), inv("B", 500, "2026-10-01", "2026-10-15", null))
    d.expenses.push({ id: "x", date: "2026-11-10", amount: 40, desc: "", cat: "travel" } as never)
    d.budget.goals = [{ id: "g", name: "Car", target: 1000, saved: 100, by: "2027-06", history: [{ id: "h", ym: "2026-11", amount: 100 }] }]
    d.budget.taxPot = [{ id: "t", date: "2026-11-30", amount: 90, kind: "in" }, { id: "p", date: "2026-11-30", amount: -50, kind: "paid" }]
    const f = monthFigures(d, "2026-11")
    expect(f).toMatchObject({ earned: 300, invoiced: 300, paidIn: 300, paidCount: 1, avgDaysToPay: 20, expenses: 40, saved: 100, taxAside: 90, taxPaid: 50, overdueAtEnd: { count: 1, total: 500 } })
    const changes = monthChanges(f, monthFigures(d, "2026-10"))
    expect(changes[0]).toEqual({ text: "Earned up 50% on the month before", good: true })
  })
})

describe("health score", () => {
  const c = (status: MoneyCheckItem["status"], area?: MoneyCheckItem["area"], points?: number, act = false): MoneyCheckItem =>
    ({ id: "tax", title: area || "", text: "", status, area, points, action: act ? { text: "Fix " + area } : undefined })
  it("weights the parts: bills and tax count most, with part marks", () => {
    const hs = healthScore([
      c("good", "cashflow", 1), c("look", "tax", 0.5, true), c("look", "emergency", 0, true), c("good", "debt", 1), c("look", "income", 0.5, true), c("unknown", "saving"),
    ])!
    // (25×1 + 20×½ + 15×0 + 15×1 + 10×½) ÷ 85 (saving isn't known, so its 10 is left out)
    expect(hs.score).toBe(65)
    // The emergency fund would add the most: 15 of the 85
    expect(hs.next!.check.area).toBe("emergency")
    expect(hs.next!.gain).toBe(18)
  })
  it("an area with two checks counts their average", () => {
    expect(healthScore([c("good", "cashflow", 1), c("look", "cashflow", 0.5), c("good", "tax", 1), c("good", "debt", 1)])!.score).toBe(Math.round(((25 * 0.75 + 20 + 15) / 60) * 100))
  })
  it("needs at least three checks it can tell", () => {
    expect(healthScore([c("good", "tax", 1), c("unknown", "debt"), c("look", "saving", 0)])).toBeNull()
  })
})
