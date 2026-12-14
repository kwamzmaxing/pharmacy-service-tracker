// The monthly report and the health score.
import { describe, expect, it } from "vitest"
import { monthChanges, monthFigures } from "../monthReport"
import { healthScore, type MoneyCheckItem } from "../moneyCheck"
import { newData, type Invoice } from "../model"

const inv = (id: string, total: number, issued: string, due: string, paidDate: string | null): Invoice => ({
  id, number: id, issued, due, terms: "14th", period: "", total, entryIds: [], status: paidDate ? "paid" : "unpaid", paidDate, reminders: [], created: "",
  from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name: "A", address: "", email: "" },
  pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [],
})

describe("monthly report", () => {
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
  const c = (status: MoneyCheckItem["status"]): MoneyCheckItem => ({ id: "tax", title: "", text: "", status })
  it("is the share of checks it can tell that look good", () => {
    expect(healthScore([c("good"), c("good"), c("look"), c("good"), c("unknown")])).toEqual({ score: 75, good: 3, of: 4 })
  })
  it("needs at least three checks it can tell", () => {
    expect(healthScore([c("good"), c("unknown"), c("look")])).toBeNull()
  })
})
