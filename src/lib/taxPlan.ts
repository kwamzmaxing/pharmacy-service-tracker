// Planning ahead with the tax estimate: what a shift is really worth after tax, and the Self Assessment
// payments coming up (balancing payments and payments on account). Built on taxSummary in model.ts, so
// the figures match the Tax tab. A guide, not tax advice.
// Rules from GOV.UK "Understanding your Self Assessment tax bill" and "Payments on account": payments
// on account are each half of the previous year's bill (Income Tax and Class 4 NI, not student loan),
// due 31 January and 31 July; they aren't needed if that bill was under £1,000 or more than 80% of the
// tax was already deducted at source (for example through a tax code).
import { incomeTax, pensionGross, studentLoanOnProfit, taxSummary, taxYear, today, yearTax, type Data } from "./model"

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`

/** A tax year's bill at the rate so far (the current year) or as it stands (a finished one). */
export type YearBill = {
  label: string
  /** Income Tax and Class 4 NI through Self Assessment (what payments on account are based on). */
  taxNi: number
  /** Student loan repayments through Self Assessment (not part of payments on account). */
  studentLoan: number
  /** Self-employed profit used. */
  profit: number
  /** True when the current year is scaled up to a full year at this year's pace. */
  projected: boolean
  /** Whether that bill means payments on account towards the next year. */
  poa: boolean
  /** Tax taken at source (PAYE) and its share of all the year's Income Tax and Class 4 NI (the 80% test). */
  atSource: number
  atSourceShare: number
  /** True when `atSource` is the PAYE tax they entered, not an estimate from the salary. */
  payeEntered: boolean
}

export function yearBill(d: Data, onDate: string): YearBill {
  const t = taxSummary(d, onDate)
  const p = d.profile
  const salary = Math.max(0, Number(p.otherIncome) || 0)
  const plans = p.studentLoans || []
  const current = t.elapsed > 0 && t.elapsed < 1
  // Same projection as the Tax tab: scale this year's figures to a full year once 8% of it has passed
  const k = current && t.elapsed >= 0.08 ? t.elapsed : 1
  const deduct = t.method === "allowance" ? t.allowance : (t.expenses + t.mileage.amount) / k
  const profit = Math.max(0, t.income / k - deduct)
  const y = yearTax({ trading: profit, property: t.property.income / k, salary, scotland: !!p.scotland, pension: pensionGross(p) })
  const studentLoan = studentLoanOnProfit(salary, profit, plans)
  // 80% rule: tax taken at source (PAYE), against all the Income Tax and Class 4 NI for the year. Uses the
  // PAYE tax they've entered from payslips or a P60 when there is one, otherwise an estimate from the salary.
  const entered = Number(p.payeTax?.[t.year.label]) || 0
  const atSource = entered > 0 ? entered : incomeTax(salary, !!p.scotland).tax
  const share = atSource > 0 ? atSource / (atSource + y.total) : 0
  return { label: t.year.label, taxNi: y.total, studentLoan, profit, projected: k !== 1, poa: y.total >= 1000 && !(share > 0.8), atSource, atSourceShare: share, payeEntered: entered > 0 }
}

/** What's left of a shift's pay after the extra tax, NI and student loan it adds this year. */
export function shiftTakeHome(d: Data, pay: number) {
  const now = yearBill(d, today())
  const p = d.profile
  const salary = Math.max(0, Number(p.otherIncome) || 0)
  const plans = p.studentLoans || []
  const t = taxSummary(d)
  const k = now.projected ? t.elapsed : 1
  const reserve = (profit: number) => yearTax({ trading: profit, property: t.property.income / k, salary, scotland: !!p.scotland, pension: pensionGross(p) }).total + studentLoanOnProfit(salary, profit, plans)
  const tax = Math.max(0, reserve(now.profit + Math.max(0, pay)) - reserve(now.profit))
  return { pay, tax, keep: pay - tax, rate: pay > 0 ? tax / pay : 0 }
}

/** `onAccount`: for a balancing payment, what was already paid on account towards that year. */
export type PaymentPart = { kind: "balancing" | "poa1" | "poa2"; year: string; amount: number; onAccount?: number }
export type Payment = { date: string; amount: number; parts: PaymentPart[]; estimate: boolean }

/**
 * The next Self Assessment payments (up to three dates), worked out from what's in KASA.Rx: the last
 * finished tax year as it stands, and this year at its pace so far.
 */
export function upcomingPayments(d: Data, on = today()) {
  const ty = taxYear(on)
  const s = Number(ty.from.slice(0, 4))
  const bill = (start: number) => yearBill(d, iso(start, 10, 1))
  const prev2 = bill(s - 2), prev = bill(s - 1), cur = bill(s)
  const half = (b: YearBill) => (b.poa ? b.taxNi / 2 : 0)
  // What's left of a year's bill once its payments on account are taken off (never below nothing here)
  const balancing = (b: YearBill, paidOnAccount: number) => Math.max(0, b.taxNi - paidOnAccount) + b.studentLoan
  const list: Payment[] = [
    { date: iso(s + 1, 1, 31), estimate: false, parts: [
      { kind: "balancing", year: prev.label, amount: balancing(prev, 2 * half(prev2)), onAccount: 2 * half(prev2) },
      { kind: "poa1", year: cur.label, amount: half(prev) },
    ], amount: 0 },
    { date: iso(s + 1, 7, 31), estimate: false, parts: [{ kind: "poa2", year: cur.label, amount: half(prev) }], amount: 0 },
    { date: iso(s + 2, 1, 31), estimate: true, parts: [
      { kind: "balancing", year: cur.label, amount: balancing(cur, 2 * half(prev)), onAccount: 2 * half(prev) },
      { kind: "poa1", year: taxYear(iso(s + 1, 10, 1)).label, amount: half(cur) },
    ], amount: 0 },
    { date: iso(s + 2, 7, 31), estimate: true, parts: [{ kind: "poa2", year: taxYear(iso(s + 1, 10, 1)).label, amount: half(cur) }], amount: 0 },
  ]
  for (const x of list) { x.parts = x.parts.filter((p) => p.amount > 0.005); x.amount = x.parts.reduce((a, p) => a + p.amount, 0) }
  const next = list.filter((x) => x.date >= on && x.amount > 0.005).slice(0, 3)
  // First year: nothing was due for last year, but this year's bill brings payments on account
  const firstYear = prev.taxNi < 1 && cur.poa
  return { payments: next, prev, cur, firstYear }
}

/** Whole months from one date until another (at least 1), for "put aside about £X a month". */
export function monthsUntil(date: string, from = today()) {
  const [y1, m1] = from.split("-").map(Number), [y2, m2] = date.split("-").map(Number)
  return Math.max(1, (y2 - y1) * 12 + (m2 - m1))
}

/* ---------- the tax pot: what's really been put aside ---------- */
export const taxPotBalance = (d: Data) => (d.budget.taxPot || []).reduce((a, m) => a + (Number(m.amount) || 0), 0)

/**
 * What should be in the tax pot today: last year's bill if it isn't due yet, plus the tax on this
 * year's income so far, less any payments on account for this year whose dates have passed (they
 * should already have gone to HMRC, recorded as "paid").
 */
export function taxPotTarget(d: Data, on = today()) {
  const s = Number(taxYear(on).from.slice(0, 4))
  const prev2 = yearBill(d, iso(s - 2, 10, 1)), prev = yearBill(d, iso(s - 1, 10, 1))
  const half = (b: YearBill) => (b.poa ? b.taxNi / 2 : 0)
  const jan = iso(s + 1, 1, 31), jul = iso(s + 1, 7, 31)
  const lastYear = on <= jan ? Math.max(0, prev.taxNi - 2 * half(prev2)) + prev.studentLoan : 0
  const paidOnAccount = (on > jan ? half(prev) : 0) + (on > jul ? half(prev) : 0)
  const thisYear = Math.max(0, taxSummary(d, on).reserve - paidOnAccount)
  return { total: lastYear + thisYear, lastYear, thisYear, lastLabel: prev.label, paidOnAccount }
}
