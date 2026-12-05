import { describe, expect, it, vi } from "vitest"
vi.mock("../firebase", () => ({ db: {}, auth: {} }))
import { invoicesCsv, locumStats, standing, tokenFromLink, totals, type CoInvoice } from "../company"
import type { LinkDoc } from "../invoiceLinks"

// Example data for the tests only
const TOKEN = "abcdefghijklmnopqrstuvwxyz012345"
function inv(p: { token?: string; owner?: string; name?: string; total: number; issued: string; due: string; status?: "paid" | "unpaid"; paidDate?: string | null; paidSent?: string; gone?: boolean }): CoInvoice {
  const link: LinkDoc = {
    owner: p.owner || "locumA", invoiceId: "x",
    snap: {
      number: `INV-${p.issued}`, issued: p.issued, due: p.due, terms: "14", period: "", total: p.total, status: p.status || "unpaid", paidDate: p.paidDate ?? null,
      from: { name: p.name || "Example Locum", trading: "", address: "", phone: "07000 000000", email: "locum@example.com", gphc: "2000000" },
      to: { name: "Example Pharmacy", address: "", email: "" }, pay: {} as LinkDoc["snap"]["pay"], lines: [],
    } as LinkDoc["snap"],
  }
  return { token: p.token || TOKEN, addedAt: p.issued, paidSent: p.paidSent, link: p.gone ? null : link }
}

describe("tokenFromLink", () => {
  it("reads the token from a full link, a link without https, or the bare token", () => {
    expect(tokenFromLink(`https://kasarx.co.uk/i/${TOKEN}`)).toBe(TOKEN)
    expect(tokenFromLink(`  kasarx.co.uk/i/${TOKEN}?x=1 `)).toBe(TOKEN)
    expect(tokenFromLink(TOKEN)).toBe(TOKEN)
  })
  it("refuses anything else", () => {
    expect(tokenFromLink("https://kasarx.co.uk/i/short")).toBeNull()
    expect(tokenFromLink("hello")).toBeNull()
  })
})

describe("standing and totals", () => {
  const on = "2026-12-05"
  const list = [
    inv({ total: 300, issued: "2026-11-01", due: "2026-11-15" }), // overdue
    inv({ total: 200, issued: "2026-12-01", due: "2026-12-15" }), // due
    inv({ total: 150, issued: "2026-11-20", due: "2026-12-04", paidSent: "2026-12-03" }), // paid, waiting
    inv({ total: 400, issued: "2026-10-01", due: "2026-10-15", status: "paid", paidDate: "2026-10-20" }),
    inv({ total: 999, issued: "2026-10-01", due: "2026-10-15", gone: true }),
  ]
  it("puts each invoice in the right place", () => {
    expect(list.map((i) => standing(i, on))).toEqual(["overdue", "due", "sent", "paid", "withdrawn"])
  })
  it("adds up what's owed, overdue, sent and paid, leaving out withdrawn invoices", () => {
    expect(totals(list, on)).toEqual({ toPay: 500, toPayN: 2, overdue: 300, overdueN: 1, sent: 150, sentN: 1, paidYear: 400 })
  })
})

describe("locumStats", () => {
  it("groups by locum with totals, dates and how long this company takes to pay", () => {
    const on = "2026-12-05"
    const rows = locumStats([
      inv({ owner: "a", name: "Alex Example", total: 100, issued: "2026-09-01", due: "2026-09-15", status: "paid", paidDate: "2026-09-11" }),
      inv({ owner: "a", name: "Alex Example", total: 200, issued: "2026-10-01", due: "2026-10-15", status: "paid", paidDate: "2026-10-21" }),
      inv({ owner: "a", name: "Alex Example", total: 50, issued: "2026-12-01", due: "2026-12-15" }),
      inv({ owner: "b", name: "Bo Example", total: 80, issued: "2026-11-01", due: "2026-11-15" }),
    ], on)
    expect(rows.map((r) => r.id)).toEqual(["a", "b"])
    expect(rows[0]).toMatchObject({ invoices: 3, invoiced: 350, outstanding: 50, first: "2026-09-01", last: "2026-12-01", avgDaysToPay: 15 })
    expect(rows[1]).toMatchObject({ invoices: 1, outstanding: 80, avgDaysToPay: null })
  })
})

describe("invoicesCsv", () => {
  it("writes one row per invoice and guards against spreadsheet formulas", () => {
    const csv = invoicesCsv([inv({ name: "=HYPERLINK(1)", total: 12.5, issued: "2026-12-01", due: "2026-12-15" })], "2026-12-05")
    const lines = csv.trim().split("\r\n")
    expect(lines).toHaveLength(2)
    expect(lines[1]).toContain(`"'=HYPERLINK(1)"`)
    expect(lines[1]).toContain("12.50,Due")
  })
})

import { toEmailsOf } from "../invoiceLinks"
import type { Invoice } from "../model"
describe("toEmailsOf", () => {
  it("joins the bill-to email and the addresses it was sent to, lower case, without repeats or junk", () => {
    const inv = { to: { name: "", address: "", email: "Accounts@Example.com " }, sentTo: ["accounts@example.com", "boss@example.co.uk", "not an email"] } as unknown as Invoice
    expect(toEmailsOf(inv)).toEqual(["accounts@example.com", "boss@example.co.uk"])
  })
})
