import { describe, expect, it } from "vitest"
import { cleanPayslip } from "../../../functions/src/payslipRead"
import { looksOff, monthly, pounds, yearly } from "../payslip"
import { payeProblem, payeStart, savePaye, type PayeAnswers } from "../../app/WelcomePaye"
import type { Profile } from "../model"

describe("pay periods", () => {
  it("turns one period's pay into a year and a month", () => {
    expect(yearly(3000, "monthly")).toBe(36000)
    expect(yearly(600, "weekly")).toBe(31200)
    expect(yearly(1200, "fortnightly")).toBe(31200)
    expect(yearly(2400, "four_weekly")).toBe(31200)
    expect(monthly(31200, "yearly")).toBe(2600)
    expect(monthly(600, "weekly")).toBe(2600)
  })
  it("reads typed amounts", () => {
    expect(pounds("£2,450.50")).toBe(2450.5)
    expect(pounds("42k")).toBe(42000)
    expect(pounds("")).toBeNaN()
    expect(pounds("abc")).toBeNaN()
  })
  it("flags a yearly figure typed as monthly, and the other way round", () => {
    expect(looksOff(45000, "monthly")).toMatch(/choose “a year”/)
    expect(looksOff(150, "yearly")).toMatch(/choose “a month”/)
    expect(looksOff(3200, "monthly")).toBe("")
    expect(looksOff(99999999, "yearly")).toMatch(/extra digit/)
    expect(looksOff(85000, "yearly")).toBe("")
  })
})

describe("payslip reading", () => {
  const today = "2026-12-20"
  it("keeps sensible figures and tidies the code", () => {
    const r = cleanPayslip({ is_payslip: true, employer: " Boots  UK ", pay_date: "2026-12-24", frequency: "monthly", gross_pay: 3120.456, net_pay: 2480, tax_code: "1257l", tax_this_period: 0, gross_to_date: 28000, tax_to_date: 3100 }, today)
    expect(r).toMatchObject({ isPayslip: true, employer: "Boots UK", payDate: "2026-12-24", frequency: "monthly", gross: 3120.46, net: 2480, taxCode: "1257L", tax: 0 })
  })
  it("drops impossible values", () => {
    const r = cleanPayslip({ is_payslip: true, pay_date: "2027-06-01", frequency: "daily", gross_pay: 2000, net_pay: 2500, tax_code: "<b>", tax_this_period: -4 }, today)
    expect(r).toMatchObject({ payDate: null, frequency: null, gross: 2000, net: null, taxCode: null, tax: null })
  })
})

describe("PAYE sign-up step", () => {
  const base = (): Profile => ({} as Profile)
  const yes = (patch: Partial<PayeAnswers> = {}): PayeAnswers => ({ ...payeStart(base(), null), works: "yes", amount: "3000", per: "monthly", checked: true, ...patch })
  it("starts with yes for employed pharmacists", () => {
    expect(payeStart(base(), "employed").works).toBe("yes")
    expect(payeStart(base(), "locum").works).toBe(null)
  })
  it("asks them to double-check figures they typed", () => {
    expect(payeProblem(yes({ checked: false }))).toMatch(/Double-check/)
    expect(payeProblem(yes({ checked: false, slip: { employer: null, payDate: null } }))).toMatch(/payslip/)
    expect(payeProblem(yes({ amount: "" }))).toMatch(/pay before tax/)
    expect(payeProblem(yes({ taxCode: "hello" }))).toMatch(/tax code/)
    expect(payeProblem(yes())).toBe("")
    expect(payeProblem({ ...yes(), works: "no", checked: false })).toBe("")
  })
  it("saves the yearly salary, tax code, Scottish rates and take-home", () => {
    const p = base()
    savePaye(yes({ taxCode: "s1257l", takeHome: "2,400", payday: 28 }), p)
    expect(p).toMatchObject({ otherIncome: 36000, taxCode: "S1257L", scotland: true, salaryPay: { takeHome: 2400, payday: 28 } })
    const q = base()
    savePaye({ ...yes(), works: "no" }, q)
    expect(q.otherIncome).toBeUndefined()
  })
})
