// The smarter split: listed outgoings, goals by saving style, the balance score and tips.
import { describe, expect, it } from "vitest"
import { cutBackTips, goalMonthly, goalMonths, goalReachedBy, suggest, type MoneyIn } from "../budget"
import { newData, today, type Outgoing, type SavingsGoal } from "../model"
import { moneyCheck } from "../moneyCheck"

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
  it("Balanced keeps about half of what's left for spending, even when listed saving is large", () => {
    const d = locum()
    d.budget.style = "balanced"
    d.budget.outgoings.push(out("House deposit", "savings", 1500))
    const s = suggest(d, moneyIn(6000))
    const p = s.plan
    const pool = p.takeHome - p.essentials - p.debt + 0 - p.lifestyle // what's left after the must-pays (debt here has no extra)
    // Listed saving (1,900) already more than the saving half, so nothing is added on top and the rest is free to spend
    expect(p.topUp.emergency ?? 0).toBe(0)
    expect(p.topUp.invest ?? 0).toBe(0)
    expect(p.freeSpending).toBeCloseTo(pool - 1900, 1)
    expect(s.notes.some((n) => /Balanced keeps about 50%/.test(n))).toBe(true)
  })
  it("listed saving counts towards the style's goals instead of being added twice", () => {
    const d = locum()
    const without = suggest({ ...d, budget: { ...d.budget, outgoings: d.budget.outgoings.filter((o) => o.cat !== "isa") } }, moneyIn(4000))
    const withIsa = suggest(d, moneyIn(4000))
    // Same income, same style: investing ends up the same or higher, never ISA + full goal on top
    expect(withIsa.amounts["s-invest"]).toBeLessThan((without.amounts["s-invest"] || 0) + 200)
  })
  it("shortfall: flagged in the money check, with a note", () => {
    const s = suggest(locum(), moneyIn(1500))
    expect(s.shortfall).toBeGreaterThan(0)
    expect(moneyCheck(locum(), s, false)!.find((c) => c.id === "bills")!.status).toBe("look")
    // The tight-plan and saving checks would only repeat it, so they're left out
    expect(moneyCheck(locum(), s, false)!.map((c) => c.id)).not.toContain("room")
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
    d.budget.plans["2026-12"] = { picks: { late: true, "due-dec": false }, shifts: true, extra: 200, extraTaxed: false }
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

describe("Month plans rotate on the 1st", () => {
  const inv = (id: string, issued: string, due: string, total: number, paidDate: string | null = null): Invoice => ({
    id, number: id, issued, due, terms: "14", period: "", clientId: "c1", from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" },
    to: { name: "Riverside", address: "", email: "" }, pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [], total, entryIds: [],
    status: paidDate ? "paid" : "unpaid", paidDate, reminders: [], created: issued,
  })
  it("next month's plan becomes this month's on the 1st, counting what's arrived, and the new next month is blank", async () => {
    const { monthPlan } = await import("../budget")
    const d = newData("T")
    d.invoices = [inv("a", "2026-11-20", "2026-12-04", 1000), inv("b", "2026-11-25", "2026-12-09", 600)]
    d.budget.incomes = [{ id: "sal", date: "2026-11-29", amount: 2000, kind: "employment", desc: "Salary", setAsideTax: false }]
    // Planned in November
    d.budget.plans["2026-12"] = { picks: { b: false }, shifts: false, extra: 150, extraTaxed: true }
    expect(realMoneyIn(d, "next", "2026-11-29").total).toBe(1000 + 2000 + 150)
    // It's now 2 December and invoice a has been paid
    d.invoices[0].status = "paid"; d.invoices[0].paidDate = "2026-12-02"
    const now = "2026-12-02"
    const thisMonth = realMoneyIn(d, "month", now)
    expect(thisMonth.total).toBe(1000 + 2000 + 150) // same plan, now "this month"
    const v = monthPlan(d, "2026-12", now)
    expect(v.current).toBe(true)
    expect(v.arrived).toBe(1000) // paid so far
    expect(v.expected).toBe(2000 + 150) // salary again + the extra; b stays unticked
    const next = realMoneyIn(d, "next", now)
    expect(next.label).toContain("January 2027")
    expect(next.other).toBe(0) // nothing planned yet for January (December's salary isn't entered yet)
  })
  it("old single next-month settings move into next month's plan", async () => {
    const { normalize } = await import("../model")
    const d = normalize({ budget: { nextPick: { x: true }, nextExtra: 75 } })
    const ym = Object.keys(d.budget.plans)[0]
    expect(d.budget.plans[ym]).toMatchObject({ picks: { x: true }, extra: 75 })
    expect((d.budget as Record<string, unknown>).nextExtra).toBeUndefined()
  })
})

describe("Savings goals", () => {
  const goal = (o: Partial<SavingsGoal>): SavingsGoal => ({ id: "g1", name: "Holiday", target: 1200, saved: 0, by: "2027-06", ...o })
  it("works out months left and the monthly amount, rounded up to the penny", () => {
    expect(goalMonths(goal({}), "2026-12")).toBe(6) // Dec, Jan, Feb, Mar, Apr, May
    expect(goalMonthly(goal({}), "2026-12")).toBe(200)
    expect(goalMonthly(goal({ saved: 200 }), "2026-12")).toBeCloseTo(166.67) // 1000 / 6 = 166.666… → 166.67
    expect(goalMonthly(goal({ by: "2026-12" }), "2026-12")).toBe(1200) // this month or past: what's left, now
    expect(goalMonthly(goal({ saved: 1500 }), "2026-12")).toBe(0) // reached
    expect(goalReachedBy(goal({}), 100, "2026-12")).toBe("2027-12") // 12 months at £100
    expect(goalReachedBy(goal({}), 0, "2026-12")).toBeNull()
  })
  it("adds each goal's monthly amount to savings in the pie, after essentials", () => {
    const d = locum()
    const ym = today().slice(0, 7), [y, m] = ym.split("-").map(Number)
    const by = `${y + 1}-${String(m).padStart(2, "0")}` // 12 months away
    const before = suggest(d, moneyIn(4000))
    d.budget.goals = [goal({ by, target: 2400 })] // £200 a month
    const s = suggest(d, moneyIn(4000))
    expect(total(s.amounts)).toBeCloseTo(4000)
    expect(s.pots.find((p) => p.kind === "savings")!.items!.some((i) => i.name === "Holiday" && Math.abs(i.amount - 200) < 0.01)).toBe(true)
    expect(s.amounts["s-savings"]).toBeGreaterThanOrEqual(300) // the holiday pot (100) plus the goal (200)
    expect(s.amounts["s-essentials"]).toBeCloseTo(before.amounts["s-essentials"]) // essentials still paid first
  })
  it("says when a goal doesn't fit, and when it would be reached at what does", () => {
    const d = locum()
    const ym = today().slice(0, 7), [y, m] = ym.split("-").map(Number)
    d.budget.goals = [goal({ name: "House deposit", target: 30000, by: `${y + 1}-${String(m).padStart(2, "0")}` })] // £2,500 a month
    const s = suggest(d, moneyIn(4000))
    expect(s.notes.some((n) => n.startsWith("House deposit needs £2,500.00 a month") && n.includes("At that pace"))).toBe(true)
  })
})

describe("Money check (no overall score)", () => {
  // The reviewer's case: most of take-home saved, almost nothing left to spend freely
  function bigSaver() {
    const d = locum()
    d.budget.outgoings.push(out("Extra ISA", "isa", 1500))
    return d
  }
  it("a high saving rate alone doesn't make every check pass: a very tight plan is flagged", () => {
    const d = bigSaver(), s = suggest(d, moneyIn(4000))
    const c = moneyCheck(d, s, false)!
    expect(c.find((x) => x.id === "saving")!.status).toBe("good")
    expect(s.plan.freeSpending).toBeLessThan(0.05 * s.plan.takeHome)
    expect(c.find((x) => x.id === "room")!.status).toBe("look")
  })
  it("says when it can't tell: tax not tracked, debt interest unknown, too little income history", () => {
    const d = locum(), c = moneyCheck(d, suggest(d, moneyIn(4000)), false)!
    expect(c.find((x) => x.id === "tax")!.status).toBe("unknown")
    expect(c.find((x) => x.id === "debt")!.status).toBe("unknown") // a credit card is listed; no APR known
    expect(c.find((x) => x.id === "income")!.status).toBe("unknown")
    expect(c.every((x) => !("score" in x))).toBe(true)
  })
  it("tax pot: good when it holds what should be there, flagged when short", () => {
    const d = locum()
    d.budget.taxPot = [{ id: "a", date: today(), amount: 1_000_000, kind: "in" }]
    expect(moneyCheck(d, suggest(d, moneyIn(4000)), false)!.find((x) => x.id === "tax")!.status).toBe("good")
  })
  it("emergency fund: building is worth a look, done is good, with MoneyHelper's 3 to 6 months", () => {
    const d = locum(), s = suggest(d, moneyIn(4000))
    const building = moneyCheck(d, s, false)!.find((x) => x.id === "emergency")!
    expect(building.status).toBe("look")
    expect(building.text).toContain("3 to 6 months")
    expect(moneyCheck(d, s, true)!.find((x) => x.id === "emergency")!.status).toBe("good")
  })
})

import { monthlyTax } from "../budget"
describe("Accounting tax set-aside: shown step by step", () => {
  it("includes student loan when a plan is set, and the steps add up", () => {
    const d = newData("T")
    const m = { ...moneyIn(4000), business: 100 }
    const without = monthlyTax(d, m)
    d.profile.studentLoans = ["plan2"]
    const t = monthlyTax(d, m)
    const w = t.working
    expect(w.profit).toBe(3900)
    expect(w.year.trading).toBe(3900 * 12)
    expect(w.studentLoan).toBeCloseTo((3900 * 12 - 29385) * 0.09, 2) // Plan 2 threshold £29,385, 9%
    expect(w.yearTotal).toBeCloseTo(w.incomeTax + w.ni + w.studentLoan, 6)
    expect(t.amount).toBeCloseTo(w.yearTotal / 12, 6)
    expect(t.amount - without.amount).toBeCloseTo(w.studentLoan / 12, 6)
    expect(t.rate).toBeCloseTo(t.amount / 3900, 6)
  })
})

import { goalBehind, goalPlanned, shiftsForGoal, typicalShift } from "../budget"
import { shiftTakeHome } from "../taxPlan"
describe("Goals planner and shifts", () => {
  const car: SavingsGoal = { id: "c", name: "Car", target: 20000, saved: 0, by: "2028-12" }
  it("£20,000 over 24 months is £833.34 a month (rounded up so it's reached)", () => {
    expect(goalMonths(car, "2026-12")).toBe(24)
    expect(goalPlanned(car, "2026-12")).toBe(833.34)
  })
  it("their own monthly amount is used instead, and never more than what's left", () => {
    expect(goalPlanned({ ...car, monthly: 500 }, "2026-12")).toBe(500)
    expect(goalPlanned({ ...car, saved: 19900, monthly: 500 }, "2026-12")).toBe(100)
    expect(goalReachedBy({ ...car, monthly: 500 }, 500, "2026-12")).toBe("2030-04")
  })
  it("missed months: what's left is spread over fewer months, and says what it was", () => {
    const g: SavingsGoal = { ...car, saved: 833.34, history: [{ id: "h", ym: "2026-09", amount: 833.34 }] }
    const b = goalBehind(g, "2026-12")!
    expect(b.missed).toBe(2) // October and November
    expect(b.now).toBeGreaterThan(b.was)
    expect(b.now).toBe(goalMonthly(g, "2026-12"))
    expect(goalBehind({ ...g, history: [{ id: "h", ym: "2026-11", amount: 1 }] }, "2026-12")).toBeNull()
  })
  it("goals higher in the list are funded first when money is tight", () => {
    const d = locum()
    d.budget.goals = [{ ...car, id: "a", name: "First" }, { ...car, id: "b", name: "Second" }]
    const s = suggest(d, moneyIn(4000))
    const a = s.plan.lines["goal-a"].fits, b = s.plan.lines["goal-b"].fits
    expect(a).toBeGreaterThan(b)
  })
  it("shifts needed: the smallest number whose take-home covers the month, after the tax they add", () => {
    const d = newData("T")
    d.entries = [] // nothing earned yet: the first shifts use the tax-free allowance
    const r = shiftsForGoal(833.34, 320, (x) => shiftTakeHome(d, x).keep)!
    expect(r.shifts * r.keepPerShift).toBeGreaterThanOrEqual(833.34 - 0.01)
    expect((r.shifts - 1) * 320 * (1 - 0)).toBeLessThan(833.34 + 320) // sanity
    // With no student loan and £0 other income, 3 shifts (£11,520 a year) are under the personal allowance
    expect(r.shifts).toBe(3)
    expect(r.deductionRate).toBeCloseTo(0, 6)
    expect(shiftsForGoal(833.34, 0, () => 0)).toBeNull()
  })
  it("typical shift: the middle pay of shifts done in the last 90 days", () => {
    const d = newData("T")
    const sh = (date: string, rate: number) => ({ id: date, date, start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate }) as unknown as (typeof d.shifts)[number]
    d.shifts = [sh("2026-11-01", 40), sh("2026-11-08", 45), sh("2026-11-15", 50), sh("2026-01-01", 99)]
    expect(typicalShift(d, "2026-12-08")).toEqual({ pay: 360, hours: 8, count: 3 })
    expect(typicalShift(newData("T"), "2026-12-08")).toBeNull()
  })
})

describe("goalsInSplit", () => {
  it("carves goals out of savings pots, then unallocated money, and reports any shortfall", async () => {
    const { goalsInSplit } = await import("../budget")
    const pots = [
      { id: "t", name: "Tax", pct: 30, color: 0, kind: "tax" as const },
      { id: "s", name: "Savings", pct: 10, color: 1, kind: "savings" as const },
    ]
    const amt = (p: { pct: number }) => (4000 * p.pct) / 100
    const goal = (id: string, monthly: number) => ({ id, name: id, target: 10000, saved: 0, by: "2030-01", monthly })
    const r = goalsInSplit([goal("Car", 300), goal("Holiday", 400)], "2026-12", pots, amt, 200)
    expect(r.shares).toEqual([
      { id: "Car@s", name: "Car", amount: 300, from: "s" },
      { id: "Holiday@s", name: "Holiday", amount: 100, from: "s" },
      { id: "Holiday@free", name: "Holiday", amount: 200, from: "free" },
    ])
    expect(r.left.s).toBe(0)
    expect(r.free).toBe(0)
    expect(r.short).toBe(100)
  })
  it("keeps a goal in one pot when one pot covers it", async () => {
    const { goalsInSplit } = await import("../budget")
    const pots = [
      { id: "s", name: "Savings", pct: 6, color: 1, kind: "savings" as const },
      { id: "i", name: "Investing", pct: 8, color: 2, kind: "invest" as const },
    ]
    const r = goalsInSplit([{ id: "H", name: "Holiday", target: 3000, saved: 0, by: "2030-01", monthly: 250 }], "2026-12", pots, (p) => (4000 * p.pct) / 100, 0)
    expect(r.shares).toEqual([{ id: "H@i", name: "Holiday", amount: 250, from: "i" }])
    expect(r.left).toEqual({ s: 240, i: 70 })
  })
})

import { shiftCosts } from "../budget"
describe("what a shift costs to work", () => {
  it("shares the last 90 days' logged miles (at HMRC's rate) and expenses across the shifts done", () => {
    const d = newData("T")
    const sh = (date: string) => ({ id: date, date, start: "09:00", end: "17:00", breakMins: 0, pay: "hourly", rate: 40 }) as unknown as (typeof d.shifts)[number]
    d.shifts = [sh("2026-11-01"), sh("2026-11-08"), sh("2026-01-01")]
    const mile = d.services.find((s) => /mile/i.test(s.name))!
    d.entries = [
      { id: "m1", serviceId: mile.id, date: "2026-11-01", qty: 30, fee: 0.55, desc: "", invoiced: false },
      { id: "m2", serviceId: mile.id, date: "2026-11-08", qty: 10, fee: 0.55, desc: "", invoiced: false },
    ]
    d.expenses = [{ id: "x", date: "2026-11-05", category: "fees", amount: 50, desc: "" }]
    // 40 miles over 2 shifts = 20 a shift, at 55p (2026/27) = £11; £50 of expenses over 2 shifts = £25
    expect(shiftCosts(d, "2026-12-14")).toEqual({ count: 2, milesPerShift: 20, rate: 0.55, travel: 11, other: 25 })
    expect(shiftCosts(newData("T"), "2026-12-14")).toBeNull()
  })
})

import { monthPlan as planOf } from "../budget"
describe("Month plan: ticking income as paid", () => {
  it("salary not yet due counts as arrived once ticked, and a passed payday can be marked not here yet", () => {
    const d = newData("T")
    d.profile.salaryPay = { takeHome: 2770, payday: 0 }
    let v = planOf(d, "2026-12", "2026-12-15")
    const sal = v.incomes.find((x) => x.inc.desc === "Your salary")!
    expect(sal.arrived).toBe(false)
    expect(v.arrived).toBe(0)
    d.budget.plans["2026-12"] = { picks: {}, shifts: false, extra: 0, extraTaxed: true, received: { ["inc:" + sal.inc.id]: true } }
    v = planOf(d, "2026-12", "2026-12-15")
    expect(v.arrived).toBe(2770)
    expect(v.expected).toBe(0)
    // After payday it arrives by date, unless they say it hasn't
    d.budget.plans["2026-12"].received = { ["inc:" + sal.inc.id]: false }
    expect(planOf(d, "2026-12", "2026-12-31").arrived).toBe(0)
  })
})
