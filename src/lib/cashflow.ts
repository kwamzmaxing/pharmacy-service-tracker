// Cash flow forecast: money expected in and out over the next few weeks, from what's already in KASA.Rx.
// In: unpaid invoices (on the date each pharmacy usually pays, or the due date), work logged but not yet
// invoiced, booked shifts (invoiced on the day, paid on your terms) and other income dated ahead.
// Out: monthly outgoings and the average of recent work costs, spread evenly, and Self Assessment
// payments on 31 January and 31 July. An estimate to plan with, not a bank balance.
import { addDays, daysBetween, dueDate, entryAmt, fmtDate, parseISO, today, type Data } from "./model"
import { expectedPayment, payerRecords } from "./finance"
import { shiftPay } from "./shifts"
import { upcomingPayments } from "./taxPlan"
import { salaryIncome } from "./salary"

export type FlowKind = "invoice" | "logged" | "shift" | "salary" | "income" | "outgoings" | "costs" | "hmrc"
export type FlowItem = { date: string; amount: number; kind: FlowKind; label: string; note?: string }
export type FlowWeek = { from: string; to: string; in: number; out: number; items: FlowItem[]; balance: number }
export type Forecast = {
  from: string; to: string
  /** The figure the balance line starts from (what they told us, or a statement balance, or nothing). */
  start: number
  startKnown: boolean
  weeks: FlowWeek[]
  totalIn: number; totalOut: number
  /** The lowest point the balance reaches, and the week it happens. */
  low: { balance: number; week: number }
  /** Overdue invoices: not counted, because there's no telling when they'll arrive. */
  overdue: { count: number; total: number }
  hmrc: FlowItem[]
}

