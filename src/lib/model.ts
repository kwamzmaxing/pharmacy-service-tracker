// Data model and pure helpers for KASA.Rx.

export type Unit = "each" | "mile" | "hour"
/** `prices`: other prices they charge for it besides `fee` (e.g. a short and a long consultation), offered in the quick log. */
export type Service = { id: string; name: string; fee: number; unit?: Unit; prices?: number[] }
/** A pharmacy (or other employer) you invoice. Saved once, reused on every invoice. */
export type Client = {
  id: string
  name: string
  contact: string
  email: string
  phone: string
  address: string
  notes: string
  created: string
  /** The pharmacy on the shift board's register (NHS ODS), matched once so it can be rated. */
  pharmacyId?: string
  /** They don't pay mileage: don't suggest adding it after a shift here. */
  noMileage?: boolean
}
export type Entry = {
  id: string
  serviceId: string
  date: string // YYYY-MM-DD
  qty: number
  fee: number
  desc: string
  invoiced: boolean
  invoiceId?: string
  hours?: boolean
  /** Which pharmacy this work was for. */
  clientId?: string
  /** The saved journey this mileage came from. */
  journeyId?: string
}
export type Terms = "14th" | "0" | "7" | "14" | "30"
export type Profile = {
  fullName: string
  /** What they'd like to be called in greetings ("Good morning, Sam"); their first name if empty. */
  preferredName?: string
  tradingName: string
  gphc: string
  phone: string
  email: string
  address: string
  billToName: string
  billToEmail: string
  billToAddress: string
  accountName: string
  bankName: string
  sortCode: string
  accountNumber: string
  terms: Terms
  prefix: string
  nextNo: number
  /** Days after the due date before the first follow-up. */
  followUpDays: number
  /** Days between follow-ups after that. */
  followUpRepeat: number
  /** Add each invoice's due date to the account holder's Google Calendar. */
  calendar: boolean
  /** How invoice and follow-up emails go out by default. */
  sendVia: "mine" | "admin"
  /** Small image shown at the top of invoices (data URL). */
  logo?: string
  /** For HMRC mileage rates. */
  vehicle: Vehicle
  /** Invoicing as a limited company (or LLP): its details from Companies House or typed in. */
  company?: CompanyDetails
  /** What they'd like to earn each month (£, before tax and expenses), for the target on My shifts. */
  monthTarget?: number
  /** Postcode the journey calculator starts from. */
  homePostcode?: string
  /** No longer used: postcode districts the shift board used to highlight. */
  boardAreas?: string[]
  /** Where the shift board measures distances from, and how far to look (5, 10 or 15 km). */
  boardHome?: { postcode: string; lat: number; lng: number }
  boardRadiusKm?: number
  /** How the locum sets how far they'll go: a distance, a drive time, or a distance (public transport). */
  boardReachBy?: "distance" | "drive" | "transit"
  /** Longest drive, in minutes, when going by drive time. */
  boardMaxMins?: number
  /** Shift board bookings already added to Shifts (so one deleted on purpose isn't added again). */
  boardAdded?: string[]
  /** Days they opened KASA.Rx (yyyy-mm-dd), for Sella’s check-in streak. */
  checkIns?: string[]
  /** When Sella last asked to rate each board pharmacy (pharmacy id → date), so she asks at most monthly. */
  rated?: Record<string, string>
  /** Hide Sella the owl on Home. */
  sellaOff?: boolean
  /** Before My journey had its own document: moved into Data.plan when it loads. */
  career?: unknown
  /** The getting-started walkthrough (lib/walkthrough.ts): whether it's open, the step it's on, steps marked
   *  done or skipped by hand, and whether they've hidden it from Home. */
  tour?: { running?: boolean; at?: string; done?: string[]; skipped?: string[]; hidden?: boolean }
  /** How they usually get to shifts, and how many minutes early they like to arrive. */
  travelMode?: TravelMode
  arriveEarly?: number
  /** Scottish taxpayer (different income tax bands). */
  scotland?: boolean
  /** Yearly income from employment (PAYE), to place self-employed profit in the right tax bands. */
  otherIncome?: number
  /** Their PAYE salary as it reaches the bank: take-home pay each month and payday (1-31, or 0 for the last working day). Counted as income in budgets and the cash flow forecast (lib/salary.ts). */
  salaryPay?: { takeHome: number; payday: number }
  /** Payslips month by month, for employed users (lib/payslips.ts). */
  payslips?: import("./payslips").Payslip[]
  /** Calendar events and file entries already imported as shifts (lib/importShifts.ts), so they aren't offered again. */
  importedShifts?: string[]
  /** Revalidation records for GPhC registrants (lib/reval.ts). */
  reval?: import("./reval").Reval
  /** Tax code on their PAYE job (e.g. "1257L"), to explain it and flag things worth checking (lib/taxCode.ts). */
  taxCode?: string
  /** Income tax actually taken through PAYE, by tax year label ("2026/27"), from payslips or a P60. Used for the 80% payments on account test. */
  payeTax?: Record<string, number>
  /** Student loan plans they repay (none if empty). */
  studentLoans?: StudentPlan[]
  /** What they pay into personal pensions a year themselves (relief at source: the provider adds 20%). Not workplace pensions taken from pay before tax. */
  pensionPaid?: number
  /** Count income when it's paid (cash basis, HMRC's default) or when the work was done. */
  taxBasis?: "cash" | "earned"
  /** Deduct real expenses and mileage, or the flat trading allowance instead ("auto" picks whichever means less tax). */
  deductionMethod?: DeductionMethod
  /** Making Tax Digital update periods: "standard" (from 6 April) or "calendar" (from 1 April). */
  mtdPeriods?: "standard" | "calendar"
  /** What they told us at sign-up (lib/loadout.ts). Missing for people who joined before it was asked: they get everything. */
  role?: Role
  /** Sections shown in the menus (lib/loadout.ts). Missing means all of them. Hiding one never deletes anything. */
  sections?: string[]
}
export type Role = "locum" | "employed" | "owner" | "student" | "money"
export type Vehicle = "car" | "motorcycle" | "bicycle"
/** A place used by the journey calculator. */
export type Place = { label: string; query: string; postcode?: string; lat: number; lng: number }
export type Journey = {
  id: string
  from: Place
  to: Place
  /** One way, in miles. */
  miles: number
  minutes?: number
  returnTrip: boolean
  /** Route line for the map: [lat, lng] pairs, simplified. */
  path?: [number, number][]
  approximate?: boolean
  clientId?: string
  created: string
  lastUsed?: string
  uses: number
}
export type ExpenseCategory = "travel" | "accommodation" | "subsistence" | "fees" | "insurance" | "training" | "phone" | "equipment" | "accountancy" | "other"
export type Expense = {
  id: string
  date: string
  category: ExpenseCategory
  amount: number
  desc: string
  clientId?: string
  /** A receipt photo stored separately (users/{uid}/receipts/{id}). */
  receiptId?: string
}
/** mixed: the line merges work charged at different fees, so the rate shows as "Various". */
export type InvoiceLine = { name: string; fee: number; qty: number; amt: number; unit?: Unit; mixed?: boolean }
export type Invoice = {
  id: string
  number: string
  issued: string
  due: string
  terms: Terms
  period: string
  from: { name: string; trading: string; address: string; phone: string; email: string; gphc: string
    /** Invoicing as a company: shown as "Registered in …, company no. … · Registered office: …". */
    company?: { number: string; where: string; office: string } }
  to: { name: string; address: string; email: string }
  pay: { accountName: string; bankName: string; sortCode: string; accountNumber: string }
  lines: InvoiceLine[]
  total: number
  clientId?: string
  entryIds: string[]
  status: "paid" | "unpaid"
  paidDate: string | null
  reminders: string[]
  created: string
  /** When the invoice email was first sent or drafted. */
  sentAt?: string | null
  sentVia?: "gmail" | "draft" | "admin" | "copied" | "email-app" | "marked"
  /** When a calendar reminder was added for the due date. */
  calendarAt?: string | null
  /** When it was last changed after being made. */
  editedAt?: string
  /** The private link the pharmacy can open (kasarx.co.uk/i/<shareId>). */
  shareId?: string
  /** The email addresses it was sent to, so a company account with that email sees it. */
  sentTo?: string[]
  /** Added from a past invoice the person uploaded (sent before they used KASA.Rx), not made here. */
  imported?: boolean
  /** Part paid up front: how much, the date it's due by, and when it arrived. The rest is due on `due`. */
  deposit?: Deposit
}
export type Deposit = { amount: number; due: string; paidDate?: string | null }
/* ---------- budget (Accounting tab) ---------- */
export type SaverStyle = "heavy" | "balanced" | "light" | "debt"
export type PotKind = "tax" | "business" | "essentials" | "debt" | "emergency" | "savings" | "invest" | "spending" | "custom"
/** One slice of the pie. `color` is a fixed palette slot (0–7) that stays with the pot. */
export type Pot = { id: string; name: string; pct: number; color: number; kind: PotKind; why?: string; items?: { name: string; amount: number; note?: string }[] }
/** Something paid regularly, entered on the Accounting tab. */
export type OutCat = "housing" | "bills" | "food" | "transport" | "childcare" | "insurance" | "essential" | "subscriptions" | "health" | "lifestyle" | "debt" | "emergency" | "savings" | "isa" | "pension"
export type Outgoing = { id: string; name: string; cat: OutCat; amount: number }
export type IncomeKind = "employment" | "selfemployed" | "rental" | "benefits" | "investment" | "gift" | "other"
/** Money from somewhere other than an invoice. */
export type OtherIncome = { id: string; date: string; amount: number; kind: IncomeKind; desc: string; setAsideTax: boolean }
/** Something they're saving up for: how much, how much is saved already, and the month they want it by (YYYY-MM). */
/**
 * A savings goal. `monthly`: their own monthly amount (otherwise what's needed to reach it by `by`).
 * `history`: what they've recorded putting in, by month. The order of goals is their priority: when money
 * is tight, goals higher up the list are funded first.
 */
/** `rate`: the yearly interest rate (AER, %) of the account it's saved in, if they give one. */
/** My journey (the goal-first life planner, lib/plan.ts): life areas, a vision for each, goals (and subgoals)
 *  with measurable targets and milestones, then projects, tasks, habits and time blocks that move them along. */
