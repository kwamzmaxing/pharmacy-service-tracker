// A PAYE salary as money in: the take-home pay they enter, on their payday each month. Budgets and the
// cash flow forecast count it automatically, unless they've recorded that month's salary themselves as
// other income (kind "employment"), which then wins.
import type { Data, OtherIncome } from "./model"

export const SALARY_ID = "salary"
const pad = (n: number) => String(n).padStart(2, "0")

/** The date a salary lands in a month: the payday (or the month's last day), moved back to Friday at a weekend. */
export function payDate(ym: string, payday: number): string {
  const [y, m] = ym.split("-").map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const day = payday >= 1 ? Math.min(Math.floor(payday), last) : last
  const dt = new Date(Date.UTC(y, m - 1, day))
  const wd = dt.getUTCDay()
  if (wd === 6) dt.setUTCDate(dt.getUTCDate() - 1)
  if (wd === 0) dt.setUTCDate(dt.getUTCDate() - 2)
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`
}

export const hasSalary = (d: Data) => (Number(d.profile.salaryPay?.takeHome) || 0) > 0

/** Did they record a salary for this month themselves? */
export const salaryRecorded = (d: Data, ym: string) => d.budget.incomes.some((x) => x.kind === "employment" && x.date.startsWith(ym))

/** The salary expected in a month, as an income line, or null (none set, or already recorded for the month). */
export function salaryIncome(d: Data, ym: string): OtherIncome | null {
  const s = d.profile.salaryPay
  const amount = Math.round((Number(s?.takeHome) || 0) * 100) / 100
  if (!s || amount <= 0 || salaryRecorded(d, ym)) return null
  return { id: `${SALARY_ID}:${ym}`, date: payDate(ym, Number(s.payday) || 0), amount, kind: "employment", desc: "Your salary", setAsideTax: false }
}

export const isSalaryLine = (x: OtherIncome) => x.id.startsWith(SALARY_ID + ":")

export const PAYDAYS: [number, string][] = [[0, "Last working day"], ...Array.from({ length: 31 }, (_, i): [number, string] => [i + 1, ordinal(i + 1)])]
function ordinal(n: number) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"
  return `${n}${s} of the month`
}
