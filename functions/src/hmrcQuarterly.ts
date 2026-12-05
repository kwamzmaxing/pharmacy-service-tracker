// Checks a quarterly update before it goes to HMRC: only the fields of the Self Employment Business
// API 5.0 cumulative period summary, in its formats (from HMRC's published specification).
const MAX = 99999999999.99
const INCOME = ["turnover", "other"] as const
const EXPENSES = [
  "costOfGoods", "paymentsToSubcontractors", "wagesAndStaffCosts", "carVanTravelExpenses", "premisesRunningCosts",
  "maintenanceCosts", "adminCosts", "businessEntertainmentCosts", "advertisingCosts", "interestOnBankOtherLoans",
  "financeCharges", "irrecoverableDebts", "professionalFees", "depreciation", "otherExpenses",
] as const
const DATE = /^\d{4}-\d{2}-\d{2}$/
export const TAX_YEAR = /^20\d{2}-\d{2}$/
export const BUSINESS_ID = /^X[A-Z0-9]IS\d{11}$/

const money = (x: unknown, min: number) => typeof x === "number" && Number.isFinite(x) && x >= min && x <= MAX && Math.round(x * 100) === Number((x * 100).toFixed(6)) ? x : null

/** A clean request body, or an error message saying what's wrong. */
export function cleanSummary(b: unknown, taxYear: string): { body: object } | { error: string } {
  if (!TAX_YEAR.test(taxYear) || Number(taxYear.slice(5)) !== (Number(taxYear.slice(2, 4)) + 1) % 100) return { error: "Unknown tax year." }
  if (Number(taxYear.slice(0, 4)) < 2025) return { error: "HMRC only takes these updates from the 2025-26 tax year." }
  const x = (b || {}) as { periodDates?: Record<string, unknown>; periodIncome?: Record<string, unknown>; periodExpenses?: Record<string, unknown> }
  const s = x.periodDates?.periodStartDate, e = x.periodDates?.periodEndDate
  if (typeof s !== "string" || typeof e !== "string" || !DATE.test(s) || !DATE.test(e) || e < s) return { error: "The update's dates aren't right." }
  const start = Number(taxYear.slice(0, 4))
  if (s < `${start}-04-01` || e > `${start + 1}-04-05`) return { error: "The dates aren't in that tax year." }
  const periodIncome: Record<string, number> = {}
  for (const k of INCOME) { const v = money(x.periodIncome?.[k] ?? 0, 0); if (v === null) return { error: `Income “${k}” isn't a valid amount.` }; periodIncome[k] = v }
  const periodExpenses: Record<string, number> = {}
  for (const k of EXPENSES) {
    const raw = x.periodExpenses?.[k]
    if (raw === undefined) continue
    const v = money(raw, -MAX); if (v === null) return { error: `Expense “${k}” isn't a valid amount.` }
    periodExpenses[k] = v
  }
  if (!Object.keys(periodExpenses).length) periodExpenses.otherExpenses = 0
  return { body: { periodDates: { periodStartDate: s, periodEndDate: e }, periodIncome, periodExpenses } }
}