export type LifeArea = "health" | "career" | "relationships" | "growth" | "money" | "life"
export type Check = { id: string; text: string; done: boolean }
/** A measurable target: from `start` to `target`, in `unit` (e.g. 0 to 10 kg, 0 to 5 courses). `log` keeps each update. */
export type Measure = { unit: string; start: number; target: number; now: number; log: { d: string; v: number }[]; /** Filled in from Apple Health (kg) */ health?: "weight" }
/** Apple Health figures a habit can be filled in from (src/lib/apple.ts). */
export const HEALTH_METRICS = ["steps", "sleep", "exercise", "mindful", "water", "workout"] as const
export type HealthMetric = (typeof HEALTH_METRICS)[number]
export type Goal = {
  id: string; title: string; area: LifeArea
  /** A subgoal of another goal. */
  parentId?: string
  why?: string
  /** Deadline month, YYYY-MM (optional). */
  by?: string
  measure?: Measure
  /** Milestones on the way, ticked off. */
  steps: Check[]
  notes?: string
  /** A savings goal in the Financial hub that pays for it. */
  goalId?: string
  /** When it was reached, YYYY-MM-DD. */
  done?: string
  /** Shared with others (sharedGoals/{shareId}): its title, why, deadline, milestones and measure live there. */
  shareId?: string
  created: string
}
export type Project = { id: string; title: string; goalId?: string; done?: string; created: string }
export type Repeat = "daily" | "weekdays" | "weekly" | "monthly"
/** 1 high, 2 normal, 3 low. */
export type Priority = 1 | 2 | 3
export type PlanTask = {
  id: string; title: string; goalId?: string; projectId?: string
  /** YYYY-MM-DD */
  due?: string
  priority: Priority
  subtasks: Check[]
  /** Repeating tasks move to their next date when ticked, instead of being done. */
  repeat?: Repeat
  /** One-off tasks: when it was done. Repeating ones: the last time. */
  done?: string
  /** Not shown as due before this day (YYYY-MM-DD). */
  start?: string
  /** A time on the due day, with a reminder then (HH:MM). */
  time?: string
  notes?: string
  /** A task counted towards a number (e.g. 100 pages): ticked off when `now` reaches `target`.
   *  `mode` add: each update adds to it; set: each update is the new total. */
  amount?: { unit: string; start: number; target: number; now: number; mode: "add" | "set" }
  created: string
}
/** check: done or not (`times` a day, counted in `n`). number: a figure each day (`n`), aiming for at least or at
 *  most `aim`. avoid: a habit to cut out; `log` is then the days it slipped, and every other day counts as kept. */
export type HabitKind = "check" | "number" | "avoid"
/** `days`: the weekdays it's for (0 Sunday to 6 Saturday). Or `perWeek`: any N days a week.
 *  `log`: the days it was done (for avoid: slipped), YYYY-MM-DD. `reminders`: times on those days. `created`: the day it starts. */
export type Habit = {
  id: string; title: string; goalId?: string; days: number[]; perWeek?: number; log: string[]; paused?: boolean; created: string
  kind?: HabitKind; times?: number; unit?: string; aim?: number; aimDir?: "min" | "max"
  /** Per day: how many times so far (check), or the figure (number). */
  n?: Record<string, number>
  reminders?: string[]
  /** A streak to aim for, in days (or weeks for "N days a week"). */
  streakGoal?: number
  /** Ask for a note when it's ticked, kept per day. */
  withNotes?: boolean
  notes?: Record<string, string>
  /** Filled in from Apple Health, in the iPhone app. */
  health?: HealthMetric
}
/** Time set aside in the calendar. `gcal`: its event in Google Calendar, once added. */
export type BlockRepeat = "daily" | "weekdays" | "weekly"
export type TimeBlock = {
  id: string; title: string; date: string; start: string; end: string; goalId?: string; taskId?: string; gcal?: string
  /** Repeats from `date`, until `until` (YYYY-MM-DD) if set, leaving out the days in `skip`. */
  repeat?: BlockRepeat; until?: string; skip?: string[]
}
/** A weekly look back: what went well, what got in the way, one thing to focus on. `w` is the Monday. */
export type Review = { w: string; well?: string; hard?: string; focus?: string }
/** Where things stood at the start of each week, for trends: goal progress, and the share of habits kept the week before. */
export type Snapshot = { w: string; goals: Record<string, number>; habits: number | null }
export type Plan = {
  /** Where they'd like to be, overall. */
  vision?: string
  /** The life areas they've chosen to focus on, each with its own vision. */
  areas: { id: LifeArea; vision?: string }[]
  goals: Goal[]; projects: Project[]; tasks: PlanTask[]; habits: Habit[]; blocks: TimeBlock[]
  reviews?: Review[]; history?: Snapshot[]
  /** Walkthrough progress for My journey: step ids done, or finished/hidden. */
  guide?: { done?: string[]; off?: boolean }
}
export type SavingsGoal = { id: string; name: string; target: number; saved: number; by: string; lastAdded?: string; monthly?: number; rate?: number; history?: GoalPayment[] }
export type GoalPayment = { id: string; ym: string; amount: number }
/**
 * Something they owe: what's left, the yearly interest rate (APR, %) and what they pay each month.
 * Optional: `minimum` the lender's minimum payment; `promoEnds` (YYYY-MM) when a deal rate ends and
 * `afterApr` the rate after it; `day` the day of the month it's due; `paid` the months (YYYY-MM) they've
 * ticked a payment as made.
 */
export type Debt = { id: string; name: string; balance: number; apr: number; payment: number; minimum?: number; promoEnds?: string; afterApr?: number; day?: number; paid?: string[] }
export type AssetKind = "current" | "emergency" | "savings" | "isa" | "lisa" | "investments" | "pension" | "property" | "other"
/** A payment into an ISA, for the allowance tracker. */
export type IsaPayIn = { id: string; date: string; kind: "cash" | "shares" | "lisa" | "ifisa"; amount: number }
/** Something they own, with what it's worth and when they last updated it. */
export type Asset = { id: string; name: string; kind: AssetKind; value: number; updated?: string }
/** Their net worth at the end of a month, recorded whenever they change their assets or debts. */
export type WorthSnap = { ym: string; assets: number; debts: number }
/**
 * Money in or out of their tax pot: `in` put aside, `paid` paid to HMRC, `out` taken out for something
 * else, `fix` a correction to match the real balance. Amounts are signed (money out is negative).
 * `src` links an entry to a ticked "Tax set-aside" on the Accounting checklist ("moved:YYYY-MM").
 */
export type TaxMove = { id: string; date: string; amount: number; kind: "in" | "paid" | "out" | "fix"; note?: string; src?: string }
export type BudgetBasis = "month" | "last" | "avg3" | "own" | "next"
export type Budget = {
  /** Which split is in use. */
  active: "suggested" | "custom"
  style: SaverStyle
  /** Monthly figures the suggested split works from. */
  essentials: number
  debt: number
  emergencyDone: boolean
  /** Which income the split is worked out from. */
  basis: BudgetBasis
  ownIncome: number
  custom: Pot[]
  incomes: OtherIncome[]
  /** Pots ticked off as moved, by month (YYYY-MM). */
  moved: Record<string, string[]>
  /** What they pay each month, by category. Replaces the single essentials and debt figures once used. */
  outgoings: Outgoing[]
  /** Show suggestions for where to cut back. */
  tips: boolean
  /** Savings goals: each adds what it needs a month to the suggested split. */
  goals: SavingsGoal[]
  /** Debts they're paying off, for the payoff forecast. */
  debts?: Debt[]
  /** What they own, for net worth. */
  assets?: Asset[]
  /** Net worth by month, recorded as they update it (never filled in for months they didn't). */
  worth?: WorthSnap[]
  /** Count the tax owed so far this year as something they owe, in net worth. */
  worthTax?: boolean
  /** The debt plan they've chosen and the extra they'd pay each month. */
  debtStrategy?: { order: "avalanche" | "snowball"; extra: number; lump?: number }
  /** What's actually been put aside for tax, and paid to HMRC (the tax pot tracker). */
  taxPot: TaxMove[]
  /** Payments into ISAs, for the yearly allowance tracker. */
  isaIn?: IsaPayIn[]
  /** How many months of essential outgoings they want their emergency fund to cover (their own choice). */
  emergencyMonths?: number
  /** Saved plans by month (YYYY-MM): made under "Next month", they become "This month" on the 1st. */
  plans: Record<string, MonthPlan>
  /** When "Next month" was chosen, which month that was (so it rolls over to "This month" on the 1st). */
  basisFor?: string
  /** What they said was in their accounts, and on which day: the starting point of the cash flow forecast. */
  cashStart?: { amount: number; date: string }
  /** The least they want in their accounts at any time: the forecast warns before the balance goes under it. */
  cashReserve?: number
  /** Bank statements: settings, and monthly totals read from the statements they uploaded (never the statements themselves). */
  bank?: BankState
  /** Older single next-month settings, moved into `plans` when loaded. */
  nextPick?: Record<string, boolean>
  nextShifts?: boolean
  nextExtra?: number
  nextExtraTaxed?: boolean
}
/** How often to remind them to upload a bank statement. */
export type BankRemind = "off" | "weekly" | "fortnightly" | "monthly"
/** Spending categories for bank statement lines: the budget's own, plus a few only a statement has. */
export type BankCat = OutCat | "work" | "tax" | "transfer" | "cash" | "shopping" | "other" | `c-${string}`
/** A category of their own ("Pets", "Kids' clubs"): an id starting "c-" and a name. */
export type CustomCat = { id: `c-${string}`; name: string }
/** One line from an uploaded statement, kept (unless they turn it off) so they can look through it and move it. */
export type BankTxn = { id: string; date: string; desc: string; amount: number; cat: BankCat; /** Which of their accounts it came from ("Monzo"). */ acct?: string }
/** One month's totals from bank statements: money in, money out, and money out by category. */
export type BankMonth = { in: number; out: number; cats: Partial<Record<BankCat, number>>; /** The accounts with a statement in this month. */ accts?: string[] }
export type BankState = {
  remind: BankRemind
  /** When a statement was last uploaded, and the last day it covered. */
  lastUpload?: string
  lastTo?: string
  /** The closing balance on the last statement (when it had a balance column). */
  balance?: { amount: number; date: string }
  months: Record<string, BankMonth>
  /** Short fingerprints of lines already counted, so uploading overlapping statements doesn't count twice. */
  seen: string[]
  /** Their own category for a payee (by a simplified payee name). */
  rules: Record<string, BankCat>
  /** What a payee turned out to be when they looked it up (by the same simplified name): "Car repair garage". */
  looked?: Record<string, { cat: BankCat; what: string }>
  /** Their answers on the subscriptions list, by payee: a subscription or not, and how often it's paid. */
  subs?: Record<string, { is?: boolean; every?: SubEvery; /** Where "not a subscription" moved its payments, so Undo can move them back. */ moved?: BankCat }>
  /** Their own categories. */
  custom?: CustomCat[]
  /** Names of the accounts they upload statements for ("Monzo", "Barclays current"). */
  accounts?: string[]
  /** Keep each statement line (date, description, amount, category) in their account. On unless turned off. */
  keepLines?: boolean
}
export type SubEvery = "week" | "month" | "quarter" | "year"
export const defaultBank = (): BankState => ({ remind: "monthly", months: {}, seen: [], rules: {} })
/** What's expected in a month: invoices and income ticked in or out, booked shifts, anything else. */
/** `received`: income they've said has arrived (true) or hasn't yet (false), overriding its date, by the same key as `picks`. */
export type MonthPlan = { picks: Record<string, boolean>; shifts: boolean; extra: number; extraTaxed: boolean; received?: Record<string, boolean> }
export const blankPlan = (): MonthPlan => ({ picks: {}, shifts: false, extra: 0, extraTaxed: true })
export const defaultBudget = (): Budget => ({
  active: "suggested", style: "balanced", essentials: 0, debt: 0, emergencyDone: false,
  basis: "month", ownIncome: 0, custom: [], incomes: [], moved: {}, outgoings: [], tips: true,
  plans: {}, goals: [], taxPot: [],
})
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normBudget(raw: any): Budget {
  const b: Budget = Object.assign(defaultBudget(), raw && typeof raw === "object" ? raw : {})
  b.custom = Array.isArray(b.custom) ? b.custom.slice(0, 8) : []
  b.incomes = Array.isArray(b.incomes) ? b.incomes : []
  b.moved = b.moved && typeof b.moved === "object" ? b.moved : {}
  b.outgoings = Array.isArray(b.outgoings) ? b.outgoings : []
  b.goals = Array.isArray(b.goals) ? b.goals.slice(0, 8) : []
  for (const g of b.goals) if (g && g.rate !== undefined) { const r = Number(g.rate); if (r > 0 && r <= 25) g.rate = Math.round(r * 100) / 100; else delete g.rate }
  const ymOk = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}$/.test(v)
  const pos = (v: unknown) => Math.max(0, Number(v) || 0)
  if (b.debts !== undefined) b.debts = Array.isArray(b.debts) ? b.debts.filter((x) => x && typeof x.id === "string").slice(0, 10).map((x) => {
    const q: Debt = { id: x.id, name: String(x.name || "").slice(0, 40), balance: pos(x.balance), apr: Math.min(100, pos(x.apr)), payment: pos(x.payment) }
    if (x.minimum !== undefined) q.minimum = pos(x.minimum)
    if (ymOk(x.promoEnds)) { q.promoEnds = x.promoEnds; q.afterApr = Math.min(100, pos(x.afterApr)) }
    if (Number(x.day) >= 1 && Number(x.day) <= 31) q.day = Math.round(Number(x.day))
    if (Array.isArray(x.paid)) q.paid = x.paid.filter(ymOk).slice(-24)
    return q
  }) : []
  const KINDS: AssetKind[] = ["current", "emergency", "savings", "isa", "lisa", "investments", "pension", "property", "other"]
  if (b.assets !== undefined) b.assets = Array.isArray(b.assets) ? b.assets.filter((x) => x && typeof x.id === "string").slice(0, 20).map((x) => ({
    id: x.id, name: String(x.name || "").slice(0, 40), kind: KINDS.includes(x.kind) ? x.kind : "other", value: pos(x.value),
    ...(typeof x.updated === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.updated) ? { updated: x.updated } : {}),
  })) : []
  if (b.worth !== undefined) b.worth = Array.isArray(b.worth) ? b.worth.filter((x) => x && ymOk(x.ym)).map((x) => ({ ym: x.ym, assets: pos(x.assets), debts: pos(x.debts) })).sort((a, c) => a.ym.localeCompare(c.ym)).slice(-120) : []
  if (b.debtStrategy !== undefined) {
    const k = b.debtStrategy
    b.debtStrategy = k && typeof k === "object" ? { order: k.order === "snowball" ? "snowball" : "avalanche", extra: pos(k.extra), ...(pos(k.lump) ? { lump: pos(k.lump) } : {}) } : undefined
    if (!b.debtStrategy) delete b.debtStrategy
  }
  b.taxPot = Array.isArray(b.taxPot) ? b.taxPot : []
  const ISA_KINDS = ["cash", "shares", "lisa", "ifisa"]
  if (b.isaIn !== undefined) b.isaIn = Array.isArray(b.isaIn) ? b.isaIn.filter((x) => x && typeof x.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(String(x.date)) && pos(x.amount) > 0)
    .map((x) => ({ id: x.id, date: x.date, kind: ISA_KINDS.includes(x.kind) ? x.kind : "cash", amount: pos(x.amount) })).slice(-200) : []
  if (b.emergencyMonths !== undefined) { const n = Math.round(Number(b.emergencyMonths)); if (n >= 1 && n <= 24) b.emergencyMonths = n; else delete b.emergencyMonths }
  b.plans = b.plans && typeof b.plans === "object" ? b.plans : {}
  if (b.cashReserve !== undefined && !(Number.isFinite(Number(b.cashReserve)) && Number(b.cashReserve) >= 0)) delete b.cashReserve
  if (b.cashStart && !(typeof b.cashStart === "object" && Number.isFinite(Number(b.cashStart.amount)) && /^\d{4}-\d{2}-\d{2}$/.test(String(b.cashStart.date)))) delete b.cashStart
  if (b.bank) {
    const k = b.bank
    b.bank = { ...defaultBank(), ...(typeof k === "object" ? k : {}) }
    if (!["off", "weekly", "fortnightly", "monthly"].includes(b.bank.remind)) b.bank.remind = "monthly"
    b.bank.months = b.bank.months && typeof b.bank.months === "object" ? b.bank.months : {}
    b.bank.seen = Array.isArray(b.bank.seen) ? b.bank.seen.slice(-4000) : []
    b.bank.rules = b.bank.rules && typeof b.bank.rules === "object" ? b.bank.rules : {}
    if (b.bank.subs !== undefined && (!b.bank.subs || typeof b.bank.subs !== "object")) delete b.bank.subs
    if (b.bank.looked !== undefined && (!b.bank.looked || typeof b.bank.looked !== "object")) delete b.bank.looked
    b.bank.custom = Array.isArray(b.bank.custom) ? b.bank.custom.filter((c) => c && typeof c.id === "string" && c.id.startsWith("c-") && typeof c.name === "string").slice(0, 40) : []
  }
  // The first version kept one set of next-month settings: they become the plan for next month
  if (b.nextPick || b.nextShifts || Number(b.nextExtra) > 0) {
    const t = new Date(), ym = isoOf(new Date(t.getFullYear(), t.getMonth() + 1, 1)).slice(0, 7)
    if (!b.plans[ym]) b.plans[ym] = { picks: b.nextPick || {}, shifts: !!b.nextShifts, extra: Math.max(0, Number(b.nextExtra) || 0), extraTaxed: b.nextExtraTaxed !== false }
  }
  delete b.nextPick; delete b.nextShifts; delete b.nextExtra; delete b.nextExtraTaxed
  // Keep about a year of plans
  b.plans = Object.fromEntries(Object.entries(b.plans).sort(([a], [c]) => a.localeCompare(c)).slice(-13))
  // Older budgets had one essentials figure and one debt figure: carry them over as outgoings, once
  if (!b.outgoings.length && (Number(b.essentials) > 0 || Number(b.debt) > 0)) {
    if (Number(b.essentials) > 0) b.outgoings.push({ id: "old-essentials", name: "Essentials", cat: "essential", amount: Number(b.essentials) })
    if (Number(b.debt) > 0) b.outgoings.push({ id: "old-debt", name: "Debt repayments", cat: "debt", amount: Number(b.debt) })
    b.essentials = 0; b.debt = 0
  }
  return b
}

