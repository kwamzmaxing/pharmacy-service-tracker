// A monthly earnings target on My shifts: what's done, what's booked and what's still to book, with a rough
// count of shifts like their usual ones that would close the gap. Earnings before tax and expenses.
import { entryAmt, isoOf, today, unitOf, type Data } from "./model"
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
