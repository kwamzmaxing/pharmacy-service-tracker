// Budget maths for the Accounting tab: money in, the tax to put aside, and the suggested split.
// Everything here is plain arithmetic on the person's own figures, so it runs offline and costs nothing.
import { expectedPayment } from "./finance"
import { shiftHours as shiftHoursOf, shiftPay } from "./shifts"
import { hasSalary, salaryIncome } from "./salary"
import { isoOf, receivedIn, mileageRates, unitOf, money, studentLoanOnProfit, yearTax, taxSummary, pensionGross, monthLabel, today, type Invoice, type Budget, type BudgetBasis, type Data, type IncomeKind, type Pot, type PotKind, type SaverStyle, type OutCat, type OtherIncome, type MonthPlan, type SavingsGoal, type Debt, blankPlan } from "./model"

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
const num = (v: unknown) => Math.max(0, Number(v) || 0)

/* ---------- labels ---------- */
export const STYLES: [SaverStyle, string, string][] = [
  ["heavy", "Heavy saver", "Most of what’s left goes to savings, investing and your pension."],
  ["balanced", "Balanced", "Roughly half of what’s left to enjoy, half put to work."],
  ["light", "Light saver", "A safety net first, then most of it is yours to spend."],
  ["debt", "Paying off debt", "Clear debts faster while keeping a small safety net."],
]
export const INCOME_KINDS: [IncomeKind, string, boolean][] = [
  // [kind, label, set tax aside by default]
  ["selfemployed", "Other self-employed work", true],
  ["employment", "Salary (tax already taken)", false],
  ["rental", "Rental income", true],
  ["investment", "Interest or dividends", false],
  ["benefits", "Benefits", false],
  ["gift", "Gift or transfer", false],
  ["other", "Other", false],
]
export const incomeKindName = (k: IncomeKind) => INCOME_KINDS.find((x) => x[0] === k)?.[1] ?? "Other"
export const BASES: [BudgetBasis, string][] = [["month", "This month"], ["next", "Next month"], ["last", "Last month"], ["avg3", "3-month average"], ["own", "My own figure"]]

/** Each kind of pot keeps the same colour slot everywhere, so the tax pot is always the same colour. */
export const KIND_COLOR: Record<Exclude<PotKind, "custom">, number> = {
  tax: 0, essentials: 1, savings: 2, emergency: 3, debt: 4, invest: 5, business: 6, spending: 7,
}
export const MAX_POTS = 8

/* ---------- money in ---------- */
const ymOf = (iso: string) => iso.slice(0, 7)
function monthShift(ym: string, n: number) {
  const [y, m] = ym.split("-").map(Number)
  return isoOf(new Date(y, m - 1 + n, 1)).slice(0, 7)
}
export type MoneyIn = {
  label: string
  /** Total money in, per month. */
  total: number
  invoices: number
  other: number
  /** Self-employed income: invoices plus other self-employed work (income tax and Class 4 NI). */
  trading: number
  /** Rental income (income tax only). */
  property: number
  /** Other income marked "put tax aside" (income tax only). */
  extra: number
  /** Business costs (from the Expenses tab) over the same period, per month. */
  business: number
}
/** Kinds of other income that the Tax tab counts automatically. */
export const TAX_TAB_KINDS: IncomeKind[] = ["selfemployed", "rental"]
/* ---------- month plans: money that's expected (and, for this month, what's arrived) ---------- */
export type ExpectedInvoice = { inv: Invoice; date: string; basis: "history" | "terms"; overdue: boolean; on: boolean }
export type ExpectedIncome = { inc: OtherIncome; on: boolean; /** From the month before, offered again. */ again: boolean; /** Dated on or before today, or ticked as paid (they can say it hasn't come yet). */ arrived: boolean }
export type MonthPlanView = {
  ym: string; label: string; current: boolean; plan: MonthPlan
  /** Unpaid invoices expected this month (or overdue), each tickable. */
  invoices: ExpectedInvoice[]
  /** Invoices already paid during the month: always counted. */
  paid: Invoice[]
  incomes: ExpectedIncome[]
  shifts: { count: number; pay: number }
  /** Money in the plan counts: arrived so far, and still to come. */
  arrived: number; expected: number
}
export const nextYmOf = (now = today()) => monthShift(ymOf(now), 1)
export const hasPlan = (d: Data, ym: string) => !!d.budget.plans[ym]