/* ---------- shifts (booked work, before it's logged) ---------- */
export type Shift = {
  id: string
  date: string // YYYY-MM-DD the shift starts
  start: string // HH:MM
  end: string // HH:MM (earlier than start means it ends the next day)
  /** Unpaid break, in minutes. */
  breakMins: number
  clientId?: string
  /** Where, when it isn't a saved pharmacy. */
  place?: string
  pay: "hourly" | "fixed"
  /** £ per hour, or £ for the whole shift. */
  rate: number
  notes: string
  /** The log entry made from this shift once it was worked. */
  entryId?: string
  /** The matching Google Calendar event, and the shift as it was when last sent there. */
  gcalId?: string
  gcalSent?: string
  /** Imported from this Google Calendar event: it's already in their calendar, so it isn't added there again. */
  fromCal?: string
  /** Shifts booked together as a weekly repeat share this, so later ones can be changed together. */
  series?: string
  /** Getting there: by car or public transport (default: the profile's choice), from where (default: home). */
  travel?: TravelMode
  from?: string
  /** Door-to-door minutes typed in by the person (needed for public transport; overrides the driving estimate). */
  travelMins?: number
  /** Cached driving estimate for this shift's from → to. */
  trip?: Trip
  /** Mileage after the shift was logged: added to the log, or not wanted this time. */
  mileage?: "added" | "skipped"
  /** Booked through the shift board: the board shift's id. */
  boardId?: string
  /** Didn't go ahead: the pharmacy cancelled it (when they told you, and any cancellation fee logged). */
  cancelled?: { at: string; fee?: number; entryId?: string }
  created: string
}
export type CompanyDetails = {
  on: boolean
  /** The full name as registered (it must appear like this on invoices). */
  name: string
  number: string
  /** "england-wales", "scotland", "northern-ireland" (as Companies House gives it), or "" if not known. */
  jurisdiction: string
  line1: string; line2: string; town: string; county: string; postcode: string
  /** From Companies House: "active", "dissolved"… and when it was checked. */
  status?: string
  checked?: string
  /** Also print the number and registered office on invoices (only the name is required on them). */
  showOnInvoice: boolean
}
export const JURISDICTION: Record<string, string> = { "england-wales": "England and Wales", wales: "Wales", scotland: "Scotland", "northern-ireland": "Northern Ireland" }
/** The registered office as one line. */
export const officeText = (c: Pick<CompanyDetails, "line1" | "line2" | "town" | "county" | "postcode">) =>
  [c.line1, c.line2, c.town, c.county, c.postcode].map((x) => (x || "").trim()).filter(Boolean).join(", ")
export type TravelMode = "drive" | "transit"
/** A driving estimate between two places, worked out with free routing (no live traffic). */
export type Trip = { key: string; mins?: number; miles?: number; approximate?: boolean; lat?: number; lng?: number; failed?: boolean }
export type ShiftCal = {
  /** Put shifts in Google Calendar automatically while connected. */
  sync: boolean
  /** Google events still to delete (their shift was deleted while not connected). */
  deletes: string[]
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function normShiftCal(raw: any): ShiftCal {
  const c = raw && typeof raw === "object" ? raw : {}
  return { sync: c.sync !== false, deletes: Array.isArray(c.deletes) ? c.deletes : [] }
}

export type Data = {
  shifts: Shift[]
  shiftCal: ShiftCal
  budget: Budget
  services: Service[]
  clients: Client[]
  journeys: Journey[]
  expenses: Expense[]
  entries: Entry[]
  invoices: Invoice[]
  /** Statement lines kept from bank statement uploads (lib/bank.ts), newest two years. */
  bankTxns: BankTxn[]
  /** My journey (lib/plan.ts). Private to them. */
  plan: Plan
  profile: Profile
  meta: { ratesV?: string; [k: string]: unknown }
}
export type Status = "paid" | "unpaid" | "overdue"

/* ---------- small helpers ---------- */
export const uid = () => {
  const a = new Uint8Array(6)
  crypto.getRandomValues(a)
  return [...a].map((b) => b.toString(16).padStart(2, "0")).join("")
}
const pad = (n: number) => String(n).padStart(2, "0")
/** Local calendar date, never UTC (avoids off-by-one in UK summer time). */
export const isoOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => isoOf(new Date())
export const parseISO = (s: string) => new Date(s + "T00:00:00")
export const addDays = (s: string, n: number) => {
  const d = parseISO(s)
  d.setDate(d.getDate() + n)
  return isoOf(d)
}
export const daysBetween = (a: string, b: string) => Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000)
export const money = (n: number) =>
  "£" + (Number(n) || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const fmtDate = (s?: string | null) => {
  if (!s) return ""
  const d = parseISO(s)
  return isNaN(d.getTime()) ? s : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
}
export const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
}
export const plural = (n: number, w: string, p?: string) => `${n} ${n === 1 ? w : p || w + "s"}`
export const initials = (name: string) =>
  (name || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase() || "?"
/** When the tax, National Insurance, mileage, allowance and savings figures were last checked against GOV.UK. */
export const RATES_CHECKED = "2026-11-24"

/** Sort code "123456" or "12 34 56" → "12-34-56"; null if it isn't 6 digits. */
export function tidySortCode(v: string) {
  const d = v.replace(/[\s-]/g, "")
  return /^\d{6}$/.test(d) ? `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}` : null
}
/** Account number without spaces; null unless it's 6 to 8 digits. */
export function tidyAccountNumber(v: string) {
  const d = v.replace(/\s/g, "")
  return /^\d{6,8}$/.test(d) ? d : null
}

/** The name to greet someone by: what they asked to be called, else their first name. */
export const callName = (p: Pick<Profile, "preferredName" | "fullName">, fallback = "") =>
  (p.preferredName || "").trim() || (p.fullName || fallback || "").trim().split(/\s+/)[0] || ""

/** Round to whole pence. */
export const pence = (n: number) => Math.round((Number(n) || 0) * 100) / 100
export const entryAmt = (e: Pick<Entry, "qty" | "fee">) => (Number(e.qty) || 0) * (Number(e.fee) || 0)

/* ---------- defaults ---------- */
export const STD_SERVICES = (): Service[] => [
  { id: uid(), name: "Pharmacy First", fee: 2 },
  { id: uid(), name: "Hypertension Case Finding", fee: 2 },
  { id: uid(), name: "Contraception Service", fee: 2 },
  { id: uid(), name: "DMS Completed", fee: 4 },
  { id: uid(), name: "Flu Vaccine", fee: 2 },
  { id: uid(), name: "Covid Vaccine", fee: 2 },
  { id: uid(), name: "Travel Vaccine", fee: 5 },
  { id: uid(), name: "Anti-Malaria Sale", fee: 5 },
  { id: uid(), name: "Private Weight Loss Clinic", fee: 10 },
  { id: uid(), name: "Hours Worked (£25/hr)", fee: 25, unit: "hour" },
  { id: uid(), name: "Mileage", fee: 0.5, unit: "mile" },
]
/** A service still on its starting price: an example to show how logging works, not what pharmacies pay. */
const EXAMPLE_FEES = new Map(STD_SERVICES().map((x) => [x.name, x.fee]))
export const exampleFee = (s: Pick<Service, "name" | "fee">) => EXAMPLE_FEES.get(s.name) === s.fee
export const UNITS: [Unit, string, string][] = [["each", "each", "Quantity"], ["mile", "per mile", "Miles"], ["hour", "per hour", "Hours"]]
export const unitOf = (s?: Pick<Service, "unit" | "name">): Unit => s?.unit || (s && /hour/i.test(s.name) ? "hour" : s && /mile/i.test(s.name) ? "mile" : "each")
/** "12.5 miles", "7.5 hours", "3" */
export function qtyText(qty: number, unit?: Unit) {
  const n = Number(qty) || 0
  const v = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "")
  if (unit === "mile") return `${v} ${n === 1 ? "mile" : "miles"}`
  if (unit === "hour") return `${v} ${n === 1 ? "hour" : "hours"}`
  return v
}
export const feeText = (fee: number, unit?: Unit) => money(fee) + (unit === "mile" ? "/mile" : unit === "hour" ? "/hr" : "")
/**
 * The lines as they appear on the invoice (preview, PDF, print and email): rows with the same name
 * become one row, adding up the quantities and amounts. The saved lines stay as they are, so they
 * can still be edited separately.
 */
