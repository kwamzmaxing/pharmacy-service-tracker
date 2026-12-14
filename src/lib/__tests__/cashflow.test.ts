// Cash flow forecast: what's counted, when, and the running balance.
import { describe, expect, it } from "vitest"
import { flowItems, forecast, scenarios, shortfall } from "../cashflow"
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
  it("a dip between two payments shows, though both weeks end above zero", () => {
    const d = newData("T")
    // HMRC-style lump out on Monday, invoice in on Friday of the same week
    d.invoices.push(inv("A", 1000, "2026-12-01", "2026-12-18"))
    const f0 = forecast(d, { from: "2026-12-14", start: 100 })
    expect(f0.low.balance).toBe(100)
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 3000 }]
    const f = forecast(d, { from: "2026-12-14", start: 500 })
    // Day by day: outgoings drain it before the invoice lands on the 18th
    expect(f.days[3].balance).toBeLessThan(f.days[4].balance)
    expect(f.weeks[0].low).toBeLessThanOrEqual(f.days[3].balance)
    expect(f.days.length).toBe(91)
  })
  it("late payments and cancellations move and shrink money in", () => {
    const d = newData("T")
    d.profile.terms = "30"
    d.invoices.push(inv("A", 500, "2026-12-01", "2026-12-20"))
    d.shifts.push({ id: "s", date: "2026-12-20", start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 40, notes: "", created: "" })
    const { items } = flowItems(d, "2026-12-13", "2027-03-13", { delay: 14, cancel: 0.25, overdue: "none" })
    expect(items.find((x) => x.kind === "invoice")).toMatchObject({ date: "2027-01-03", amount: 500 })
    expect(items.find((x) => x.kind === "shift")).toMatchObject({ date: "2027-02-02", amount: 240 })
  })
  it("best case counts overdue as paid within two weeks; worst case uses their latest payer", () => {
    const d = newData("T")
    d.invoices.push(inv("OLD", 300, "2026-10-01", "2026-11-14"))
    d.invoices.push({ ...inv("P", 200, "2026-06-01", "2026-06-15"), status: "paid", paidDate: "2026-08-04" })
    const sc = scenarios(d, "2026-12-14")
    expect(sc.worst.delay).toBe(50)
    expect(sc.best.overdue).toBe("soon")
    const best = flowItems(d, "2026-12-14", "2027-03-14", sc.best).items
    expect(best.find((x) => x.label.includes("OLD"))).toMatchObject({ date: "2026-12-28", amount: 300 })
  })
  it("cancellation rate comes from their last 6 months of shifts", () => {
    const d = newData("T")
    for (let i = 0; i < 10; i++) d.shifts.push({ id: "s" + i, date: `2026-11-${String(i + 10)}`, start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 40, notes: "", created: "", cancelled: i < 2 ? { at: "2026-11-01" } : undefined })
    expect(scenarios(d, "2026-12-14").expected.cancel).toBe(0.2)
    expect(scenarios(d, "2026-12-14").worst.cancel).toBe(0.4)
  })
  it("under the minimum: how short, and how many shifts cover it by when", () => {
    const d = newData("T")
    d.profile.terms = "30"
    d.budget.outgoings = [{ id: "r", name: "Rent", cat: "housing", amount: 2000 }]
    const f = forecast(d, { from: "2026-12-14", start: 1000 })
    const g = shortfall(d, f, 500, 320)!
    expect(g.short).toBeCloseTo(500 - f.low.balance, 2)
    expect(g.shifts).toBe(Math.ceil(g.short / 320))
    expect(g.low.date).toBe("2027-03-14")
    expect(g.workBy).toBe("2027-02-12")
    expect(shortfall(d, forecast(d, { from: "2026-12-14", start: 99999 }), 500, 320)).toBeNull()
  })
})