/** A month's plan: what's expected, what's ticked, and what's arrived so far. */
export function monthPlan(d: Data, ym: string, now = today()): MonthPlanView {
  const b = d.budget
  const plan = b.plans[ym] || blankPlan()
  const current = ym === ymOf(now)
  const pk = (k: string, dflt: boolean) => plan.picks[k] ?? dflt
  const invoices = d.invoices.filter((i) => i.status !== "paid").map((inv) => {
    const e = expectedPayment(d, inv)
    const overdue = inv.due < now
    const inMonth = ymOf(e.date) === ym || (current && e.date < now && !overdue)
    return { inv, date: e.date, basis: e.basis, overdue, on: pk(inv.id, inMonth && !overdue), show: inMonth || overdue }
  }).filter((x) => x.show).map(({ show: _show, ...x }) => x).sort((a, c) => a.date.localeCompare(c.date))
  const paid = d.invoices.filter((i) => i.status === "paid" && i.paidDate && ymOf(i.paidDate) === ym)
  const booked = d.shifts.filter((x) => x.date.startsWith(ym))
  // Other income: anything dated this month counts; the month before's is offered again (salary and
  // benefits ticked), unless the same kind of income has already been added for this month
  const prev = monthShift(ym, -1)
  // Their salary, from Your salary, unless they've recorded this month's themselves
  const sal = salaryIncome(d, ym)
  const dated = [...b.incomes.filter((x) => ymOf(x.date) === ym), ...(sal ? [sal] : [])]
  const sameAs = (x: OtherIncome) => dated.some((y) => y.kind === x.kind && (y.desc || "").trim().toLowerCase() === (x.desc || "").trim().toLowerCase())
  const incomes: ExpectedIncome[] = [
    ...dated.map((inc) => ({ inc, again: false, arrived: plan.received?.["inc:" + inc.id] ?? (current ? inc.date <= now : inc.date <= now), on: pk("inc:" + inc.id, true) })),
    ...b.incomes.filter((x) => ymOf(x.date) === prev && !sameAs(x) && !(x.kind === "employment" && hasSalary(d))).map((inc) => ({ inc, again: true, arrived: plan.received?.["again:" + inc.id] ?? false, on: pk("again:" + inc.id, inc.kind === "employment" || inc.kind === "benefits") })),
  ]
  const arrived = sum(paid.map((i) => num(i.total))) + sum(incomes.filter((x) => x.on && x.arrived).map((x) => num(x.inc.amount)))
  const expected = sum(invoices.filter((x) => x.on).map((x) => num(x.inv.total))) + sum(incomes.filter((x) => x.on && !x.arrived).map((x) => num(x.inc.amount)))
    + (plan.shifts ? sum(booked.map(shiftPay)) : 0) + num(plan.extra)
  return { ym, label: monthLabel(ym), current, plan, invoices, paid, incomes, shifts: { count: booked.length, pay: sum(booked.map(shiftPay)) }, arrived, expected }
}
export const nextMonth = (d: Data, now = today()) => monthPlan(d, nextYmOf(now), now)

/** Money in from a month's plan, as the split uses it. */
function moneyInFromPlan(d: Data, v: MonthPlanView, now: string): MoneyIn {
  const p = v.plan
  const inv = sum(v.invoices.filter((x) => x.on).map((x) => num(x.inv.total))) + sum(v.paid.map((i) => num(i.total)))
  const shifts = p.shifts ? v.shifts.pay : 0
  const inc = v.incomes.filter((x) => x.on).map((x) => x.inc)
  const ofKind = (pred: (x: OtherIncome) => boolean) => sum(inc.filter(pred).map((x) => num(x.amount)))
  const other = ofKind(() => true) + num(p.extra)
  // Work costs: the average of the last three months
  const last3 = [-2, -1, 0].map((k) => monthShift(ymOf(now), k))
  const business = sum(d.expenses.filter((x) => last3.includes(ymOf(x.date))).map((x) => num(x.amount))) / 3
  return {
    label: v.current ? `${v.label}, your plan` : `${v.label}, expected`, total: inv + shifts + other, invoices: inv + shifts, other,
    trading: inv + shifts + ofKind((x) => x.kind === "selfemployed") + (p.extraTaxed ? num(p.extra) : 0),
    property: ofKind((x) => x.kind === "rental"), extra: ofKind((x) => !TAX_TAB_KINDS.includes(x.kind) && x.setAsideTax), business,
  }
}

/** Money that came in over the chosen period, as a monthly figure (or, for next month, what's expected). */
export function moneyIn(d: Data, basis: BudgetBasis, now = today()): MoneyIn {
  const b = d.budget
  const thisYm = ymOf(now)
  if (basis === "next") return moneyInFromPlan(d, nextMonth(d, now), now)
  // This month follows the plan made for it, once there is one
  if (basis === "month" && hasPlan(d, thisYm)) return moneyInFromPlan(d, monthPlan(d, thisYm, now), now)
  if (basis === "own") {
    const total = num(b.ownIncome)
    return { label: "Your own monthly figure", total, invoices: total, other: 0, trading: total, property: 0, extra: 0, business: 0 }
  }
  const months = basis === "month" ? [thisYm] : basis === "last" ? [monthShift(thisYm, -1)] : [-3, -2, -1].map((n) => monthShift(thisYm, n))
  const inMonths = (date?: string | null) => !!date && months.includes(ymOf(date))
  const invoices = sum(d.invoices.map((i) => receivedIn(i, inMonths)))
  // Their salary counts in each month too (this month's once payday has passed), unless recorded already
  const salaries = months.map((ym) => salaryIncome(d, ym)).filter((x): x is OtherIncome => !!x && x.date <= now)
  const others = [...b.incomes.filter((x) => inMonths(x.date)), ...salaries]
  const of = (pred: (x: (typeof others)[number]) => boolean) => sum(others.filter(pred).map((x) => num(x.amount)))
  const other = of(() => true)
  const otherSE = of((x) => x.kind === "selfemployed")
  const property = of((x) => x.kind === "rental")
  const extra = of((x) => !TAX_TAB_KINDS.includes(x.kind) && x.setAsideTax)
  const business = sum(d.expenses.filter((x) => inMonths(x.date)).map((x) => num(x.amount)))
  const n = months.length
  const label = basis === "avg3" ? `${monthLabel(months[0]).split(" ")[0]} to ${monthLabel(months[2])}` : monthLabel(months[0])
  return { label, total: (invoices + other) / n, invoices: invoices / n, other: other / n, trading: (invoices + otherSE) / n, property: property / n, extra: extra / n, business: business / n }
}

