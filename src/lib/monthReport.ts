// A month in review: what was earned, invoiced and paid, what went out, what was saved and put aside for
// tax, compared with the month before. Everything comes from the user's own records; nothing is estimated
// except where it says so.
import { addDays, entryAmt, today, type Data } from "./model"
import { salaryIncome } from "./salary"

const r2 = (n: number) => Math.round(n * 100) / 100
const sumOf = (xs: number[]) => r2(xs.reduce((a, b) => a + (Number(b) || 0), 0))
export const ymBefore = (ym: string, n = 1) => { const [y, m] = ym.split("-").map(Number), i = y * 12 + (m - 1) - n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}` }
const lastDay = (ym: string) => addDays(`${ymBefore(ym, -1)}-01`, -1)

export type MonthFigures = {
  ym: string
  earned: number; shifts: number; cancelled: number
  invoiced: number; paidIn: number; paidCount: number; avgDaysToPay: number | null
  overdueAtEnd: { count: number; total: number }
  expenses: number
  bank: { in: number; out: number } | null
  saved: number; taxAside: number; taxPaid: number
  /** Money in from their records: salary (recorded, or their take-home on payday) and other income they've added. */
  salary: number; otherIncome: number
}
/**
 * Money into their bank account against what KASA.Rx knows came in: invoices paid, salary and other income.
 * The difference is money in their bank that isn't in their records (refunds, money from family, income not added
 * yet), or money recorded that went into an account they haven't uploaded. Null without a statement for the month.
 */
export function moneyInCheck(f: MonthFigures) {
  if (!f.bank) return null
  const recorded = r2(f.paidIn + f.salary + f.otherIncome)
  return { bank: f.bank.in, invoices: f.paidIn, salary: f.salary, other: f.otherIncome, recorded, diff: r2(f.bank.in - recorded) }
}
export function monthFigures(d: Data, ym: string): MonthFigures {
  const inM = (date?: string | null) => !!date && date.startsWith(ym)
  const end = lastDay(ym)
  const paid = d.invoices.filter((i) => i.status === "paid" && inM(i.paidDate))
  const days = paid.map((i) => (Date.parse(i.paidDate!) - Date.parse(i.issued)) / 864e5).filter((x) => Number.isFinite(x) && x >= 0)
  const od = d.invoices.filter((i) => i.issued <= end && i.due < end && (i.status !== "paid" || (i.paidDate || "") > end))
  const bm = d.budget.bank?.months[ym]
  return {
    ym,
    earned: sumOf(d.entries.filter((e) => inM(e.date)).map(entryAmt)),
    shifts: d.shifts.filter((s) => inM(s.date) && !s.cancelled).length,
    cancelled: d.shifts.filter((s) => inM(s.date) && s.cancelled).length,
    invoiced: sumOf(d.invoices.filter((i) => inM(i.issued)).map((i) => i.total)),
    paidIn: sumOf(paid.map((i) => i.total)), paidCount: paid.length,
    avgDaysToPay: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    overdueAtEnd: { count: od.length, total: sumOf(od.map((i) => i.total)) },
    expenses: sumOf(d.expenses.filter((x) => inM(x.date)).map((x) => x.amount)),
    bank: bm ? { in: bm.in, out: bm.out } : null,
    saved: sumOf(d.budget.goals.flatMap((g) => (g.history || []).filter((h) => h.ym === ym).map((h) => h.amount))),
    taxAside: sumOf(d.budget.taxPot.filter((m) => inM(m.date) && m.kind === "in").map((m) => m.amount)),
    taxPaid: sumOf(d.budget.taxPot.filter((m) => inM(m.date) && m.kind === "paid").map((m) => -m.amount)),
    salary: r2(sumOf(d.budget.incomes.filter((x) => x.kind === "employment" && inM(x.date)).map((x) => x.amount)) + (() => { const s = salaryIncome(d, ym); if (!s) return 0; const said = d.budget.plans[ym]?.received?.["inc:" + s.id]; return said ?? (s.date <= end && s.date <= today()) ? s.amount : 0 })()),
    otherIncome: sumOf(d.budget.incomes.filter((x) => x.kind !== "employment" && inM(x.date)).map((x) => x.amount)),
  }
}
/** Plain-English changes on the month before, for the figures that moved by at least 10% (and £50). */
export function monthChanges(cur: MonthFigures, prev: MonthFigures): { text: string; good: boolean }[] {
  const out: { text: string; good: boolean }[] = []
  const pct = (a: number, b: number) => Math.round((a / b - 1) * 100)
  const cmp = (label: string, a: number, b: number, upIsGood: boolean) => {
    if (b <= 0 || Math.abs(a - b) < 50 || Math.abs(a / b - 1) < 0.1) return
    const p = pct(a, b)
    out.push({ text: `${label} ${p > 0 ? "up" : "down"} ${Math.abs(p)}% on the month before`, good: (p > 0) === upIsGood })
  }
  cmp("Earned", cur.earned, prev.earned, true)
  cmp("Invoices paid to you", cur.paidIn, prev.paidIn, true)
  if (cur.bank && prev.bank) cmp("Money out of your account", cur.bank.out, prev.bank.out, false)
  cmp("Saved towards goals", cur.saved, prev.saved, true)
  return out
}
