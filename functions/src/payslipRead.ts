// What KASA.Rx asks Claude for when reading a payslip (a PDF or a photo) at sign-up or in Settings, and how
// the answer is checked before it reaches the app. The person checks and confirms every figure before it's saved.
export type PayFrequency = "weekly" | "fortnightly" | "four_weekly" | "monthly"
export type PayslipReading = {
  isPayslip: boolean
  employer: string | null
  payDate: string | null
  frequency: PayFrequency | null
  gross: number | null
  net: number | null
  taxCode: string | null
  tax: number | null
  grossToDate: number | null
  taxToDate: number | null
}

export const SYSTEM = `You read UK payslips so the person can fill in their salary details. They check every figure afterwards.
Read only what is printed on the payslip. Never guess a figure, date or code that isn't visible: use null instead.
- is_payslip: false if the document isn't a payslip (an invoice, a receipt, a P60 or a letter are not).
- employer: the employer's name as printed, briefly.
- pay_date: the payment date as YYYY-MM-DD. UK payslips write dates day first (03/04/2026 is 3 April 2026).
- frequency: how often they are paid: weekly, fortnightly, four_weekly or monthly, from the pay period, "Period: Month 9", "Week 36", "M9" or similar. null if not shown.
- gross_pay: total gross pay for this pay period in pounds (before tax and deductions), as a number such as 3120.5.
- net_pay: net pay for this period, the amount paid to the bank.
- tax_code: the tax code exactly as printed, such as 1257L, S1257L, BR, 1257L M1 or K475.
- tax_this_period: income tax (PAYE) deducted this period, in pounds; 0 if printed as zero, null if not shown. Not National Insurance.
- gross_to_date, tax_to_date: the "year to date" (YTD) totals for taxable gross pay and income tax, if printed.`

const day = { anyOf: [{ type: "string", format: "date" }, { type: "null" }] }
const text = { anyOf: [{ type: "string" }, { type: "null" }] }
const num = { anyOf: [{ type: "number" }, { type: "null" }] }
export const SCHEMA = {
  type: "object",
  properties: {
    is_payslip: { type: "boolean" },
    employer: text, pay_date: day,
    frequency: { anyOf: [{ type: "string", enum: ["weekly", "fortnightly", "four_weekly", "monthly"] }, { type: "null" }] },
    gross_pay: num, net_pay: num, tax_code: text, tax_this_period: num, gross_to_date: num, tax_to_date: num,
  },
  required: ["is_payslip", "employer", "pay_date", "frequency", "gross_pay", "net_pay", "tax_code", "tax_this_period", "gross_to_date", "tax_to_date"],
  additionalProperties: false,
} as const

const clip = (s: unknown, n: number) => (typeof s === "string" && s.trim() ? s.trim().replace(/\s+/g, " ").slice(0, n) : null)
const amount = (v: unknown, max: number, zero = false) =>
  typeof v === "number" && Number.isFinite(v) && (zero ? v >= 0 : v > 0) && v < max ? Math.round(v * 100) / 100 : null
const realDate = (s: unknown, today: string) => {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null
  const d = new Date(s + "T12:00:00Z")
  // A payslip can be dated a few days ahead of when it's opened
  const latest = new Date(Date.parse(today + "T12:00:00Z") + 14 * 864e5).toISOString().slice(0, 10)
  return isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s || s > latest || s < "2015-01-01" ? null : s
}
const FREQ = ["weekly", "fortnightly", "four_weekly", "monthly"]
/** Turn Claude's JSON into a reading the app can trust: a real date, sensible amounts, a tidy tax code. */
export function cleanPayslip(raw: unknown, today: string): PayslipReading {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const gross = amount(r.gross_pay, 1_000_000)
  let net = amount(r.net_pay, 1_000_000)
  if (gross && net && net > gross) net = null
  const code = clip(r.tax_code, 16)?.toUpperCase() ?? null
  return {
    isPayslip: r.is_payslip !== false,
    employer: clip(r.employer, 80),
    payDate: realDate(r.pay_date, today),
    frequency: typeof r.frequency === "string" && FREQ.includes(r.frequency) ? (r.frequency as PayFrequency) : null,
    gross, net,
    taxCode: code && /^[A-Z0-9 ]+$/.test(code) ? code : null,
    tax: amount(r.tax_this_period, 1_000_000, true),
    grossToDate: amount(r.gross_to_date, 10_000_000),
    taxToDate: amount(r.tax_to_date, 10_000_000, true),
  }
}