export function shownLines(inv: Pick<Invoice, "lines">): InvoiceLine[] {
  const out: InvoiceLine[] = []
  const at: Record<string, number> = {}
  for (const l of inv.lines) {
    const k = l.name.trim().toLowerCase() + "|" + (l.unit || "")
    if (at[k] === undefined) { at[k] = out.length; out.push({ ...l }); continue }
    const m = out[at[k]]
    const mixed = m.mixed || l.mixed || m.fee !== l.fee
    m.qty = Math.round((m.qty + l.qty) * 100) / 100
    m.amt = pence(m.amt + l.amt)
    if (mixed) Object.assign(m, { mixed: true, fee: m.qty ? pence(m.amt / m.qty) : 0 })
  }
  return out
}
/** The rate shown on an invoice line: "Various" when it merges different fees. */
export const rateText = (l: InvoiceLine) => (l.mixed ? "Various" : feeText(l.fee, l.unit))
/** Totals after editing: each line's amount (quantity × rate, unless it's a merged line), and the invoice total, in whole pence. */
export function retotal(inv: Invoice) {
  inv.lines = inv.lines.map((l) => ({ ...l, qty: Number(l.qty) || 0, fee: Number(l.fee) || 0, amt: pence(l.mixed ? Number(l.amt) || 0 : (Number(l.qty) || 0) * (Number(l.fee) || 0)) }))
  inv.total = pence(inv.lines.reduce((a, l) => a + l.amt, 0))
  return inv
}
export const defaultProfile = (): Profile => ({
  fullName: "", tradingName: "", gphc: "", phone: "", email: "", address: "",
  billToName: "", billToEmail: "", billToAddress: "",
  accountName: "", bankName: "", sortCode: "", accountNumber: "",
  terms: "14th", prefix: "INV", nextNo: 1,
  followUpDays: 0, followUpRepeat: 7, calendar: true, sendVia: "mine",
  vehicle: "car", scotland: false, otherIncome: 0, taxBasis: "cash",
})
export function newData(name = ""): Data {
  const profile = defaultProfile()
  profile.fullName = name
  profile.accountName = name
  return { shifts: [], shiftCal: normShiftCal(null), budget: defaultBudget(), services: STD_SERVICES(), clients: [], journeys: [], expenses: [], entries: [], invoices: [], bankTxns: [], plan: emptyPlan(), profile, meta: { ratesV: "d1", mileage: 1, clients: 1 } }
}
export const emptyPlan = (): Plan => ({ areas: [], goals: [], projects: [], tasks: [], habits: [], blocks: [] })
const LIFE_AREAS: LifeArea[] = ["health", "career", "relationships", "growth", "money", "life"]
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "")
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}$/.test(v)
const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const objs = (v: unknown, max: number, needId = true): any[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && (!needId || (typeof x.id === "string" && x.id))).slice(needId ? 0 : -max, needId ? max : undefined) : [])
const checks = (v: unknown, max: number): Check[] => objs(v, max).filter((x) => str(x.text, 200).trim()).map((x) => ({ id: x.id, text: str(x.text, 200), done: x.done === true }))
const opt = <K extends string>(k: K, v: unknown) => (typeof v === "string" && v ? { [k]: v } : {}) as Partial<Record<K, string>>
/** Older plans: "learning" became Personal growth, "life" stays as Home and life. */
const areaOf = (a: unknown): LifeArea => (a === "learning" ? "growth" : LIFE_AREAS.includes(a as LifeArea) ? (a as LifeArea) : "career")
/** One entry per week (the last one wins), oldest first. */
function dedupeW<T extends { w: string }>(list: T[]): T[] { const m = new Map<string, T>(); for (const x of list) m.set(x.w, x); return [...m.values()].sort((a, b) => a.w.localeCompare(b.w)) }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normPlan(raw: any): Plan {
  const c = raw && typeof raw === "object" ? raw : {}
  const seen = new Set<string>()
  const areas = (Array.isArray(c.areas) ? c.areas : []).filter((a: { id?: unknown }) => a && LIFE_AREAS.includes(a.id as LifeArea) && !seen.has(a.id as string) && seen.add(a.id as string))
    .map((a: { id: LifeArea; vision?: unknown }) => ({ id: a.id, ...(str(a.vision, 1000).trim() ? { vision: str(a.vision, 1000) } : {}) }))
  // Older plans kept goals as "milestones"
  const goals: Goal[] = objs(c.goals ?? c.milestones, 100).filter((m) => str(m.title, 120).trim()).map((m) => {
    const ms = m.measure && typeof m.measure === "object" ? m.measure : null
    return {
      id: m.id, title: str(m.title, 120), area: areaOf(m.area), ...opt("parentId", m.parentId), ...(str(m.why, 500).trim() ? { why: str(m.why, 500) } : {}),
      ...(isMonth(m.by) ? { by: m.by } : {}),
      ...(ms && str(ms.unit, 30).trim() && num(ms.target) !== num(ms.start) ? { measure: { unit: str(ms.unit, 30), start: num(ms.start), target: num(ms.target), now: num(ms.now), log: (Array.isArray(ms.log) ? ms.log : []).filter((x: { d?: unknown }) => x && isDay(x.d)).slice(-120).map((x: { d: string; v: unknown }) => ({ d: x.d, v: num(x.v) })), ...(ms.health === "weight" ? { health: "weight" as const } : {}) } } : {}),
      steps: checks(m.steps, 30), ...(str(m.notes, 2000) ? { notes: str(m.notes, 2000) } : {}), ...opt("goalId", m.goalId),
      ...(isDay(m.done) ? { done: m.done } : {}), ...(typeof m.shareId === "string" && /^[A-Za-z0-9]{10,40}$/.test(m.shareId) ? { shareId: m.shareId } : {}), created: str(m.created, 40),
    }
  })
  const ids = new Set(goals.map((g) => g.id))
  for (const g of goals) if (g.parentId && (!ids.has(g.parentId) || g.parentId === g.id)) delete g.parentId
  const projects: Project[] = objs(c.projects, 100).filter((x) => str(x.title, 120).trim()).map((x) => ({ id: x.id, title: str(x.title, 120), ...opt("goalId", x.goalId), ...(isDay(x.done) ? { done: x.done } : {}), created: str(x.created, 40) }))
  const tasks: PlanTask[] = objs(c.tasks, 500).filter((x) => str(x.title, 200).trim()).map((x) => ({
    id: x.id, title: str(x.title, 200), ...opt("goalId", x.goalId), ...opt("projectId", x.projectId), ...(isDay(x.due) ? { due: x.due } : {}),
    priority: x.priority === 1 || x.priority === 3 ? x.priority : 2, subtasks: checks(x.subtasks, 30),
    ...(["daily", "weekdays", "weekly", "monthly"].includes(x.repeat) ? { repeat: x.repeat } : {}), ...(isDay(x.done) ? { done: x.done } : {}),
    ...(isDay(x.start) ? { start: x.start } : {}), ...(isTime(x.time) ? { time: x.time } : {}), ...(str(x.notes, 2000).trim() ? { notes: str(x.notes, 2000) } : {}),
    ...(x.amount && typeof x.amount === "object" && str(x.amount.unit, 30).trim() && num(x.amount.target) !== num(x.amount.start)
      ? { amount: { unit: str(x.amount.unit, 30), start: num(x.amount.start), target: num(x.amount.target), now: num(x.amount.now), mode: x.amount.mode === "set" ? "set" as const : "add" as const } } : {}),
    created: str(x.created, 40),
  }))
  const habits: Habit[] = objs(c.habits, 40).filter((x) => str(x.title, 120).trim()).map((x) => {
    const days = (Array.isArray(x.days) ? x.days : []).filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6)
    const kind: HabitKind = x.kind === "number" || x.kind === "avoid" ? x.kind : "check"
    const n: Record<string, number> = {}
    if (x.n && typeof x.n === "object") for (const k of Object.keys(x.n).filter(isDay).sort().slice(-400)) if (typeof x.n[k] === "number" && Number.isFinite(x.n[k])) n[k] = x.n[k]
    const notes: Record<string, string> = {}
    if (x.notes && typeof x.notes === "object") for (const k of Object.keys(x.notes).filter(isDay).sort().slice(-200)) if (str(x.notes[k], 500).trim()) notes[k] = str(x.notes[k], 500)
    // One reminder time became a list (up to 3)
    const reminders = [...new Set<string>([...(Array.isArray(x.reminders) ? x.reminders : []), x.remind].filter(isTime))].sort().slice(0, 3)
    return {
      id: x.id, title: str(x.title, 120), ...opt("goalId", x.goalId), days: days.length ? [...new Set<number>(days)].sort() : [0, 1, 2, 3, 4, 5, 6],
      ...(Number.isInteger(x.perWeek) && x.perWeek >= 1 && x.perWeek <= 6 && kind === "check" ? { perWeek: x.perWeek } : {}),
      log: [...new Set<string>((Array.isArray(x.log) ? x.log : []).filter(isDay))].sort().slice(-400), ...(x.paused === true ? { paused: true } : {}), created: str(x.created, 40),
      ...(kind !== "check" ? { kind } : {}),
      ...(kind === "check" && Number.isInteger(x.times) && x.times >= 2 && x.times <= 20 ? { times: x.times } : {}),
      ...(kind === "number" ? { unit: str(x.unit, 30), aim: num(x.aim), aimDir: x.aimDir === "max" ? "max" as const : "min" as const } : {}),
      ...(Object.keys(n).length ? { n } : {}),
      ...(reminders.length ? { reminders } : {}),
      ...(Number.isInteger(x.streakGoal) && x.streakGoal >= 2 && x.streakGoal <= 1000 ? { streakGoal: x.streakGoal } : {}),
      ...(x.withNotes === true ? { withNotes: true } : {}), ...(Object.keys(notes).length ? { notes } : {}),
      // Steps, sleep and the like only for number habits; a workout only for done-or-not ones
      ...(HEALTH_METRICS.includes(x.health) && (x.health === "workout" ? kind === "check" && !(Number.isInteger(x.times) && x.times >= 2) : kind === "number") ? { health: x.health as HealthMetric } : {}),
    }
  })
  const blocks: TimeBlock[] = objs(c.blocks, 300).filter((x) => str(x.title, 120).trim() && isDay(x.date) && isTime(x.start) && isTime(x.end) && x.end > x.start)
    .map((x) => ({
      id: x.id, title: str(x.title, 120), date: x.date, start: x.start, end: x.end, ...opt("goalId", x.goalId), ...opt("taskId", x.taskId), ...opt("gcal", x.gcal),
      ...(["daily", "weekdays", "weekly"].includes(x.repeat) ? { repeat: x.repeat as BlockRepeat, ...(isDay(x.until) && x.until >= x.date ? { until: x.until } : {}),
        ...(Array.isArray(x.skip) && x.skip.some(isDay) ? { skip: [...new Set<string>(x.skip.filter(isDay))].sort().slice(-200) } : {}) } : {}),
    }))
  const reviews: Review[] = objs(c.reviews, 104, false).filter((r) => isDay(r.w)).map((r) => ({ w: r.w, ...(str(r.well, 1000).trim() ? { well: str(r.well, 1000) } : {}), ...(str(r.hard, 1000).trim() ? { hard: str(r.hard, 1000) } : {}), ...(str(r.focus, 300).trim() ? { focus: str(r.focus, 300) } : {}) }))
  const history: Snapshot[] = objs(c.history, 104, false).filter((h) => isDay(h.w)).map((h) => {
    const g: Record<string, number> = {}
    if (h.goals && typeof h.goals === "object") for (const k of Object.keys(h.goals).slice(0, 100)) if (typeof h.goals[k] === "number" && h.goals[k] >= 0 && h.goals[k] <= 100) g[k] = Math.round(h.goals[k])
    return { w: h.w, goals: g, habits: typeof h.habits === "number" && h.habits >= 0 && h.habits <= 100 ? Math.round(h.habits) : null }
  })
  const guide = c.guide && typeof c.guide === "object" ? { ...(Array.isArray(c.guide.done) ? { done: [...new Set<string>(c.guide.done.filter((x: unknown) => typeof x === "string" && x.length <= 30))].slice(0, 30) } : {}), ...(c.guide.off === true ? { off: true } : {}) } : null
  return {
    ...(str(c.vision, 1500).trim() ? { vision: str(c.vision, 1500) } : {}), areas, goals, projects, tasks, habits, blocks,
    ...(reviews.length ? { reviews: dedupeW(reviews) } : {}), ...(history.length ? { history: dedupeW(history) } : {}), ...(guide && Object.keys(guide).length ? { guide } : {}),
  }
}