/**
 * The tax to set aside from one month's money, step by step so it can be shown. The full year it is worked
 * out on depends on how much of the tax year has passed:
 * - early in the year (under 2 months) or with nothing recorded yet: this month's profit × 12;
 * - after that: the tax year so far, at the same pace for a full year (as the Tax tab projects it), so one
 *   big or quiet month doesn't swing the estimate. The year's average rate is then applied to this month.
 * Taxed at this year's rates on top of any salary, less pension relief; student loan on the profit included.
 */
export function monthlyTax(d: Data, m: MoneyIn) {
  const p = d.profile
  const salary = num(p.otherIncome), plans = p.studentLoans || []
  const profit = Math.max(0, m.trading - m.business)
  const base = profit + m.property + m.extra
  const ts = taxSummary(d)
  const byYear = ts.elapsed >= 2 / 12 && ts.elapsed < 1 && ts.profit + ts.property.income > 0
  const year = byYear
    ? { trading: ts.profit / ts.elapsed, property: ts.property.income / ts.elapsed, extra: m.extra * 12 }
    : { trading: profit * 12, property: m.property * 12, extra: m.extra * 12 }
  const y = yearTax({ ...year, salary, scotland: !!p.scotland, pension: pensionGross(p) })
  const studentLoan = studentLoanOnProfit(salary, year.trading, plans)
  const total = y.total + studentLoan
  const yearBase = year.trading + year.property + year.extra
  const rate = byYear ? (yearBase > 0 ? total / yearBase : 0) : base > 0 ? total / 12 / base : 0
  return {
    amount: byYear ? rate * base : total / 12, rate,
    working: { income: m.trading, business: m.business, profit, property: m.property, extra: m.extra, base, year, salary, plans,
      incomeTax: y.incomeTaxDue, ni: y.ni.tax, studentLoan, yearTotal: total, pensionRelief: y.pensionRelief,
      basis: byYear ? "year" as const : "month" as const, elapsed: ts.elapsed },
  }
}

/* ---------- the suggested split ---------- */
/** How what's left (after tax, business costs, essentials and minimum debt payments) is shared out, by style. */
const WEIGHTS: Record<SaverStyle, Partial<Record<PotKind, number>>> = {
  heavy: { emergency: 25, savings: 25, invest: 35, spending: 15 },
  balanced: { emergency: 15, savings: 15, invest: 20, spending: 50 },
  light: { emergency: 15, savings: 10, invest: 5, spending: 70 },
  debt: { debt: 40, emergency: 15, savings: 5, invest: 5, spending: 35 },
}
const NAMES: Record<Exclude<PotKind, "custom">, string> = {
  tax: "Tax set-aside", business: "Business costs", essentials: "Essentials", debt: "Debt repayments",
  emergency: "Emergency fund", savings: "Savings", invest: "ISA, pension & investing", spending: "Spending",
}

/** Whole-number percentages that add up to exactly 100 (largest remainder). */
export function wholePercents(values: number[]) {
  const total = sum(values)
  if (total <= 0) return values.map(() => 0)
  const raw = values.map((v) => (v / total) * 100)
  const out = raw.map(Math.floor)
  let left = 100 - sum(out)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) { if (left <= 0) break; out[i]++; left-- }
  return out
}

/* ---------- what they pay each month ---------- */
type Group = "essentials" | "spending" | "debt" | "emergency" | "savings" | "invest"
/** [category, label, which pot it belongs to, example] */
export const OUT_CATS: [OutCat, string, Group, string][] = [
  ["housing", "Rent or mortgage", "essentials", "Rent, mortgage, council tax"],
  ["bills", "Bills and utilities", "essentials", "Energy, water, phone, broadband"],
  ["food", "Food and groceries", "essentials", "Weekly shop"],
  ["transport", "Transport and car", "essentials", "Car finance, insurance, fuel, parking, train"],
  ["childcare", "Childcare", "essentials", "Nursery, after-school club"],
  ["insurance", "Insurance", "essentials", "Home, life, income protection"],
  ["essential", "Other essentials", "essentials", "Anything else you have to pay"],
  ["subscriptions", "Subscriptions", "spending", "Streaming, apps, memberships"],
  ["health", "Health and fitness", "spending", "Gym, classes, dentist plan"],
  ["lifestyle", "Other regular spending", "spending", "Eating out, hobbies"],
  ["debt", "Debt repayments", "debt", "Credit card, loan, overdraft"],
  ["emergency", "Emergency fund", "emergency", "Easy-access safety net"],
  ["savings", "Savings", "savings", "Holiday, house deposit, a new car"],
  ["isa", "ISA and investing", "invest", "Stocks and shares ISA, Lifetime ISA"],
  ["pension", "Pension", "invest", "Personal pension or SIPP"],
]
export const catLabel = (c: OutCat) => OUT_CATS.find((x) => x[0] === c)?.[1] ?? "Other"
const groupOf = (c: OutCat): Group => OUT_CATS.find((x) => x[0] === c)?.[2] ?? "essentials"
const SAVE_GROUPS: Group[] = ["emergency", "savings", "invest"]

export type Suggestion = { pots: Pot[]; amounts: Record<string, number>; shortfall: number; notes: string[]; plan: Plan }
/** The monthly plan behind the pie, for the score and tips. */
export type Plan = {
  income: number; tax: number; business: number
  /** Income after tax and business costs: what the split is judged against. */
  takeHome: number
  essentials: number; debt: number; lifestyle: number; freeSpending: number
  saving: number; emergency: number; invest: number; savings: number
  /** What they've listed, per group, and the extra the style suggests on top. */
  committed: Record<Group, number>; topUp: Partial<Record<Group, number>>
  items: Record<Group, PlanItem[]>
  /** Each listed outgoing: how much of it fits in the pie, and which slice it's in. */
  lines: Record<string, { fits: number; kind: PotKind }>
  /** Total listed, and how much of it fits. */
  listed: number; listedFits: number
}
export type PlanItem = { id: string; name: string; amount: number; cat: OutCat; fits: number }


