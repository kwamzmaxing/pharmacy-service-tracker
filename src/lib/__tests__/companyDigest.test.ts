import { describe, expect, it } from "vitest"
import { digestText, shouldRemind } from "../../../functions/src/companyDigest"

// Example data for the tests only
const item = (due: string, total = 100) => ({ locum: "Alex Example", number: "INV-1", total, due })
describe("shouldRemind", () => {
  const on = "2026-12-10"
  it("reminds on the due date, the day after, and weekly while overdue", () => {
    expect(shouldRemind([item("2026-12-10")], on)).toBe(true)
    expect(shouldRemind([item("2026-12-09")], on)).toBe(true)
    expect(shouldRemind([item("2026-12-03")], on)).toBe(true) // 7 days late
    expect(shouldRemind([item("2026-12-08")], on)).toBe(false) // 2 days late
    expect(shouldRemind([item("2026-12-20")], on)).toBe(false) // not due yet
  })
  it("never twice in a day", () => {
    expect(shouldRemind([item("2026-12-10")], on, on)).toBe(false)
  })
})
describe("digestText", () => {
  it("lists every invoice to pay with the total and how late each is", () => {
    const { subject, text } = digestText([item("2026-12-20", 50), item("2026-12-07", 420)], "2026-12-10", "Sam", "https://kasarx.co.uk/")
    expect(subject).toBe("1 locum invoice is overdue (£420.00)")
    expect(text).toContain("2 locum invoices to pay, £470.00 in total")
    expect(text).toContain("INV-1: £420.00, 3 days overdue")
    expect(text.indexOf("3 days overdue")).toBeLessThan(text.indexOf("due 20 Dec 2026"))
  })
})
