// Sella the owl: KASA.Rx's guide. The daily check-in streak and the "money minute" tips live here.
// Every figure in a tip is one the app already uses elsewhere, checked against GOV.UK
// (the Tax page, the savings guide and the blog). They're a guide, not financial advice.
import type { Tab } from "@/app/ctx"
import { addDays, entryAmt, type Data } from "./model"
import { placeName, shiftTimes, weekStart } from "./shifts"

const DAY = 86_400_000
const dayNo = (ymd: string) => Math.round(new Date(ymd + "T12:00:00Z").getTime() / DAY)

/** Adds today to the check-in days (once), keeping the last 400. */
export function checkIn(days: string[] | undefined, today: string): string[] {
  const list = (days || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  if (list.includes(today)) return list
  return [...list, today].sort().slice(-400)
}

/**
 * The streak: days in a row someone has opened KASA.Rx. Missing one day doesn't break it
 * (locums don't work every day, and nobody should feel punished for a day off);
 * missing two days in a row starts it again.
 */
export function streakOf(days: string[] | undefined, today: string) {
  const set = [...new Set(days || [])].sort()
  const t = dayNo(today)
  let current = 0, best = 0, run = 0, prev: number | null = null
  for (const d of set) {
    const n = dayNo(d)
    if (n > t) continue
    run = prev !== null && n - prev <= 2 ? run + 1 : 1
    prev = n
    best = Math.max(best, run)
  }
  if (prev !== null && t - prev <= 2) current = run
  // This week (Monday first): which days were checked in
  const dow = (new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7
  const week = Array.from({ length: 7 }, (_, i) => {
    const n = t - dow + i
    return { day: "MTWTFSS"[i], on: set.some((d) => dayNo(d) === n), today: n === t, future: n > t }
  })
  return { current, best, week, missedYesterday: prev !== null && prev === t - 2 && !set.some((d) => dayNo(d) === t) }
}

/** Streak lengths Sella celebrates. */
export const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365]

export type Tip = { text: string; tab?: Tab; link?: [string, string] }

/** One short, useful thing a day. Figures are 2026/27 and already used elsewhere in the app. */
export const TIPS: Tip[] = [
  { text: "Self Assessment for the 2025/26 tax year is due online by 31 January 2027. Your Tax page shows what to put aside as you go.", tab: "tax" },
  { text: "With a tax bill of £1,000 or more you’ll usually also make payments on account: two advance payments towards next year, due 31 January and 31 July.", tab: "tax", link: ["GOV.UK", "https://www.gov.uk/understand-self-assessment-bill/payments-on-account"] },
  { text: "Invoice while the work is fresh. Pharmacies can’t pay an invoice they haven’t had, and the clock on your payment terms only starts when it’s sent.", tab: "summary" },
  { text: "A common guide is to keep 3 to 6 months of essential spending in an easy-access account as an emergency fund, before saving for other things.", tab: "budget" },
  { text: "You can save up to £20,000 a year across all your ISAs in 2026/27, and you don’t pay tax on the interest.", tab: "budget", link: ["GOV.UK", "https://www.gov.uk/individual-savings-accounts"] },
  { text: "Aged 18 to 39? A Lifetime ISA lets you pay in up to £4,000 a year and the government adds 25%, up to £1,000. It’s for a first home or for later life.", tab: "budget", link: ["GOV.UK", "https://www.gov.uk/lifetime-isa"] },
  { text: "Driving to work in your own car? HMRC’s flat rate is 55p a mile for the first 10,000 business miles in 2026/27, then 25p. Log your journeys so none are missed.", tab: "log", link: ["GOV.UK", "https://www.gov.uk/simpler-income-tax-simplified-expenses/vehicles-"] },
  { text: "The trading allowance takes £1,000 off your self-employed income instead of your real expenses. Claim whichever is bigger: your Tax page compares them.", tab: "tax" },
  { text: "Keep a photo of each receipt for work costs. Expenses lower your tax bill, but only if you can show what you spent.", tab: "expenses" },
  { text: "The FSCS protects up to £120,000 per person at each UK-authorised bank or building society. Banks in the same group can count as one.", tab: "budget", link: ["Bank of England", "https://www.bankofengland.co.uk/prudential-regulation/authorisations/financial-services-compensation-scheme"] },
  { text: "Basic-rate taxpayers can earn £1,000 of savings interest a year tax-free (£500 at higher rate). That’s the Personal Savings Allowance.", tab: "budget", link: ["GOV.UK", "https://www.gov.uk/apply-tax-free-interest-on-savings"] },
  { text: "Making Tax Digital for Income Tax starts from 6 April 2027 for self-employed income over £30,000 in 2025/26 (from April 2026 if it was over £50,000 in 2024/25).", link: ["GOV.UK", "https://www.gov.uk/guidance/check-if-youre-eligible-for-making-tax-digital-for-income-tax"] },
  { text: "Pay yourself like a salary: when an invoice is paid, move the tax share out first, then your bills, then what’s left for saving and spending.", tab: "budget" },
  { text: "If a pharmacy often pays late, invoice them promptly and send a polite reminder the day it’s due. Your Pharmacies page shows who pays slowest.", tab: "clients" },
  { text: "Self-employed work doesn’t come with a workplace pension, so any pension is yours to build. Your Financial hub suggests an amount for your saving style.", tab: "budget" },
  { text: "Check your monthly subscriptions once in a while. Small regular payments add up over a year.", tab: "budget" },
  { text: "Rates on savings accounts change often. Compare them on an independent table before you move money, and check any conditions.", tab: "budget" },
  { text: "Write down what you pay each month. It’s the first step to a plan, and the Financial hub builds the split around it.", tab: "budget" },
]

/** The tip for a given day: everyone sees the same one, and it changes at midnight. */
export const tipFor = (today: string) => TIPS[((dayNo(today) % TIPS.length) + TIPS.length) % TIPS.length]

/* ---------- end of shift and the Monday wrap-up ---------- */

const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`

/**
 * A shift that finished today with no services logged for that day yet: Sella asks how it went
 * while it's fresh. Hours from the shift itself (and mileage) don't count as services.
 */
export function shiftJustDone(d: Data, now = new Date()) {
  const t = ymd(now)
  const done = d.shifts
    .filter((s) => { const { end } = shiftTimes(s); return end <= now && ymd(end) === t })
    .sort((a, b) => shiftTimes(b).end.getTime() - shiftTimes(a).end.getTime())[0]
  if (!done) return null
  const logged = d.entries.some((e) => e.date === done.date && !e.hours && !e.journeyId && e.id !== done.entryId)
  return logged ? null : { shift: done, place: placeName(d, done) }
}

/**
 * The most recent booked shift that has finished in the last 3 days and hasn't been answered yet:
 * not added to the log and not marked cancelled. Sella asks "did you work it?".
 */
export function shiftToConfirm(d: Data, now = new Date()) {
  const from = addDays(ymd(now), -2)
  const s = d.shifts
    .filter((x) => !x.entryId && !x.cancelled && x.date >= from && shiftTimes(x).end <= now)
    .sort((a, b) => shiftTimes(b).end.getTime() - shiftTimes(a).end.getTime())[0]
  return s ? { shift: s, place: placeName(d, s), today: shiftTimes(s).end.toDateString() === now.toDateString() } : null
}

/** Last week (Monday to Sunday) in numbers, plus what's still owed today. Null if nothing happened. */
export function weekWrap(d: Data, today: string) {
  const to = addDays(weekStart(today), -1), from = addDays(to, -6)
  const inWeek = (x?: string | null) => !!x && x.slice(0, 10) >= from && x.slice(0, 10) <= to
  const earned = d.entries.filter((e) => inWeek(e.date)).reduce((a, e) => a + entryAmt(e), 0)
  const invoiced = d.invoices.filter((i) => inWeek(i.issued)).reduce((a, i) => a + i.total, 0)
  const paidIn = d.invoices.filter((i) => i.status === "paid" && inWeek(i.paidDate)).reduce((a, i) => a + i.total, 0)
  const owed = d.invoices.filter((i) => i.status !== "paid").reduce((a, i) => a + i.total, 0)
  if (!earned && !invoiced && !paidIn) return null
  return { from, to, earned, invoiced, paidIn, owed }
}
