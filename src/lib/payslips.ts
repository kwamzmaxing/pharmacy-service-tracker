// Payslips month by month, for employed users: what was paid, taxed and put into a pension each payday, with
// totals for the UK tax year (6 April to 5 April). The person types the figures from each payslip (or reads one
// in with the payslip reader and checks it). Kept in the profile with the rest of their data.
export type Payslip = {
  id: string
  /** The date on the payslip (yyyy-mm-dd). */
  payDate: string
  employer?: string
  gross: number
  tax: number
  ni: number
  pension: number
  studentLoan: number
  net: number
  taxCode?: string
}
const r2 = (n: number) => Math.round(n * 100) / 100
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? r2(v) : 0)

/** The tax year a date falls in, by its first year: 2026-04-05 is in 2025 (2025/26), 2026-04-06 in 2026. */
export function taxYearOf(iso: string): number {
  const y = Number(iso.slice(0, 4)), md = iso.slice(5, 10)
  return md >= "04-06" ? y : y - 1
}
export const taxYearLabel = (y: number) => `${y}/${String((y + 1) % 100).padStart(2, "0")}`

/** Anything taken off that isn't tax, NI, pension or student loan (gross less all of those and take-home). Never below 0. */
export const otherDeductions = (p: Payslip) => Math.max(0, r2(p.gross - p.tax - p.ni - p.pension - p.studentLoan - p.net))
/** Take-home is more than gross less the deductions shown: probably a figure typed wrongly. */
export const doesntAddUp = (p: Payslip) => r2(p.gross - p.tax - p.ni - p.pension - p.studentLoan) < r2(p.net) - 0.5

/** Tidy a payslip someone typed: amounts as pounds and pence, never negative. Null if it has no date or pay. */
export function cleanPayslip(p: Partial<Payslip> & { id: string }): Payslip | null {
  if (!p.payDate || !/^\d{4}-\d{2}-\d{2}$/.test(p.payDate)) return null
  const gross = num(p.gross)
  if (!gross) return null
  return {
    id: p.id, payDate: p.payDate, gross, tax: num(p.tax), ni: num(p.ni), pension: num(p.pension), studentLoan: num(p.studentLoan), net: num(p.net),
    ...(p.employer?.trim() ? { employer: p.employer.trim().slice(0, 80) } : {}),
    ...(p.taxCode?.trim() ? { taxCode: p.taxCode.trim().toUpperCase().slice(0, 12) } : {}),
  }
}

export type YearTotals = { year: number; count: number; gross: number; tax: number; ni: number; pension: number; studentLoan: number; net: number; other: number }
/** Totals for each tax year, newest first. */
export function byTaxYear(list: Payslip[]): YearTotals[] {
  const m = new Map<number, YearTotals>()
  for (const p of list) {
    const y = taxYearOf(p.payDate)
    const t = m.get(y) || { year: y, count: 0, gross: 0, tax: 0, ni: 0, pension: 0, studentLoan: 0, net: 0, other: 0 }
    t.count++; t.gross += p.gross; t.tax += p.tax; t.ni += p.ni; t.pension += p.pension; t.studentLoan += p.studentLoan; t.net += p.net; t.other += otherDeductions(p)
    m.set(y, t)
  }
  return [...m.values()].map((t) => ({ ...t, gross: r2(t.gross), tax: r2(t.tax), ni: r2(t.ni), pension: r2(t.pension), studentLoan: r2(t.studentLoan), net: r2(t.net), other: r2(t.other) }))
    .sort((a, b) => b.year - a.year)
}

/** What changed from the payslip before: differences in pay, tax and take-home, and a new tax code. */
export function changes(list: Payslip[], p: Payslip): string[] {
  const before = list.filter((x) => x.payDate < p.payDate).sort((a, b) => b.payDate.localeCompare(a.payDate))[0]
  if (!before) return []
  const out: string[] = []
  const diff = (label: string, a: number, b: number) => { const d = r2(b - a); if (Math.abs(d) >= 1) out.push(`${label} ${d > 0 ? "up" : "down"} £${Math.abs(d).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`) }
  diff("Pay", before.gross, p.gross)
  diff("Tax", before.tax, p.tax)
  diff("Take-home", before.net, p.net)
  if (before.taxCode && p.taxCode && before.taxCode !== p.taxCode) out.push(`Tax code changed from ${before.taxCode} to ${p.taxCode}`)
  return out
}
