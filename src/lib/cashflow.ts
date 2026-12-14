// Cash flow forecast: money expected in and out over the next few weeks, from what's already in KASA.Rx.
// In: unpaid invoices (on the date each pharmacy usually pays, or the due date), work logged but not yet
// invoiced, booked shifts (invoiced on the day, paid on your terms) and other income dated ahead.
// Out: monthly outgoings and the average of recent work costs, spread evenly, and Self Assessment
// payments on 31 January and 31 July. An estimate to plan with, not a bank balance.
import { addDays, daysBetween, dueDate, entryAmt, fmtDate, money, parseISO, today, type Data } from "./model"
import { expectedPayment, payerRecords } from "./finance"
import { shiftPay } from "./shifts"
import { upcomingPayments } from "./taxPlan"
import { salaryIncome } from "./salary"

export type FlowKind = "invoice" | "logged" | "shift" | "salary" | "income" | "outgoings" | "costs" | "hmrc"
export type FlowItem = { date: string; amount: number; kind: FlowKind; label: string; note?: string; /** Spread evenly over this many days from `date` (outgoings). */ spread?: number }
/**
 * What-ifs: every payment from a pharmacy `delay` days later than expected, a share of booked shifts
 * cancelled, and whether overdue invoices are paid within two weeks ("soon") or not at all in the window.
 */
