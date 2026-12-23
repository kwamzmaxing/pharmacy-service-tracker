// The getting-started walkthrough: setting up the Financial hub in the order that works best. What comes in
// first, then what goes out each month, then how the rest is shared out, then debts, a safety net, goals and
// what they own. Each step ticks itself off when the thing is done, or can be marked done or skipped.
import { moneyIn } from "./budget"
import { shows } from "./loadout"
import type { Data, Profile } from "./model"

export type HubSection = "overview" | "cashflow" | "bank" | "plan" | "goals" | "worth"
export type AppSection = "overview" | "cashflow" | "bank" | "split" | "goals" | "worth"
export type Step = {
  id: string; title: string; body: string
  /** Where it is on the website, and in the iPhone app (null: done on the website). */
  web: HubSection; app: AppSection | null; target: string
  /** Done without a button press, worked out from what they've entered. */
  auto: (d: Data) => boolean
  /** The button for "this doesn't apply to me" (marks it done), if different from "Skip this step". */
  none?: string
}

function incomeBody(p: Profile) {
  if (p.role === "employed") return "Add your salary under “Your salary”: KASA.Rx uses your take-home pay. Add anything else that comes in, like rent or a side job, under other income."
  if (p.role === "student") return "Choose “My own figure” and put in what you have coming in each month (loan, bursary, part-time pay), or add each one under Other income."
  if (shows(p, "invoices")) return "Your money in comes from invoices once they’re paid. Until you have some, choose “My own figure” and put in a usual month’s take-home, or add other income like a salary."
  return "Choose “My own figure” and put in what you have coming in each month, or add each source under Other income."
}

export function steps(d: Data): Step[] {
  const b = d.budget, p = d.profile
  return [
    {
      id: "income", title: "What you earn", body: incomeBody(p), web: "plan", app: "overview", target: "tour-income",
      auto: () => moneyIn(d, b.basis).total > 0 || Number(b.ownIncome) > 0 || (b.incomes || []).length > 0 || Number(p.salaryPay?.takeHome) > 0,
    },
    {
      id: "bills", title: "What you pay each month", web: "plan", app: null, target: "tour-bills",
      body: "Add your rent or mortgage, bills, food, transport and anything else that goes out every month, like subscriptions or savings you already pay in. Everything else is worked out around these.",
      auto: () => (b.outgoings || []).length > 0 || Number(b.essentials) > 0,
    },
    {
      id: "split", title: "Share out what’s left", web: "plan", app: null, target: "tour-split",
      body: "Pick how you like to save and KASA.Rx suggests a split: tax to put aside, essentials, saving and spending money. Or choose “My own” and set your own pots. Mark this done when you’re happy with it.",
      auto: () => false,
    },
    {
      id: "debts", title: "Any debts", web: "worth", app: "worth", target: "hub-debts", none: "I don’t have any",
      body: "Add credit cards, loans or overdrafts with what’s left, the interest rate and what you pay. You’ll see when each one is paid off and which to pay first.",
      auto: () => (b.debts || []).length > 0,
    },
    {
      id: "emergency", title: "An emergency fund", web: "goals", app: "goals", target: "tour-emergency",
      body: "Add the account you keep for emergencies and choose how many months of essentials you’d like it to cover. It shows how far you’ve got.",
      auto: () => (b.assets || []).some((a) => a.kind === "emergency") || b.emergencyMonths !== undefined,
    },
    {
      id: "goals", title: "Savings goals", web: "goals", app: "goals", target: "tour-goals", none: "Not right now",
      body: "Saving for a holiday, a car or a house deposit? Add it with the amount and when you’d like it by, and it’s worked into your split each month.",
      auto: () => (b.goals || []).length > 0,
    },
    {
      id: "worth", title: "What you own", web: "worth", app: "worth", target: "tour-worth",
      body: "Add your accounts, ISAs, pensions and property. Together with your debts, that’s your net worth, recorded each month you update it.",
      auto: () => (b.assets || []).some((a) => a.kind !== "emergency"),
    },
  ]
}

export const tourOf = (p: Profile) => p.tour || {}
/** Only for people who use the Financial hub. */
export const hasTour = (p: Profile) => shows(p, "budget")
export function isDone(d: Data, s: Step) {
  const t = tourOf(d.profile)
  return s.auto(d) || !!t.done?.includes(s.id) || !!t.skipped?.includes(s.id)
}
export function progress(d: Data) {
  const list = steps(d)
  const done = list.filter((s) => isDone(d, s)).length
  return { list, done, total: list.length, next: list.find((s) => !isDone(d, s)) || null }
}
/** The step it's on: the one it was left at, or else the first not done yet. */
export function currentStep(d: Data) {
  const { list, next } = progress(d)
  const at = tourOf(d.profile).at
  return list.find((s) => s.id === at) || next
}
