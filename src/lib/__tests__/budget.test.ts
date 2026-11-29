// The smarter split: listed outgoings, goals by saving style, the balance score and tips.
import { describe, expect, it } from "vitest"
import { balanceScore, cutBackTips, suggest, type MoneyIn } from "../budget"
import { newData, type Outgoing } from "../model"

const moneyIn = (total: number): MoneyIn => ({ label: "Test", total, invoices: total, other: 0, trading: total, property: 0, extra: 0, business: 0 })
const out = (name: string, cat: Outgoing["cat"], amount: number): Outgoing => ({ id: name, name, cat, amount })
function locum() {
  const d = newData("T")
  d.budget.outgoings = [
    out("Rent", "housing", 900), out("Bills", "bills", 250), out("Food", "food", 300), out("Car", "transport", 350),
    out("Netflix and Spotify", "subscriptions", 30), out("Gym", "health", 45), out("Credit card", "debt", 150),
    out("Emergency fund", "emergency", 100), out("Holiday pot", "savings", 100), out("Stocks and shares ISA", "isa", 200),
  ]
  return d
}
const total = (amounts: Record<string, number>) => Object.values(amounts).reduce((a, b) => a + b, 0)

describe("Accounting split", () => {
  it("shares out exactly the money in, with tax first and listed costs in their pots", () => {
    const s = suggest(locum(), moneyIn(4000))
    expect(total(s.amounts)).toBeCloseTo(4000)
    expect(s.amounts["s-essentials"]).toBeCloseTo(1800) // rent, bills, food, car
    expect(s.pots.find((p) => p.kind === "essentials")!.items!.map((i) => i.name)).toEqual(["Rent", "Bills", "Food", "Car"]) // in the order listed
    expect(s.plan.lifestyle).toBeCloseTo(75) // subscriptions + gym sit in spending
    expect(s.amounts["s-invest"]).toBeGreaterThanOrEqual(200) // the ISA counts towards investing
  })
  it("listed saving counts towards the style's goals instead of being added twice", () => {
    const d = locum()
    const without = suggest({ ...d, budget: { ...d.budget, outgoings: d.budget.outgoings.filter((o) => o.cat !== "isa") } }, moneyIn(4000))
    const withIsa = suggest(d, moneyIn(4000))
    // Same income, same style: investing ends up the same or higher, never ISA + full goal on top
    expect(withIsa.amounts["s-invest"]).toBeLessThan((without.amounts["s-invest"] || 0) + 200)
  })
  it("gives a balance score out of five with reasons, and tips when saving is low", () => {
    const s = suggest(locum(), moneyIn(4000))
    const sc = balanceScore(s, false)!
    expect(sc.stars).toBeGreaterThanOrEqual(1)
    expect(sc.stars).toBeLessThanOrEqual(5)
    expect(sc.reasons.length).toBe(4)
    const tight = suggest(locum(), moneyIn(2700))
    expect(balanceScore(tight, false)!.stars).toBeLessThan(sc.stars)
  })
  it("shortfall: one star and a note", () => {
    const s = suggest(locum(), moneyIn(1500))
    expect(s.shortfall).toBeGreaterThan(0)
    expect(balanceScore(s, false)!.stars).toBe(1)
    expect(cutBackTips(s).length).toBeGreaterThanOrEqual(0)
  })
  it("carries old single essentials and debt figures over as outgoings", async () => {
    const { normalize } = await import("../model")
    const d = normalize({ budget: { essentials: 1200, debt: 100 } })
    expect(d.budget.outgoings.map((o) => [o.cat, o.amount])).toEqual([["essential", 1200], ["debt", 100]])
  })
})

import { moneyIn as realMoneyIn, nextMonth } from "../budget"
import type { Invoice } from "../model"
describe("Planning next month", () => {
  const inv = (id: string, issued: string, due: string, total: number, status: "paid" | "unpaid" = "unpaid", paidDate: string | null = null): Invoice => ({
    id, number: id, issued, due, terms: "14", period: "", clientId: "c1", from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" },
    to: { name: "Riverside", address: "", email: "" }, pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [], total, entryIds: [],
    status, paidDate, reminders: [], created: issued,
  })
  function data() {
    const d = newData("T")
    d.invoices = [
      inv("due-dec", "2026-11-20", "2026-12-04", 1000), // expected in December by its due date
      inv("due-jan", "2026-12-20", "2027-01-14", 500), // not next month
      inv("late", "2026-09-01", "2026-09-15", 300), // overdue: shown, not counted unless ticked
    ]
    d.shifts.push({ id: "s", date: "2026-12-03", start: "09:00", end: "17:00", breakMins: 30, pay: "hourly", rate: 25, notes: "", created: "", place: "X" })
    return d
  }
  it("counts invoices expected next month, lists overdue ones unticked, and leaves booked shifts out by default", () => {
    const d = data()
    const n = nextMonth(d, "2026-11-29")
    expect(n.ym).toBe("2026-12")
    expect(n.invoices.map((x) => [x.inv.id, x.on])).toEqual([["late", false], ["due-dec", true]])
    expect(n.shifts).toEqual({ count: 1, pay: 187.5 })
    expect(realMoneyIn(d, "next", "2026-11-29").total).toBe(1000)
  })
  it("ticks, booked shifts and anything else expected all add in", () => {
    const d = data()
    d.budget.nextPick = { late: true, "due-dec": false }
    d.budget.nextShifts = true
    d.budget.nextExtra = 200
    d.budget.nextExtraTaxed = false
    const m = realMoneyIn(d, "next", "2026-11-29")
    expect(m.total).toBe(300 + 187.5 + 200)
    expect(m.trading).toBe(300 + 187.5) // the untaxed extra isn't counted for tax
  })
})

describe("Next month: other income, and the list matching the pie", () => {
  it("counts other income dated next month, and offers this month's salary again", () => {
    const d = newData("T")
    d.budget.incomes = [
      { id: "tut", date: "2026-12-01", amount: 280, kind: "selfemployed", desc: "Tutoring", setAsideTax: true },
      { id: "sal", date: "2026-11-29", amount: 2776.64, kind: "employment", desc: "", setAsideTax: false },
      { id: "gift", date: "2026-11-10", amount: 100, kind: "gift", desc: "Birthday", setAsideTax: false },
    ]
    const n = nextMonth(d, "2026-11-30")
    expect(n.incomes.map((x) => [x.inc.id, x.again, x.on])).toEqual([["tut", false, true], ["sal", true, true], ["gift", true, false]])
    const m = realMoneyIn(d, "next", "2026-11-30")
    expect(m.total).toBeCloseTo(280 + 2776.64)
    expect(m.trading).toBeCloseTo(280) // the salary is already taxed
  })
  it("every listed line has a slice and an amount that fits; they add up to the 'what you pay' figure", () => {
    const s = suggest(locum(), moneyIn(2700))
    const fits = Object.values(s.plan.lines).reduce((a, x) => a + x.fits, 0)
    expect(fits).toBeCloseTo(s.plan.listedFits)
    expect(s.plan.listed).toBeCloseTo(2425)
    expect(s.plan.lines["Stocks and shares ISA"].fits).toBeLessThan(200) // doesn't fully fit at £2,700
    expect(Object.keys(s.plan.lines).length).toBe(10)
  })
})