/* ---------- savings goals ---------- */
const ymIndex = (ym: string) => { const [y, m] = ym.split("-").map(Number); return y * 12 + (m - 1) }
/** Monthly payments left before the goal's month, counting this month: Dec to Jun is 6. At least 1. */
export function goalMonths(g: SavingsGoal, ym: string) {
  return Math.max(1, ymIndex(g.by) - ymIndex(ym))
}
export const goalLeft = (g: SavingsGoal) => Math.max(0, num(g.target) - num(g.saved))
/**
 * Interest on a goal's account: the monthly growth from its yearly rate (AER), (1 + AER)^(1/12) − 1, so
 * twelve months of it make the AER. An estimate: it assumes the rate stays the same, each month's payment
 * goes in at the start of the month, and nothing is taken off for tax.
 */
const pence = (n: number) => Math.round(n * 100) / 100
export const monthlyGrowth = (aer?: number) => { const a = Math.min(25, num(aer)); return a > 0 ? Math.pow(1 + a / 100, 1 / 12) - 1 : 0 }
/** The balance after `n` months of paying `perMonth` in at the start of each month, with interest. */
export function goalBalance(g: Pick<SavingsGoal, "saved" | "rate">, perMonth: number, n: number) {
  const r = monthlyGrowth(g.rate), s = num(g.saved), p = Math.max(0, perMonth)
  if (r === 0) return pence(s + p * n)
  const f = Math.pow(1 + r, n)
  return pence(s * f + p * (1 + r) * (f - 1) / r)
}
/** What to put away each month to reach the goal by its date (rounded up to the penny), counting interest if a rate is given. */
export function goalMonthly(g: SavingsGoal, ym: string) {
  const left = goalLeft(g)
  if (left <= 0) return 0
  const n = goalMonths(g, ym), r = monthlyGrowth(g.rate)
  if (r === 0) return Math.ceil((left / n) * 100) / 100
  const f = Math.pow(1 + r, n)
  const need = num(g.target) - num(g.saved) * f
  return need <= 0 ? 0 : Math.ceil((need / ((1 + r) * (f - 1) / r)) * 100) / 100
}
/** With a rate: what the goal's account would hold by its date at `perMonth`, and how much of that is interest. */
export function goalInterest(g: SavingsGoal, perMonth: number, ym: string) {
  if (!monthlyGrowth(g.rate)) return null
  const n = goalMonths(g, ym)
  const balance = goalBalance(g, perMonth, n)
  return { balance, interest: pence(Math.max(0, balance - num(g.saved) - Math.max(0, perMonth) * n)), months: n }
}
/** What goes in each month: their own amount if they've set one, otherwise what's needed to reach it on time. */
export function goalPlanned(g: SavingsGoal, ym: string) {
  const own = num(g.monthly)
  return goalLeft(g) <= 0 ? 0 : own > 0 ? Math.min(own, goalLeft(g)) : goalMonthly(g, ym)
}
/**
 * Savings goals in the split: what each goal takes a month, carved out of the savings pots (savings first,
 * then investing; a goal stays in one pot where one covers it), then out of whatever isn't allocated yet. `short` is what the goals need beyond that.
 * In "Suggested for me" the savings pot already includes the goals, so it always covers them.
 */
export type GoalShare = { id: string; name: string; amount: number; from: string | "free" }
export function goalsInSplit(goals: SavingsGoal[], ym: string, pots: Pot[], amountOf: (p: Pot) => number, free: number) {
  const left: Record<string, number> = {}
  for (const p of pots) left[p.id] = Math.max(0, amountOf(p))
  const order = [...pots.filter((p) => p.kind === "savings"), ...pots.filter((p) => p.kind === "invest")]
  let spare = Math.max(0, free), short = 0
  const shares: GoalShare[] = []
  for (const g of goals) {
    let need = Math.round(goalPlanned(g, ym) * 100) / 100
    if (need <= 0) continue
    const name = g.name.trim() || "Savings goal"
    // One pot that covers the whole goal is clearer than splitting it; otherwise take it pot by pot
    const whole = order.find((p) => left[p.id] + 0.004 >= need)
    if (whole) { shares.push({ id: `${g.id}@${whole.id}`, name, amount: need, from: whole.id }); left[whole.id] = Math.max(0, left[whole.id] - need); continue }
    for (const p of order) {
      const take = Math.min(need, left[p.id])
      if (take > 0.004) { shares.push({ id: `${g.id}@${p.id}`, name, amount: take, from: p.id }); left[p.id] -= take; need -= take }
    }
    const fromFree = Math.min(need, spare)
    if (fromFree > 0.004) { shares.push({ id: `${g.id}@free`, name, amount: fromFree, from: "free" }); spare -= fromFree; need -= fromFree }
    if (need > 0.004) short += need
  }
  return { shares, left, free: spare, short: Math.round(short * 100) / 100 }
}
const ymShift = (ym: string, n: number) => { const i = ymIndex(ym) + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}` }
/**
 * Missed months: when nothing's been recorded since an earlier month, how many months were missed, and
 * the monthly amount needed back then compared with now (what's left is now spread over fewer months).
 */
export function goalBehind(g: SavingsGoal, ym: string) {
  const months = (g.history || []).map((h) => h.ym).sort()
  const last = months[months.length - 1]
  if (!last || goalLeft(g) <= 0) return null
  const missed = ymIndex(ym) - ymIndex(last) - 1
  if (missed < 1) return null
  return { missed, since: last, was: goalMonthly(g, ymShift(last, 1)), now: goalMonthly(g, ym) }
}
/** The month a goal would be reached at a given monthly amount, or null if that's nothing. */
export function goalReachedBy(g: SavingsGoal, perMonth: number, ym: string) {
  const r = monthlyGrowth(g.rate)
  if (perMonth <= 0.005 && (r === 0 || num(g.saved) <= 0)) return null
  let k: number
  if (r === 0) k = Math.ceil(goalLeft(g) / perMonth)
  else {
    // Month by month (at most 50 years): this month's payment goes in, then a month's interest is added
    let bal = num(g.saved); k = 0
    while (bal + 0.005 < num(g.target) && k < 600) { bal = (bal + Math.max(0, perMonth)) * (1 + r); k++ }
    if (k >= 600) return null
  }
  const i = ymIndex(ym) + k
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`
}

