// Ranges and comparisons for the earnings chart on Invoices: the last 3, 6 or 12 months, or this tax year
// so far, each against the period before (for the tax year: the same months of the last tax year).
import { monthlyFrom, type Data, type MonthPoint } from "./model"

export type EarnRange = "3" | "6" | "12" | "taxyear"
export const EARN_RANGES: [EarnRange, string][] = [["3", "3 months"], ["6", "6 months"], ["12", "12 months"], ["taxyear", "This tax year"]]

export function earnings(d: Data, range: EarnRange, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth()
  let start: number, n: number
  if (range === "taxyear") {
    // The tax year starts on 6 April: before that (1–5 April too) it's still last year's
    const startYear = m > 3 || (m === 3 && now.getDate() >= 6) ? y : y - 1
    start = (startYear - y) * 12 + 3
    n = m - start + 1
  } else { n = Number(range); start = m - n + 1 }
  const points = monthlyFrom(d, y, start, n)
  const prev = monthlyFrom(d, y, range === "taxyear" ? start - 12 : start - n, n)
  const total = (ps: MonthPoint[], k: "logged" | "paid") => Math.round(ps.reduce((a, p) => a + p[k], 0) * 100) / 100
  const logged = total(points, "logged"), paid = total(points, "paid"), prevLogged = total(prev, "logged"), prevPaid = total(prev, "paid")
  const change = (a: number, b: number) => (b > 0 ? (a - b) / b : null)
  const label = (ps: MonthPoint[]) => `${monthName(ps[0].ym)} to ${monthName(ps[ps.length - 1].ym)}`
  return { points, prev, logged, paid, prevLogged, prevPaid, loggedChange: change(logged, prevLogged), paidChange: change(paid, prevPaid), label: label(points), prevLabel: label(prev) }
}
const monthName = (ym: string) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) }