export type Scenario = { delay: number; cancel: number; overdue: "none" | "soon" }
export type FlowWeek = { from: string; to: string; in: number; out: number; items: FlowItem[]; balance: number; /** The lowest the balance gets on any day that week. */ low: number }
export type Forecast = {
  from: string; to: string
  /** The figure the balance line starts from (what they told us, or a statement balance, or nothing). */
  start: number
  startKnown: boolean
  weeks: FlowWeek[]
  totalIn: number; totalOut: number
  /** The lowest point the balance reaches on any day, the day, and its week. */
  low: { balance: number; week: number; date: string }
  /** The balance at the end of each day. */
  days: { date: string; balance: number }[]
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
export function flowItems(d: Data, from = today(), to = addDays(from, 7 * 13 - 1), sc: Scenario = EXPECTED): { items: FlowItem[]; overdue: Forecast["overdue"] } {
  const items: FlowItem[] = []
  const late = (date: string) => (sc.delay > 0 ? addDays(date, sc.delay) : date)
  const lateNote = sc.delay > 0 ? ` + ${sc.delay} days late` : ""
  const inRange = (x: string) => x >= from && x <= to
  // Unpaid invoices
  let odCount = 0, odTotal = 0
  for (const inv of d.invoices) {
    if (inv.status === "paid") continue
    if (inv.due < from) {
      odCount++; odTotal += n(inv.total)
      if (sc.overdue === "soon") items.push({ date: addDays(from, 14), amount: r2(n(inv.total)), kind: "invoice", label: `Invoice ${inv.number}, ${clientName(d, inv.clientId, inv.to.name)}`, note: "Overdue: if it’s paid within 2 weeks" })
      continue
    }
    const e = expectedPayment(d, inv)
    const date = late(e.date < from ? from : e.date)
    if (inRange(date)) items.push({ date, amount: r2(n(inv.total)), kind: "invoice", label: `Invoice ${inv.number}, ${clientName(d, inv.clientId, inv.to.name)}`, note: (e.basis === "history" ? "When they usually pay" : `Due ${fmtDate(inv.due)}`) + lateNote })
  }
  // Work logged but not invoiced yet: invoiced today, paid on your terms (grouped by pharmacy)
  const byClient = new Map<string, number>()
  for (const e of d.entries) if (!e.invoiced && e.date <= from) byClient.set(e.clientId || "", (byClient.get(e.clientId || "") || 0) + entryAmt(e))
  for (const [cid, amt] of byClient) {
    if (amt <= 0) continue
    const date = late(paidOn(d, from, cid || undefined))
    if (inRange(date)) items.push({ date, amount: r2(amt), kind: "logged", label: `Work logged for ${clientName(d, cid || undefined)}, not invoiced yet`, note: "If you invoice it today" + lateNote })
  }
  // Booked shifts: invoiced on the day, paid on your terms
  for (const s of d.shifts) {
    if (s.entryId || s.cancelled || s.date < from) continue
    const pay = shiftPay(s) * (1 - Math.min(1, Math.max(0, sc.cancel)))
    if (pay <= 0.005) continue
    const date = late(paidOn(d, s.date, s.clientId))
    if (inRange(date)) items.push({ date, amount: r2(pay), kind: "shift", label: `Shift on ${fmtDate(s.date)}, ${clientName(d, s.clientId, s.place)}`, note: (sc.cancel > 0 ? `${money(shiftPay(s))} less ${Math.round(sc.cancel * 100)}% for cancellations` : "If you invoice it on the day") + lateNote })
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
    if (monthly > 0) items.push({ date, amount: -r2((monthly * 12 / 365) * len), kind: "outgoings", label: "Your monthly outgoings", note: "Spread evenly across the month", spread: len })
    if (costs > 0) items.push({ date, amount: -r2((costs * 12 / 365) * len), kind: "costs", label: "Work costs", note: "Your average over the last 3 months", spread: len })
  }
  // Self Assessment payments
  for (const p of upcomingPayments(d, from).payments) {
    if (!inRange(p.date) || p.amount <= 0.005) continue
    items.push({ date: p.date, amount: -r2(p.amount), kind: "hmrc", label: "HMRC Self Assessment", note: p.estimate ? "Estimate from this year so far" : p.parts.map((x) => (x.kind === "balancing" ? `balance for ${x.year}` : `payment on account for ${x.year}`)).join(" and ") })
  }
  items.sort((a, b) => a.date.localeCompare(b.date) || b.amount - a.amount)
  return { items, overdue: { count: odCount, total: r2(odTotal) } }
}

/** Week by week over `weeks` weeks from `from`, with a running balance from `start`, worked out day by day. */
export function forecast(d: Data, opts: { from?: string; weeks?: number; start?: number | null; scenario?: Scenario } = {}): Forecast {
  const from = opts.from || today(), w = opts.weeks || 13
  const to = addDays(from, 7 * w - 1)
  const { items, overdue } = flowItems(d, from, to, opts.scenario)
  const startKnown = typeof opts.start === "number"
  const start = startKnown ? (opts.start as number) : 0
  // Day by day, so a dip between two payments isn't hidden inside a week
  const total = 7 * w
  const delta = new Array<number>(total).fill(0)
  for (const x of items) {
    const at = daysBetween(from, x.date)
    if (at < 0 || at >= total) continue
    const span = Math.max(1, x.spread || 1)
    for (let k = 0; k < span && at + k < total; k++) delta[at + k] += x.amount / span
  }
  const days: Forecast["days"] = []
  let bal = start
  let low = { balance: start, week: -1, date: from }
  for (let i = 0; i < total; i++) {
    bal += delta[i]
    const date = addDays(from, i)
    days.push({ date, balance: r2(bal) })
    if (bal < low.balance - 0.004) low = { balance: r2(bal), week: Math.floor(i / 7), date }
  }
  const weeks: FlowWeek[] = []
  for (let i = 0; i < w; i++) {
    const a = addDays(from, i * 7), b = addDays(a, 6)
    const mine = items.filter((x) => x.date >= a && x.date <= b)
    const inn = r2(sumOf(mine.filter((x) => x.amount > 0).map((x) => x.amount)))
    const out = r2(-sumOf(mine.filter((x) => x.amount < 0).map((x) => x.amount)))
    const span = days.slice(i * 7, i * 7 + 7)
    weeks.push({ from: a, to: b, in: inn, out, items: mine, balance: span[span.length - 1].balance, low: Math.min(...span.map((x) => x.balance)) })
  }
  return {
    from, to, start, startKnown, weeks, days,
    totalIn: r2(sumOf(weeks.map((x) => x.in))), totalOut: r2(sumOf(weeks.map((x) => x.out))),
    low, overdue, hmrc: items.filter((x) => x.kind === "hmrc"),
  }
}

/* ---------- what-ifs ---------- */
export const EXPECTED: Scenario = { delay: 0, cancel: 0, overdue: "none" }
/** Share of shifts in the last 6 months that were cancelled. */
export function cancelRate(d: Data, on = today()) {
  const since = addDays(on, -183)
  const past = d.shifts.filter((s) => s.date >= since && s.date <= on)
  return past.length >= 4 ? past.filter((s) => s.cancelled).length / past.length : 0
}
/** The latest a pharmacy has paid after the due date in the last year (days), from paid invoices. */
export function worstLate(d: Data, on = today()) {
  const since = addDays(on, -365)
  const lates = d.invoices.filter((i) => i.status === "paid" && i.paidDate && i.paidDate >= since).map((i) => daysBetween(i.due, i.paidDate!))
  return lates.length ? Math.max(0, ...lates) : 0
}
/** Best case, expected and worst case, from their own history where there is one. */
export function scenarios(d: Data, on = today()): Record<"best" | "expected" | "worst", Scenario> {
  const rate = cancelRate(d, on)
  return {
    best: { delay: 0, cancel: 0, overdue: "soon" },
    expected: { delay: 0, cancel: Math.round(rate * 100) / 100, overdue: "none" },
    worst: { delay: Math.min(60, Math.max(14, worstLate(d, on))), cancel: Math.min(0.5, Math.max(0.2, Math.round(rate * 2 * 100) / 100)), overdue: "none" },
  }
}

/**
 * Below the reserve they want to keep: when it first happens, how far below it gets, and how many extra shifts
 * at `shiftPay` (paid on their usual terms) would cover it, worked by when.
 */
export function shortfall(d: Data, f: Forecast, reserve: number, shiftPay: number | null) {
  if (!f.startKnown) return null
  const first = f.days.find((x) => x.balance < reserve - 0.005)
  if (!first) return null
  const short = r2(reserve - f.low.balance)
  const terms = daysBetween(f.low.date, dueDate(f.low.date, d.profile.terms))
  const workBy = addDays(f.low.date, -Math.max(0, terms))
  const shifts = shiftPay && shiftPay > 0 ? Math.ceil(short / shiftPay - 1e-9) : null
  return { from: first.date, low: f.low, short, shifts, workBy: workBy >= f.from ? workBy : null }
}

/** "8 Dec" style label for a week's first day. */
export const weekLabel = (iso: string) => parseISO(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