/**
 * The pace they've actually saved at: what they've recorded putting in over the last few months (up to 6,
 * from their first payment), as a monthly average, and when that pace would reach the goal. This month
 * only counts once something's been put in. Needs at least 2 months of history.
 */
export function goalPace(g: SavingsGoal, ym: string) {
  const h = (g.history || []).filter((x) => x.ym <= ym)
  if (!h.length || goalLeft(g) <= 0) return null
  const first = h.map((x) => x.ym).sort()[0]
  const end = h.some((x) => x.ym === ym) ? ym : ymShift(ym, -1)
  const start = ymIndex(first) > ymIndex(end) - 5 ? first : ymShift(end, -5)
  const months = ymIndex(end) - ymIndex(start) + 1
  if (months < 2) return null
  const total = h.filter((x) => x.ym >= start && x.ym <= end).reduce((a, x) => a + num(x.amount), 0)
  const perMonth = Math.round((total / months) * 100) / 100
  const reach = goalReachedBy(g, perMonth, ym)
  return { perMonth, months, reach, late: reach ? ymIndex(reach) - ymIndex(g.by) : null }
}

/* ---------- debts ---------- */
/**
 * Paying a debt off month by month: interest each month is the balance × APR ÷ 12 (a simple estimate:
 * lenders work it out in different ways), then the payment comes off. `never` when the payment doesn't
 * cover the interest. Stops at 50 years.
 */
export function debtPayoff(x: Pick<Debt, "balance" | "apr" | "payment">, extra = 0, ym = today().slice(0, 7)) {
  let bal = num(x.balance), interest = 0, months = 0
  const pay = num(x.payment) + extra, rate = num(x.apr) / 100 / 12
  if (bal <= 0) return { months: 0, interest: 0, done: ym, never: false }
  if (pay <= bal * rate + 0.005) return { months: Infinity, interest: Infinity, done: null, never: true }
  while (bal > 0.005 && months < 600) {
    const i = bal * rate
    interest += i
    bal = bal + i - pay
    months++
  }
  return { months, interest: Math.round(interest * 100) / 100, done: ymShift(ym, months), never: months >= 600 }
}
/** All their debts together, and what paying `extra` more a month on the highest-rate one first would save. */
export function debtPlan(debts: Debt[], extra: number, ym = today().slice(0, 7)) {
  const live = debts.filter((x) => num(x.balance) > 0)
  const each = live.map((x) => ({ debt: x, ...debtPayoff(x, 0, ym) }))
  const total = Math.round(live.reduce((a, x) => a + num(x.balance), 0) * 100) / 100
  const monthly = Math.round(live.reduce((a, x) => a + num(x.payment), 0) * 100) / 100
  const interest = each.some((x) => x.never) ? Infinity : Math.round(each.reduce((a, x) => a + x.interest, 0) * 100) / 100
  const last = each.some((x) => x.never) ? null : each.map((x) => x.done!).sort().pop() || null
  const top = [...live].sort((a, b) => num(b.apr) - num(a.apr))[0]
  let saving = null as null | { debt: Debt; interest: number; sooner: number }
  if (top && extra > 0) {
    const was = debtPayoff(top, 0, ym), now = debtPayoff(top, extra, ym)
    if (!now.never) saving = { debt: top, interest: was.never ? Infinity : Math.round((was.interest - now.interest) * 100) / 100, sooner: was.never ? Infinity : was.months - now.months }
  }
  return { each, total, monthly, interest, last, saving }
}

