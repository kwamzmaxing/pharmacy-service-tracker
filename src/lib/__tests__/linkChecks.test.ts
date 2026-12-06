import { describe, expect, it, vi } from "vitest"
vi.mock("../firebase", () => ({ db: {}, auth: {} }))
import { activeInvoices } from "@/app/useInvoiceLinks"
import type { Data } from "../model"

// Example data for the tests only
describe("activeInvoices", () => {
  it("checks unpaid invoices and ones paid in the last 30 days, not older paid ones or ones without a link", () => {
    const d = { invoices: [
      { id: "a", shareId: "t1", status: "unpaid", paidDate: null },
      { id: "b", shareId: "t2", status: "paid", paidDate: "2026-11-20" },
      { id: "c", shareId: "t3", status: "paid", paidDate: "2026-09-01" },
      { id: "d", status: "unpaid", paidDate: null },
    ] } as unknown as Data
    expect([...activeInvoices(d, new Date("2026-12-06T12:00:00Z"))].sort()).toEqual(["a", "b"])
  })
})
