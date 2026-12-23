import { describe, expect, it } from "vitest"
import { newData } from "../model"
import { currentStep, hasTour, isDone, progress, steps } from "../walkthrough"

const fresh = () => { const d = newData("Sam"); d.profile.role = "money"; return d }

describe("getting-started walkthrough", () => {
  it("goes in the order: earn, bills, split, debts, emergency fund, goals, what you own", () => {
    expect(steps(fresh()).map((s) => s.id)).toEqual(["income", "bills", "split", "debts", "emergency", "goals", "worth"])
  })
  it("starts at what you earn, with nothing done", () => {
    const d = fresh()
    expect(progress(d)).toMatchObject({ done: 0, total: 7 })
    expect(currentStep(d)?.id).toBe("income")
  })
  it("ticks steps off from what's been entered", () => {
    const d = fresh()
    d.budget.basis = "own"; d.budget.ownIncome = 2500
    d.budget.outgoings = [{ id: "o", name: "Rent", cat: "housing", amount: 900 }]
    d.budget.debts = [{ id: "c", name: "Card", balance: 500, apr: 20, payment: 50 }]
    d.budget.goals = [{ id: "g", name: "Car", target: 5000, saved: 0, by: "2027-12" }]
    const p = progress(d)
    expect(p.done).toBe(4)
    expect(p.next?.id).toBe("split")
  })
  it("the split is done only when they say so; skipped and 'I don't have any' count as done", () => {
    const d = fresh()
    const split = steps(d).find((s) => s.id === "split")!
    expect(isDone(d, split)).toBe(false)
    d.profile.tour = { done: ["split"], skipped: ["debts"] }
    expect(isDone(d, split)).toBe(true)
    expect(isDone(d, steps(d).find((s) => s.id === "debts")!)).toBe(true)
  })
  it("an emergency-fund account counts for the emergency step, not 'what you own'", () => {
    const d = fresh()
    d.budget.assets = [{ id: "a", name: "Rainy day", kind: "emergency", value: 1000 }]
    const by = Object.fromEntries(steps(d).map((s) => [s.id, isDone(d, s)]))
    expect(by.emergency).toBe(true)
    expect(by.worth).toBe(false)
  })
  it("carries on from the step it was left at", () => {
    const d = fresh()
    d.profile.tour = { running: true, at: "goals" }
    expect(currentStep(d)?.id).toBe("goals")
  })
  it("only for people who use the Financial hub", () => {
    const d = fresh()
    expect(hasTour(d.profile)).toBe(true)
    d.profile.sections = ["log", "invoices"]
    expect(hasTour(d.profile)).toBe(false)
  })
})