export function suggest(d: Data, m: MoneyIn): Suggestion {
  const b = d.budget
  const income = m.total
  const notes: string[] = []
  const amounts: Partial<Record<PotKind, number>> = {}
  const why: Partial<Record<PotKind, string>> = {}
  const items: Plan["items"] = { essentials: [], spending: [], debt: [], emergency: [], savings: [], invest: [] }
  const committed: Plan["committed"] = { essentials: 0, spending: 0, debt: 0, emergency: 0, savings: 0, invest: 0 }
  for (const o of b.outgoings) {
    const g = groupOf(o.cat), a = num(o.amount)
    if (!a) continue
    committed[g] += a
    items[g].push({ id: o.id, name: o.name.trim() || catLabel(o.cat), amount: a, cat: o.cat, fits: 0 })
  }
  // Savings goals: what each needs a month counts as saving they've decided on, like a listed payment
  const ym = today().slice(0, 7)
  const goals = (b.goals || []).map((g) => ({ g, need: goalPlanned(g, ym) })).filter((x) => x.need > 0)
  for (const { g, need } of goals) {
    committed.savings += need
    items.savings.push({ id: "goal-" + g.id, name: g.name.trim() || "Savings goal", amount: need, cat: "savings", fits: 0 })
  }
  let left = income

  const t = monthlyTax(d, m)
  const tax = Math.min(left, t.amount)
  if (tax > 0) {
    amounts.tax = tax
    why.tax = `About ${Math.round(t.rate * 100)}% of your profit${m.property ? " and rent" : ""}, for income tax, National Insurance${t.working.studentLoan > 0 ? " and student loan" : ""} on the pace of your tax year so far. The same sums as the Tax tab. Self Assessment is due by 31 January.`
  }
  left -= tax
  const business = Math.min(left, m.business)
  if (business > 0) { amounts.business = business; why.business = "What you spent on work costs over the same period (from the Expenses tab)." }
  left -= business
  const takeHome = left

  // Must-pays first: essentials, then minimum debt repayments, then regular lifestyle costs
  const essentials = Math.min(left, committed.essentials); left -= essentials
  const debtMin = Math.min(left, committed.debt); left -= debtMin
  const lifestyle = Math.min(left, committed.spending); left -= lifestyle
  if (essentials > 0) { amounts.essentials = essentials; why.essentials = "What you’ve listed that has to be paid: home, bills, food, transport and so on." }
  if (debtMin > 0) { amounts.debt = debtMin; why.debt = "Your repayments, as listed." }

  // What's left, plus what they already put into savings, is shared by style. What they already pay in
  // counts towards each goal; the style only adds a top-up where they're below it.
  const style: SaverStyle = b.style === "debt" && !committed.debt ? "balanced" : b.style
  if (b.style === "debt" && !committed.debt) notes.push("Add a debt repayment below to use the ‘Paying off debt’ split. Until then it works like Balanced.")
  const w = { ...WEIGHTS[style] }
  if (b.emergencyDone && w.emergency) {
    const k: PotKind = style === "heavy" ? "invest" : "savings"
    w[k] = (w[k] || 0) + w.emergency
    delete w.emergency
  }
  const wTotal = sum(Object.values(w).map(num))
  const listedSaving = committed.emergency + committed.savings + committed.invest
  const pool = Math.max(0, left)
  const goal = (k: PotKind) => (pool * num(w[k])) / wTotal
  const topUp: Plan["topUp"] = {}
  const saveAmt: Record<"emergency" | "savings" | "invest" | "debt", number> = { emergency: 0, savings: 0, invest: 0, debt: 0 }
  // Listed saving comes out of the pool first (it's money they've decided to save)
  let spare = pool
  for (const g of SAVE_GROUPS) { const a = Math.min(spare, committed[g]); saveAmt[g as "emergency"] = a; spare -= a }
  if (listedSaving > pool) notes.push(`What you put into savings and investing (${money(listedSaving)}) is more than is left after tax, essentials, repayments and regular spending (${money(pool)}). The pie shows what fits; look at the list below.`)
  // Then top up what the style asks for, but never into the style's spending share: Balanced keeps about half
  // of what's left for spending, so saving and goals they've listed count towards the saving half first.
  const spendShare = goal("spending")
  const cap = Math.max(0, Math.min(spare, pool - spendShare - listedSaving))
  const wants = (["emergency", "savings", "invest", "debt"] as const).map((k) => [k, w[k] ? Math.max(0, goal(k) - (k === "debt" ? 0 : saveAmt[k])) : 0] as const)
  const wanted = sum(wants.map(([, v]) => v))
  const scale = wanted > 0 ? Math.min(1, cap / wanted) : 0
  for (const [k, want] of wants) {
    const add = Math.round(want * scale * 100) / 100
    if (add > 0.005) { saveAmt[k] += add; topUp[k] = add; spare -= add }
  }
  if (listedSaving > 0.005 && wanted > cap + 0.5 && spendShare > 0.005 && pool > listedSaving) notes.push(`${STYLES.find((x) => x[0] === style)?.[1] || "Your style"} keeps about ${Math.round((num(w.spending) / wTotal) * 100)}% of what’s left after your bills (${money(spendShare)}) for spending. What you already put into savings and goals (${money(listedSaving)}) ${cap > 0.005 ? "covers most of the saving share, so only " + money(cap) + " more is suggested" : "already covers the saving share, so nothing more is suggested"}.`)
  if (saveAmt.debt > 0) { amounts.debt = (amounts.debt || 0) + saveAmt.debt; why.debt = "Your repayments plus extra, highest interest rate first." }
  for (const k of ["emergency", "savings", "invest"] as const) if (saveAmt[k] > 0) amounts[k] = saveAmt[k]
  const freeSpending = spare
  amounts.spending = lifestyle + freeSpending

  const shortfall = Math.max(0, t.amount + m.business + committed.essentials + committed.debt + committed.spending - income)
  if (shortfall > 0) notes.push(`Your tax, costs, essentials, repayments and regular spending come to more than this period’s income, by about ${money(shortfall)}. Look at the list below, or wait for more invoices to be paid.`)

  const monthsCovered = committed.essentials ? 3 * committed.essentials : 0
  why.emergency = (committed.emergency ? `You put in ${money(committed.emergency)}${topUp.emergency ? `; your style suggests ${money(topUp.emergency)} more` : ""}. ` : "") + (monthsCovered
    ? `MoneyHelper suggests 3 to 6 months of essential outgoings (${money(monthsCovered)} to ${money(monthsCovered * 2)} for you), in an easy-access account.`
    : "A cushion for quiet weeks or late payers. MoneyHelper suggests 3 to 6 months of essential outgoings, in an easy-access account.")
  why.savings = goals.length ? `${money(goals.reduce((a, x) => a + x.need, 0))} a month for your savings goals${committed.savings - goals.reduce((a, x) => a + x.need, 0) > 0.005 ? " and what you already put in" : ""}${topUp.savings ? `; your style suggests ${money(topUp.savings)} more` : ""}.` : committed.savings ? `You put in ${money(committed.savings)}${topUp.savings ? `; your style suggests ${money(topUp.savings)} more` : ""}.` : "For goals in the next few years: a holiday, a car, a house deposit."
  why.invest = (committed.invest ? `You put in ${money(committed.invest)}${topUp.invest ? `; your style suggests ${money(topUp.invest)} more` : ""}. ` : "") + "Self-employed work doesn’t come with a workplace pension, so this is yours to build. A guide, not financial advice."
  why.spending = lifestyle ? `${money(lifestyle)} of regular spending you’ve listed, and ${money(freeSpending)} free to spend on anything else.` : "Guilt-free money for everything else."

  // How much of each listed item fits, in the order they were listed
  const fitted: Record<Group, number> = {
    essentials, debt: debtMin, spending: lifestyle,
    emergency: saveAmt.emergency - (topUp.emergency || 0), savings: saveAmt.savings - (topUp.savings || 0), invest: saveAmt.invest - (topUp.invest || 0),
  }
  const KIND_OF: Record<Group, PotKind> = { essentials: "essentials", debt: "debt", spending: "spending", emergency: "emergency", savings: "savings", invest: "invest" }
  const lines: Plan["lines"] = {}
  for (const g of Object.keys(items) as Group[]) {
    let room = fitted[g]
    for (const it of items[g]) { it.fits = Math.max(0, Math.min(it.amount, room)); room -= it.fits; lines[it.id] = { fits: it.fits, kind: KIND_OF[g] } }
  }
  for (const { g, need } of goals) {
    const fits = lines["goal-" + g.id]?.fits ?? 0
    if (fits + 0.005 >= need) continue
    const when = goalReachedBy(g, fits, ym)
    notes.push(`${g.name.trim() || "Your savings goal"} needs ${money(need)} a month${num(g.monthly) > 0 ? "" : ` to reach ${money(num(g.target))} by ${monthLabel(g.by)}`}, but only ${money(fits)} fits this period.` + (when ? ` At that pace you’d get there around ${monthLabel(when)}.` : " Try a later date, or look at what you pay each month."))
  }
  const listed = sum(Object.values(committed))
  const listedFits = sum(Object.values(lines).map((x) => x.fits))
  const show = (it: PlanItem) => ({ name: it.name, amount: it.fits, note: it.fits + 0.005 < it.amount ? `${money(it.fits)} of ${money(it.amount)} fits` : undefined })
  const groupItems: Partial<Record<PotKind, { name: string; amount: number; note?: string }[]>> = {
    essentials: items.essentials.map(show), debt: items.debt.map(show), emergency: items.emergency.map(show), savings: items.savings.map(show), invest: items.invest.map(show),
    spending: [...items.spending.map(show), ...(freeSpending > 0.005 && items.spending.length ? [{ name: "Free to spend", amount: freeSpending }] : [])],
  }
  for (const k of ["emergency", "savings", "invest", "debt"] as const) if (topUp[k] && groupItems[k]?.length) groupItems[k] = [...groupItems[k]!, { name: "Extra your style suggests", amount: topUp[k]! }]

  const kinds = (["tax", "business", "essentials", "debt", "emergency", "savings", "invest", "spending"] as const).filter((k) => (amounts[k] || 0) > 0.005)
  const pcts = wholePercents(kinds.map((k) => amounts[k] || 0))
  const pots: Pot[] = kinds.map((k, i) => ({ id: "s-" + k, name: NAMES[k], pct: pcts[i], color: KIND_COLOR[k], kind: k, why: why[k], items: groupItems[k]?.length ? groupItems[k] : undefined }))
  const out: Record<string, number> = {}
  kinds.forEach((k) => (out["s-" + k] = amounts[k] || 0))
  const saving = saveAmt.emergency + saveAmt.savings + saveAmt.invest
  const plan: Plan = { income, tax, business, takeHome, essentials, debt: debtMin + saveAmt.debt, lifestyle, freeSpending, saving, emergency: saveAmt.emergency, invest: saveAmt.invest, savings: saveAmt.savings, committed, topUp, items, lines, listed, listedFits }
  return { pots, amounts: out, shortfall, notes, plan }
}