/** Fill in anything missing, so old back-ups and older saved data still load. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalize(raw: any): Data {
  const d = raw && typeof raw === "object" ? raw : {}
  const meta = d.meta && typeof d.meta === "object" ? d.meta : {}
  const profile: Profile = Object.assign(defaultProfile(), d.profile || {})
  if (!profile.fullName && meta.yourName) profile.fullName = meta.yourName
  if (profile.role && !["locum", "employed", "owner", "student", "money"].includes(profile.role)) delete profile.role
  if (profile.sections !== undefined && !Array.isArray(profile.sections)) delete profile.sections
  if (Array.isArray(profile.sections)) profile.sections = profile.sections.filter((x) => typeof x === "string")
  if (!profile.billToName && meta.pharmacyName) profile.billToName = meta.pharmacyName
  // My journey used to be kept in the profile: it now has its own document
  const plan = normPlan(d.plan ?? profile.career)
  delete profile.career
  const invoices: Invoice[] = (Array.isArray(d.invoices) ? d.invoices : []).map((i: Invoice) => ({
    ...i, reminders: i.reminders || [], to: i.to || { name: "", address: "", email: "" },
    from: i.from || ({} as Invoice["from"]), pay: i.pay || ({} as Invoice["pay"]), lines: i.lines || [],
  }))
  const services: Service[] = Array.isArray(d.services) ? d.services : STD_SERVICES()
  // Mileage became a standard service: add it once to older trackers
  if (!meta.mileage) {
    if (!services.some((s) => /mile/i.test(s.name))) services.push({ id: uid(), name: "Mileage", fee: 0.5, unit: "mile" })
    meta.mileage = 1
  }
  const clients: Client[] = Array.isArray(d.clients) ? d.clients : []
  // Pharmacy profiles replaced the single "Bill to" block: turn it into the first saved pharmacy
  if (!meta.clients) {
    if (!clients.length && profile.billToName) {
      clients.push({ id: uid(), name: profile.billToName, contact: "", email: profile.billToEmail, phone: "", address: profile.billToAddress, notes: "", created: new Date().toISOString() })
    }
    // Earlier invoices: link them to a saved pharmacy with the same name, saving any that aren't there yet
    for (const i of invoices) {
      if (i.clientId || !i.to?.name) continue
      let c = clients.find((x) => x.name.trim().toLowerCase() === i.to.name.trim().toLowerCase())
      if (!c) clients.push((c = { id: uid(), name: i.to.name, contact: "", email: i.to.email || "", phone: "", address: i.to.address || "", notes: "", created: i.created || new Date().toISOString() }))
      i.clientId = c.id
    }
    meta.clients = 1
  }
  return {
    shifts: Array.isArray(d.shifts) ? d.shifts : [],
    shiftCal: normShiftCal(d.shiftCal),
    budget: normBudget(d.budget),
    services,
    clients,
    journeys: Array.isArray(d.journeys) ? d.journeys : [],
    expenses: Array.isArray(d.expenses) ? d.expenses : [],
    entries: Array.isArray(d.entries) ? d.entries : [],
    invoices,
    bankTxns: Array.isArray(d.bankTxns) ? d.bankTxns.filter((t: BankTxn) => t && typeof t.date === "string" && typeof t.amount === "number") : [],
    plan,
    profile,
    meta,
  }
}

/* ---------- date ranges ---------- */
export type RangeMode = "month" | "last" | "all" | "custom"
export type Range = { mode: RangeMode; from: string; to: string }
function monthBounds(offset: number) {
  const now = new Date()
  const y = now.getFullYear(), m = now.getMonth() + offset
  return [isoOf(new Date(y, m, 1)), isoOf(new Date(y, m + 1, 0))]
}
export function inRange(r: Range, d: string) {
  if (r.mode === "all") return true
  if (r.mode === "month" || r.mode === "last") {
    const [a, b] = monthBounds(r.mode === "last" ? -1 : 0)
    return d >= a && d <= b
  }
  if (r.from && d < r.from) return false
  if (r.to && d > r.to) return false
  return true
}
export function rangeLabel(r: Range) {
  const now = new Date()
  if (r.mode === "all") return "All time"
  if (r.mode === "month") return now.toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  if (r.mode === "last")
    return new Date(now.getFullYear(), now.getMonth() - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
  return (r.from ? fmtDate(r.from) : "Start") + " – " + (r.to ? fmtDate(r.to) : "today")
}

/* ---------- invoices ---------- */
export function dueDate(issued: string, terms: Terms) {
  if (terms === "14th") {
    const d = parseISO(issued)
    return isoOf(new Date(d.getFullYear(), d.getMonth() + 1, 14))
  }
  return addDays(issued, Number(terms) || 0)
}
export function termsText(terms: Terms, due: string) {
  if (terms === "14th") return `Payment due no later than the 14th of the following month (${fmtDate(due)}).`
  if (terms === "0") return "Payment due on receipt."
  return `Payment due within ${terms} days (${fmtDate(due)}).`
}
export const TERMS_OPTIONS: [Terms, string][] = [
  ["14th", "By the 14th of the following month"],
  ["0", "On receipt"],
  ["7", "Within 7 days"],
  ["14", "Within 14 days"],
  ["30", "Within 30 days"],
]
export const invStatus = (i: Invoice, t = today()): Status => (i.status === "paid" ? "paid" : t > i.due ? "overdue" : "unpaid")
export const overdueList = (d: Data) =>
  d.invoices.filter((i) => invStatus(i) === "overdue").sort((a, b) => a.due.localeCompare(b.due))
/** The date the next follow-up is due for an unpaid invoice, or null when paid. */
export function nextFollowUp(i: Invoice, p: Profile): string | null {
  if (i.status === "paid") return null
  const first = addDays(i.due, Math.max(0, Number(p.followUpDays) || 0) + 1)
  const last = i.reminders[i.reminders.length - 1]
  if (!last) return first
  const again = addDays(isoOf(new Date(last)), Math.max(1, Number(p.followUpRepeat) || 7))
  return again > first ? again : first
}
export const followUpsDue = (d: Data) =>
  d.invoices
    .filter((i) => {
      // Past invoices added from files weren't made here, so KASA.Rx doesn't send follow-ups for them
      if (i.imported) return false
      const n = nextFollowUp(i, d.profile)
      return n !== null && today() >= n
    })
    .sort((a, b) => a.due.localeCompare(b.due))
export const FOLLOW_UP_DAYS: [number, string][] = [[0, "The day after it’s due"], [3, "3 days after it’s due"], [7, "A week after it’s due"], [14, "Two weeks after it’s due"]]
export const FOLLOW_UP_REPEAT: [number, string][] = [[3, "Every 3 days"], [7, "Every week"], [14, "Every two weeks"], [30, "Every month"]]

export function invoiceEmailText(inv: Invoice, p: Profile) {
  const subject = `Invoice ${inv.number} from ${inv.from.trading || inv.from.name} (${money(inv.total)})`
  const lines = [
    `Dear ${inv.to.name || "Sir or Madam"},`,
    "",
    `Please find below invoice ${inv.number} for services in ${inv.period}.`,
    "",
    ...shownLines(inv).map((l) => `• ${l.name}: ${l.mixed ? `${qtyText(l.qty, l.unit)}, various fees` : `${qtyText(l.qty, l.unit)} × ${feeText(l.fee, l.unit)}`} = ${money(l.amt)}`),
    "",
    `${depositOf(inv) ? "Total" : "Total due"}: ${money(inv.total)}`,
    `Invoice date: ${fmtDate(inv.issued)}`,
    ...(depositOf(inv) ? [
      `Deposit: ${money(inv.deposit!.amount)}, due by ${fmtDate(inv.deposit!.due)}${inv.deposit!.paidDate ? ` (received ${fmtDate(inv.deposit!.paidDate)}, thank you)` : ""}`,
      `Balance: ${money(Math.round((inv.total - inv.deposit!.amount) * 100) / 100)}, due by ${fmtDate(inv.due)}`,
    ] : [`Due date: ${fmtDate(inv.due)}`]),
    "",
  ]
  const pay = inv.pay
  if (pay.sortCode || pay.accountNumber) {
    lines.push("Payment details:")
    if (pay.accountName) lines.push("Account name: " + pay.accountName)
    if (pay.bankName) lines.push("Bank: " + pay.bankName)
    if (pay.sortCode) lines.push("Sort code: " + pay.sortCode)
    if (pay.accountNumber) lines.push("Account number: " + pay.accountNumber)
    lines.push("Reference: " + inv.number, "")
  }
  lines.push(termsText(inv.terms || "14th", inv.due), "", "Kind regards,", inv.from.name || p.fullName)
  if (p.phone) lines.push(p.phone)
  return { subject, body: lines.join("\n") }
}

export const nextNumber = (p: Profile) => `${(p.prefix || "INV").trim()}-${String(p.nextNo || 1).padStart(4, "0")}`

/** Entries ready to invoice for a pharmacy: in range, not invoiced, logged for it (or for no pharmacy). */
export const pendingFor = (d: Data, r: Range, clientId?: string) =>
  d.entries.filter((e) => inRange(r, e.date) && !e.invoiced && (!clientId || !e.clientId || e.clientId === clientId))

/** Build an invoice from the entries in range that aren't on an invoice yet. */
export function draftInvoice(d: Data, r: Range, fallbackName: string, clientId?: string, opts: { strict?: boolean; period?: string } = {}) {
  // strict: only this pharmacy's own work, done by today (used for the automatic "ready to invoice" groups)
  const t = today()
  const pend = pendingFor(d, r, clientId).filter((e) => !opts.strict || (e.clientId === clientId && e.date <= t))
  if (!pend.length) return null
  const svc = (id: string) => d.services.find((s) => s.id === id)
  // One line per kind of work (for example all private fees together), even when the fee varied
  const groups: Record<string, InvoiceLine> = {}
  for (const e of pend) {
    const s = svc(e.serviceId)
    const name = s?.name ?? "—"
    const fee = Number(e.fee) || 0
    const k = name.trim().toLowerCase() + "|" + (unitOf(s) || "")
    groups[k] ??= { name, fee, qty: 0, amt: 0, unit: unitOf(s) }
    if (groups[k].fee !== fee) groups[k].mixed = true
    groups[k].qty += Number(e.qty) || 0
    groups[k].amt += entryAmt(e)
  }
  // Whole pence, so lines always add up to the total exactly (no floating-point leftovers)
  const lines = Object.values(groups).map((l) => {
    const qty = Math.round(l.qty * 100) / 100, amt = pence(l.amt)
    // A merged line's fee is the average (kept for the record; the invoice shows "Various")
    return l.mixed ? { ...l, qty, amt, fee: qty ? pence(amt / qty) : 0 } : { ...l, qty, amt }
  }).sort((a, b) => b.amt - a.amt)
  const total = pence(lines.reduce((s, l) => s + l.amt, 0))
  const dates = pend.map((e) => e.date).sort()
  const first = dates[0], last = dates[dates.length - 1]
  const p = d.profile
  const client = clientId ? d.clients.find((c) => c.id === clientId) : undefined
  const issued = today()
  const period = opts.period ||
    (r.mode === "month" || r.mode === "last" ? rangeLabel(r) : first === last ? fmtDate(first) : `${fmtDate(first)} – ${fmtDate(last)}`)
  const inv: Invoice = {
    id: uid(), number: nextNumber(p), issued, due: dueDate(issued, p.terms), terms: p.terms, period,
    from: { name: p.fullName || fallbackName, trading: p.company?.on && p.company.name.trim() ? p.company.name.trim() : p.tradingName, address: p.address, phone: p.phone, email: p.email, gphc: p.gphc,
      ...(p.company?.on && p.company.name.trim() && p.company.showOnInvoice && p.company.number ? { company: { number: p.company.number, where: JURISDICTION[p.company.jurisdiction] || "", office: officeText(p.company) } } : {}) },
    to: client ? { name: client.name, address: client.address, email: client.email } : { name: p.billToName, address: p.billToAddress, email: p.billToEmail },
    clientId: client?.id,
    pay: { accountName: p.accountName, bankName: p.bankName, sortCode: p.sortCode, accountNumber: p.accountNumber },
    lines, total, entryIds: pend.map((e) => e.id),
    status: "unpaid", paidDate: null, reminders: [], created: new Date().toISOString(),
  }
  return inv
}

/**
 * How firm the next reminder should be: a friendly first nudge, a firmer second one, then a firm request
 * with a deadline once it's a month late or has had two reminders already.
 */
export type ReminderStage = 1 | 2 | 3
export function reminderStage(inv: Invoice, on = today()): ReminderStage {
  const late = daysBetween(inv.due, on), sent = inv.reminders.length
  if (sent >= 2 || late >= 30) return 3
  if (sent >= 1 || late >= 14) return 2
  return 1
}
export const REMINDER_STAGE: Record<ReminderStage, string> = { 1: "Friendly reminder", 2: "Second reminder", 3: "Firm reminder" }

export function reminderText(inv: Invoice, p: Profile) {
  const late = daysBetween(inv.due, today())
  const stage = reminderStage(inv)
  const what = `invoice ${inv.number} for ${money(inv.total)}, issued on ${fmtDate(inv.issued)} for services in ${inv.period}`
  const subject = stage === 1 ? `Payment reminder: invoice ${inv.number} (${money(inv.total)})`
    : stage === 2 ? `Second reminder: invoice ${inv.number} (${money(inv.total)}) is overdue`
    : `Overdue invoice ${inv.number} (${money(inv.total)}): payment needed`
  const opening = stage === 1
    ? `This is a friendly reminder that ${what}, was due for payment on ${fmtDate(inv.due)}` + (late > 0 ? ` and is now ${plural(late, "day")} overdue.` : ".")
    : stage === 2
      ? `I’m following up on ${what}. It was due on ${fmtDate(inv.due)} and is now ${plural(Math.max(0, late), "day")} overdue. Please could you arrange payment as soon as possible, or let me know if there is a problem with the invoice.`
      : `${what[0].toUpperCase() + what.slice(1)}, is now ${plural(Math.max(0, late), "day")} overdue (it was due on ${fmtDate(inv.due)})${inv.reminders.length ? `, and I have sent ${plural(inv.reminders.length, "reminder")} already` : ""}. Please arrange payment within 7 days, or contact me straight away if anything is holding it up.`
  const lines = [`Dear ${inv.to.name || "Sir or Madam"},`, "", opening, ""]
  const pay = inv.pay
  if (pay.sortCode || pay.accountNumber) {
    lines.push("Payment can be made to:")
    if (pay.accountName) lines.push("Account name: " + pay.accountName)
    if (pay.bankName) lines.push("Bank: " + pay.bankName)
    if (pay.sortCode) lines.push("Sort code: " + pay.sortCode)
    if (pay.accountNumber) lines.push("Account number: " + pay.accountNumber)
    lines.push("Reference: " + inv.number, "")
  }
  lines.push("If payment has already been made, please ignore this message.", "", "Kind regards,", inv.from.name || p.fullName)
  if (p.phone) lines.push(p.phone)
  return { subject, body: lines.join("\n") }
}

/* ---------- storage layout ---------- */
// Saved as small documents: core settings, one per month of entries, one per invoice.
export type DocMap = Record<string, Record<string, unknown>>
export function buildDocs(d: Data): DocMap {
  const docs: DocMap = { core: { services: d.services, clients: d.clients, profile: d.profile, meta: d.meta, v: 2 } }
  // Journeys keep a route line each, so they get their own document instead of growing "core"
  if (d.journeys.length) docs.journeys = { journeys: d.journeys }
  // The budget (pots and other income) has its own document too
  docs.budget = { budget: d.budget }
  // Booked shifts too
  docs.shifts = { shifts: d.shifts, cal: d.shiftCal }
  // My journey too
  docs.plan = { plan: d.plan }
  const monthKey = (date: string) => "m-" + (/^\d{4}-\d{2}/.test(date || "") ? date.slice(0, 7) : "other")
  for (const e of d.entries) ((docs[monthKey(e.date)] ??= { entries: [] }).entries as Entry[]).push(e)
  for (const x of d.expenses) {
    const m = (docs[monthKey(x.date)] ??= { entries: [] })
    ;((m.expenses ??= []) as Expense[]).push(x)
  }
  for (const i of d.invoices) docs["inv-" + i.id] = { invoice: i }
  // Statement lines: a document per month
  for (const t of d.bankTxns || []) ((docs["b-" + t.date.slice(0, 7)] ??= { txns: [] }).txns as BankTxn[]).push(t)
  return JSON.parse(JSON.stringify(docs))
}
export function assembleDocs(docs: DocMap): Data | null {
  const core = docs.core
  if (!core) return null
  const d = { services: core.services, clients: core.clients, profile: core.profile, meta: core.meta || {}, journeys: (docs.journeys?.journeys as Journey[]) || [], budget: docs.budget?.budget as Budget | undefined, shifts: (docs.shifts?.shifts as Shift[]) || [], shiftCal: docs.shifts?.cal, plan: docs.plan?.plan, entries: [] as Entry[], expenses: [] as Expense[], invoices: [] as Invoice[], bankTxns: [] as BankTxn[] }
  for (const k of Object.keys(docs).sort()) {
    if (k.startsWith("m-")) {
      d.entries.push(...((docs[k].entries as Entry[]) || []))
      d.expenses.push(...((docs[k].expenses as Expense[]) || []))
    }
    else if (k.startsWith("inv-") && docs[k].invoice) d.invoices.push(docs[k].invoice as Invoice)
    else if (k.startsWith("b-")) d.bankTxns.push(...((docs[k].txns as BankTxn[]) || []))
  }
  return normalize(d)
}

/* ---------- figures for the invoices page ---------- */
const ymOf = (iso: string) => iso.slice(0, 7)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
/** The UK tax year (6 April – 5 April) containing a date. */
export function taxYear(onDate = today()) {
  const y = Number(onDate.slice(0, 4))
  const start = onDate >= `${y}-04-06` ? y : y - 1
  return { from: `${start}-04-06`, to: `${start + 1}-04-05`, label: `${start}/${String(start + 1).slice(2)}` }
}
/** The deposit, if it's a usable one (more than nothing, less than the total). */
export const depositOf = (i: Invoice): Deposit | null => (i.deposit && i.deposit.amount > 0 && i.deposit.amount < i.total ? i.deposit : null)
/** Money that has arrived for an invoice, by date: the deposit, then the rest when it's marked paid. */
export function paymentsOf(i: Invoice): { date: string; amount: number }[] {
  const dep = depositOf(i)
  const out: { date: string; amount: number }[] = []
  // A fully paid invoice with no deposit date recorded counts in full on the date it was paid
  const depPaid = dep && dep.paidDate ? dep.paidDate : null
  if (dep && depPaid) out.push({ date: depPaid, amount: dep.amount })
  if (i.status === "paid" && i.paidDate) out.push({ date: i.paidDate, amount: Math.round((i.total - (depPaid ? dep!.amount : 0)) * 100) / 100 })
  return out
}
/** What arrived for this invoice on dates that pass the test. */
export const receivedIn = (i: Invoice, ok: (date: string) => boolean) => paymentsOf(i).filter((x) => ok(x.date)).reduce((a, x) => a + x.amount, 0)
/** What's still owed on an invoice (the total less a deposit already paid). */
export const owedOf = (i: Invoice) => (i.status === "paid" ? 0 : Math.round((i.total - (depositOf(i)?.paidDate ? depositOf(i)!.amount : 0)) * 100) / 100)
export const daysToPay = (i: Invoice) => (i.status === "paid" && i.paidDate ? Math.max(0, daysBetween(i.issued, i.paidDate)) : null)
const avg = (xs: number[]) => (xs.length ? Math.round(sum(xs) / xs.length) : null)

export type MonthPoint = { ym: string; label: string; logged: number; paid: number }
/**
 * The last `n` months, by the month the work was done: what was logged (earned),
 * and how much of that work has been paid for so far (whenever the money arrived).
 */
export function monthly(d: Data, n = 6): MonthPoint[] {
  const now = new Date()
  return monthlyFrom(d, now.getFullYear(), now.getMonth() - (n - 1), n)
}
/** `n` months starting from `month` (0-based, may be negative or over 11) of `year`, as `monthly`. */
export function monthlyFrom(d: Data, year: number, month: number, n: number): MonthPoint[] {
  const out: MonthPoint[] = []
  // How much of each invoice is paid: all of it, or the part a paid deposit covers
  const share = new Map(d.invoices.map((i) => [i.id, i.status === "paid" ? 1 : i.total > 0 ? (i.total - owedOf(i)) / i.total : 0]))
  // Paid invoices whose entries are no longer in the log (e.g. older data) count in the month they were issued
  const linked = new Set(d.entries.map((e) => e.invoiceId).filter(Boolean))
  const unlinkedPaid = d.invoices.filter((i) => i.status === "paid" && !linked.has(i.id))
  for (let k = 0; k < n; k++) {
    const m = new Date(year, month + k, 1)
    const ym = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`
    out.push({
      ym,
      label: m.toLocaleDateString("en-GB", { month: "short" }),
      logged: sum(d.entries.filter((e) => ymOf(e.date) === ym).map(entryAmt)),
      paid:
        sum(d.entries.filter((e) => ymOf(e.date) === ym && e.invoiceId && share.get(e.invoiceId)).map((e) => entryAmt(e) * share.get(e.invoiceId!)!)) +
        sum(unlinkedPaid.filter((i) => ymOf(i.issued) === ym).map((i) => i.total)),
    })
  }
  return out
}

export type ClientStats = { billed: number; paid: number; owed: number; overdue: number; invoices: number; avgDays: number | null; lastInvoice: string | null; oldestDue: string | null }
export function clientStats(d: Data, clientId: string): ClientStats {
  const invs = d.invoices.filter((i) => i.clientId === clientId)
  const open = invs.filter((i) => i.status !== "paid")
  return {
    billed: sum(invs.map((i) => i.total)),
    paid: sum(invs.map((i) => i.total - owedOf(i))),
    owed: sum(open.map(owedOf)),
    overdue: sum(open.filter((i) => invStatus(i) === "overdue").map((i) => i.total)),
    invoices: invs.length,
    avgDays: avg(invs.map(daysToPay).filter((x): x is number => x !== null)),
    lastInvoice: invs.map((i) => i.issued).sort().pop() ?? null,
    oldestDue: open.map((i) => i.due).sort()[0] ?? null,
  }
}

export type Insight = { tone: "good" | "warn" | "danger" | "info"; text: string; action?: "summary" | "followups" | "clients" }
/** Plain-English observations, most useful first. */
export function insights(d: Data): Insight[] {
  const out: Insight[] = []
  const t = today()
  const months = monthly(d, 2)
  const [prev, cur] = months
  const overdue = d.invoices.filter((i) => invStatus(i) === "overdue")
  if (overdue.length) {
    const oldest = Math.max(...overdue.map((i) => daysBetween(i.due, t)))
    out.push({ tone: "danger", text: `${plural(overdue.length, "invoice")} overdue (${money(sum(overdue.map((i) => i.total)))}), the oldest by ${plural(oldest, "day")}.`, action: "followups" })
  }
  const uninvoiced = sum(d.entries.filter((e) => !e.invoiced && e.date < `${cur.ym}-01`).map(entryAmt))
  if (uninvoiced > 0) out.push({ tone: "warn", text: `${money(uninvoiced)} of work from earlier months hasn’t been invoiced yet.`, action: "summary" })
  if (cur.logged > 0 && prev.logged > 0) {
    const pct = Math.round(((cur.logged - prev.logged) / prev.logged) * 100)
    const dayOfMonth = Number(t.slice(8, 10))
    if (pct >= 0) out.push({ tone: "good", text: `You’ve logged ${money(cur.logged)} so far this month, ${pct}% more than all of last month.` })
    else if (dayOfMonth >= 25) out.push({ tone: "info", text: `${money(cur.logged)} logged this month, ${Math.abs(pct)}% less than last month.` })
    else out.push({ tone: "info", text: `${money(cur.logged)} logged so far this month (last month: ${money(prev.logged)}).` })
  }
  const payers = d.clients
    .map((c) => ({ c, s: clientStats(d, c.id), n: d.invoices.filter((i) => i.clientId === c.id && daysToPay(i) !== null).length }))
    .filter((x) => x.s.avgDays !== null && x.n >= 2)
    .sort((a, b) => (b.s.avgDays ?? 0) - (a.s.avgDays ?? 0))
  if (payers.length >= 2) out.push({ tone: "info", text: `${payers[0].c.name} is your slowest payer, at ${payers[0].s.avgDays} days on average; ${payers[payers.length - 1].c.name} pays fastest (${payers[payers.length - 1].s.avgDays} days).`, action: "clients" })
  else if (payers.length === 1) out.push({ tone: "info", text: `${payers[0].c.name} pays in ${payers[0].s.avgDays} days on average.`, action: "clients" })
  const ty = taxYear(t)
  const mileSvc = new Set(d.services.filter((s) => unitOf(s) === "mile").map((s) => s.id))
  const miles = d.entries.filter((e) => mileSvc.has(e.serviceId) && e.date >= ty.from && e.date <= ty.to)
  if (miles.length) out.push({ tone: "info", text: `${qtyText(sum(miles.map((e) => Number(e.qty) || 0)), "mile")} claimed in the ${ty.label} tax year (${money(sum(miles.map(entryAmt)))}).` })
  const bySvc: Record<string, number> = {}
  for (const e of d.entries.filter((e) => ymOf(e.date) === cur.ym)) bySvc[e.serviceId] = (bySvc[e.serviceId] || 0) + entryAmt(e)
  const top = Object.entries(bySvc).sort((a, b) => b[1] - a[1])[0]
  if (top && cur.logged > 0) {
    const s = d.services.find((x) => x.id === top[0])
    if (s) out.push({ tone: "info", text: `${s.name} is your biggest earner this month: ${money(top[1])}, ${Math.round((top[1] / cur.logged) * 100)}% of the total.` })
  }
  return out.slice(0, 5)
}

/* ---------- expenses ---------- */
export const EXPENSE_CATEGORIES: [ExpenseCategory, string, string][] = [
  ["travel", "Travel", "Train, bus, tram and taxi fares, and parking"],
  ["accommodation", "Accommodation", "Hotels for shifts away from home"],
  ["subsistence", "Food on overnight trips", "Meals while staying away for work"],
  ["fees", "Professional fees", "Memberships and journals for your locum work (with a PAYE job too, claim GPhC through your employment)"],
  ["insurance", "Indemnity insurance", "Professional indemnity cover"],
  ["training", "Training and CPD", "Courses that keep your current skills up to date"],
  ["phone", "Phone and internet", "The business share of your bills"],
  ["equipment", "Equipment and stationery", "Stationery, printing, postage, software and small office equipment"],
  ["accountancy", "Accountancy", "Accountant’s fees"],
  ["other", "Other", "Anything else wholly for work, such as uniforms (not everyday clothes)"],
]
export const categoryName = (c: ExpenseCategory) => EXPENSE_CATEGORIES.find((x) => x[0] === c)?.[1] ?? "Other"

/* ---------- mileage (HMRC simplified rates) ---------- */
export const VEHICLES: [Vehicle, string][] = [["car", "Car or van"], ["motorcycle", "Motorcycle"], ["bicycle", "Bicycle (no flat mileage rate)"]]
/** HMRC approved mileage rates for a tax year (first 10,000 business miles, then the rest). */
export function mileageRates(vehicle: Vehicle, taxYearStart: number) {
  if (vehicle === "motorcycle") return { first: 0.24, after: 0.24 }
  // HMRC's flat (simplified expenses) rates cover cars, goods vehicles and motorcycles, not bicycles:
  // bike costs are claimed as expenses or capital allowances instead
  if (vehicle === "bicycle") return { first: 0, after: 0 }
  // 55p from 6 April 2026 (45p before); 25p after 10,000 miles (gov.uk/simpler-income-tax-simplified-expenses/vehicles)
  return { first: taxYearStart >= 2026 ? 0.55 : 0.45, after: 0.25 }
}

/**
 * The trading allowance: a flat amount you can deduct from self-employed income INSTEAD of your
 * real expenses (you can't have both, and mileage counts as an expense). £1,000 until 5 April 2027;
 * £3,000 from 6 April 2027 (announced in the Autumn Budget 2026).
 */
export const tradingAllowance = (taxYearStart: number) => (taxYearStart >= 2027 ? 3000 : 1000)
export type DeductionMethod = "auto" | "expenses" | "allowance"
export function mileageAllowance(miles: number, vehicle: Vehicle, taxYearStart: number) {
  const r = mileageRates(vehicle, taxYearStart)
  const first = Math.min(miles, 10000)
  const after = Math.max(0, miles - 10000)
  return { first, after, rates: r, amount: first * r.first + after * r.after }
}
/** "LS1 4AP" style postcode inside any text (for pharmacy addresses). */
export const postcodeIn = (t: string) => (t.toUpperCase().match(/\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/) || []).slice(1).join(" ") || ""

/* ---------- UK tax estimate (2026/27 rates) ---------- */
// Sources: House of Commons Library "Direct taxes: rates and allowances 2026/27"; mygov.scot current rates.
const PA = 12570
const RUK_BANDS: [number, number, string][] = [[37700, 0.2, "Basic rate 20%"], [125140, 0.4, "Higher rate 40%"], [Infinity, 0.45, "Additional rate 45%"]]
// Scottish bands as widths of taxable income above the personal allowance
const SCOT_BANDS: [number, number, string][] = [
  [16537 - PA, 0.19, "Starter rate 19%"], [29526 - PA, 0.2, "Basic rate 20%"], [43662 - PA, 0.21, "Intermediate rate 21%"],
  [75000 - PA, 0.42, "Higher rate 42%"], [125140, 0.45, "Advanced rate 45%"], [Infinity, 0.48, "Top rate 48%"],
]
/** Their personal pension payments grossed up (relief at source adds 20%: £80 paid is £100 in the pension). */
export const pensionGross = (p: { pensionPaid?: number }) => Math.max(0, Number(p.pensionPaid) || 0) / 0.8
export type TaxLine = { label: string; amount: number; tax: number }
/**
 * Income tax on a year's income. `pensionGross`: personal pension contributions under relief at source, grossed
 * up (what they paid ÷ 0.8). GOV.UK ("Tax on your private pension", "Adjusted net income", checked 14 Dec 2026):
 * the grossed-up amount comes off adjusted net income for the personal allowance taper, and on top of the 20%
 * the provider claims, relief at the higher rates is claimed through Self Assessment: the rate above 20% (e.g. 20%
 * at 40%, 22% at 42%, 1% at 21%) up to the amount of income taxed at that rate.
 */
export function incomeTax(totalIncome: number, scotland = false, pensionGross = 0) {
  const pension = Math.max(0, pensionGross)
  const allowance = Math.max(0, PA - Math.max(0, totalIncome - pension - 100000) / 2)
  let taxable = Math.max(0, totalIncome - allowance)
  const lines: TaxLine[] = []
  let floor = 0
  for (const [top, rate, label] of scotland ? SCOT_BANDS : RUK_BANDS) {
    const amt = Math.max(0, Math.min(taxable, top - floor))
    if (amt > 0) lines.push({ label, amount: amt, tax: amt * rate })
    taxable -= amt
    floor = top
    if (taxable <= 0) break
  }
  // Extra relief at the rates above 20%, from the top band down, up to the contribution
  let left = pension, relief = 0
  for (const l of [...lines].reverse()) {
    const rate = l.tax / l.amount
    if (rate <= 0.2 + 1e-9 || left <= 0) continue
    const on = Math.min(left, l.amount)
    relief += on * (rate - 0.2); left -= on
  }
  if (relief > 0.005) lines.push({ label: "Extra pension tax relief", amount: pension, tax: -relief })
  return { allowance, lines, tax: lines.reduce((a, l) => a + l.tax, 0), pensionRelief: relief }
}
export function class4(profit: number) {
  const main = Math.max(0, Math.min(profit, 50270) - 12570)
  const upper = Math.max(0, profit - 50270)
  const lines: TaxLine[] = []
  if (main) lines.push({ label: "Class 4 NI 6%", amount: main, tax: main * 0.06 })
  if (upper) lines.push({ label: "Class 4 NI 2%", amount: upper, tax: upper * 0.02 })
  return { lines, tax: lines.reduce((a, l) => a + l.tax, 0) }
}

/* ---------- student loans (2026/27) ---------- */
// GOV.UK "Repaying your student loan: what you pay" and "Rates and thresholds for employers 2026 to 2027", checked 24 Nov 2026.
export type StudentPlan = "plan1" | "plan2" | "plan4" | "plan5" | "pg"
export const STUDENT_PLANS: [StudentPlan, string, number, number][] = [
  ["plan1", "Plan 1", 26900, 0.09], ["plan2", "Plan 2", 29385, 0.09], ["plan4", "Plan 4 (Scotland)", 33795, 0.09],
  ["plan5", "Plan 5", 25000, 0.09], ["pg", "Postgraduate Loan", 21000, 0.06],
]
/**
 * A year's student loan repayment on an income: 9% over the lowest threshold of the undergraduate plans held,
 * plus 6% over £21,000 for a Postgraduate Loan.
 */
export function studentLoanRepay(income: number, plans: StudentPlan[] = []) {
  const ug = STUDENT_PLANS.filter(([k]) => k !== "pg" && plans.includes(k))
  const lowest = ug.length ? Math.min(...ug.map((x) => x[2])) : null
  const a = lowest === null ? 0 : Math.max(0, income - lowest) * 0.09
  const b = plans.includes("pg") ? Math.max(0, income - 21000) * 0.06 : 0
  return a + b
}
/**
 * The extra student loan paid through Self Assessment because of self-employed profit: repayments on
 * salary + profit, less what payroll already takes from the salary.
 */
export const studentLoanOnProfit = (salary: number, profit: number, plans: StudentPlan[] = []) =>
  Math.max(0, studentLoanRepay(salary + profit, plans) - studentLoanRepay(salary, plans))

/** Tax-free allowance on gross rental income (used instead of rental expenses, which aren't recorded). */
export const PROPERTY_ALLOWANCE = 1000
/**
 * A year's income tax and Class 4 NI caused by self-employment and rent, on top of any salary.
 * Rent is income tax only (no National Insurance); `extra` is other taxable income, also income tax only.
 */
export function yearTax(o: { trading: number; property: number; extra?: number; salary: number; scotland: boolean; pension?: number }) {
  const trading = Math.max(0, o.trading), salary = Math.max(0, o.salary)
  const propertyAllowance = Math.min(Math.max(0, o.property), PROPERTY_ALLOWANCE)
  const propertyTaxable = Math.max(0, o.property - PROPERTY_ALLOWANCE)
  const tax = incomeTax(salary + trading + propertyTaxable + Math.max(0, o.extra || 0), o.scotland, o.pension)
  const incomeTaxDue = Math.max(0, tax.tax - incomeTax(salary, o.scotland).tax)
  const ni = class4(trading)
  return { tax, incomeTaxDue, ni, propertyAllowance, propertyTaxable, total: incomeTaxDue + ni.tax, pensionRelief: tax.pensionRelief }
}

export type TaxSummary = {
  year: ReturnType<typeof taxYear>
  income: number
  incomeLines: { label: string; amount: number }[]
  expenses: number
  byCategory: { category: ExpenseCategory; amount: number }[]
  miles: number
  mileage: ReturnType<typeof mileageAllowance>
  /** Whether this estimate deducts real expenses and mileage, or the trading allowance. */
  method: "expenses" | "allowance"
  /** The trading allowance for this tax year. */
  allowance: number
  /** Both ways worked out, so they can be compared. */
  compare: Record<"expenses" | "allowance", { deduct: number; profit: number; total: number }>
  /** Self-employment (trading) profit. */
  profit: number
  /** Rental income received in the tax year (from the Accounting tab). */
  property: { income: number; allowance: number; taxable: number; count: number }
  tax: ReturnType<typeof incomeTax>
  /** Income tax caused by self-employment and rent (on top of tax on a salary). */
  incomeTaxDue: number
  ni: ReturnType<typeof class4>
  /** Income tax and Class 4 NI. */
  total: number
  /** Student loan repayments caused by self-employed profit (paid through Self Assessment). */
  studentLoan: number
  /** Everything to set aside: income tax, Class 4 NI and student loan. */
  reserve: number
  /** Self-employed income, less expenses paid and the reserve. */
  takeHome: number
  /** Share of each extra £1 of self-employed income to set aside, at today's level of income. */
  nextRate: number
  /** Share of the tax year that has passed (0–1). */
  elapsed: number
}
export function taxSummary(d: Data, yearOf = today()): TaxSummary {
  const ty = taxYear(yearOf)
  const inYear = (date?: string | null) => !!date && date >= ty.from && date <= ty.to
  const p = d.profile
  const basis = p.taxBasis || "cash"
  const incomeLines: { label: string; amount: number }[] = []
  if (basis === "cash") {
    const paid = d.invoices.filter((i) => paymentsOf(i).some((x) => inYear(x.date)))
    incomeLines.push({ label: `Invoices paid (${paid.length})`, amount: sum(paid.map((i) => receivedIn(i, inYear))) })
  } else {
    incomeLines.push({ label: "Work logged", amount: sum(d.entries.filter((e) => inYear(e.date)).map(entryAmt)) })
  }
  // Other self-employed work and rent, added on the Accounting tab (counted when received)
  const otherSE = d.budget.incomes.filter((x) => x.kind === "selfemployed" && inYear(x.date))
  if (otherSE.length) incomeLines.push({ label: `Other self-employed work (${otherSE.length})`, amount: sum(otherSE.map((x) => Number(x.amount) || 0)) })
  const rent = d.budget.incomes.filter((x) => x.kind === "rental" && inYear(x.date))
  const rentIncome = sum(rent.map((x) => Number(x.amount) || 0))
  const income = sum(incomeLines.map((l) => l.amount))
  const ex = d.expenses.filter((x) => inYear(x.date))
  const cats: Record<string, number> = {}
  for (const x of ex) cats[x.category] = (cats[x.category] || 0) + (Number(x.amount) || 0)
  const byCategory = Object.entries(cats).map(([category, amount]) => ({ category: category as ExpenseCategory, amount })).sort((a, b) => b.amount - a.amount)
  const expenses = sum(byCategory.map((c) => c.amount))
  const mileSvc = new Set(d.services.filter((s) => unitOf(s) === "mile").map((s) => s.id))
  const miles = sum(d.entries.filter((e) => mileSvc.has(e.serviceId) && inYear(e.date)).map((e) => Number(e.qty) || 0))
  const startYear = Number(ty.from.slice(0, 4))
  const mileage = mileageAllowance(miles, p.vehicle || "car", startYear)
  const allowance = tradingAllowance(startYear)
  const salary = Number(p.otherIncome) || 0
  const way = (deduct: number) => {
    const profit = Math.max(0, income - deduct)
    const y = yearTax({ trading: profit, property: rentIncome, salary, scotland: !!p.scotland, pension: pensionGross(p) })
    return { deduct: Math.min(deduct, income), profit, total: y.total, y }
  }
  const viaExpenses = way(expenses + mileage.amount)
  const viaAllowance = way(allowance)
  const pref = p.deductionMethod || "auto"
  const method: "expenses" | "allowance" = pref === "auto" ? (viaAllowance.total < viaExpenses.total ? "allowance" : "expenses") : pref
  const chosen = method === "allowance" ? viaAllowance : viaExpenses
  const profit = chosen.profit
  const y = chosen.y
  const compare = {
    expenses: { deduct: viaExpenses.deduct, profit: viaExpenses.profit, total: viaExpenses.total },
    allowance: { deduct: viaAllowance.deduct, profit: viaAllowance.profit, total: viaAllowance.total },
  }
  const { tax, incomeTaxDue, ni } = y
  const property = { income: rentIncome, allowance: y.propertyAllowance, taxable: y.propertyTaxable, count: rent.length }
  const t = today()
  const elapsed = t < ty.from ? 0 : t > ty.to ? 1 : Math.min(1, (daysBetween(ty.from, t) + 1) / 365)
  const plans = p.studentLoans || []
  const studentLoan = studentLoanOnProfit(salary, profit, plans)
  const reserve = y.total + studentLoan
  // What the next £100 of self-employed income would add (expenses/allowance unchanged)
  const plus = yearTax({ trading: profit + 100, property: rentIncome, salary, scotland: !!p.scotland, pension: pensionGross(p) }).total + studentLoanOnProfit(salary, profit + 100, plans)
  const nextRate = Math.max(0, (plus - reserve) / 100)
  // Includes rent when there is any, since the reserve includes the tax on it
  const takeHome = income + rentIncome - expenses - reserve
  return { year: ty, income, incomeLines, expenses, byCategory, miles, mileage, method, allowance, compare, profit, property, tax, incomeTaxDue, ni, total: y.total, studentLoan, reserve, takeHome, nextRate, elapsed }
}
/** Tax years that have any activity, newest first (always includes the current one). */
export function taxYearsWithData(d: Data) {
  const dates = [...d.entries.map((e) => e.date), ...d.expenses.map((x) => x.date), ...d.invoices.map((i) => i.paidDate || i.issued), ...d.budget.incomes.map((x) => x.date), today()]
  const ys = new Map<string, ReturnType<typeof taxYear>>()
  for (const x of dates) if (x) { const y = taxYear(x); ys.set(y.from, y) }
  return [...ys.values()].sort((a, b) => b.from.localeCompare(a.from))
}