const nextYm = (ym: string) => { const [y, m] = ym.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}` }
const r2 = (n: number) => Math.round(n * 100) / 100
const n = (x: unknown) => Number(x) || 0
const sumOf = (xs: number[]) => xs.reduce((a, x) => a + x, 0)

/** Days from invoice to payment for a pharmacy: its own record when it has paid twice, otherwise null. */
function usualDays(d: Data, clientId?: string) {
  if (!clientId) return null
  const r = payerRecords(d).find((x) => x.clientId === clientId)
  return r && r.paid >= 2 && r.avgDaysToPay !== null ? r.avgDaysToPay : null
}
/** When money for work invoiced on `issued` should arrive. */
function paidOn(d: Data, issued: string, clientId?: string) {
  const days = usualDays(d, clientId)
  return days !== null ? addDays(issued, days) : dueDate(issued, d.profile.terms)
}
const clientName = (d: Data, id?: string, place?: string) => (id && d.clients.find((c) => c.id === id)?.name) || place || "a pharmacy"

/** Every expected movement of money between `from` and `to` (inclusive). */
export function flowItems(d: Data, from = today(), to = addDays(from, 7 * 13 - 1)): { items: FlowItem[]; overdue: Forecast["overdue"] } {
  const items: FlowItem[] = []
  const inRange = (x: string) => x >= from && x <= to
  // Unpaid invoices
  let odCount = 0, odTotal = 0
  for (const inv of d.invoices) {
    if (inv.status === "paid") continue
    if (inv.due < from) { odCount++; odTotal += n(inv.total); continue }
    const e = expectedPayment(d, inv)
    const date = e.date < from ? from : e.date
    if (inRange(date)) items.push({ date, amount: r2(n(inv.total)), kind: "invoice", label: `Invoice ${inv.number}, ${clientName(d, inv.clientId, inv.to.name)}`, note: e.basis === "history" ? "When they usually pay" : `Due ${fmtDate(inv.due)}` })
  }
  // Work logged but not invoiced yet: invoiced today, paid on your terms (grouped by pharmacy)
  const byClient = new Map<string, number>()
  for (const e of d.entries) if (!e.invoiced && e.date <= from) byClient.set(e.clientId || "", (byClient.get(e.clientId || "") || 0) + entryAmt(e))
  for (const [cid, amt] of byClient) {
    if (amt <= 0) continue
    const date = paidOn(d, from, cid || undefined)
    if (inRange(date)) items.push({ date, amount: r2(amt), kind: "logged", label: `Work logged for ${clientName(d, cid || undefined)}, not invoiced yet`, note: "If you invoice it today" })
  }
  // Booked shifts: invoiced on the day, paid on your terms
  for (const s of d.shifts) {
    if (s.entryId || s.cancelled || s.date < from) continue
    const pay = shiftPay(s)
    if (pay <= 0) continue
    const date = paidOn(d, s.date, s.clientId)
    if (inRange(date)) items.push({ date, amount: r2(pay), kind: "shift", label: `Shift on ${fmtDate(s.date)}, ${clientName(d, s.clientId, s.place)}`, note: "If you invoice it on the day" })
  }
  // Other income dated ahead
  // Salary on each payday in the window, from Your salary (unless they've recorded that month's already)
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = nextYm(ym)) {
    const sal = salaryIncome(d, ym)
    if (sal && sal.date > from && inRange(sal.date)) items.push({ date: sal.date, amount: sal.amount, kind: "salary", label: "Your salary", note: "Take-home pay" })
  }
  for (const x of d.budget.incomes) if (x.date > from && inRange(x.date) && n(x.amount) > 0) items.push({ date: x.date, amount: r2(n(x.amount)), kind: "income", label: x.desc || "Other income" })
  // Monthly outgoings and recent work costs, spread evenly over the days
  const monthly = sumOf(d.budget.outgoings.map((o) => n(o.amount)))
  const last90 = addDays(from, -90)
  const costs = sumOf(d.expenses.filter((x) => x.date > last90 && x.date <= from).map((x) => n(x.amount))) / 3
  const days = daysBetween(from, to) + 1
  for (let i = 0; i < days; i += 7) {
    const date = addDays(from, i), len = Math.min(7, days - i)
    if (monthly > 0) items.push({ date, amount: -r2((monthly * 12 / 365) * len), kind: "outgoings", label: "Your monthly outgoings", note: "Spread evenly across the month" })
    if (costs > 0) items.push({ date, amount: -r2((costs * 12 / 365) * len), kind: "costs", label: "Work costs", note: "Your average over the last 3 months" })
  }
  // Self Assessment payments
  for (const p of upcomingPayments(d, from).payments) {
    if (!inRange(p.date) || p.amount <= 0.005) continue
    items.push({ date: p.date, amount: -r2(p.amount), kind: "hmrc", label: "HMRC Self Assessment", note: p.estimate ? "Estimate from this year so far" : p.parts.map((x) => (x.kind === "balancing" ? `balance for ${x.year}` : `payment on account for ${x.year}`)).join(" and ") })
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)
  return { items, overdue: { count: odCount, total: r2(odTotal) } }
}

/** Week by week over `weeks` weeks from `from`, with a running balance from `start`. */
export function forecast(d: Data, opts: { from?: string; weeks?: number; start?: number | null } = {}): Forecast {
  const from = opts.from || today(), w = opts.weeks || 13
  const to = addDays(from, 7 * w - 1)
  const { items, overdue } = flowItems(d, from, to)
  const startKnown = typeof opts.start === "number"
  let bal = startKnown ? (opts.start as number) : 0
  const weeks: FlowWeek[] = []
  let low = { balance: bal, week: -1 }
  for (let i = 0; i < w; i++) {
    const a = addDays(from, i * 7), b = addDays(a, 6)
    const mine = items.filter((x) => x.date >= a && x.date <= b)
    const inn = r2(sumOf(mine.filter((x) => x.amount > 0).map((x) => x.amount)))
    const out = r2(-sumOf(mine.filter((x) => x.amount < 0).map((x) => x.amount)))
    bal = r2(bal + inn - out)
    weeks.push({ from: a, to: b, in: inn, out, items: mine, balance: bal })
    if (bal < low.balance) low = { balance: bal, week: i }
  }
  return {
    from, to, start: startKnown ? (opts.start as number) : 0, startKnown, weeks,
    totalIn: r2(sumOf(weeks.map((x) => x.in))), totalOut: r2(sumOf(weeks.map((x) => x.out))),
    low, overdue, hmrc: items.filter((x) => x.kind === "hmrc"),
  }
}

/** "8 Dec" style label for a week's first day. */
export const weekLabel = (iso: string) => parseISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