/* ---------- where they could cut back ---------- */
/** Plain suggestions from their own figures; only ones that would actually help. */
export function cutBackTips(s: Suggestion): string[] {
  const p = s.plan
  if (p.takeHome <= 0) return []
  const tips: string[] = []
  const pct = (n: number) => Math.round((n / p.takeHome) * 100)
  const target = p.takeHome * 0.2
  const gap = Math.max(0, target - p.saving)
  const regular = [...p.items.spending].sort((a, b) => b.amount - a.amount)
  if (gap > 0 && regular.length) {
    const sumReg = regular.reduce((a, x) => a + x.amount, 0)
    tips.push(`Your regular spending comes to ${money(sumReg)} a month (${regular.slice(0, 3).map((x) => `${x.name} ${money(x.amount)}`).join(", ")}). Cutting ${money(Math.min(gap, sumReg))} of it would take your saving to ${pct(p.saving + Math.min(gap, sumReg))}% of your take-home.`)
  }
  if (gap > 0 && p.freeSpending > 0) tips.push(`Moving ${money(Math.min(gap, p.freeSpending))} a month from free spending into savings would bring you to ${pct(p.saving + Math.min(gap, p.freeSpending))}%.`)
  // Costs people can usually shop around for (not rent or a mortgage, or food)
  const shoppable = p.items.essentials.filter((x) => ["transport", "bills", "insurance"].includes(x.cat)).sort((a, b) => b.amount - a.amount)
  if (pct(p.essentials + p.debt) > 50 && shoppable.length) tips.push(`${shoppable[0].name} costs ${money(shoppable[0].amount)} a month (${pct(shoppable[0].amount)}% of your take-home). It may be worth comparing deals when it’s next up for renewal.`)
  if (p.debt > 0 && p.emergency === 0) tips.push("With debt and no emergency fund, an unexpected bill can mean borrowing more. Even a small monthly amount into an easy-access account helps.")
  if (!tips.length && s.plan.freeSpending > 0) tips.push(`You have ${money(s.plan.freeSpending)} a month free after everything else. Your split looks balanced for your style.`)
  return tips
}

