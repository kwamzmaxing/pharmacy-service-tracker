// Cash flow forecast: what's counted, when, and the running balance.
import { describe, expect, it } from "vitest"
import { flowItems, forecast } from "../cashflow"
import { newData, type Invoice } from "../model"

const inv = (id: string, total: number, issued: string, due: string): Invoice => ({
  id, number: id, issued, due, terms: "14th", period: "", total, entryIds: [], status: "unpaid", paidDate: null, reminders: [], created: "",
  from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name: "Green Cross", address: "", email: "" },
  pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [],
})

describe("cash flow forecast", () => {
  it("counts unpaid invoices on their due date, leaves out overdue ones, and spreads outgoings", () => {
    const d = newData("T")
    d.invoices.push(inv("A", 500, "2026-12-01", "2026-12-20"), inv("OLD", 300, "2026-10-01", "2026-11-14"))
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 1000 }]
    const { items, overdue } = flowItems(d, "2026-12-13", "2027-03-13")
    expect(items.find((x) => x.kind === "invoice")).toMatchObject({ date: "2026-12-20", amount: 500 })
    expect(overdue).toEqual({ count: 1, total: 300 })
    const rent = items.filter((x) => x.kind === "outgoings").reduce((a, x) => a + x.amount, 0)
    expect(rent).toBeCloseTo(-1000 * 12 / 365 * 91, 0)
  })
  it("booked shifts are paid on your terms; logged work as if invoiced today", () => {
    const d = newData("T")
    d.profile.terms = "30"
    d.shifts.push({ id: "s", date: "2026-12-20", start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 40, notes: "", created: "" })
    d.entries.push({ id: "e", serviceId: "x", date: "2026-12-10", qty: 1, fee: 250, desc: "", invoiced: false })
    const { items } = flowItems(d, "2026-12-13", "2027-03-13")
    expect(items.find((x) => x.kind === "shift")).toMatchObject({ date: "2027-01-19", amount: 320 })
    expect(items.find((x) => x.kind === "logged")).toMatchObject({ date: "2027-01-12", amount: 250 })
  })
  it("a running balance from their starting figure, with the lowest point", () => {
    const d = newData("T")
    d.invoices.push(inv("A", 600, "2026-12-01", "2027-01-10"))
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 1300 }]
    const f = forecast(d, { from: "2026-12-13", start: 500 })
    expect(f.weeks.length).toBe(13)
    expect(f.startKnown).toBe(true)
    expect(f.totalIn).toBe(600)
    expect(f.weeks[f.weeks.length - 1].balance).toBeCloseTo(500 + 600 - f.totalOut, 2)
    expect(f.low.balance).toBeLessThan(0)
    expect(f.low.week).toBe(12)
  })
  it("without a starting figure, the line is the change from today", () => {
    const f = forecast(newData("T"), { from: "2026-12-13" })
    expect(f.startKnown).toBe(false)
    expect(f.totalIn).toBe(0)
  })
})
