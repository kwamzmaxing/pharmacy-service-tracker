import { describe, expect, it } from "vitest"
import { checkIn, shiftJustDone, streakOf, TIPS, tipFor, weekWrap } from "./sella"
import { newData } from "./model"

describe("Sella's check-in streak", () => {
  it("adds today once and keeps the list sorted", () => {
    expect(checkIn(["2026-12-02"], "2026-12-04")).toEqual(["2026-12-02", "2026-12-04"])
    expect(checkIn(["2026-12-04"], "2026-12-04")).toEqual(["2026-12-04"])
    expect(checkIn(undefined, "2026-12-04")).toEqual(["2026-12-04"])
  })
  it("counts days in a row", () => {
    expect(streakOf(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], "2026-12-04").current).toBe(4)
  })
  it("a single missed day doesn't break it", () => {
    const s = streakOf(["2026-12-01", "2026-12-02", "2026-12-04"], "2026-12-04")
    expect(s.current).toBe(3)
  })
  it("two missed days in a row start it again", () => {
    const s = streakOf(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-03", "2026-12-04"], "2026-12-04")
    expect(s.current).toBe(2)
    expect(s.best).toBe(3)
  })
  it("is still alive before today's check-in if yesterday or the day before was checked in", () => {
    expect(streakOf(["2026-12-01", "2026-12-02"], "2026-12-04").current).toBe(2)
    expect(streakOf(["2026-12-01", "2026-12-02"], "2026-12-05").current).toBe(0)
  })
  it("shows this week from Monday", () => {
    const w = streakOf(["2026-11-30", "2026-12-02"], "2026-12-03").week // Mon 30 Nov to Sun 6 Dec
    expect(w.map((d) => d.on)).toEqual([true, false, true, false, false, false, false])
    expect(w[3].today).toBe(true)
    expect(w[4].future).toBe(true)
  })
  it("gives everyone the same tip on a day, and a different one the next day", () => {
    expect(tipFor("2026-12-04")).toBe(tipFor("2026-12-04"))
    expect(tipFor("2026-12-04")).not.toBe(tipFor("2026-12-05"))
    expect(TIPS.length).toBeGreaterThan(10)
  })
})

describe("Sella: end of shift and the Monday wrap-up", () => {
  const sh = (id: string, date: string, start: string, end: string) => ({ id, date, start, end, breakMins: 0, place: "Riverside", pay: "hourly" as const, rate: 25, notes: "", created: "" })
  it("asks about a shift that finished today until services are logged", () => {
    const d = newData("T")
    d.shifts.push(sh("s1", "2026-12-04", "09:00", "17:00"))
    expect(shiftJustDone(d, new Date("2026-12-04T16:00:00"))).toBeNull() // not finished yet
    expect(shiftJustDone(d, new Date("2026-12-04T17:30:00"))?.place).toBe("Riverside")
    expect(shiftJustDone(d, new Date("2026-12-05T09:00:00"))).toBeNull() // a day later: gone
    d.entries.push({ id: "h", serviceId: "x", date: "2026-12-04", qty: 8, fee: 25, desc: "", invoiced: false, hours: true })
    expect(shiftJustDone(d, new Date("2026-12-04T17:30:00"))).not.toBeNull() // hours alone don't count
    d.entries.push({ id: "n", serviceId: "x", date: "2026-12-04", qty: 1, fee: 28, desc: "", invoiced: false })
    expect(shiftJustDone(d, new Date("2026-12-04T17:30:00"))).toBeNull()
  })
  it("sums last Monday to Sunday, and what's owed now", () => {
    const d = newData("T")
    d.entries.push(
      { id: "a", serviceId: "x", date: "2026-11-23", qty: 2, fee: 50, desc: "", invoiced: true },
      { id: "b", serviceId: "x", date: "2026-11-29", qty: 1, fee: 30, desc: "", invoiced: false },
      { id: "c", serviceId: "x", date: "2026-11-30", qty: 1, fee: 999, desc: "", invoiced: false }, // this week
    )
    const inv = (id: string, issued: string, total: number, paidDate: string | null) => ({ ...newInvoiceLike(id, issued, total), status: (paidDate ? "paid" : "unpaid") as "paid" | "unpaid", paidDate })
    d.invoices.push(inv("1", "2026-11-24", 100, null), inv("2", "2026-11-01", 200, "2026-11-27"), inv("3", "2026-11-02", 50, null))
    const w = weekWrap(d, "2026-11-30")!
    expect(w).toMatchObject({ from: "2026-11-23", to: "2026-11-29", earned: 130, invoiced: 100, paidIn: 200, owed: 150 })
    expect(weekWrap(newData("T"), "2026-11-30")).toBeNull()
  })
})

function newInvoiceLike(id: string, issued: string, total: number) {
  return {
    id, number: id, issued, due: issued, terms: "14th" as const, period: "", total, reminders: [], created: "",
    from: { name: "", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name: "R", address: "", email: "" },
    pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [], entryIds: [],
  }
}
