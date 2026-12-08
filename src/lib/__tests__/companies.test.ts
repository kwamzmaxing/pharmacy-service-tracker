import { describe, expect, it } from "vitest"
import { companyNumber, toCompany, toMatches } from "../../../functions/src/companiesParse"
import { draftInvoice, newData, officeText } from "../model"

describe("Companies House", () => {
  it("tidies company numbers", () => {
    expect(companyNumber(" 1234567 ")).toBe("01234567")
    expect(companyNumber("sc123456")).toBe("SC123456")
    expect(companyNumber("12 34 56 78")).toBe("12345678")
    expect(companyNumber("ABC")).toBeNull()
    expect(companyNumber("123456789")).toBeNull()
  })
  it("reads a company record and search results", () => {
    const c = toCompany({ company_name: "SMITH PHARMACY SERVICES LTD", company_number: "12345678", company_status: "active", type: "ltd", jurisdiction: "england-wales",
      registered_office_address: { premises: "1", address_line_1: "High Street", locality: "Leeds", postal_code: "ls1 4ap" } })
    expect(c.office).toEqual({ line1: "1 High Street", line2: "", town: "Leeds", county: "", postcode: "LS1 4AP" })
    expect(officeText(c.office)).toBe("1 High Street, Leeds, LS1 4AP")
    expect(toMatches({ items: [{ title: "A LTD", company_number: "1" }, { title: "" }] })).toHaveLength(1)
  })
  it("puts the registered name, number and office on new invoices", () => {
    const d = newData("T")
    d.profile.tradingName = "Smith Locums"
    d.entries.push({ id: "e", serviceId: d.services[0].id, date: "2026-06-01", qty: 1, fee: 100, desc: "", invoiced: false })
    d.profile.company = { on: true, name: "SMITH PHARMACY SERVICES LTD", number: "12345678", jurisdiction: "england-wales", line1: "1 High Street", line2: "", town: "Leeds", county: "", postcode: "LS1 4AP", showOnInvoice: true }
    const inv = draftInvoice(d, { mode: "all", from: "", to: "" }, "T")!
    expect(inv.from.trading).toBe("SMITH PHARMACY SERVICES LTD")
    expect(inv.from.company).toEqual({ number: "12345678", where: "England and Wales", office: "1 High Street, Leeds, LS1 4AP" })
    d.profile.company.showOnInvoice = false
    expect(draftInvoice(d, { mode: "all", from: "", to: "" }, "T")!.from.company).toBeUndefined()
    d.profile.company.on = false
    expect(draftInvoice(d, { mode: "all", from: "", to: "" }, "T")!.from.trading).toBe("Smith Locums")
  })
})
