// Adding invoices sent before someone started using KASA.Rx: counted once, in the right tax year.
import { describe, expect, it } from "vitest"
import { newData, taxSummary } from "../model"
import { digitalRecords } from "../mtd"
import { addPastInvoice, pastInvoiceProblem, sameInvoice } from "../pastInvoices"

const base = { newClient: "Example Pharmacy", number: "INV-7", issued: "2026-05-01", workFrom: "2026-04-07", workTo: "2026-04-30", total: 1200, paidDate: "2026-05-20" }

describe("Past invoices", () => {
  it("adds the invoice, a new pharmacy and one invoiced log entry", () => {
    const d = newData("T")
    const inv = addPastInvoice(d, base)
    expect(inv).toMatchObject({ imported: true, status: "paid", paidDate: "2026-05-20", total: 1200, number: "INV-7" })
    expect(d.clients.map((c) => c.name)).toEqual(["Example Pharmacy"])
    const e = d.entries.filter((x) => x.invoiceId === inv.id)
    expect(e).toHaveLength(1)
    expect(e[0]).toMatchObject({ date: "2026-04-30", fee: 1200, qty: 1, invoiced: true, clientId: inv.clientId })
  })
  it("counts in the tax estimate (cash basis: when paid) and the MTD records, once", () => {
    const d = newData("T")
    addPastInvoice(d, base)
    addPastInvoice(d, { ...base, number: "INV-8", issued: "2026-03-20", workTo: "2026-03-15", workFrom: null, paidDate: "2026-04-10", total: 800 })
    expect(taxSummary(d, "2026-12-05").income).toBe(2000)
    expect(digitalRecords(d, 2026, "standard").filter((r) => r.type === "Income").map((r) => r.amount)).toEqual([800, 1200])
  })
  it("an unpaid one is owed, not income yet", () => {
    const d = newData("T")
    addPastInvoice(d, { ...base, paidDate: null })
    expect(d.invoices[0].status).toBe("unpaid")
    expect(taxSummary(d, "2026-12-05").income).toBe(0)
  })
  it("checks the figures and spots the same invoice twice", () => {
    expect(pastInvoiceProblem({ ...base, total: 0 }, "2026-12-05")).toMatch(/total/)
    expect(pastInvoiceProblem({ ...base, paidDate: "2026-04-01" }, "2026-12-05")).toMatch(/before the invoice date/)
    expect(pastInvoiceProblem({ ...base, newClient: "" }, "2026-12-05")).toMatch(/pharmacy/)
    expect(pastInvoiceProblem(base, "2026-12-05")).toBe("")
    const d = newData("T")
    const inv = addPastInvoice(d, base)
    expect(sameInvoice(d, { ...base, clientId: inv.clientId, newClient: undefined, total: 5 })?.id).toBe(inv.id)
    expect(sameInvoice(d, { ...base, number: "X", total: 1200 })?.id).toBe(inv.id)
    expect(sameInvoice(d, { ...base, number: "X", total: 999 })).toBeUndefined()
  })
})
