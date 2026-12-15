import { describe, expect, it } from "vitest"
import { depositOf, invoiceEmailText, newData, owedOf, paymentsOf, receivedIn, type Invoice } from "../model"
import { expectedThisMonth } from "../finance"

const inv = (over: Partial<Invoice> = {}): Invoice => ({
  id: "i1", number: "INV-1", issued: "2026-12-01", due: "2026-12-31", terms: "14th", period: "December 2026",
  from: { name: "Sam", trading: "", address: "", phone: "", email: "", gphc: "" }, to: { name: "Smith & Co", address: "", email: "" },
  pay: { accountName: "", bankName: "", sortCode: "", accountNumber: "" }, lines: [{ name: "Design", qty: 1, fee: 1000, amt: 1000 }], total: 1000,
  entryIds: [], status: "unpaid", paidDate: null, reminders: [], created: "2026-12-01T09:00:00Z", ...over,
})

describe("invoice deposits", () => {
  it("ignores a deposit of nothing or the whole total", () => {
    expect(depositOf(inv({ deposit: { amount: 0, due: "2026-12-05" } }))).toBeNull()
    expect(depositOf(inv({ deposit: { amount: 1000, due: "2026-12-05" } }))).toBeNull()
  })
  it("a paid deposit counts on its own date and reduces what's owed", () => {
    const i = inv({ deposit: { amount: 250, due: "2026-12-05", paidDate: "2026-12-04" } })
    expect(paymentsOf(i)).toEqual([{ date: "2026-12-04", amount: 250 }])
    expect(owedOf(i)).toBe(750)
    i.status = "paid"; i.paidDate = "2027-01-02"
    expect(paymentsOf(i)).toEqual([{ date: "2026-12-04", amount: 250 }, { date: "2027-01-02", amount: 750 }])
    expect(receivedIn(i, (d) => d.startsWith("2026-12"))).toBe(250)
    expect(owedOf(i)).toBe(0)
  })
  it("an unpaid deposit doesn't count, and a fully paid invoice without a deposit date counts in full", () => {
    const i = inv({ deposit: { amount: 250, due: "2026-12-05" } })
    expect(owedOf(i)).toBe(1000)
    i.status = "paid"; i.paidDate = "2026-12-20"
    expect(paymentsOf(i)).toEqual([{ date: "2026-12-20", amount: 1000 }])
  })
  it("this month's income counts the deposit when it arrived", () => {
    const d = newData("Sam")
    d.invoices.push(inv({ deposit: { amount: 250, due: "2026-12-05", paidDate: "2026-12-04" } }))
    const e = expectedThisMonth(d, "2026-12-15")
    expect(e.received).toBe(250)
    expect(e.expected).toBe(750)
    expect(e.total).toBe(1000)
  })
  it("the email lists the deposit and the balance with their dates", () => {
    const { body } = invoiceEmailText(inv({ deposit: { amount: 250, due: "2026-12-05" } }), newData("Sam").profile)
    expect(body).toMatch(/Deposit: £250\.00, due by/)
    expect(body).toMatch(/Balance: £750\.00, due by/)
    expect(body).not.toMatch(/Due date:/)
  })
})
