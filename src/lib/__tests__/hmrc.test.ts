import { describe, expect, it } from "vitest"
import { fraudHeaders } from "../../../functions/src/hmrcFraud"
import { utcOffset } from "../hmrc"

const good = {
  ua: "Mozilla/5.0 (iPhone)", deviceId: "beec798b-b366-47fa-b1f8-92cede14a1ce",
  screens: "width=390&height=844&scaling-factor=3&colour-depth=24", window: "width=390&height=700", timezone: "UTC+00:00",
}

describe("HMRC fraud prevention headers", () => {
  it("sends every header that can be collected, in HMRC's formats", () => {
    const h = fraudHeaders(good, "abc 123", "198.51.100.7", new Date("2026-12-05T14:30:05.123Z"))
    expect(h).toMatchObject({
      "Gov-Client-Connection-Method": "WEB_APP_VIA_SERVER",
      "Gov-Client-Browser-JS-User-Agent": "Mozilla/5.0 (iPhone)",
      "Gov-Client-Device-ID": good.deviceId,
      "Gov-Client-Screens": good.screens,
      "Gov-Client-Window-Size": good.window,
      "Gov-Client-Timezone": "UTC+00:00",
      "Gov-Client-User-IDs": "kasarx=abc%20123",
      "Gov-Client-Public-IP": "198.51.100.7",
      "Gov-Client-Public-IP-Timestamp": "2026-12-05T14:30:05.123Z",
      "Gov-Vendor-Product-Name": "KASA.Rx",
    })
    expect(h["Gov-Vendor-Version"]).toMatch(/^kasarx-web=/)
  })
  it("drops anything malformed rather than send it to HMRC", () => {
    const h = fraudHeaders({ ...good, deviceId: "nope", screens: "width=1", timezone: "GMT" }, "u", "")
    expect(h["Gov-Client-Device-ID"]).toBeUndefined()
    expect(h["Gov-Client-Screens"]).toBeUndefined()
    expect(h["Gov-Client-Timezone"]).toBeUndefined()
    expect(h["Gov-Client-Public-IP"]).toBeUndefined()
    expect(h["Gov-Client-Connection-Method"]).toBe("WEB_APP_VIA_SERVER")
  })
  it("timezone as UTC±hh:mm", () => {
    expect(utcOffset(new Date())).toMatch(/^UTC[+-]\d{2}:\d{2}$/)
  })
})

import { cleanSummary } from "../../../functions/src/hmrcQuarterly"
import { apiTaxYear, cumulativeSummary, updatePeriods } from "../mtd"

describe("Quarterly updates to HMRC (Self Employment Business API 5.0)", () => {
  const q1 = { ...updatePeriods(2026, "standard")[0], income: 1500, expenses: 120.5, count: 3,
    totals: { Turnover: 1500, "Car, van, and travel expenses": 100.5, "Accountancy, legal and other professional fees": 20 } }
  it("turns a quarter's totals into HMRC's fields, with zeros where there's nothing", () => {
    const s = cumulativeSummary(q1)
    expect(s.periodDates).toEqual({ periodStartDate: "2026-04-06", periodEndDate: "2026-07-05" })
    expect(s.periodIncome).toEqual({ turnover: 1500, other: 0 })
    expect(s.periodExpenses).toMatchObject({ carVanTravelExpenses: 100.5, professionalFees: 20, adminCosts: 0, otherExpenses: 0 })
    expect(apiTaxYear(2026)).toBe("2026-27")
  })
  it("the server passes a good update through and rejects bad ones", () => {
    expect(cleanSummary(cumulativeSummary(q1), "2026-27")).toMatchObject({ body: { periodIncome: { turnover: 1500, other: 0 } } })
    expect(cleanSummary(cumulativeSummary(q1), "2024-25")).toHaveProperty("error")
    expect(cleanSummary(cumulativeSummary(q1), "2026-28")).toHaveProperty("error")
    expect(cleanSummary(cumulativeSummary(q1), "2025-26")).toHaveProperty("error") // dates outside the year
    expect(cleanSummary({ ...cumulativeSummary(q1), periodIncome: { turnover: -5 } }, "2026-27")).toHaveProperty("error")
    expect(cleanSummary({ ...cumulativeSummary(q1), periodIncome: { turnover: 1.005 } }, "2026-27")).toHaveProperty("error")
    const extra = cleanSummary({ ...cumulativeSummary(q1), hack: 1, periodExpenses: { nope: 5, adminCosts: 3 } }, "2026-27") as { body: Record<string, unknown> }
    expect(extra.body).not.toHaveProperty("hack")
    expect(extra.body.periodExpenses).toEqual({ adminCosts: 3 })
  })
})

import { calcSummary } from "../hmrc"
import example from "./fixtures/hmrc-calculation-example.json"

describe("HMRC's tax calculation (Individual Calculations API 9.0)", () => {
  // HMRC's own example response from its published specification (sample values, not real tax)
  it("picks out the figures and messages from HMRC's example response", () => {
    const c = calcSummary(example)!
    expect(c.id).toBe("f2fb30e5-4ab6-4a29-b3c1-c7264259ff1c")
    expect(c.incomeTax).toBe(5000.99)
    expect(c.class4).toBe(5000.99)
    expect(c.taxable).toBe(12500)
    expect(c.messages.map((m) => m.kind)).toEqual(["error", "warning", "info"])
  })
  it("returns nothing for an unfinished or empty response", () => {
    expect(calcSummary(null)).toBeNull()
    expect(calcSummary({ calculation: {} })).toBeNull()
  })
})