/* ---------- my own split ---------- */
/** The first colour slot not already used by another pot. */
export function freeColor(pots: Pot[]) {
  const used = new Set(pots.map((p) => p.color))
  for (let i = 0; i < MAX_POTS; i++) if (!used.has(i)) return i
  return 0
}
export const allocated = (pots: Pot[]) => sum(pots.map((p) => num(p.pct)))
/** A simple 50/30/20-style starting point with a tax pot first. */
export function starterPots(uid: () => string): Pot[] {
  return [
    { id: uid(), name: "Tax set-aside", pct: 25, color: KIND_COLOR.tax, kind: "tax" },
    { id: uid(), name: "Essentials", pct: 40, color: KIND_COLOR.essentials, kind: "essentials" },
    { id: uid(), name: "Savings", pct: 15, color: KIND_COLOR.savings, kind: "savings" },
    { id: uid(), name: "Spending", pct: 20, color: KIND_COLOR.spending, kind: "spending" },
  ]
}

/** Months of ticked-off pots worth keeping. */
export function pruneMoved(moved: Budget["moved"], keep = 12) {
  const keys = Object.keys(moved).sort().slice(-keep)
  return Object.fromEntries(keys.map((k) => [k, moved[k]]))
}


/* ---------- turning a goal into shifts ---------- */
/** A typical shift from the last 90 days of shifts done (median pay and hours), or null if there aren't any. */
export function typicalShift(d: Data, on = today()) {
  const from = isoOf(new Date(new Date(on).getTime() - 90 * 864e5)).slice(0, 10)
  const done = (d.shifts || []).filter((s) => !s.cancelled && s.date >= from && s.date <= on && shiftPay(s) > 0)
  if (!done.length) return null
  const med = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y), m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2 }
  const hours = done.map((s) => shiftHoursOf(s)).filter((h) => h > 0)
  return { pay: Math.round(med(done.map(shiftPay)) * 100) / 100, hours: hours.length ? Math.round(med(hours) * 10) / 10 : 0, count: done.length }
}
/**
 * What one shift usually costs to work, from the last 90 days: miles logged (at HMRC's approved mileage
 * rate, which is meant to cover a car's running costs) and expenses, each shared across the shifts done.
 */
export function shiftCosts(d: Data, on = today()) {
  const from = isoOf(new Date(new Date(on).getTime() - 90 * 864e5)).slice(0, 10)
  const inRange = (x: string) => x >= from && x <= on
  const count = (d.shifts || []).filter((s) => !s.cancelled && inRange(s.date) && shiftPay(s) > 0).length
  if (!count) return null
  const mileSvc = new Set(d.services.filter((s) => unitOf(s) === "mile").map((s) => s.id))
  const miles = d.entries.filter((e) => mileSvc.has(e.serviceId) && inRange(e.date)).reduce((a, e) => a + (Number(e.qty) || 0), 0)
  const startYear = Number(on.slice(0, 4)) - (on.slice(5) < "04-06" ? 1 : 0)
  const rate = mileageRates(d.profile.vehicle || "car", startYear).first
  const other = d.expenses.filter((x) => inRange(x.date)).reduce((a, x) => a + (Number(x.amount) || 0), 0)
  const r2 = (n: number) => Math.round(n * 100) / 100
  return { count, milesPerShift: Math.round((miles / count) * 10) / 10, rate, travel: r2((miles * rate) / count), other: r2(other / count) }
}
/**
 * How many extra shifts a month would cover `monthly`, keeping what's left after the extra tax, NI and
 * student loan they'd add if worked every month for a year (so it allows for moving into a higher band).
 * `keep` is the take-home from one shift at that number. Up to 31 shifts; null if even that isn't enough.
 */
export function shiftsForGoal(monthly: number, pay: number, keepOf: (yearlyExtra: number) => number) {
  if (monthly <= 0 || pay <= 0) return null
  for (let n = 1; n <= 31; n++) {
    const keep = keepOf(n * pay * 12) / 12
    if (keep + 0.005 >= monthly) return { shifts: n, keepPerShift: keep / n, deductionRate: 1 - keep / (n * pay) }
  }
  return null
}
