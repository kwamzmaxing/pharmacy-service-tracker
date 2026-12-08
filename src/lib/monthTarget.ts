// A monthly earnings target on My shifts: what's done, what's booked and what's still to book, with a rough
// count of shifts like their usual ones that would close the gap. Earnings before tax and expenses.
import { entryAmt, isoOf, taxSummary, today, unitOf, type Data } from "./model"
import { goalPlanned } from "./budget"
import { yearBill } from "./taxPlan"
import { shiftHours, shiftPay, shiftTimes } from "./shifts"

const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
const pence = (n: number) => Math.round(n * 100) / 100

/** Their usual shift: the median pay and paid hours of shifts worked in the last 90 days. */
export function usualShift(d: Data, now = new Date()) {
  const on = isoOf(now).slice(0, 10)
  const from = isoOf(new Date(now.getTime() - 90 * 864e5)).slice(0, 10)
  const done = d.shifts.filter((s) => !s.cancelled && s.date >= from && s.date <= on && shiftTimes(s).end <= now && shiftPay(s) > 0 && shiftHours(s) > 0)
  if (!done.length) return null
  const pay = pence(median(done.map(shiftPay))), hours = Math.round(median(done.map(shiftHours)) * 10) / 10
  return { pay, hours, perHour: hours > 0 ? pence(pay / hours) : 0, count: done.length }
}

export function monthProgress(d: Data, target: number, ym = today().slice(0, 7), now = new Date()) {
  // Done: what's in the log for the month (not mileage, which pays back travel costs) plus worked shifts not logged yet
  const svc = new Map(d.services.map((s) => [s.id, s]))
  const logged = d.entries.filter((e) => e.date.startsWith(ym) && !e.journeyId && unitOf(svc.get(e.serviceId)) !== "mile")
    .reduce((a, e) => a + entryAmt(e), 0)
  const inMonth = d.shifts.filter((s) => s.date.startsWith(ym) && !s.cancelled && !s.entryId)
  const worked = inMonth.filter((s) => shiftTimes(s).end <= now)
  const ahead = inMonth.filter((s) => shiftTimes(s).end > now)
  const completed = pence(logged + worked.reduce((a, s) => a + shiftPay(s), 0))
  const booked = pence(ahead.reduce((a, s) => a + shiftPay(s), 0))
  const remaining = pence(Math.max(0, target - completed - booked))
  const usual = usualShift(d, now)
  const shiftsNeeded = usual && remaining > 0 ? Math.ceil(remaining / usual.pay - 1e-9) : remaining > 0 ? null : 0
  return { target, completed, booked, bookedCount: ahead.length, remaining, usual, shiftsNeeded, reached: completed >= target && target > 0 }
}

/**
 * A suggested monthly target from the Financial hub and Tax: what they pay each month (their list, or the
 * essentials and debt figures), what their savings goals need, and their business costs so far this tax year
 * as a monthly average, grossed up for the share of a full year's earnings that goes on tax at this year's pace. Null when the hub
 * has nothing to go on. Before any spending money, so it's a floor rather than a goal.
 */
export function suggestedTarget(d: Data, ym = today().slice(0, 7)) {
  const b = d.budget
  const num = (v: unknown) => Math.max(0, Number(v) || 0)
  const bills = b.outgoings.length ? b.outgoings.reduce((a, o) => a + num(o.amount), 0) : num(b.essentials) + num(b.debt)
  const goals = (b.goals || []).reduce((a, g) => a + goalPlanned(g, ym), 0)
  if (bills + goals <= 0) return null
  const t = taxSummary(d)
  const months = Math.max(1, t.elapsed * 12)
  const business = t.expenses / months
  // The share of a full year's earnings that goes on tax, NI and student loan, at this year's pace (as on the Tax page)
  const bill = yearBill(d, today())
  const yearIncome = bill.projected ? t.income / t.elapsed : t.income
  const taxShare = yearIncome > 0 ? Math.min(0.6, Math.max(0, (bill.taxNi + bill.studentLoan) / yearIncome)) : null
  const need = bills + goals + business
  const target = Math.ceil(need / (1 - (taxShare ?? 0)) / 50) * 50
  return { target, bills: pence(bills), goals: pence(goals), business: pence(business), taxShare, fromList: b.outgoings.length > 0 }
}
